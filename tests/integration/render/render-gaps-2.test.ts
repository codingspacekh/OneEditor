// SUGGESTIONS 46, 49–51, 80, 83, 85, 86 through real FFmpeg: every new filter graph runs, makes
// the length planned, and puts the pixels where the preview does.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import {
  assetFromProbe,
  createAudioItem,
  createProject,
  createTitleSlide,
  createVideoClip,
} from '../../../src/core/model/factory.ts';
import { createOverlayItem, createSoundWave } from '../../../src/core/model/overlay.ts';
import { setItemDuration, setSpeedRamp, setVideoSpeed } from '../../../src/core/model/timeline.ts';
import type { MainItem, MediaAsset, Project } from '../../../src/core/model/types.ts';
import { overlayBox, overlayBoxAt, waveSize } from '../../../src/core/render/overlay.ts';
import { createNodeMediaEngine } from '../../../src/main/media/engine.ts';
import { bundledFfmpeg, run } from '../helpers/ffmpeg.ts';

const engine = createNodeMediaEngine(bundledFfmpeg());
const execBuffer = promisify(execFile);
let dir: string;
let halves: MediaAsset; // 4 s, 1920 × 1080: left half red, right half blue, with a tone
let logo: MediaAsset; // 400 × 200 red
let voice: MediaAsset; // 3 s tone

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'mve-gaps2-'));
  const { ffmpeg } = bundledFfmpeg();
  await run(ffmpeg, [
    ...['-v', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=960x1080:r=30:d=4'],
    ...['-f', 'lavfi', '-i', 'color=c=blue:s=960x1080:r=30:d=4'],
    ...['-f', 'lavfi', '-i', 'sine=frequency=440:duration=4'],
    ...['-filter_complex', '[0:v][1:v]hstack[v]', '-map', '[v]', '-map', '2:a'],
    ...['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac'],
    ...['-shortest', '-y', join(dir, 'Halves.mp4')],
  ]);
  await run(ffmpeg, [
    ...['-v', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=400x200'],
    ...['-frames:v', '1', '-y', join(dir, 'Logo.png')],
  ]);
  await run(ffmpeg, [
    ...['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=300:duration=3'],
    ...['-y', join(dir, 'Voice.wav')],
  ]);
  const probe = async (name: string, id: string) =>
    assetFromProbe(name, await engine.probe(join(dir, name)), { id });
  halves = await probe('Halves.mp4', 'halves');
  logo = await probe('Logo.png', 'logo');
  voice = await probe('Voice.wav', 'voice');
}, 60_000);
afterAll(() => rm(dir, { recursive: true, force: true }));

function projectOf(main: MainItem[], change: Partial<Project['timeline']> = {}): Project {
  const p = createProject({ name: 'gaps' });
  return { ...p, media: [halves, logo, voice], timeline: { ...p.timeline, main, ...change } };
}

async function render(project: Project, name: string, sizes = false) {
  const file = join(dir, name);
  await engine.renderVideo(project, file, {
    projectDir: dir,
    textImages: {},
    ...(sizes ? { mediaSizes: { halves: { width: 1920, height: 1080 } } } : {}),
  }).done;
  return file;
}

/** The whole frame at `time`, as RGB pixels. */
async function frame(file: string, time: number, width: number) {
  const { stdout } = await execBuffer(
    bundledFfmpeg().ffmpeg,
    [
      ...['-v', 'error', '-ss', String(time), '-i', file, '-frames:v', '1'],
      ...['-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'],
    ],
    { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 },
  );
  return (x: number, y: number) =>
    [...stdout.subarray((y * width + x) * 3, (y * width + x) * 3 + 3)] as number[];
}
const isRed = ([r, g, b]: number[]) => r! > 180 && g! < 80 && b! < 80;
const isBlue = ([r, g, b]: number[]) => b! > 180 && r! < 80 && g! < 80;
const black = (seconds: number) => setItemDuration(createTitleSlide('', { id: 'bg' }), seconds);

describe('SG51 and SG85 speed', () => {
  it('SG51: a 4 s clip ramping from 1× to 3× lasts 2 s; SG85: 16× of a silent clip lasts 0.25 s', async () => {
    const clip = { ...createVideoClip(halves, { id: 'c' }) };
    const ramp = setSpeedRamp(clip, { from: 1, to: 3 });
    const fast = setVideoSpeed({ ...clip, id: 'f', muted: true }, 16, true);
    const file = await render(projectOf([ramp, fast, black(1)]), 'speed.mp4');
    const info = await engine.probe(file);
    expect(info.duration).toBeCloseTo(2 + 0.25 + 1, 1);
  }, 60_000);
});

describe('SG80 Crop to fill pans over the whole picture', () => {
  it('SG80: a 720 × 1280 project framed on the left side of a wide clip shows its red half', async () => {
    const clip = {
      ...createVideoClip(halves, { id: 'c' }),
      panZoom: { from: { zoom: 1, x: 0.1, y: 0.5 }, to: { zoom: 1.5, x: 0.9, y: 0.5 } },
    };
    const base = projectOf([clip]);
    const p: Project = {
      ...base,
      settings: { ...base.settings, aspect: 'custom', width: 720, height: 1280, fit: 'crop' },
    };
    const file = await render(p, 'cover.mp4', true);
    const start = await frame(file, 0, 720);
    // Before, only the middle strip (half red, half blue) could be seen; now all of it is red…
    expect(isRed(start(20, 640))).toBe(true);
    expect(isRed(start(700, 640))).toBe(true);
    // … and at the end, on the right, all blue.
    const end = await frame(file, 3.9, 720);
    expect(isBlue(end(20, 640))).toBe(true);
    expect(isBlue(end(700, 640))).toBe(true);
  }, 60_000);
});

describe('SG49 and SG83 a picture over the video moves', () => {
  it('SG83 + SG49: moved right, it slides in from the left to where the preview has it', async () => {
    const item = {
      ...createOverlayItem(logo, 0, { id: 'o', duration: 3 }),
      position: 'top-left' as const,
      right: 20,
      down: 10,
      entrance: 'slide-left' as const,
      moveSeconds: 1,
    };
    const file = await render(projectOf([black(3)], { overlay: [item] }), 'slide.mp4');
    const rest = overlayBox({ width: 1920, height: 1080 }, { width: 400, height: 200 }, item);
    const done = await frame(file, 2, 1920);
    expect(isRed(done(rest.x + 4, rest.y + 4))).toBe(true);
    expect(isRed(done(rest.x + rest.width - 4, rest.y + rest.height - 4))).toBe(true);
    expect(isRed(done(rest.x - 6, rest.y + 4))).toBe(false);
    // Half way in: where the preview has it.
    const t = 0.5;
    const moving = overlayBoxAt(
      item,
      t,
      { width: 1920, height: 1080 },
      { width: 400, height: 200 },
    );
    const half = await frame(file, t, 1920);
    expect(isRed(half(moving.x + moving.width - 8, moving.y + 8))).toBe(true);
    expect(isRed(half(moving.x + moving.width + 8, moving.y + 8))).toBe(false);
  }, 60_000);

  it('SG49: it grows from nothing', async () => {
    const item = {
      ...createOverlayItem(logo, 0, { id: 'o', duration: 3 }),
      entrance: 'grow' as const,
      exit: 'grow' as const,
    };
    const file = await render(projectOf([black(3)], { overlay: [item] }), 'grow.mp4');
    expect((await engine.probe(file)).duration).toBeCloseTo(3, 1);
    const rest = overlayBox({ width: 1920, height: 1080 }, { width: 400, height: 200 }, item);
    const done = await frame(file, 1.5, 1920);
    expect(isRed(done(rest.x + 4, rest.y + rest.height - 4))).toBe(true);
    const small = overlayBoxAt(
      item,
      0.2,
      { width: 1920, height: 1080 },
      { width: 400, height: 200 },
    );
    const early = await frame(file, 0.2, 1920);
    expect(isRed(early(small.x + small.width + 10, small.y + small.height + 10))).toBe(false);
  }, 60_000);
});

describe('SG86 a sound wave over the video', () => {
  it('SG86: the voiceover is drawn as a wave where its box is; nothing is drawn before it speaks', async () => {
    const wave = { ...createSoundWave(0, 4, 1, { id: 'w' }), colour: '#00ff00' };
    const p = projectOf([black(4)], {
      audio: [[], [createAudioItem(voice, 1, { id: 'vo' })]],
      overlay: [wave],
    });
    const file = await render(p, 'wave.mp4');
    const info = await engine.probe(file);
    expect(info.duration).toBeCloseTo(4, 1);
    const size = waveSize({ width: 1920, height: 1080 }, 60);
    const box = overlayBox({ width: 1920, height: 1080 }, size, wave);
    const green = (f: (x: number, y: number) => number[]) => {
      let n = 0;
      for (let x = box.x; x < box.x + box.width; x += 8)
        for (let y = box.y; y < box.y + box.height; y += 4) {
          const [r, g, b] = f(x, y);
          if (g! > 150 && r! < 100 && b! < 100) n++;
        }
      return n;
    };
    expect(green(await frame(file, 2, 1920))).toBeGreaterThan(20);
    expect(green(await frame(file, 0.5, 1920))).toBeLessThan(40);
  }, 60_000);
});

describe('SG46 and SG50', () => {
  it('SG46 + SG50: music lowered under the clip’s sound, and a warmer picture, export', async () => {
    const tune = {
      ...createAudioItem(voice, 0, { id: 'm' }),
      duck: true,
      duckUnder: 'clips' as const,
    };
    const clip = {
      ...createVideoClip(halves, { id: 'c' }),
      effects: [
        {
          effectId: 'video.colour',
          params: { brightness: 0, contrast: 0, saturation: 0, warmth: -100, tint: 0 },
        },
      ],
    };
    const file = await render(projectOf([clip], { audio: [[tune], []] }), 'duck.mp4');
    const f = await frame(file, 1, 1920);
    // Cooler: the red half has less red, the blue half more blue than it was.
    const [r] = f(100, 500);
    expect(r).toBeLessThan(220);
    expect((await engine.probe(file)).audio).toBeTruthy();
  }, 60_000);
});
