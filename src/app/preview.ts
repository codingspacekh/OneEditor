// What the preview shows at a given time (ARCHITECTURE §7.3, "approximate preview"):
// videos play their small proxy, stills show the picture, titles show their background. Text is
// drawn on top with the same drawing code as the export, so it sits on the same pixels.
import { toMediaUrl } from '../core/media-url.ts';
import type { Seconds } from '../core/model/time.ts';
import {
  audioDuration,
  findMainItemAt,
  itemDuration,
  layoutMain,
  mainTrackDuration,
  rampSourceTime,
  rampSpeedAt,
  transitionOverlap,
} from '../core/model/timeline.ts';
import type { Id, MainItem, PanZoomFrame, TextEffects, TextStyle } from '../core/model/types.ts';
import { volumeAt } from '../core/model/volume-changes.ts';
import { previewFilter, transitionById, whiteBalance } from '../core/effects/registry.ts';
import { panZoomAt } from '../core/effects/panzoom.ts';
import { turnStyle, type TurnStyle } from '../core/effects/turn.ts';
import { textImageSize, type TextImageMode } from '../core/text/draw.ts';
import { layoutText, type Measure } from '../core/text/layout.ts';
import { motionWindow, revealEdge, textMotion } from '../core/text/motion.ts';
import { backToFront, overlayDuration } from '../core/model/overlay.ts';
import { overlayBoxAt, waveSize } from '../core/render/overlay.ts';
import { clipHasSound, coverSize } from '../core/render/compile.ts';
import type { AppState } from './app.ts';

/** How the clip looks at this moment (approximate preview of the export, ARCHITECTURE §7.3). */
export interface PreviewLook {
  /** CSS filter for the clip's filters (V15). */
  filter: string;
  /** How far the picture has faded to black or white (V7), 0–1. */
  fade: { colour: 'black' | 'white'; amount: number } | null;
  /** Pan & zoom view (V8): zoom and the centre of the view, 0–1. */
  view: PanZoomFrame | null;
  /** SG50: the white balance's colour matrices the CSS filter points to (SVG feColorMatrix). */
  balance?: { id: string; values: string }[];
}

interface Extras {
  look?: PreviewLook;
  /** V19: how the picture is turned and flipped (CSS), when it is. */
  turn?: TurnStyle;
  /**
   * SG80: Crop to fill with pan & zoom: the picture's size as it covers the frame (CSS, % of the
   * frame), kept whole so the view can reach its sides; `look.view` is then in frame units.
   */
  cover?: { width: string; height: string };
  /** V9: the next clip coming in over this one during a transition. */
  incoming?: { frame: PreviewFrame; progress: number; transition: string; xfade: string };
}

export type PreviewFrame =
  | { kind: 'empty' }
  | ({
      kind: 'video';
      src: string;
      mediaTime: Seconds;
      rate: number;
      volume: number;
      itemId: Id;
    } & Extras)
  | ({ kind: 'waiting'; progress: number; itemId: Id } & Extras)
  | ({ kind: 'image'; src: string; itemId: Id } & Extras)
  | ({ kind: 'colour'; colour: string; itemId: Id } & Extras);

export function previewAt(state: AppState, time: Seconds): PreviewFrame {
  const main = state.history.present.timeline.main;
  const hit = findMainItemAt(main, time);
  if (!hit) return { kind: 'empty' };
  const frame = frameOf(state, hit.index, hit.offset);
  // During a transition, the next item is already starting.
  const next = layoutMain(main)[hit.index + 1];
  if (frame.kind === 'empty' || !next || time < next.start) return frame;
  const overlap = transitionOverlap(main, hit.index + 1);
  if (overlap <= 0) return frame;
  const kind = transitionById(next.item.transitionIn!.effectId);
  return {
    ...frame,
    incoming: {
      frame: frameOf(state, hit.index + 1, time - next.start),
      progress: (time - next.start) / overlap,
      transition: kind?.label ?? 'Transition',
      xfade: kind?.xfade ?? 'fade',
    },
  };
}

/** The look of an item `offset` seconds in, or undefined when it has none. */
function lookOf(item: MainItem, offset: Seconds): PreviewLook | undefined {
  if (!item.effects?.length && !item.fade && !item.panZoom) return undefined;
  const length = itemDuration(item);
  let fade: PreviewLook['fade'] = null;
  if (item.fade) {
    const { in: fadeIn, out, colour } = item.fade;
    const amount = Math.max(
      fadeIn > 0 ? 1 - offset / fadeIn : 0,
      out > 0 ? 1 - (length - offset) / out : 0,
      0,
    );
    fade = { colour, amount: Math.min(1, amount) };
  }
  const balance = whiteBalance(item.effects ?? []);
  return {
    filter: previewFilter(item.effects ?? []),
    fade,
    view: item.panZoom ? panZoomAt(item.panZoom, offset, length) : null,
    ...(balance.length ? { balance } : {}),
  };
}

/**
 * SG80: as the export (compile.ts coverPanZoom): with Crop to fill and pan & zoom, the picture
 * covers the frame whole, and the view's centre is kept inside the picture. The view is given
 * back in frame units (0–1 of the frame, beyond it on the picture's sides).
 */
function coverOf(
  state: AppState,
  item: MainItem,
  offset: Seconds,
): { cover: { width: string; height: string }; view: PanZoomFrame } | null {
  const pz = item.panZoom;
  if (!pz) return null;
  const project = state.history.present;
  const s = project.settings;
  if ((s.fit ?? 'letterbox') !== 'crop' || item.type === 'title') return null;
  if (item.turn === 90 || item.turn === 270) return null;
  const size = state.assets[item.assetId]?.size;
  if (!size) return null;
  const c = coverSize(size, s);
  // The view's zoom and centre as the student set them (not yet kept inside the frame's strip).
  const start = pz.start ?? 0;
  const end = pz.end ?? itemDuration(item);
  const t = Math.min(1, Math.max(0, (offset - start) / (end - start)));
  const lerp = (a: number, b: number) => a + (b - a) * t;
  const view = {
    zoom: lerp(pz.from.zoom, pz.to.zoom),
    x: lerp(pz.from.x, pz.to.x),
    y: lerp(pz.from.y, pz.to.y),
  };
  const along = (centre: number, big: number, small: number) => {
    const half = small / view.zoom / 2;
    const at = Math.max(half, Math.min(big - half, centre * big));
    return (small - big) / 2 / small + at / small;
  };
  const pc = (n: number) => `${Number((n * 100).toFixed(4))}%`;
  return {
    cover: { width: pc(c.width / s.width), height: pc(c.height / s.height) },
    view: {
      zoom: view.zoom,
      x: along(view.x, c.width, s.width),
      y: along(view.y, c.height, s.height),
    },
  };
}

function frameOf(state: AppState, index: number, offset: Seconds): PreviewFrame {
  const item = state.history.present.timeline.main[index]!;
  const frame = baseFrame(state, item, offset);
  if (frame.kind === 'empty') return frame;
  let look = lookOf(item, offset);
  const turn = item.type === 'title' ? null : turnStyle(item, state.history.present.settings);
  const cover = look?.view ? coverOf(state, item, offset) : null;
  if (look && cover) look = { ...look, view: cover.view };
  return {
    ...frame,
    ...(look ? { look } : {}),
    ...(turn ? { turn } : {}),
    ...(cover ? { cover: cover.cover } : {}),
  };
}

function baseFrame(state: AppState, item: MainItem, offset: Seconds): PreviewFrame {
  const project = state.history.present;
  const hit = { offset };
  if (item.type === 'title') {
    const bg = item.background;
    if (bg.kind === 'colour') return { kind: 'colour', colour: bg.colour, itemId: item.id };
    const path = project.media.find((m) => m.id === bg.assetId)?.path ?? '';
    if (bg.kind === 'image') return { kind: 'image', src: toMediaUrl(path), itemId: item.id };
    // A video behind a title plays from its start, without sound (as exported).
    return videoFrame(state, bg.assetId, hit.offset, 1, 0, item.id);
  }
  const asset = project.media.find((m) => m.id === item.assetId);
  if (item.type === 'image')
    return { kind: 'image', src: toMediaUrl(asset?.path ?? ''), itemId: item.id };
  // Matches the export: removed sound is silent (V13), and so is a speed ramp (SG51), which
  // plays at its speed of the moment.
  return videoFrame(
    state,
    item.assetId,
    item.in + rampSourceTime(item, hit.offset),
    rampSpeedAt(item, hit.offset),
    item.muted || item.ramp ? 0 : item.volume,
    item.id,
  );
}

function videoFrame(
  state: AppState,
  assetId: Id,
  mediaTime: Seconds,
  rate: number,
  volume: number,
  itemId: Id,
): PreviewFrame {
  const status = state.assets[assetId];
  if (status?.state !== 'ready' || !status.proxyPath) {
    return { kind: 'waiting', progress: status?.progress ?? 0, itemId };
  }
  return { kind: 'video', src: toMediaUrl(status.proxyPath), mediaTime, rate, volume, itemId };
}

/** One picture of text to draw over the preview, in project pixels. */
export interface TextLayer {
  id: Id;
  text: string;
  style: TextStyle;
  mode: TextImageMode;
  opacity: number;
  x: number;
  y: number;
  /** Zoom entrances and exits: the size, around `anchor` (the middle of the words). */
  scale: number;
  /** Spins: turned clockwise about `anchor`, in radians. */
  rotate: number;
  anchor: { x: number; y: number };
  /** Typing on: only what is left of this x (frame pixels, before moving) is shown; null: all. */
  clipRight: number | null;
  /** Typing on: the part shown so far (1 = all). */
  reveal: number;
  /**
   * Where the preview draws it: a title's words belong to its clip (`main`, or `incoming`
   * during a transition into the next title), so they take part in the transition as in the
   * export; captions, subtitles and credits go `over` the video.
   */
  slot: 'main' | 'incoming' | 'over';
}

/** The title's words, then captions, subtitles and credits showing at `time` (export order). */
export function textLayersAt(state: AppState, time: Seconds, measure: Measure): TextLayer[] {
  const project = state.history.present;
  const frame = { width: project.settings.width, height: project.settings.height };
  const layers: TextLayer[] = [];
  const hit = findMainItemAt(project.timeline.main, time);
  /** The middle of the words (zooms and spins turn about it) and the edge of typing on. */
  const place = (effects: TextEffects, text: string, style: TextStyle, reveal: number) => {
    const { box } = layoutText(text, style, frame, measure);
    return {
      anchor: { x: box.x + box.width / 2, y: box.y + box.height / 2 },
      clipRight:
        reveal < 1 ? revealEdge(reveal, box, frame, motionWindow(effects, box, frame)) : null,
    };
  };
  const title = (i: number, offset: Seconds, slot: 'main' | 'incoming') => {
    const it = project.timeline.main[i];
    if (it?.type !== 'title' || it.text.trim() === '') return;
    const motion = textMotion(it, offset, it.duration, frame);
    layers.push({
      id: it.id,
      text: it.text,
      style: it.style,
      mode: 'frame',
      ...place(it, it.text, it.style, motion.reveal),
      slot,
      ...motion,
    });
  };
  if (hit) {
    title(hit.index, hit.offset, 'main');
    // During a transition the next item has already started.
    const next = layoutMain(project.timeline.main)[hit.index + 1];
    if (next && time >= next.start && transitionOverlap(project.timeline.main, hit.index + 1) > 0)
      title(hit.index + 1, time - next.start, 'incoming');
  }
  for (const t of project.timeline.text) {
    if (time < t.start || time >= t.start + t.duration) continue;
    const mode = t.kind === 'credits' && t.scroll !== false ? 'block' : 'frame';
    const credits =
      mode === 'block'
        ? { creditsHeight: textImageSize(t.text, t.style, frame, mode, measure).height }
        : undefined;
    const motion = textMotion(t, time - t.start, t.duration, frame, credits);
    layers.push({
      id: t.id,
      text: t.text,
      style: t.style,
      mode,
      ...place(t, t.text, t.style, motion.reveal),
      slot: 'over',
      ...motion,
    });
  }
  return layers;
}

/** V20: a picture or video over the video, where the export puts it (as % of the frame). */
export interface OverlayLayer {
  itemId: Id;
  /** SG86: a sound wave is drawn (its `levels`, in `colour`), not shown from a file. */
  kind: 'image' | 'video' | 'wave';
  src: string;
  left: string;
  top: string;
  width: string;
  height: string;
  /** With its fades. */
  opacity: number;
  /** A video: where in the file, and how loud (0 while its sound is off). */
  mediaTime?: Seconds;
  volume?: number;
  /** SG86: a sound wave's colour and how loud its track is just now, oldest first (0–1). */
  colour?: string;
  levels?: number[];
}

/** SG86: the preview's wave: this many bars, each this long (seconds) of sound. */
const WAVE_BARS = 24;
const WAVE_STEP = 0.04;

/** SG86: how loud an audio track is at `time` (from its sounds' peaks, 10 a second), 0–1. */
function trackLevel(state: AppState, track: number, time: Seconds): number {
  const project = state.history.present;
  let level = 0;
  for (const item of project.timeline.audio[track] ?? []) {
    const offset = time - item.start;
    if (offset < 0 || offset >= audioDuration(item)) continue;
    const peaks = state.assets[item.assetId]?.peaks;
    if (!peaks?.length) continue;
    const at = Math.floor((item.in + offset * (item.speed ?? 1)) * 10);
    level = Math.max(level, (peaks[Math.min(peaks.length - 1, at)] ?? 0) * item.volume);
  }
  return Math.min(1, level);
}

/**
 * V20: the pictures and videos over the video at `time`, in the export's places. Like the
 * export, nothing shows after the video ends; one whose size (or a video whose preview copy) is
 * not ready yet is left out until it is.
 */
export function overlaysAt(state: AppState, time: Seconds): OverlayLayer[] {
  const project = state.history.present;
  const frame = { width: project.settings.width, height: project.settings.height };
  if (time >= mainTrackDuration(project.timeline.main)) return [];
  const pc = (n: number, of: number) => `${Number(((n / of) * 100).toFixed(4))}%`;
  return backToFront(project.timeline.overlay ?? []).flatMap((item): OverlayLayer[] => {
    const length = overlayDuration(item);
    const offset = time - item.start;
    if (offset < 0 || offset >= length) return [];
    const status = item.type === 'wave' ? undefined : state.assets[item.assetId];
    const asset =
      item.type === 'wave' ? undefined : project.media.find((m) => m.id === item.assetId);
    const size = item.type === 'wave' ? waveSize(frame, item.widthPercent) : status?.size;
    if (!size || (item.type !== 'wave' && !asset)) return [];
    // SG49, SG83: where it is just now, with its entrance or exit, moved across and down.
    const box = overlayBoxAt(item, time, frame, size);
    const fadeIn = item.fadeIn ?? 0;
    const fadeOut = item.fadeOut ?? 0;
    const fade = Math.min(
      fadeIn > 0 ? offset / fadeIn : 1,
      fadeOut > 0 ? (length - offset) / fadeOut : 1,
      1,
    );
    const place = {
      itemId: item.id,
      left: pc(box.x, frame.width),
      top: pc(box.y, frame.height),
      width: pc(box.width, frame.width),
      height: pc(box.height, frame.height),
      opacity: Math.max(0, item.opacity * fade),
    };
    if (item.type === 'wave') {
      const levels = Array.from({ length: WAVE_BARS }, (_, i) =>
        trackLevel(state, item.track, time - (WAVE_BARS - 1 - i) * WAVE_STEP),
      );
      return [{ ...place, kind: 'wave', src: '', colour: item.colour, levels }];
    }
    if (!asset || !status) return [];
    if (item.type === 'image') return [{ ...place, kind: 'image', src: toMediaUrl(asset.path) }];
    if (status.state !== 'ready' || !status.proxyPath) return [];
    return [
      {
        ...place,
        kind: 'video',
        src: toMediaUrl(status.proxyPath),
        mediaTime: item.in + offset,
        volume: item.muted ? 0 : item.volume * fade,
      },
    ];
  });
}

/** A music or voiceover clip heard at this moment (V13). */
export interface PreviewSound {
  itemId: Id;
  src: string;
  /** Where in the sound file we are. */
  mediaTime: Seconds;
  /** Playback speed (V13 like V14). */
  rate: number;
  /** Its volume with volume changes, fades and lowering under the voiceover, as in the export. */
  volume: number;
}

/** -6 dB as a factor. */
const DUCK = 10 ** (-6 / 20);

/** The music and voiceover heard at `time`; like the export, they stop when the video ends. */
export function soundsAt(state: AppState, time: Seconds): PreviewSound[] {
  const project = state.history.present;
  const end = mainTrackDuration(project.timeline.main);
  const heard = (start: Seconds, length: Seconds) => Math.min(length, end - start);
  const playing = (start: Seconds, length: Seconds) =>
    time >= start && time < start + heard(start, length);
  const voiceover = project.timeline.audio[1].some((a) => playing(a.start, audioDuration(a)));
  // SG46: the clips' own sound (a main clip with sound, or a video over the video with its on).
  const clipSound =
    project.timeline.main.length > 0 &&
    (layoutMain(project.timeline.main).some(
      (l) => time >= l.start && time < l.end && clipHasSound(project, l.item),
    ) ||
      (project.timeline.overlay ?? []).some(
        (o) =>
          o.type === 'video' &&
          !o.muted &&
          project.media.find((m) => m.id === o.assetId)?.hasAudio === true &&
          time >= o.start &&
          time < o.start + overlayDuration(o),
      ));
  const under = (item: { duckUnder?: 'clips' | 'both' }) =>
    item.duckUnder === 'clips'
      ? clipSound
      : item.duckUnder === 'both'
        ? clipSound || voiceover
        : voiceover;
  return project.timeline.audio.flatMap((items, track) =>
    items.flatMap((item) => {
      const length = audioDuration(item);
      if (!playing(item.start, length)) return [];
      const asset = project.media.find((m) => m.id === item.assetId);
      if (!asset) return [];
      const offset = time - item.start;
      const until = heard(item.start, length);
      const gain = Math.min(
        item.fadeIn > 0 ? offset / item.fadeIn : 1,
        item.fadeOut > 0 ? (until - offset) / item.fadeOut : 1,
        1,
      );
      const ducked = track === 0 && item.duck && under(item) ? DUCK : 1;
      return [
        {
          itemId: item.id,
          src: toMediaUrl(asset.path),
          mediaTime: item.in + offset * (item.speed ?? 1),
          rate: item.speed ?? 1,
          volume: Math.max(
            0,
            volumeAt(item.volume, item.volumeChanges ?? [], time) * gain * ducked,
          ),
        },
      ];
    }),
  );
}
