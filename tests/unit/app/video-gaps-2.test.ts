// SUGGESTIONS 44–51 and 80–87 in the app: the commands (each one undo step) and the use cases
// behind the new buttons.
import { describe, expect, it } from 'vitest';
import {
  addEffect,
  duplicateText,
  moveTimedItem,
  repeatClip,
  setClipMuted,
  setClipSpeed,
  setDuckUnder,
  setDuration,
  setEffectParams,
  setSpeedRamp,
  setTextEffects,
  unlinkClipSound,
} from '../../../src/app/commands.ts';
import { createHistory, execute, undo, type Command } from '../../../src/app/history.ts';
import {
  addOverlayItem,
  groupWith,
  moveOverlayItem,
  setOverlayFades,
  setOverlayMotion,
  setOverlayPlacement,
  setSoundWave,
} from '../../../src/app/overlay-commands.ts';
import {
  createAudioItem,
  createMediaAsset,
  createProject,
  createTextItem,
  createVideoClip,
} from '../../../src/core/model/factory.ts';
import { createOverlayItem, createSoundWave } from '../../../src/core/model/overlay.ts';
import { itemDuration, layoutMain } from '../../../src/core/model/timeline.ts';
import type { Project, TextItem, VideoClip } from '../../../src/core/model/types.ts';
import { deepFreeze } from '../../helpers/freeze.ts';
import { IMAGE, testApp, VIDEO } from '../../helpers/test-app.ts';

const lake = createMediaAsset({
  id: 'lake',
  kind: 'video',
  path: 'Lake.mp4',
  duration: 20,
  hasAudio: true,
});
const city = createMediaAsset({ id: 'city', kind: 'video', path: 'City.mp4', duration: 55 });
const panel = createMediaAsset({ id: 'panel', kind: 'image', path: 'Panel.png' });
const music = createMediaAsset({ id: 'music', kind: 'audio', path: 'Music.mp3', duration: 60 });

function project(): Project {
  const p = createProject({ name: 'Gaps' });
  const short = { ...createVideoClip(lake, { id: 'v' }), out: 2 };
  return deepFreeze({
    ...p,
    media: [lake, city, panel, music],
    timeline: {
      ...p.timeline,
      main: [short, createVideoClip(city, { id: 'c' })],
      audio: [[{ ...createAudioItem(music, 0, { id: 'm' }), duck: true }], []],
    },
  });
}
const run = (...commands: Command[]) =>
  commands.reduce((h, c) => execute(h, c), createHistory(project()));
const clipOf = (p: Project, id: string) => p.timeline.main.find((m) => m.id === id) as VideoClip;

describe('SG85 and SG51 speed', () => {
  it('SG85: the silent time-lapse goes to 16×; the clip with sound is told to remove it first', () => {
    const h = run(setClipSpeed('c', 16));
    expect(itemDuration(clipOf(h.present, 'c'))).toBeCloseTo(55 / 16, 9);
    expect(() => run(setClipSpeed('v', 8))).toThrow(/tick Remove sound first/);
    const muted = run(setClipMuted('v', true), setClipSpeed('v', 8));
    expect(clipOf(muted.present, 'v').speed).toBe(8);
    // Its sound cannot come back above 4×.
    expect(() => execute(muted, setClipMuted('v', false))).toThrow(
      'A clip faster than 4× has no sound. Choose 4× or less first.',
    );
  });

  it('SG51: a ramp is one undo step, its sound cannot be separated, and one speed replaces it', () => {
    const h = run(setSpeedRamp('v', { from: 0.5, to: 2 }));
    expect(clipOf(h.present, 'v').ramp).toEqual({ from: 0.5, to: 2 });
    expect(h.past.at(-1)!.label).toBe('Speed ramp');
    expect(undo(h).present).toEqual(project());
    expect(() => execute(h, unlinkClipSound('v'))).toThrow(
      'The sound is not heard during a speed ramp. Use one speed to keep it.',
    );
    expect(clipOf(execute(h, setClipSpeed('v', 1)).present, 'v')).not.toHaveProperty('ramp');
    expect(clipOf(execute(h, setSpeedRamp('v', null)).present, 'v')).not.toHaveProperty('ramp');
  });
});

describe('SG84 repeat a short clip', () => {
  it('SG84: Repeat ×3 puts two copies right after it (one undo step)', () => {
    const h = run(repeatClip('v', { times: 3 }, ['r1', 'r2']));
    expect(h.present.timeline.main.map((m) => m.id)).toEqual(['v', 'r1', 'r2', 'c']);
    expect(clipOf(h.present, 'r2')).toMatchObject({ assetId: 'lake', in: 0, out: 2 });
    expect(h.past.at(-1)!.label).toBe('Repeat');
    expect(undo(h).present).toEqual(project());
  });

  it('SG84: Loop to fill 5 s: copies until 5 s, the last one cut short', () => {
    const h = run(repeatClip('v', { fill: 5 }, ['r1', 'r2']));
    const laid = layoutMain(h.present.timeline.main);
    expect(laid.slice(0, 3).map((l) => [l.item.id, l.start, l.end])).toEqual([
      ['v', 0, 2],
      ['r1', 2, 4],
      ['r2', 4, 5],
    ]);
  });

  it('SG84: copies do not repeat the transition in or the fades between them', () => {
    const faded: VideoClip = {
      ...clipOf(project(), 'v'),
      fade: { in: 0.5, out: 0.5, colour: 'black' },
    };
    const p = { ...project(), timeline: { ...project().timeline, main: [faded] } };
    const h = execute(createHistory(p), repeatClip('v', { times: 2 }, ['r1']));
    const [a, b] = h.present.timeline.main as VideoClip[];
    expect(a!.fade).toEqual({ in: 0.5, out: 0, colour: 'black' });
    expect(b!.fade).toEqual({ in: 0, out: 0.5, colour: 'black' });
  });

  it('SG84: 2 to 10 times, and the fill must be longer than the clip', () => {
    expect(() => run(repeatClip('v', { times: 11 }))).toThrow('Repeat 2 to 10 times.');
    expect(() => run(repeatClip('v', { fill: 1 }))).toThrow(
      'Loop to fill must be longer than the clip (2.00 s).',
    );
  });
});

describe('SG50 an older colour correction gets Warmth and Tint', () => {
  it('SG50: a colour correction saved before 1.6.2 (no warmth or tint) can be changed', () => {
    const h = run(addEffect('v', 'video.colour'));
    const old = {
      ...h.present,
      timeline: {
        ...h.present.timeline,
        main: h.present.timeline.main.map((m) =>
          m.id === 'v'
            ? {
                ...m,
                effects: [
                  {
                    effectId: 'video.colour',
                    params: { brightness: 0, contrast: 0, saturation: 0 },
                  },
                ],
              }
            : m,
        ),
      },
    };
    const next = execute(
      createHistory(old),
      setEffectParams('v', 0, { brightness: 10, contrast: 0, saturation: 0 }),
    );
    expect(clipOf(next.present, 'v').effects![0]!.params).toMatchObject({
      brightness: 10,
      warmth: 0,
    });
  });
});

describe('SG46 lowered under the clips’ sound', () => {
  it('SG46: the music listens to the clips, both, or the voiceover (absent: not saved)', () => {
    const h = run(setDuckUnder('m', 'clips'));
    expect(h.present.timeline.audio[0][0]!.duckUnder).toBe('clips');
    expect(h.past.at(-1)!.label).toBe('Lower under the clips’ sound');
    const back = execute(h, setDuckUnder('m', 'voiceover'));
    expect(back.present.timeline.audio[0][0]).not.toHaveProperty('duckUnder');
  });
});

describe('SG44 captions: Duplicate', () => {
  it('SG44: a copy with the same words, style and effects starts where the caption ends', () => {
    const caption: TextItem = {
      ...createTextItem('caption', 'Day 1', 2, { id: 't' }),
      entrance: 'pop',
      style: { ...createTextItem('caption', '', 0).style, colour: '#ffcc00', right: 10 },
    };
    const p = { ...project(), timeline: { ...project().timeline, text: [caption] } };
    const h = execute(createHistory(p), duplicateText('t', 't2'));
    const copy = h.present.timeline.text.find((x) => x.id === 't2')!;
    expect(copy).toEqual({ ...caption, id: 't2', start: caption.start + caption.duration });
    expect(h.past.at(-1)!.label).toBe('Duplicate');
  });
});

describe('SG87 a lower third moves, is timed and fades as one', () => {
  const lowerThird = (): Project => {
    const p = project();
    const name = createTextItem('caption', 'Dr Ana Ruiz', 1, { id: 'name' });
    const role = createTextItem('caption', 'Marine biologist', 1, { id: 'role' });
    const box = createOverlayItem(panel, 1, { id: 'box', duration: 5 });
    return { ...p, timeline: { ...p.timeline, text: [name, role], overlay: [box] } };
  };
  const grouped = () =>
    [groupWith('box', 'name', true), groupWith('box', 'role', true)].reduce(
      (h, c) => execute(h, c),
      createHistory(lowerThird()),
    );

  it('SG87: grouped, the three share one group; ungrouping the last other leaves none', () => {
    const h = grouped();
    const group = h.present.timeline.overlay![0]!.group;
    expect(group).toBeTruthy();
    expect(h.present.timeline.text.map((t) => t.group)).toEqual([group, group]);
    const apart = [groupWith('box', 'name', false), groupWith('box', 'role', false)].reduce(
      (x, c) => execute(x, c),
      h,
    );
    expect(apart.present.timeline.overlay![0]).not.toHaveProperty('group');
    expect(apart.present.timeline.text.every((t) => !('group' in t))).toBe(true);
  });

  it('SG87: moving one moves them all by the same time (one undo step)', () => {
    const moved = execute(grouped(), moveTimedItem('name', 5));
    expect(moved.present.timeline.text.map((t) => t.start)).toEqual([5, 5]);
    expect(moved.present.timeline.overlay![0]!.start).toBe(5);
    const back = execute(moved, moveOverlayItem('box', 2));
    expect(back.present.timeline.text.map((t) => t.start)).toEqual([2, 2]);
  });

  it('SG87: a new duration and fades go to all of them', () => {
    let h = execute(grouped(), setDuration('role', 4));
    expect(h.present.timeline.text.map((t) => t.duration)).toEqual([4, 4]);
    expect(h.present.timeline.overlay![0]).toMatchObject({ duration: 4 });
    h = execute(h, setOverlayFades('box', { in: 0.5, out: 0.25 }));
    expect(h.present.timeline.text.map((t) => [t.fadeIn, t.fadeOut])).toEqual([
      [0.5, 0.25],
      [0.5, 0.25],
    ]);
    h = execute(h, setTextEffects('name', { fadeIn: 1 }));
    expect(h.present.timeline.overlay![0]!.fadeIn).toBe(1);
  });
});

describe('SG83, SG49 and SG86 over the video', () => {
  const withPanel = () => {
    const p = project();
    return execute(
      createHistory(p),
      addOverlayItem(createOverlayItem(panel, 0, { id: 'o', duration: 3 })),
    );
  };

  it('SG83: Move right and Move down are kept; 0 is not saved', () => {
    const h = execute(withPanel(), setOverlayPlacement('o', { right: 12, down: -5 }));
    expect(h.present.timeline.overlay![0]).toMatchObject({ right: 12, down: -5 });
    const zero = execute(h, setOverlayPlacement('o', { right: 0 }));
    expect(zero.present.timeline.overlay![0]).not.toHaveProperty('right');
  });

  it('SG49: an entrance, an exit and how long they take (none: not saved)', () => {
    const h = execute(
      withPanel(),
      setOverlayMotion('o', { entrance: 'slide-left', exit: 'grow', moveSeconds: 0.5 }),
    );
    expect(h.present.timeline.overlay![0]).toMatchObject({
      entrance: 'slide-left',
      exit: 'grow',
      moveSeconds: 0.5,
    });
    expect(h.past.at(-1)!.label).toBe('Change movement');
    const still = execute(h, setOverlayMotion('o', { entrance: null, exit: null }));
    const o = still.present.timeline.overlay![0]!;
    expect(o).not.toHaveProperty('entrance');
    expect(o).not.toHaveProperty('exit');
  });

  it('SG86: a sound wave goes over the video without a file; its track and colour change', () => {
    const p = project();
    let h = execute(createHistory(p), addOverlayItem(createSoundWave(0, 5, 0, { id: 'w' })));
    expect(h.present.timeline.overlay![0]).toMatchObject({ type: 'wave', track: 0 });
    h = execute(h, setSoundWave('w', { track: 1, colour: '#ff0000' }));
    expect(h.present.timeline.overlay![0]).toMatchObject({ track: 1, colour: '#ff0000' });
    expect(() => execute(h, setSoundWave('w', { colour: 'red' }))).toThrow('Choose a colour.');
  });
});

// ---- the use cases ----

const media = {
  '/m/clip.mp4': VIDEO,
  '/m/Logo.png': IMAGE,
  '/m/photo.jpg': IMAGE,
  '/m/voice.wav': { kind: 'audio' as const, container: 'wav', duration: 3, sizeBytes: 1 },
};
const idOf = (app: ReturnType<typeof testApp>['app'], path: string) =>
  app.store.get().history.present.media.find((m) => m.path === path)!.id;

describe('SG44 a new caption starts with the style of the last one', () => {
  it('SG44: font, colour, place, look and entrance are those of the last caption (not of a subtitle)', () => {
    const { app } = testApp(media);
    app.addText('caption');
    const first = app.store.get().selection!;
    const styled = { colour: '#ff0000', size: 80, position: 'top-left' as const, box: true };
    app.store.update((s) => ({
      ...s,
      history: {
        ...s.history,
        present: {
          ...s.history.present,
          timeline: {
            ...s.history.present.timeline,
            text: s.history.present.timeline.text.map((t) =>
              t.id === first
                ? { ...t, style: { ...t.style, ...styled }, entrance: 'pop' as const }
                : t,
            ),
          },
        },
      },
    }));
    app.addText('subtitle');
    app.addText('caption');
    const text = app.store.get().history.present.timeline.text;
    expect(text[1]!.style).not.toMatchObject(styled);
    expect(text[2]!.style).toMatchObject(styled);
    expect(text[2]!.entrance).toBe('pop');
    expect(text[2]!.text).toBe(text[0]!.text);
  });
});

describe('SG45 subtitle files', () => {
  it('SG45: Import subtitles adds one subtitle per cue (one undo step); Export writes them back', async () => {
    const { app, dialogs, disk } = testApp(media);
    disk.set(
      '/f/Kenya.srt',
      '1\n00:00:01,000 --> 00:00:03,500\nWelcome\n\n2\n00:00:04,000 --> 00:00:06,000\nHello\n',
    );
    dialogs.openSubtitles.mockResolvedValueOnce('/f/Kenya.srt');
    await app.importSubtitles();
    const subs = app.store.get().history.present.timeline.text;
    expect(subs.map((s) => [s.kind, s.text, s.start, s.duration])).toEqual([
      ['subtitle', 'Welcome', 1, 2.5],
      ['subtitle', 'Hello', 4, 2],
    ]);
    expect(app.store.get().message?.text).toBe('Added 2 subtitles from Kenya.srt.');
    dialogs.saveSubtitles.mockResolvedValueOnce('/f/Out.vtt');
    await app.exportSubtitles();
    expect(disk.get('/f/Out.vtt')).toBe(
      'WEBVTT\n\n00:00:01.000 --> 00:00:03.500\nWelcome\n\n00:00:04.000 --> 00:00:06.000\nHello\n',
    );
    app.undo();
    expect(app.store.get().history.present.timeline.text).toEqual([]);
  });

  it('SG45: no subtitles to export, or a file with none, says so', async () => {
    const { app, dialogs, disk } = testApp(media);
    await app.exportSubtitles();
    expect(app.store.get().message?.text).toBe(
      'There are no subtitles to export. Add subtitles (or import a subtitle file) first.',
    );
    disk.set('/f/notes.srt', 'hello');
    dialogs.openSubtitles.mockResolvedValueOnce('/f/notes.srt');
    await app.importSubtitles();
    expect(app.store.get().message?.text).toMatch(/No subtitles were found/);
  });
});

describe('SG48 Add voiceover', () => {
  it('SG48: the sound goes on the voiceover track at the playhead', async () => {
    const { app, dialogs } = testApp(media);
    dialogs.openMedia.mockResolvedValueOnce(['/m/voice.wav']);
    app.setPlayhead(2);
    await app.addVoiceover();
    const audio = app.store.get().history.present.timeline.audio;
    expect(audio[0]).toEqual([]);
    expect(audio[1]).toMatchObject([{ start: 2 }]);
  });
});

describe('SG81 a picture that does not fit over the video', () => {
  it('SG81: says which two are there and leaves nothing selected', async () => {
    const { app, importFiles } = testApp(media);
    await importFiles('/m/clip.mp4', '/m/Logo.png', '/m/photo.jpg');
    app.addToTimeline(idOf(app, '/m/clip.mp4'));
    app.addOverTheVideo(idOf(app, '/m/Logo.png'));
    app.addOverTheVideo(idOf(app, '/m/clip.mp4'));
    app.addOverTheVideo(idOf(app, '/m/photo.jpg'));
    expect(app.store.get().history.present.timeline.overlay).toHaveLength(2);
    expect(app.store.get().message?.text).toBe(
      'photo.jpg was not added: Logo.png and clip.mp4 are already over the video at 0.00 s. Move the playhead to a free time, or make one of them shorter.',
    );
    expect(app.store.get().selection).toBeNull();
  });
});

describe('SG86 and SG80 in the app', () => {
  it('SG86: Sound wave goes over the video at the playhead, drawing the voiceover if it has sound', async () => {
    const { app, dialogs, importFiles } = testApp(media);
    await importFiles('/m/clip.mp4');
    app.addToTimeline(idOf(app, '/m/clip.mp4'));
    dialogs.openMedia.mockResolvedValueOnce(['/m/voice.wav']);
    await app.addVoiceover();
    app.setPlayhead(1);
    app.addSoundWave();
    const [wave] = app.store.get().history.present.timeline.overlay!;
    expect(wave).toMatchObject({ type: 'wave', start: 1, duration: 9, track: 1 });
    expect(app.store.get().selection).toBe(wave!.id);
  });

  it('SG80: the export is told each picture’s size', async () => {
    const { app, dialogs, engine, importFiles } = testApp(media);
    await importFiles('/m/clip.mp4');
    app.addToTimeline(idOf(app, '/m/clip.mp4'));
    dialogs.exportVideo.mockResolvedValueOnce('/out/film.mp4');
    const calls: unknown[] = [];
    const original = engine.renderVideo.bind(engine);
    engine.renderVideo = (p, o, options) => {
      calls.push(options.mediaSizes);
      return original(p, o, options);
    };
    await app.exportVideo();
    expect(calls).toEqual([{ [idOf(app, '/m/clip.mp4')]: { width: 1920, height: 1080 } }]);
  });
});
