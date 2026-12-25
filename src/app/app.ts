// App use cases (ARCHITECTURE §3, P3): what every button and menu item does. The UI only
// calls these and shows the store. Errors never escape: they become a message for the student.
import { ABOUT } from '../core/about.ts';
import {
  addAudioItem,
  addMainItem,
  addTextItem,
  addTextItems,
  importMedia as importMediaCommand,
  relinkMedia,
  removeItem,
} from './commands.ts';
import { createAnimationApp, GRAPHIC_KIND } from './animation.ts';
import { addOverlayItem } from './overlay-commands.ts';
import { createOverlayItem, createSoundWave, overlappingOverlays } from '../core/model/overlay.ts';
import { formatSubtitles, parseSubtitles, subtitleFormat } from '../core/text/subtitles.ts';
import { createAudioApp, SILENT_OUTPUT, type AudioOutput } from './audio.ts';
import { createLearnApp } from './learn.ts';
import { createGraphicsLearnApp } from './learn-graphics.ts';
import type { PictureCodec } from '../core/teaching/graphics.ts';
import { createHistory, execute, redo, undo, type Command, type History } from './history.ts';
import { proxyPathFor } from './proxy-path.ts';
import { createLayoutApp } from './layout.ts';
import { createSettingsApp } from './settings.ts';
import { createBrushPresetsApp } from './brush-presets.ts';
import { createPreferences } from './preferences.ts';
import { createCandidateApp } from './candidate.ts';
import { UNEXPECTED, unexpected } from './problems.ts';
import { createStore, type Store } from './store.ts';
import {
  EditError,
  JobCancelledError,
  MediaError,
  ProjectFileError,
} from '../core/model/errors.ts';
import {
  assetFromProbe,
  createAudioItem,
  createImageClip,
  createProject,
  createTextItem,
  createTitleSlide,
  createVideoClip,
} from '../core/model/factory.ts';
import type { Seconds } from '../core/model/time.ts';
import {
  findMainItemAt,
  insertIndexAt,
  layoutMain,
  mainTrackDuration,
  MIN_DURATION,
  setItemDuration,
} from '../core/model/timeline.ts';
import type {
  AudioModeSession,
  AudioTrackIndex,
  Id,
  MediaAsset,
  Project,
  TextItem,
} from '../core/model/types.ts';

/** X8: Video mode's sound effects are saved at the export's sample rate. */
const SOUND_EFFECT_RATE = 48000;
import type {
  AppPaths,
  Dialogs,
  MediaEngine,
  ProbeInfo,
  ProjectFiles,
  PageAssets,
  PixelWorker,
  StageRenderer,
  TextRenderer,
  Recorder,
  UndoStore,
  UpdatesPort,
} from '../core/ports.ts';
import { createAppUpdates } from './updates.ts';
import { projectHasSound, type TextImage } from '../core/render/compile.ts';
import { defaultExport, estimateSize, type ExportSettings } from '../core/render/formats.ts';
import {
  dirOf,
  fileNameOf,
  projectFromDisk,
  projectToDisk,
  uniqueFileName,
} from '../core/project/relocate.ts';
import { cleanFileName } from '../core/project/paths.ts';
import { planCombine, type Placement } from '../core/image/combine.ts';
import { planResizeCrop, type Keep } from '../core/image/crop.ts';
import { deserializeProject, serializeProject } from '../core/project/serialize.ts';
import { makeSoundEffect, soundEffect } from '../core/audio/sound-effects.ts';
import { encodeWav } from '../core/audio/wav.ts';

export interface AssetStatus {
  state: 'preparing' | 'ready' | 'failed';
  progress: number;
  /** Small preview copy of a video, once made. */
  proxyPath?: string;
  /** Pixel size of a picture or video, from the probe (V11 and the media bin use it). */
  size?: { width: number; height: number };
  /** Frames per second of a video. */
  fps?: number;
  /** One small frame of a video, for the media bin and the timeline. */
  thumbPath?: string;
  /** Loudness peaks (0–1) of a sound file, 10 per second, for drawing its waveform (V13). */
  peaks?: number[];
  message?: string;
}

export type ExportState =
  | { state: 'idle' }
  | { state: 'running'; progress: number; output: string }
  | { state: 'done'; output: string }
  | { state: 'failed'; message: string };

export interface AppState {
  history: History;
  /** The .mve file, or null for a project that was never saved. */
  projectPath: string | null;
  /** The project as last saved or opened: anything else is unsaved work. */
  saved: Project;
  /** Audio mode has edits that are not saved yet (it is saved with the project, P1). */
  audioDirty: boolean;
  assets: Record<Id, AssetStatus>;
  playhead: Seconds;
  selection: Id | null;
  exporting: ExportState;
  message: { kind: 'error' | 'info'; text: string } | null;
  /** X7: the Welcome is showing (on the first launch, or from Help ▸ Welcome). */
  welcome: boolean;
  /** Help ▸ Licences: the text of THIRD_PARTY_LICENSES while it is showing. */
  licences: string | null;
  /** Help ▸ About OneEditor is showing. */
  about: boolean;
}

export interface AppDeps {
  engine: MediaEngine;
  dialogs: Dialogs;
  files: ProjectFiles;
  text: TextRenderer;
  paths: AppPaths;
  /** Speakers for Audio mode (Web Audio in the app). */
  audioOutput?: AudioOutput;
  /** Where Audio mode keeps its undo steps (on disk in the app; in memory without it). */
  audioUndoStore?: UndoStore;
  /** A14: the microphone for recording in Audio mode (MediaStream in the app). */
  audioRecorder?: Recorder;
  /** AN15: draws an animation's stage as a picture (an OffscreenCanvas in the app). */
  stageRenderer?: StageRenderer;
  /** AN15: what an HTML web animation carries inside it. */
  pageAssets?: PageAssets;
  /** AN28: speakers of its own for Animation mode's sounds (Web Audio in the app). */
  animationAudioOutput?: AudioOutput;
  /** M17a U1–U5: updates from the main process (none in tests or the browser). */
  updates?: UpdatesPort;
  /** Help ▸ About OneEditor: opens the website in the browser (none in tests or the browser). */
  website?: () => Promise<void>;
  autosaveMs?: number;
  /** D3, GN2 (M21): where Graphics mode's heavy pixel jobs run (a Web Worker in the app). */
  pixelWorker?: PixelWorker;
  /** GC1 (M23): Learn ▸ Graphics's JPEG and picture decoding (the page's canvas in the app). */
  pictureCodec?: PictureCodec;
}

export const isDirty = (s: AppState): boolean => s.history.present !== s.saved || s.audioDirty;

export const projectTitle = (s: AppState): string =>
  `${s.projectPath ? fileNameOf(s.projectPath) : 'Untitled'}${isDirty(s) ? ' •' : ''} — OneEditor`;

const PEAKS_PER_SECOND = 10;
const DISCARD = 'You have unsaved changes. Discard them and';
const NEW_TEXT: Record<TextItem['kind'], string> = {
  caption: 'Caption',
  subtitle: 'Subtitle',
  credits: 'Made by\nYour name',
};

export function createApp({
  engine,
  dialogs: givenDialogs,
  files,
  text,
  paths,
  audioOutput = SILENT_OUTPUT,
  audioUndoStore,
  audioRecorder,
  stageRenderer,
  pageAssets,
  animationAudioOutput,
  updates,
  website = async () => {},
  autosaveMs = 60_000,
  pixelWorker,
  pictureCodec,
}: AppDeps) {
  const preferences = createPreferences(files, paths);
  /** File ▸ Candidate Details…: every dialog below suggests the papers' file names. */
  const candidate = createCandidateApp(preferences);
  const dialogs = candidate.dialogsFor(givenDialogs);
  const fresh = createProject({ name: 'Untitled' });
  const store: Store<AppState> = createStore<AppState>({
    history: createHistory(fresh),
    projectPath: null,
    saved: fresh,
    audioDirty: false,
    assets: {},
    playhead: 0,
    selection: null,
    exporting: { state: 'idle' },
    message: null,
    welcome: false,
    licences: null,
    about: false,
  });
  const patch = (change: Partial<AppState>) => store.update((s) => ({ ...s, ...change }));
  const present = () => store.get().history.present;
  const setAsset = (id: Id, status: AssetStatus) =>
    store.update((s) => ({ ...s, assets: { ...s.assets, [id]: status } }));

  function showError(error: unknown): void {
    const known =
      error instanceof EditError ||
      error instanceof MediaError ||
      error instanceof ProjectFileError;
    patch({
      message: { kind: 'error', text: known ? (error as Error).message : unexpected(error) },
    });
  }

  function run(command: Command): void {
    try {
      store.update((s) => ({ ...s, history: execute(s.history, command) }));
    } catch (error) {
      showError(error);
    }
  }

  // Progress of background jobs, routed to the asset or the export they belong to.
  const proxyJobs = new Map<string, Id>();
  let exportJob: { id: string; cancel(): void } | null = null;
  const stopListening = engine.onJobEvent((e) => {
    if (e.type !== 'progress') return;
    const assetId = proxyJobs.get(e.jobId);
    // The facts already known (its size, fps) stay while the preview copy is made.
    if (assetId)
      setAsset(assetId, { ...store.get().assets[assetId], state: 'preparing', progress: e.ratio });
    const ex = store.get().exporting;
    if (exportJob?.id === e.jobId && ex.state === 'running')
      patch({ exporting: { ...ex, progress: e.ratio } });
  });

  /** Checks a media file and, for video, makes (or reuses) its preview proxy. */
  async function prepare(asset: MediaAsset, known?: ProbeInfo): Promise<void> {
    let info = known;
    if (!info) {
      try {
        info = await engine.probe(asset.path);
      } catch (error) {
        if (asset.soundEffect && soundEffect(asset.soundEffect)) {
          await remakeSoundEffect(asset);
          return;
        }
        setAsset(asset.id, { state: 'failed', progress: 0, message: (error as Error).message });
        return;
      }
    }
    const size = info.video && { width: info.video.width, height: info.video.height };
    const facts = {
      ...(size ? { size } : {}),
      ...(info.video?.fps ? { fps: info.video.fps } : {}),
    };
    if (asset.kind !== 'video') {
      setAsset(asset.id, { state: 'ready', progress: 1, ...facts });
      if (asset.kind === 'audio') {
        try {
          const buckets = Math.max(1, Math.round((asset.duration ?? 0) * PEAKS_PER_SECOND));
          const peaks = await engine.waveformPeaks(asset.path, buckets);
          store.update((s) => {
            const current = s.assets[asset.id];
            return current
              ? { ...s, assets: { ...s.assets, [asset.id]: { ...current, peaks } } }
              : s;
          });
        } catch {
          // no waveform is not a problem: the clip is drawn plain
        }
      }
      return;
    }
    const proxyPath = proxyPathFor(paths.proxies, asset.path, info.sizeBytes);
    // V17: its size is known from the probe, before the preview copy is made.
    setAsset(asset.id, { state: 'preparing', progress: 0, ...facts });
    try {
      await engine.probe(proxyPath); // made earlier: reuse it
    } catch {
      const job = engine.makeProxy(asset.path, proxyPath, asset.duration ?? 0);
      proxyJobs.set(job.id, asset.id);
      try {
        await job.done;
      } catch (error) {
        setAsset(asset.id, { state: 'failed', progress: 0, message: (error as Error).message });
        return;
      } finally {
        proxyJobs.delete(job.id);
      }
    }
    setAsset(asset.id, { state: 'ready', progress: 1, proxyPath, ...facts });
    // A thumbnail from the small preview copy (fast); made once and reused.
    const thumbPath = proxyPath.replace(/\.mp4$/, '-thumb.jpg');
    try {
      await engine.probe(thumbPath);
    } catch {
      try {
        await engine.makeThumbnails(proxyPath, thumbPath, {
          count: 1,
          height: 180,
          duration: asset.duration ?? 0,
        }).done;
      } catch {
        return; // no thumbnail is not a problem: the bin shows the name
      }
    }
    store.update((s) => {
      const current = s.assets[asset.id];
      return current ? { ...s, assets: { ...s.assets, [asset.id]: { ...current, thumbPath } } } : s;
    });
  }

  function load(project: Project, projectPath: string | null, saved: Project = project): void {
    patch({
      history: createHistory(project),
      projectPath,
      saved,
      assets: {},
      playhead: 0,
      selection: null,
      exporting: { state: 'idle' },
      message: null,
    });
    for (const asset of project.media) void prepare(asset);
  }

  /** Audio mode's sound goes in a folder next to the project file: "Task_11p audio". */
  const audioFolderFor = (path: string) =>
    `${dirOf(path)}/${fileNameOf(path).replace(/\.mve$/i, '')} audio`;

  /** The project file's text, with Audio mode's work (its WAV files written first). */
  async function projectText(path: string, copy: boolean): Promise<string> {
    const project = present();
    const audioMode = await audio.saveSession(audioFolderFor(path), { copy });
    const whole = audioMode ? { ...project, audioMode } : project;
    return serializeProject(projectToDisk(whole, dirOf(path)));
  }

  const syncAudioDirty = () => patch({ audioDirty: audio.isDirty() });

  async function writeProject(path: string): Promise<void> {
    const project = present();
    try {
      await files.write(path, await projectText(path, false));
      patch({ projectPath: path, saved: project });
      syncAudioDirty();
      await files.remove(paths.recovery).catch(() => {});
    } catch (error) {
      showError(error);
    }
  }

  /** Splits a project read from disk into the video project and Audio mode's work. */
  function readProject(
    text: string,
    path: string,
  ): { project: Project; audioMode: AudioModeSession | null } {
    const { audioMode, ...project } = projectFromDisk(deserializeProject(text), dirOf(path));
    return { project, audioMode: audioMode ?? null };
  }

  async function save(): Promise<void> {
    const { projectPath } = store.get();
    if (projectPath) await writeProject(projectPath);
    else await saveAs();
  }

  async function saveAs(): Promise<void> {
    const current = store.get().projectPath;
    const name = current ? fileNameOf(current).replace(/\.mve$/i, '') : present().name;
    const path = await dialogs.saveProject(name);
    if (path) await writeProject(path);
  }

  // P3: autosave every minute when there are changes (in either mode).
  let lastRecovery: { video: Project; audio: unknown } | null = null;
  const timer = setInterval(() => {
    const s = store.get();
    if (!isDirty(s)) return;
    if (s.projectPath) {
      void writeProject(s.projectPath);
      return;
    }
    const now = { video: s.history.present, audio: audio.store.get().history.present };
    if (lastRecovery?.video === now.video && lastRecovery.audio === now.audio) return;
    lastRecovery = now;
    void projectText(paths.recovery, true)
      .then((text) => files.write(paths.recovery, text))
      .catch(() => {});
  }, autosaveMs);
  (timer as { unref?: () => void }).unref?.();

  /** X8: a built-in sound effect saved as a WAV in the app's folder, as the probe would see it. */
  async function soundEffectFile(id: string): Promise<{ path: string; info: ProbeInfo }> {
    const channels = makeSoundEffect(id, SOUND_EFFECT_RATE);
    const wav = encodeWav(channels, SOUND_EFFECT_RATE);
    const path = await files.saveSound(id, wav);
    const duration = channels[0]!.length / SOUND_EFFECT_RATE;
    return {
      path,
      info: {
        kind: 'audio',
        container: 'wav',
        duration,
        sizeBytes: wav.length,
        audio: { codec: 'pcm_s16le', sampleRate: SOUND_EFFECT_RATE, channels: channels.length },
      },
    };
  }

  /** X8: a project from another computer: its sound effect is made again here. */
  async function remakeSoundEffect(asset: MediaAsset): Promise<void> {
    try {
      const { path, info } = await soundEffectFile(asset.soundEffect!);
      const replacement = { ...asset, path };
      run(relinkMedia(asset.id, replacement));
      await prepare(replacement, info);
    } catch (error) {
      setAsset(asset.id, { state: 'failed', progress: 0, message: (error as Error).message });
    }
  }

  /** V13: a sound at the playhead on the music track, or the voiceover track if music is there. */
  function placeSound(
    asset: MediaAsset,
    tracks: readonly AudioTrackIndex[] = [0, 1],
    full = 'There is no free space on the music or voiceover track at the playhead. Move the playhead or delete a sound first.',
  ): void {
    const item = createAudioItem(asset, store.get().playhead);
    for (const track of tracks) {
      try {
        store.update((s) => ({ ...s, history: execute(s.history, addAudioItem(item, track)) }));
        patch({ selection: item.id });
        return;
      } catch (error) {
        // An effects track tries the other one itself and says why neither has room (V13).
        if (track >= 2) return showError(error);
        // busy here: try the other track
      }
    }
    patch({ message: { kind: 'error', text: full } });
  }

  /** V13, SG48: choose a sound file and put it at the playhead on one of these tracks. */
  async function chooseSound(tracks?: readonly AudioTrackIndex[], full?: string): Promise<void> {
    const [path] = await dialogs.openMedia();
    if (!path) return;
    try {
      let asset = present().media.find((m) => m.path === path);
      if (!asset) {
        const info = await engine.probe(path);
        if (info.kind !== 'audio') {
          patch({ message: { kind: 'error', text: 'Choose a sound file, such as an MP3.' } });
          return;
        }
        asset = assetFromProbe(path, info);
        run(importMediaCommand(asset));
        void prepare(asset, info);
      }
      placeSound(asset, tracks, full);
    } catch (error) {
      showError(error);
    }
  }

  /**
   * SG44: what a new caption, subtitle or credits takes from the last one of its kind: its
   * style, fades, entrance and exit, or nothing if there is none.
   */
  function lastOfKind(kind: TextItem['kind']): Partial<TextItem> {
    const last = present().timeline.text.findLast((t) => t.kind === kind);
    if (!last) return {};
    const { style, fadeIn, fadeOut, entrance, exit, scroll } = last;
    return {
      style,
      ...(fadeIn !== undefined ? { fadeIn } : {}),
      ...(fadeOut !== undefined ? { fadeOut } : {}),
      ...(entrance !== undefined ? { entrance } : {}),
      ...(exit !== undefined ? { exit } : {}),
      ...(scroll !== undefined ? { scroll } : {}),
    };
  }

  /** One picture per title slide with words and per caption, subtitle or credits item. */
  async function drawTextImages(project: Project): Promise<Record<Id, TextImage>> {
    const frame = { width: project.settings.width, height: project.settings.height };
    const wanted = [
      ...project.timeline.main.flatMap((item) =>
        item.type === 'title' && item.text.trim() !== ''
          ? [{ ...item, mode: 'frame' as const }]
          : [],
      ),
      ...project.timeline.text.map((item) => ({
        ...item,
        mode:
          item.kind === 'credits' && item.scroll !== false
            ? ('block' as const)
            : ('frame' as const),
      })),
    ];
    const images: Record<Id, TextImage> = {};
    for (const item of wanted) {
      const { png, width, height, anchor, box } = await text.draw(
        item.text,
        item.style,
        frame,
        item.mode,
      );
      images[item.id] = {
        path: await files.saveImage(`text-${item.id}`, png),
        width,
        height,
        ...(anchor ? { anchor } : {}),
        ...(box ? { box } : {}),
      };
    }
    return images;
  }

  /** SG80: the size of every picture and video known from its probe, for the export. */
  function mediaSizes(): Record<Id, { width: number; height: number }> {
    const sizes: Record<Id, { width: number; height: number }> = {};
    for (const [id, status] of Object.entries(store.get().assets)) {
      if (status.size) sizes[id] = status.size;
    }
    return sizes;
  }

  /** Audio mode (A1–A18): its own tracks, selection and undo history. */
  const audio = createAudioApp({
    engine,
    dialogs,
    output: audioOutput,
    ...(audioUndoStore ? { undoStore: audioUndoStore } : {}),
    ...(audioRecorder ? { recorder: audioRecorder } : {}),
  });
  /** Learn mode (T1, T3, T6): never changes the project. */
  const learn = createLearnApp({
    engine,
    dialogs,
    files,
    paths,
    candidate: () => candidate.store.get().candidate,
  });
  const layout = createLayoutApp(preferences);
  const settings = createSettingsApp(preferences);
  /** GB4 (M21): the brush presets the student saves. */
  const brushPresets = createBrushPresetsApp(preferences);
  /** Animation mode (AN1–AN18): its own document and file (M13). */
  const animation = createAnimationApp({
    dialogs,
    files,
    paths,
    engine,
    autosaveMs,
    ...(stageRenderer ? { renderer: stageRenderer } : {}),
    ...(pageAssets ? { pageAssets } : {}),
    ...(animationAudioOutput ? { audioOutput: animationAudioOutput } : {}),
  });
  /**
   * Graphics mode (M18, syllabus 19): Animation mode's app with one frame and its own `.mveg`
   * file (ARCHITECTURE §7.10), so a graphic is drawn with the same tools and can go on to be
   * animated.
   */
  const graphics = createAnimationApp({
    dialogs,
    files,
    paths,
    engine,
    autosaveMs,
    kind: GRAPHIC_KIND,
    ...(pixelWorker ? { pixelWorker } : {}),
    fileName: candidate.nameFor,
    ...(stageRenderer ? { renderer: stageRenderer } : {}),
    ...(pageAssets ? { pageAssets } : {}),
  });

  /** GL1, GC1 (M23): Learn ▸ Graphics, on a chosen picture or the image in Graphics mode. */
  const learnGraphics = createGraphicsLearnApp({
    dialogs,
    files,
    graphic: () => graphics.store.get().history.present,
    ...(stageRenderer ? { renderer: stageRenderer } : {}),
    ...(pictureCodec ? { codec: pictureCodec } : {}),
  });

  // Every Audio mode edit (or undo back to the saved state) updates "unsaved changes".
  audio.store.subscribe(() => {
    if (audio.isDirty() !== store.get().audioDirty) syncAudioDirty();
  });

  return {
    store,

    audio,
    learn,
    learnGraphics,
    animation,
    graphics,
    /** N16: the panels' sizes and which are shown. */
    layout,
    /** Settings…: choices kept for the whole app ("Why use this?" shown or hidden). */
    settings,
    /** GB4 (M21): the saved brush presets of Graphics mode's painting tools. */
    brushPresets,
    candidate,
    /** M17a U1–U5: updates (the note at the bottom, Help ▸ Check for Updates…). */
    updates: createAppUpdates(updates),

    /** On start-up: offers to restore work that was never saved (P3). */
    async start(): Promise<void> {
      await animation.start();
      await graphics.start();
      await layout.load();
      await settings.load();
      await brushPresets.load();
      await candidate.load();
      // X7: the Welcome, on the first launch only.
      if (paths.preferences && (await preferences.read()).welcomeSeen !== true)
        patch({ welcome: true });
      let text: string;
      try {
        text = await files.read(paths.recovery);
      } catch {
        return; // nothing to recover
      }
      try {
        const lost = readProject(text, paths.recovery);
        if (await dialogs.confirm('OneEditor closed before your work was saved. Restore it?')) {
          load(lost.project, null, createProject({ name: 'Untitled' }));
          await audio.openSession(lost.audioMode, { unsaved: true });
          syncAudioDirty();
          return;
        }
      } catch {
        // a damaged recovery file is simply discarded
      }
      await files.remove(paths.recovery).catch(() => {});
    },

    showWelcome: () => patch({ welcome: true }),

    /** Closes the Welcome; it does not show by itself again. */
    async closeWelcome(): Promise<void> {
      patch({ welcome: false });
      await preferences.update({ welcomeSeen: true });
    },

    /** Help ▸ Licences: the third-party licences shipped with the app (README §17). */
    async showLicences(): Promise<void> {
      try {
        if (!paths.licences) throw new Error('no licences file');
        patch({ licences: await files.read(paths.licences) });
      } catch {
        patch({
          message: {
            kind: 'error',
            text: 'The licences could not be found. They are in THIRD_PARTY_LICENSES.txt in the OneEditor installer.',
          },
        });
      }
    },

    closeLicences: () => patch({ licences: null }),

    /** Help ▸ About OneEditor: the version, the copyright, the licence and the website. */
    showAbout: () => patch({ about: true }),
    closeAbout: () => patch({ about: false }),

    /** About: the website for contributors, in the browser. */
    async openWebsite(): Promise<void> {
      try {
        await website();
      } catch {
        patch({
          message: {
            kind: 'error',
            text: `The website could not be opened. It is at ${ABOUT.site}.`,
          },
        });
      }
    },

    /**
     * M14: the animation as an MP4 beside its file (Task1.mvea → Task1.mp4), imported and put on
     * the video timeline; sent again, the same file is updated and its clip kept. An animation
     * never saved is saved first. True when the clip is in Video mode.
     */
    /**
     * GL3 (M18): the selected objects of the image (or all of it) into the animation, as editable
     * objects where they were drawn, on a new layer named after the image. True when they went.
     * G2 (M21): its pixel layers go as pictures.
     */
    async sendGraphicToAnimation(): Promise<boolean> {
      let sent: Awaited<ReturnType<typeof graphics.toSend>>;
      try {
        sent = await graphics.toSend();
      } catch (error) {
        graphics.store.update((s) => ({
          ...s,
          message: { kind: 'error', text: error instanceof Error ? error.message : String(error) },
        }));
        return false;
      }
      if (!sent) {
        graphics.store.update((s) => ({
          ...s,
          message: { kind: 'error', text: 'There is nothing drawn to send to Animation mode.' },
        }));
        return false;
      }
      const name = graphics.store.get().path
        ? fileNameOf(graphics.store.get().path!).replace(/\.mveg$/i, '')
        : graphics.store.get().history.present.name;
      const count = animation.receive(name, sent);
      if (count === 0) return false;
      animation.store.update((s) => ({
        ...s,
        message: {
          kind: 'info',
          text: `${count === 1 ? 'One object' : `${count} objects`} from ${name} added on the layer ${animation.store.get().history.present.layers.at(-1)!.name}: each can be animated.`,
        },
      }));
      return true;
    },

    async sendAnimationToVideo(): Promise<boolean> {
      if (!animation.store.get().path) await animation.saveAs();
      const path = animation.store.get().path;
      if (!path) return false;
      const made = await animation.exportAnimation('mp4', `${path.replace(/\.mvea$/i, '')}.mp4`);
      if (!made) return false;
      try {
        const info = await engine.probe(made);
        const known = present().media.find((m) => m.path === made);
        if (known) {
          void prepare(known, info);
          patch({ message: { kind: 'info', text: `Updated ${fileNameOf(made)} in Video mode.` } });
          return true;
        }
        const asset = assetFromProbe(made, info);
        run(importMediaCommand(asset));
        void prepare(asset, info);
        run(addMainItem(createVideoClip(asset)));
        patch({ message: { kind: 'info', text: `Added ${fileNameOf(made)} to the timeline.` } });
        return true;
      } catch (error) {
        showError(error);
        return false;
      }
    },

    async importMedia(): Promise<void> {
      const chosen = await dialogs.openMedia();
      for (const path of chosen) {
        let info: ProbeInfo;
        try {
          info = await engine.probe(path);
        } catch (error) {
          showError(error);
          continue;
        }
        const asset = assetFromProbe(path, info);
        const before = present();
        run(importMediaCommand(asset));
        if (present() !== before) void prepare(asset, info);
      }
    },

    /**
     * V11: resizes a picture to cover the project frame, crops it at `keep` (one of 9 places, or
     * where the student dragged it), stretches it, or cuts out any part at its own size, and saves
     * it as a new file beside the original, named `name` if typed (else Fish_Eagle.jpg →
     * Fish_Eagle1.jpg), which is imported.
     */
    async resizeCropImage(assetId: Id, keep: Keep, name?: string): Promise<Id | null> {
      const asset = present().media.find((m) => m.id === assetId);
      const size = store.get().assets[assetId]?.size;
      if (!asset || asset.kind !== 'image' || !size) {
        patch({
          message: { kind: 'error', text: 'Wait until the picture is ready, then try again.' },
        });
        return null;
      }
      const { width, height } = present().settings;
      try {
        const plan = planResizeCrop(size, { width, height }, keep);
        const path = await engine.resizeCropImage(asset.path, plan, name);
        const info = await engine.probe(path);
        const made = assetFromProbe(path, info);
        run(importMediaCommand(made));
        void prepare(made, info);
        const { width: w, height: h } = plan.crop;
        patch({ message: { kind: 'info', text: `Saved ${fileNameOf(path)} (${w} × ${h}).` } });
        return made.id;
      } catch (error) {
        showError(error);
        return null;
      }
    },

    /**
     * V18: saves the picture `baseId` with `topId` placed on it as a new picture beside it
     * (credits.png → credits1.png) and imports it. F/M/25 Q2: a cropped still on credits.png.
     */
    async combineImages(
      baseId: Id,
      topId: Id,
      placement: Placement,
      name?: string,
    ): Promise<Id | null> {
      const assets = store.get().assets;
      const base = present().media.find((m) => m.id === baseId);
      const top = present().media.find((m) => m.id === topId);
      const baseSize = assets[baseId]?.size;
      const topSize = assets[topId]?.size;
      if (base?.kind !== 'image' || top?.kind !== 'image' || !baseSize || !topSize) {
        patch({
          message: { kind: 'error', text: 'Wait until both pictures are ready, then try again.' },
        });
        return null;
      }
      try {
        const plan = planCombine(baseSize, topSize, placement);
        const path = await engine.combineImages(base.path, top.path, plan, name);
        const info = await engine.probe(path);
        const made = assetFromProbe(path, info);
        run(importMediaCommand(made));
        void prepare(made, info);
        patch({
          message: {
            kind: 'info',
            text: `Saved ${fileNameOf(path)} (${baseSize.width} × ${baseSize.height}).`,
          },
        });
        return made.id;
      } catch (error) {
        showError(error);
        return null;
      }
    },

    /**
     * V10: saves the frame at `time` as it will be exported (with its looks) as a picture,
     * imports it and, if asked, puts it on the timeline after the clip at that time.
     * Hiding text leaves out captions, subtitles, credits and the words of title slides.
     */
    async snapshot(options: {
      time: Seconds;
      hideText: boolean;
      addToTimeline: boolean;
      duration: Seconds;
      format?: 'png' | 'jpg' | 'bmp' | 'tiff';
      /** The picture's file name without its extension (Book B: "Bali1"); default by time. */
      name?: string;
    }): Promise<Id | null> {
      const { time, hideText, addToTimeline, duration, format = 'png' } = options;
      const named = options.name === undefined ? undefined : cleanFileName(options.name);
      const { projectPath } = store.get();
      // Saved straight away: next to a saved project (so it travels with it), else in the app's folder.
      const folder = projectPath ? `${dirOf(projectPath)}/Snapshots` : paths.snapshots;
      const wanted = `${folder}/${named || `Snapshot_${time.toFixed(2)}s`}.${format}`;
      const current = present();
      const project: Project = hideText
        ? {
            ...current,
            timeline: {
              ...current.timeline,
              text: [],
              main: current.timeline.main.map((m) => (m.type === 'title' ? { ...m, text: '' } : m)),
            },
          }
        : current;
      try {
        const output = await engine.renderFrame(project, time, wanted, {
          projectDir: projectPath ? dirOf(projectPath) : '/',
          textImages: await drawTextImages(project),
          mediaSizes: mediaSizes(),
        });
        const info = await engine.probe(output);
        const made = assetFromProbe(output, info);
        run(importMediaCommand(made));
        void prepare(made, info);
        if (addToTimeline) {
          const at = findMainItemAt(present().timeline.main, time);
          const clip = setItemDuration(createImageClip(made), duration);
          run(addMainItem(clip, at ? at.index + 1 : undefined));
        }
        patch({ message: { kind: 'info', text: `Added ${fileNameOf(output)} to the media.` } });
        return made.id;
      } catch (error) {
        showError(error);
        return null;
      }
    },

    /** P6: asks where a missing file is now and points the project to it. */
    async locate(assetId: Id): Promise<void> {
      const [path] = await dialogs.openMedia();
      if (!path) return;
      try {
        const info = await engine.probe(path);
        const replacement = assetFromProbe(path, info, { id: assetId });
        const before = present();
        run(relinkMedia(assetId, replacement));
        if (present() !== before) await prepare(replacement, info);
      } catch (error) {
        showError(error);
      }
    },

    /**
     * Puts a file from the media bin on the timeline: a clip or picture at the end of the main
     * track, or (V3) at the playhead, between the items there — then the playhead moves to the
     * end of it, so the next one goes after it. A sound always goes at the playhead (V13).
     */
    addToTimeline(assetId: Id, where: 'end' | 'playhead' = 'end'): void {
      const asset = present().media.find((m) => m.id === assetId);
      if (!asset) return;
      if (asset.kind === 'audio') {
        placeSound(asset);
        return;
      }
      const item = asset.kind === 'video' ? createVideoClip(asset) : createImageClip(asset);
      if (where === 'end') {
        run(addMainItem(item));
        return;
      }
      const { main } = present().timeline;
      const frame = 1 / present().settings.fps;
      const index = insertIndexAt(main, store.get().playhead, frame);
      const before = present();
      run(addMainItem(item, index));
      if (present() === before) return;
      const next = layoutMain(present().timeline.main)[index + 1];
      patch({ playhead: next?.start ?? mainTrackDuration(present().timeline.main) });
    },

    /**
     * V20: a picture or video from the media bin over the video at the playhead, then selected. A
     * picture (a logo) shows until the video ends (5 s if the playhead is past the end); a video
     * plays all of it, its own sound off.
     */
    addOverTheVideo(assetId: Id): void {
      const asset = present().media.find((m) => m.id === assetId);
      if (!asset) return;
      const start = store.get().playhead;
      const left = mainTrackDuration(present().timeline.main) - start;
      try {
        const item = createOverlayItem(
          asset,
          start,
          left >= MIN_DURATION ? { duration: left } : {},
        );
        const before = present();
        run(addOverlayItem(item));
        if (present() !== before) {
          patch({ selection: item.id });
          return;
        }
        // SG81: both places over the video are taken then: say which, and select nothing, so
        // the next setting typed does not change the one that was selected.
        const track = before.timeline.overlay ?? [];
        const busy = overlappingOverlays([...track, item], item.id);
        const name = (o: (typeof track)[number]) =>
          o.type === 'wave'
            ? 'a sound wave'
            : fileNameOf(before.media.find((m) => m.id === o.assetId)?.path ?? '');
        if (busy.length >= 2) {
          patch({
            selection: null,
            message: {
              kind: 'error',
              text: `${fileNameOf(asset.path)} was not added: ${busy.map(name).join(' and ')} are already over the video at ${start.toFixed(2)} s. Move the playhead to a free time, or make one of them shorter.`,
            },
          });
        } else {
          patch({ selection: null });
        }
      } catch (error) {
        showError(error);
      }
    },

    /**
     * SG86: a sound wave over the video at the playhead until the video ends, drawing the
     * voiceover (or the first track with a sound), then selected.
     */
    addSoundWave(): void {
      const p = present();
      const start = store.get().playhead;
      const left = mainTrackDuration(p.timeline.main) - start;
      if (left < MIN_DURATION) {
        patch({
          message: {
            kind: 'error',
            text: 'Move the playhead onto the video (or add a clip) to put a sound wave over it.',
          },
        });
        return;
      }
      const audio = p.timeline.audio;
      const track = ([1, 0, 2, 3] as const).find((t) => (audio[t] ?? []).length > 0) ?? 1;
      const wave = createSoundWave(start, left, track);
      const before = present();
      run(addOverlayItem(wave));
      if (present() !== before) patch({ selection: wave.id });
      else patch({ selection: null });
    },

    /** SG45: subtitles from an SRT or VTT file, one per cue, as one step. */
    async importSubtitles(): Promise<void> {
      const path = await dialogs.openSubtitles();
      if (!path) return;
      try {
        const cues = parseSubtitles(await files.read(path));
        const style = lastOfKind('subtitle');
        const items = cues.map((c) => ({
          ...createTextItem('subtitle', c.text, c.start),
          ...style,
          duration: Math.max(MIN_DURATION, c.end - c.start),
        }));
        run(addTextItems(items, 'Import subtitles'));
        patch({
          message: {
            kind: 'info',
            text: `Added ${items.length} subtitle${items.length === 1 ? '' : 's'} from ${fileNameOf(path)}.`,
          },
        });
      } catch (error) {
        showError(error);
      }
    },

    /** SG45: the subtitles saved as an SRT or VTT file (for a video site). */
    async exportSubtitles(): Promise<void> {
      const subs = present().timeline.text.filter((t) => t.kind === 'subtitle');
      if (!subs.length) {
        patch({
          message: {
            kind: 'error',
            text: 'There are no subtitles to export. Add subtitles (or import a subtitle file) first.',
          },
        });
        return;
      }
      const { projectPath } = store.get();
      const path = await dialogs.saveSubtitles(
        projectPath ? fileNameOf(projectPath).replace(/\.mve$/i, '') : present().name,
      );
      if (!path) return;
      try {
        const cues = subs.map((t) => ({ start: t.start, end: t.start + t.duration, text: t.text }));
        await files.write(path, formatSubtitles(cues, subtitleFormat(path)));
        patch({
          message: { kind: 'info', text: `Saved ${subs.length} subtitles to ${fileNameOf(path)}.` },
        });
      } catch (error) {
        showError(error);
      }
    },

    /** SG48 "Add voiceover at the current point": a sound file on the voiceover track at the playhead. */
    async addVoiceover(): Promise<void> {
      await chooseSound(
        [1],
        'There is no free space on the voiceover track at the playhead. Move the playhead or delete a sound first.',
      );
    },

    /** V13 "Add music at the current point": choose a sound file; it starts at the playhead. */
    async addMusic(): Promise<void> {
      await chooseSound();
    },

    /** X8: a built-in sound effect at the playhead, on effects track 1 (or 2 when 1 is busy). */
    async addSoundEffect(id: string): Promise<void> {
      if (!soundEffect(id)) {
        patch({ message: { kind: 'error', text: `There is no sound effect called "${id}".` } });
        return;
      }
      try {
        let asset = present().media.find((m) => m.soundEffect === id);
        if (!asset) {
          const { path, info } = await soundEffectFile(id);
          const made: MediaAsset = { ...assetFromProbe(path, info), soundEffect: id };
          run(importMediaCommand(made));
          void prepare(made, info);
          asset = made;
        }
        placeSound(asset, [2]);
      } catch (error) {
        showError(error);
      }
    },

    /** For inspector fields: applies the edit, or returns why it is not allowed (shown by the field). */
    edit(command: Command): string | null {
      try {
        store.update((s) => ({ ...s, history: execute(s.history, command) }));
        return null;
      } catch (error) {
        return error instanceof EditError ? error.message : unexpected(error);
      }
    },

    /** V4: a new title slide after the selected clip (or at the end), ready to edit. */
    addTitle(): void {
      const main = present().timeline.main;
      const selected = main.findIndex((m) => m.id === store.get().selection);
      const title = createTitleSlide('Your title');
      run(addMainItem(title, selected >= 0 ? selected + 1 : main.length));
      patch({ selection: title.id });
    },

    /** V4, V5: a caption, subtitle or credits at the playhead, ready to edit. */
    addText(kind: TextItem['kind']): void {
      // SG44: it starts with the style (and words, effects) of the last one of its kind.
      const item = {
        ...createTextItem(kind, NEW_TEXT[kind], store.get().playhead),
        ...lastOfKind(kind),
      };
      run(addTextItem(item));
      patch({ selection: item.id });
    },

    select: (id: Id | null) => patch({ selection: id }),

    removeSelected(): void {
      const { selection } = store.get();
      if (!selection) return;
      run(removeItem(selection));
      patch({ selection: null });
    },

    undo: () => patch({ history: undo(store.get().history) }),
    redo: () => patch({ history: redo(store.get().history) }),
    setPlayhead: (time: Seconds) => patch({ playhead: Math.max(0, time) }),
    dismissMessage: () => patch({ message: null }),

    /** P2: copies the project and all its media into one folder, for handing in or moving. */
    async packageProject(): Promise<void> {
      const s = store.get();
      const project = present();
      if (project.media.some((m) => s.assets[m.id]?.state === 'failed')) {
        patch({
          message: {
            kind: 'error',
            text: 'Locate the missing files before packaging the project.',
          },
        });
        return;
      }
      const dir = await dialogs.chooseFolder('Choose an empty folder for the packaged project');
      if (!dir) return;
      const name = s.projectPath ? fileNameOf(s.projectPath).replace(/\.mve$/i, '') : project.name;
      try {
        const used = new Set<string>();
        const media: MediaAsset[] = [];
        for (const asset of project.media) {
          const file = uniqueFileName(fileNameOf(asset.path), used);
          await files.copy(asset.path, `${dir}/media/${file}`);
          media.push({ ...asset, path: `media/${file}` });
        }
        const audioMode = await audio.saveSession(`${dir}/${name} audio`, { copy: true });
        await files.write(
          `${dir}/${name}.mve`,
          serializeProject(
            audioMode
              ? {
                  ...project,
                  media,
                  audioMode: projectToDisk({ ...project, audioMode }, dir).audioMode!,
                }
              : { ...project, media },
          ),
        );
        patch({
          message: {
            kind: 'info',
            text: `Packaged into ${dir}. Open ${name}.mve there on any computer.`,
          },
        });
      } catch (error) {
        showError(error);
      }
    },

    /**
     * V16, V17: exports in the chosen format (default: the project as MP4) to a file the student
     * names; optionally saves the project too, so it can be edited later.
     */
    async exportVideo(
      options: { format?: ExportSettings; alsoSaveProject?: boolean } = {},
    ): Promise<void> {
      const project = present();
      if (project.timeline.main.length === 0) {
        patch({ message: { kind: 'error', text: 'Add a clip to the timeline before exporting.' } });
        return;
      }
      const format = options.format ?? defaultExport(project.settings);
      const { projectPath } = store.get();
      const output = await dialogs.exportVideo(
        projectPath ? fileNameOf(projectPath).replace(/\.mve$/i, '') : project.name,
        format.container,
      );
      if (!output) return;
      if (options.alsoSaveProject) await save();
      patch({ exporting: { state: 'running', progress: 0, output } });
      try {
        const dir = store.get().projectPath;
        const job = engine.renderVideo(project, output, {
          projectDir: dir ? dirOf(dir) : '/',
          textImages: await drawTextImages(project),
          format,
          mediaSizes: mediaSizes(),
        });
        exportJob = job;
        await job.done;
        patch({ exporting: { state: 'done', output } });
      } catch (error) {
        if (error instanceof JobCancelledError) {
          patch({ exporting: { state: 'idle' } });
        } else {
          showError(error);
          patch({
            exporting: { state: 'failed', message: store.get().message?.text ?? UNEXPECTED },
          });
        }
      } finally {
        exportJob = null;
      }
    },

    /** V17: what the export dialog shows before exporting. */
    exportSummary(format: ExportSettings) {
      const project = present();
      const duration = mainTrackDuration(project.timeline.main);
      const hasAudio = projectHasSound(project);
      return { duration, hasAudio, ...estimateSize(format, duration, hasAudio) };
    },

    cancelExport: () => exportJob?.cancel(),

    save,

    saveAs,

    async open(): Promise<void> {
      if (isDirty(store.get()) && !(await dialogs.confirm(`${DISCARD} open another project?`)))
        return;
      const path = await dialogs.openProject();
      if (!path) return;
      try {
        const { project, audioMode } = readProject(await files.read(path), path);
        load(project, path);
        await audio.openSession(audioMode);
        syncAudioDirty();
      } catch (error) {
        showError(error);
      }
    },

    async newProject(): Promise<void> {
      if (isDirty(store.get()) && !(await dialogs.confirm(`${DISCARD} start a new project?`)))
        return;
      load(createProject({ name: 'Untitled' }), null);
      audio.reset();
      syncAudioDirty();
    },

    /**
     * P7: closing the window or quitting. With unsaved work, asks Save / Don't save / Cancel;
     * true when it may close.
     */
    async confirmClose(): Promise<boolean> {
      if (!isDirty(store.get()) && !animation.isDirty() && !graphics.isDirty()) return true;
      const answer = await dialogs.unsavedChanges();
      if (answer === 'cancel') return false;
      if (answer === 'discard') return true;
      if (isDirty(store.get())) await save();
      if (animation.isDirty()) await animation.save();
      if (graphics.isDirty()) await graphics.save();
      return !isDirty(store.get()) && !animation.isDirty() && !graphics.isDirty();
    },

    dispose(): void {
      clearInterval(timer);
      stopListening();
      audio.dispose();
      animation.dispose();
      graphics.dispose();
    },
  };
}

export type App = ReturnType<typeof createApp>;
