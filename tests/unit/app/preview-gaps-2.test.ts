// SUGGESTIONS 46, 49–51, 80, 83 and 86 in the preview: it follows the export's rules.
import { describe, expect, it } from 'vitest';
import type { AppState, AssetStatus } from '../../../src/app/app.ts';
import { createHistory } from '../../../src/app/history.ts';
import { overlaysAt, previewAt, soundsAt } from '../../../src/app/preview.ts';
import {
  createAudioItem,
  createMediaAsset,
  createProject,
  createVideoClip,
} from '../../../src/core/model/factory.ts';
import { createOverlayItem, createSoundWave } from '../../../src/core/model/overlay.ts';
import { setSpeedRamp } from '../../../src/core/model/timeline.ts';
import type { Project } from '../../../src/core/model/types.ts';
import { overlayBoxAt } from '../../../src/core/render/overlay.ts';

const lake = createMediaAsset({
  id: 'lake',
  kind: 'video',
  path: '/m/lake.mp4',
  duration: 20,
  hasAudio: true,
});
const music = createMediaAsset({ id: 'music', kind: 'audio', path: '/m/music.mp3', duration: 30 });
const logo = createMediaAsset({ id: 'logo', kind: 'image', path: '/m/logo.png' });

function state(
  change: (p: Project) => Project,
  assets: Record<string, AssetStatus> = {},
): AppState {
  const p = createProject({ name: 'p' });
  const project = change({
    ...p,
    media: [lake, music, logo],
    timeline: { ...p.timeline, main: [{ ...createVideoClip(lake, { id: 'v' }), out: 10 }] },
  });
  return {
    history: createHistory(project),
    projectPath: null,
    saved: project,
    audioDirty: false,
    assets: {
      lake: {
        state: 'ready',
        progress: 1,
        proxyPath: '/cache/lake.mp4',
        size: { width: 1920, height: 1080 },
      },
      logo: { state: 'ready', progress: 1, size: { width: 400, height: 200 } },
      music: {
        state: 'ready',
        progress: 1,
        peaks: Array.from({ length: 300 }, (_, i) => (i % 10) / 10),
      },
      ...assets,
    },
    playhead: 0,
    selection: null,
    exporting: { state: 'idle' },
    message: null,
    welcome: false,
    licences: null,
    about: false,
  };
}
const withMain = (p: Project, main: Project['timeline']['main']): Project => ({
  ...p,
  timeline: { ...p.timeline, main },
});

describe('SG51 a speed ramp in the preview', () => {
  it('SG51: plays at the speed of the moment, from the source time of the moment, silent', () => {
    const s = state((p) =>
      withMain(p, [
        setSpeedRamp({ ...createVideoClip(lake, { id: 'v' }), out: 10 }, { from: 1, to: 3 }),
      ]),
    );
    const f = previewAt(s, 2.5);
    expect(f).toMatchObject({ kind: 'video', rate: 2, volume: 0 });
    expect(f.kind === 'video' && f.mediaTime).toBeCloseTo(3.75, 9);
  });
});

describe('SG80 Crop to fill with pan & zoom in the preview', () => {
  it('SG80: the picture covers the frame whole and the view reaches its side', () => {
    const s = state((p) => ({
      ...withMain(p, [
        {
          ...createVideoClip(lake, { id: 'v' }),
          out: 4,
          panZoom: { from: { zoom: 1, x: 0, y: 0.5 }, to: { zoom: 1, x: 0, y: 0.5 } },
        },
      ]),
      settings: { ...p.settings, aspect: 'custom', width: 720, height: 1280, fit: 'crop' },
    }));
    const f = previewAt(s, 1);
    // 1920 × 1080 covering 720 × 1280 is 2276 × 1280: 316.1 % of the width.
    expect(f).toMatchObject({ cover: { width: '316.1111%', height: '100%' } });
    // The left edge of the picture is at the left of the frame: the view's centre is half a frame in.
    const view = f.kind !== 'empty' ? f.look?.view : null;
    expect(view!.x).toBeCloseTo((720 - 2276) / 2 / 720 + 0.5, 9);
  });
});

describe('SG46 music lowered under the clip’s sound in the preview', () => {
  it('SG46: lowered while the clip with sound plays, not after it', () => {
    const s = state((p) => ({
      ...p,
      timeline: {
        ...p.timeline,
        audio: [
          [{ ...createAudioItem(music, 0, { id: 'm' }), duck: true, duckUnder: 'clips' }],
          [],
        ],
      },
    }));
    expect(soundsAt(s, 1)[0]!.volume).toBeCloseTo(10 ** (-6 / 20), 6);
  });
});

describe('SG49, SG83, SG86 over the video in the preview', () => {
  it('SG49 + SG83: the picture is where it is at that moment of its entrance', () => {
    const item = {
      ...createOverlayItem(logo, 1, { id: 'o', duration: 3 }),
      right: -10,
      entrance: 'slide-bottom' as const,
    };
    const s = state((p) => ({ ...p, timeline: { ...p.timeline, overlay: [item] } }));
    const [layer] = overlaysAt(s, 1.4);
    const box = overlayBoxAt(item, 1.4, { width: 1920, height: 1080 }, { width: 400, height: 200 });
    expect(layer!.top).toBe(`${Number(((box.y / 1080) * 100).toFixed(4))}%`);
    expect(layer!.left).toBe(`${Number(((box.x / 1920) * 100).toFixed(4))}%`);
  });

  it('SG86: a sound wave of the music: its colour and how loud the music is just now', () => {
    const wave = { ...createSoundWave(0, 10, 0, { id: 'w' }), colour: '#00ff00' };
    const s = state((p) => ({
      ...p,
      timeline: {
        ...p.timeline,
        audio: [[createAudioItem(music, 0, { id: 'm' })], []],
        overlay: [wave],
      },
    }));
    const [layer] = overlaysAt(s, 2.05);
    expect(layer).toMatchObject({
      kind: 'wave',
      colour: '#00ff00',
      width: '60%',
      height: '26.6667%',
    });
    expect(layer!.levels).toHaveLength(24);
    expect(layer!.levels!.at(-1)).toBeCloseTo(0, 6); // 2.0 s: peak 20 → 0
    expect(layer!.levels![0]).toBeGreaterThan(0);
  });
});
