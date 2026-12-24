// Fades, filters, pan & zoom and transitions through real FFmpeg (V7, V8, V9, V15).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FIXTURES, generateFixtures, selectFixtures } from '../../../scripts/lib/fixtures.ts';
import {
  assetFromProbe,
  createImageClip,
  createProject,
  createTitleSlide,
  createVideoClip,
} from '../../../src/core/model/factory.ts';
import { setItemDuration, trimVideo } from '../../../src/core/model/timeline.ts';
import type { MainItem, MediaAsset, Project, TitleSlide } from '../../../src/core/model/types.ts';
import { compileProject } from '../../../src/core/render/compile.ts';
import { createNodeMediaEngine } from '../../../src/main/media/engine.ts';
import { bundledFfmpeg, run } from '../helpers/ffmpeg.ts';
import { brightness, grayFrame, measure, tinyFrame } from '../helpers/measure.ts';

const FRAME = 1 / 30;
const engine = createNodeMediaEngine(bundledFfmpeg());
let dir: string;
let hd: MediaAsset; // test pattern with sound, 10 s
let halves: MediaAsset; // left half black, right half white

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'mve-render-look-'));
  await generateFixtures(
    bundledFfmpeg().ffmpeg,
    dir,
    selectFixtures(FIXTURES, 'test').filter((f) => f.name === 'clip_1080p30_10s.mp4'),
  );
  hd = assetFromProbe(
    'clip_1080p30_10s.mp4',
    await engine.probe(join(dir, 'clip_1080p30_10s.mp4')),
    {
      id: 'hd',
    },
  );
  await run(bundledFfmpeg().ffmpeg, [
    ...[
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=c=white:s=960x1080,pad=1920:1080:960:0:color=black',
    ],
    ...['-frames:v', '1', '-y', join(dir, 'halves.png')],
  ]);
  halves = assetFromProbe('halves.png', await engine.probe(join(dir, 'halves.png')), {
    id: 'halves',
  });
});
afterAll(() => rm(dir, { recursive: true, force: true }));

async function render(main: MainItem[], name: string) {
  const p = createProject({ name });
  const project: Project = { ...p, media: [hd, halves], timeline: { ...p.timeline, main } };
  const file = join(dir, name);
  await engine.renderVideo(project, file, { projectDir: dir }).done;
  return file;
}
const clip = (id: string, from: number, to: number) =>
  trimVideo(createVideoClip(hd, { id }), { in: from, out: to }, hd);
const still = (id: string, seconds: number) =>
  setItemDuration(createImageClip(halves, { id }), seconds);

describe('looks in the exported video', () => {
  it('V7 fades in from black and out to black, with the sound', async () => {
    const file = await render(
      [{ ...clip('v', 0, 4), fade: { in: 1, out: 1, colour: 'black' } }],
      'fade.mp4',
    );
    expect(await brightness(file, 0.02)).toBeLessThan(25);
    expect(await brightness(file, 2)).toBeGreaterThan(40);
    expect(await brightness(file, 3.95)).toBeLessThan(25);
    expect(Math.abs((await measure(file)).videoDuration - 4)).toBeLessThanOrEqual(FRAME + 0.001);
  });

  it('V7 fades to white', async () => {
    const file = await render(
      [{ ...clip('v', 0, 2), fade: { in: 0, out: 1, colour: 'white' } }],
      'white.mp4',
    );
    expect(await brightness(file, 1.95)).toBeGreaterThan(230);
  });

  it('V15 black & white leaves no colour', async () => {
    const file = await render(
      [{ ...clip('v', 0, 2), effects: [{ effectId: 'video.blackwhite', params: {} }] }],
      'bw.mp4',
    );
    const frame = await tinyFrame(file, 1);
    for (let x = 0; x < 16; x++) {
      const [r, g, b] = frame.at(x, 4);
      expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(12);
    }
  });

  it('V8 zooming into the white half fills the frame with white by the end', async () => {
    const file = await render(
      [
        {
          ...still('s', 3),
          panZoom: { from: { zoom: 1, x: 0.5, y: 0.5 }, to: { zoom: 2, x: 0.75, y: 0.5 } },
        },
      ],
      'zoom.mp4',
    );
    const start = await tinyFrame(file, 0.02);
    expect(start.columnBrightness(2)).toBeLessThan(30); // the black half shows at first
    const end = await tinyFrame(file, 2.95);
    expect(end.columnBrightness(2)).toBeGreaterThan(220);
    expect(end.columnBrightness(13)).toBeGreaterThan(220);
    expect(Math.abs((await measure(file)).videoDuration - 3)).toBeLessThanOrEqual(FRAME + 0.001);
  });

  it('V9 a 1 s dissolve blends the two clips and shortens the video by 1 s, sound too', async () => {
    const file = await render(
      [
        { ...title('#000000', 'black'), duration: 2 },
        {
          ...title('#ffffff', 'white'),
          duration: 2,
          transitionIn: { effectId: 'transition.dissolve', duration: 1 },
        },
        { ...clip('v', 0, 2), transitionIn: { effectId: 'transition.fadeblack', duration: 0.5 } },
      ],
      'dissolve.mp4',
    );
    const m = await measure(file);
    expect(Math.abs(m.videoDuration - 4.5)).toBeLessThanOrEqual(FRAME + 0.001);
    expect(Math.abs(m.audioDuration! - 4.5)).toBeLessThan(0.05);
    expect(await brightness(file, 0.5)).toBeLessThan(25);
    const halfway = await brightness(file, 1.5);
    expect(halfway).toBeGreaterThan(90);
    expect(halfway).toBeLessThan(170);
    expect(await brightness(file, 2.5)).toBeGreaterThan(230);
  });

  it('V9 a plain cut followed by a transition exports (regression: concat timebase)', async () => {
    const file = await render(
      [
        clip('a', 0, 2),
        clip('b', 2, 4),
        { ...clip('c', 4, 6), transitionIn: { effectId: 'transition.dissolve', duration: 1 } },
      ],
      'cut-then-dissolve.mp4',
    );
    expect(Math.abs((await measure(file)).videoDuration - 5)).toBeLessThanOrEqual(FRAME + 0.001);
  });

  it('V10 a snapshot at 16.66 s (text hidden) is the clip frame itself', async () => {
    const p = createProject({ name: 'snap' });
    const project: Project = {
      ...p,
      media: [hd, halves],
      timeline: {
        ...p.timeline,
        main: [{ ...title('#000000', 't'), duration: 10 }, clip('v', 0, 10)],
      },
    };
    const snap = join(dir, 'snap.png');
    await engine.renderFrame(project, 16.66, snap, { projectDir: dir });
    const direct = join(dir, 'direct.png');
    await engine.extractFrame(join(dir, 'clip_1080p30_10s.mp4'), 6.66, direct);
    const [a, b] = [await tinyFrame(snap, 0), await tinyFrame(direct, 0)];
    for (let y = 0; y < 9; y++)
      for (let x = 0; x < 16; x++)
        a.at(x, y).forEach((v, i) => expect(Math.abs(v - b.at(x, y)[i]!)).toBeLessThan(10));
  });

  it('V10 a snapshot late in a video does not write a picture for all the time before it', async () => {
    const p = createProject({ name: 'late' });
    const main = [{ ...title('#000000', 't'), duration: 60 }, clip('v', 0, 10)];
    const project: Project = { ...p, media: [hd, halves], timeline: { ...p.timeline, main } };
    const { args } = compileProject(project, {
      frameAt: 66,
      mediaPath: (asset) => join(dir, asset.path),
    });
    const { stderr } = await run(bundledFfmpeg().ffmpeg, ['-y', ...args, join(dir, 'late.png')], {
      maxBuffer: 1 << 26,
    });
    // Only the short stretch round the moment is written, not 66 s of the same picture.
    const written = [...stderr.matchAll(/frame=\s*(\d+)/g)].at(-1);
    expect(Number(written![1])).toBeLessThan(20);
  });

  it('V10 a snapshot with the playhead inside the very last frame (M17 exam trial)', async () => {
    const p = createProject({ name: 'last' });
    const main = [still('s', 1), clip('v', 3, 5)];
    const project: Project = { ...p, media: [hd, halves], timeline: { ...p.timeline, main } };
    const snap = join(dir, 'last.png');
    expect(await engine.renderFrame(project, 2.99, snap, { projectDir: dir })).toBe(snap);
    expect((await engine.probe(snap)).video).toBeTruthy();
  });

  it('V10 a clip whose pictures end a little before its planned end still gives its last frame and its full length (9626/02 M/J/18 186MCP.wmv)', async () => {
    // The file says 10.07 s, as 186MCP.wmv says 12.074 s; its pictures end at 10.00 s.
    const long = { ...hd, id: 'long', duration: 10.07 };
    const p = createProject({ name: 'short pictures' });
    const item = trimVideo(createVideoClip(long, { id: 'v' }), { in: 0, out: 10.07 }, long);
    const project: Project = {
      ...p,
      media: [long, halves],
      timeline: { ...p.timeline, main: [still('s', 1), item] },
    };
    const snap = join(dir, 'short-pictures.png');
    expect(await engine.renderFrame(project, 11.06, snap, { projectDir: dir })).toBe(snap);
    expect((await engine.probe(snap)).video).toBeTruthy();
    // The export is as long as the timeline: the last picture is held for the missing moment.
    const file = join(dir, 'short-pictures.mp4');
    await engine.renderVideo(project, file, { projectDir: dir }).done;
    expect(Math.abs((await measure(file)).videoDuration - 11.07)).toBeLessThanOrEqual(
      FRAME + 0.001,
    );
  });

  it('V19 a picture turned a quarter is fitted on its side; flipped, its halves swap', async () => {
    // The black half (left) goes to the top when turned clockwise; the 1080 × 1920 picture is
    // fitted in the 1920 × 1080 frame with bars at the sides: 608 × 1080 in the middle.
    const file = await render(
      [
        { ...still('cw', 1), turn: 90 },
        { ...still('acw', 1), turn: 270 },
        { ...still('flip', 1), flipH: true },
      ],
      'turn.mp4',
    );
    const near = (a: number, b: number) => Math.abs(a - b) <= 4;
    const cw = (await grayFrame(file, 0.5)).brightBox()!;
    expect([cw.x0, cw.y0, cw.x1, cw.y1].map((v, i) => near(v, [656, 540, 1263, 1079][i]!))).toEqual(
      [true, true, true, true],
    );
    const acw = (await grayFrame(file, 1.5)).brightBox()!;
    expect(
      [acw.x0, acw.y0, acw.x1, acw.y1].map((v, i) => near(v, [656, 0, 1263, 539][i]!)),
    ).toEqual([true, true, true, true]);
    const flipped = (await grayFrame(file, 2.5)).brightBox()!;
    expect([flipped.x0, flipped.x1].map((v, i) => near(v, [0, 959][i]!))).toEqual([true, true]);
  });

  it('V19 a video clip turned a quarter has bars at the sides, as filmed on a phone', async () => {
    const file = await render([{ ...clip('v', 0, 1), turn: 270 }], 'turn-video.mp4');
    const frame = await tinyFrame(file, 0.5);
    expect(frame.columnBrightness(0)).toBeLessThan(8);
    expect(frame.columnBrightness(15)).toBeLessThan(8);
    expect(frame.columnBrightness(8)).toBeGreaterThan(30);
    expect(await measure(file)).toMatchObject({ width: 1920, height: 1080 });
  });
});

function title(colour: string, id: string): TitleSlide {
  return { ...createTitleSlide('', { id }), background: { kind: 'colour', colour } };
}
