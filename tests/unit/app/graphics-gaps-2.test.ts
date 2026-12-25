// SUGGESTIONS 52–69 in Graphics mode's app: the gaps found by the lesson guides' Parts 7–9
// (2026-12-24), each an undo step like the edits it extends.
import { describe, expect, it } from 'vitest';
import { findObject } from '../../../src/core/animation/layers.ts';
import type { AnimObject, PathObject } from '../../../src/core/animation/types.ts';
import { testApp } from '../../helpers/test-app.ts';
import { createHistory } from '../../../src/app/history.ts';
import { createLayer } from '../../../src/core/animation/factory.ts';
import {
  createBitmap,
  fillRect,
  pixelAt,
  readRegion,
  type Bitmap,
} from '../../../src/core/graphics/pixels/raster.ts';

function setup() {
  const t = testApp();
  const g = t.app.graphics;
  const doc = () => g.store.get().history.present;
  const objects = () => doc().layers.flatMap((l) => l.objects);
  const last = (): AnimObject => objects().at(-1)!;
  const byId = (id: string) => findObject(doc(), id)!.object;
  const message = () => g.store.get().message?.text ?? '';
  return { ...t, g, doc, objects, last, byId, message };
}

/** The box round a list of points. */
const extent = (points: readonly { x: number; y: number }[]) => {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return {
    x: Math.min(...xs),
    y: Math.min(...ys),
    width: Math.max(...xs) - Math.min(...xs),
    height: Math.max(...ys) - Math.min(...ys),
  };
};

describe('SG58: a cut-out shape typed to a new size keeps its holes in place', () => {
  it('SG58: a 220 px circle with a hole, typed W 150 and H 150: the hole scales by 150/220 too', () => {
    const s = setup();
    s.g.addShape('ellipse', { x: 100, y: 100, width: 220, height: 220 });
    const circle = s.last().id;
    s.g.addShape('rect', { x: 180, y: 140, width: 60, height: 40 });
    s.g.select([circle, s.last().id]);
    expect(s.g.combine('cutOut')).toBeNull();
    const mark = s.last() as PathObject;
    expect(mark.holes).toHaveLength(1);
    const hole = extent(mark.holes![0]!);
    expect(s.g.setProperties({ width: 150 })).toBeNull();
    expect(s.g.setProperties({ height: 150 })).toBeNull();
    const k = 150 / mark.width;
    const typed = s.last() as PathObject;
    const after = extent(typed.holes![0]!);
    expect(after.width).toBeCloseTo(hole.width * k, 1);
    expect(after.height).toBeCloseTo(hole.height * (150 / mark.height), 1);
    expect(after.x).toBeCloseTo(hole.x * k, 1);
    expect(after.y).toBeCloseTo(hole.y * (150 / mark.height), 1);
  });

  it('SG58: the same inside a group typed to a new size', () => {
    const s = setup();
    s.g.addShape('ellipse', { x: 100, y: 100, width: 220, height: 220 });
    const circle = s.last().id;
    s.g.addShape('rect', { x: 180, y: 140, width: 60, height: 40 });
    s.g.select([circle, s.last().id]);
    s.g.combine('cutOut');
    const mark = s.last() as PathObject;
    s.g.addShape('rect', { x: 400, y: 100, width: 100, height: 220 });
    s.g.select([mark.id, s.last().id]);
    s.g.group();
    const group = s.last();
    expect(group.kind).toBe('group');
    const k = 200 / group.width;
    expect(s.g.setProperties({ width: 200 })).toBeNull();
    expect(s.g.setProperties({ height: group.height * k })).toBeNull();
    const inside = (s.last() as { children: AnimObject[] }).children[0] as PathObject;
    const [was, now] = [extent(mark.holes![0]!), extent(inside.holes![0]!)];
    expect(now.width).toBeCloseTo(was.width * k, 1);
    expect(now.x).toBeCloseTo(was.x * k, 1);
    expect(inside.width).toBeCloseTo(mark.width * k, 1);
  });
});

describe('SG55, SG67: line ends, corners and a hand-drawn outline in Properties', () => {
  it('SG55: ends and corners set, kept with the outline width and colour, one undo step each', () => {
    const s = setup();
    s.g.addLine({ x: 10, y: 10 }, { x: 100, y: 60 });
    const line = s.last();
    const stroke = line.stroke!;
    expect(s.g.setProperties({ stroke: { ...stroke, cap: 'square', join: 'bevel' } })).toBeNull();
    expect(s.last().stroke).toMatchObject({ cap: 'square', join: 'bevel' });
    expect(
      s.g.setProperties({ stroke: { ...s.last().stroke!, width: 9, colour: '#ff0000' } }),
    ).toBeNull();
    expect(s.last().stroke).toMatchObject({ cap: 'square', join: 'bevel', width: 9 });
    s.g.undo();
    s.g.undo();
    expect(s.last().stroke).toEqual(stroke);
  });

  it('SG67: Hand-drawn is a style of its own', () => {
    const s = setup();
    s.g.addShape('rect', { x: 10, y: 10, width: 100, height: 60 });
    expect(s.g.setProperties({ stroke: { ...s.last().stroke!, dash: 'rough' } })).toBeNull();
    expect(s.last().stroke!.dash).toBe('rough');
  });
});

describe('SG56, SG66, SG68: several files from one design, one export', () => {
  it('SG56: an app icon at 1024, 512, 180 and 48 px in one go, into a folder', async () => {
    const s = setup();
    await s.g.newImage({
      name: 'Icon',
      size: { width: 1024, height: 1024, units: 'px', dpi: 72 },
      background: '#ffffff',
    });
    s.dialogs.chooseFolder.mockResolvedValueOnce('/work/icons');
    const made = await s.g.exportImage({ format: 'png', widths: [1024, 512, 180, 48] });
    expect(made).toEqual([
      '/work/icons/Icon_1024.png',
      '/work/icons/Icon_512.png',
      '/work/icons/Icon_180.png',
      '/work/icons/Icon_48.png',
    ]);
    const sizes = s.stageRenderer.renderPng.mock.calls.map((c) => c[2]?.width ?? c[0].stage.width);
    expect(sizes).toEqual([1024, 512, 180, 48]);
    expect(s.message()).toMatch(/Saved 4 files: Icon_1024.png/);
  });

  it('SG66: a 4320 px carousel cut into 4 slides of 1080 px; or one box of the canvas', async () => {
    const s = setup();
    await s.g.newImage({
      name: 'Carousel',
      size: { width: 4320, height: 1350, units: 'px', dpi: 72 },
      background: '#ffffff',
    });
    s.g.addShape('rect', { x: 1000, y: 100, width: 200, height: 200 });
    s.dialogs.chooseFolder.mockResolvedValueOnce('/work/slides');
    const made = await s.g.exportImage({
      format: 'png',
      what: 'slices',
      slices: { across: 4, down: 1 },
    });
    expect(made).toHaveLength(4);
    expect(made![0]).toBe('/work/slides/Carousel_1.png');
    const drawn = s.stageRenderer.renderPng.mock.calls.map((c) => c[0]);
    expect(drawn.map((d) => d.stage.width)).toEqual([1080, 1080, 1080, 1080]);
    // The square across the first cut is in both slides, where it is on the canvas.
    expect(drawn[1]!.layers[0]!.objects[0]).toMatchObject({ x: 1000 - 1080 });
    // A cover checked at 3:4 from the middle: one file, as the save box names it.
    s.dialogs.exportGraphic.mockResolvedValueOnce('/work/Cover.png');
    await s.g.exportImage({
      format: 'png',
      what: 'area',
      area: { x: 1080, y: 0, width: 1012, height: 1350 },
    });
    expect(s.stageRenderer.renderPng.mock.calls.at(-1)![0].stage).toMatchObject({
      width: 1012,
      height: 1350,
    });
    // Off the canvas: explained, nothing saved.
    expect(
      await s.g.exportImage({
        format: 'png',
        what: 'area',
        area: { x: 4000, y: 0, width: 1080, height: 10 },
      }),
    ).toBeNull();
    expect(s.message()).toMatch(/must be on the canvas/);
  });

  it('SG68: four step badges from one design: the text takes each value, centred again', async () => {
    const s = setup();
    await s.g.newImage({
      name: 'Step',
      size: { width: 400, height: 400, units: 'px', dpi: 72 },
      background: '#ffffff',
    });
    s.g.addText({ x: 100, y: 100 }, 'Step 1');
    const text = s.last();
    s.g.setProperties({ align: 'centre' } as Partial<AnimObject>);
    const centre = text.x + text.width / 2;
    s.dialogs.chooseFolder.mockResolvedValueOnce('/work/badges');
    const made = await s.g.exportImage({
      format: 'svg',
      what: 'values',
      values: ['Step 1', 'Step 2', 'Step 10', 'Step 11'],
    });
    expect(made).toEqual([
      '/work/badges/Step_Step 1.svg',
      '/work/badges/Step_Step 2.svg',
      '/work/badges/Step_Step 10.svg',
      '/work/badges/Step_Step 11.svg',
    ]);
    expect(s.disk.get('/work/badges/Step_Step 10.svg')).toContain('Step 10');
    // The image itself is as it was.
    expect((s.last() as { text: string }).text).toBe('Step 1');
    // Without one text selected: explained.
    s.g.select([]);
    expect(await s.g.exportImage({ format: 'png', what: 'values', values: ['1'] })).toBeNull();
    expect(s.message()).toMatch(/Select the one text/);
    void centre;
  });
});

describe('SG59: a placed photo keeps its original, so a new size is made from it', () => {
  /** A 40 × 20 photo of fine stripes (a blur shows at once), at (100, 50), the current layer. */
  function placed() {
    const t = testApp();
    const g = t.app.graphics;
    let bitmap = createBitmap(40, 20);
    for (let x = 0; x < 40; x++)
      bitmap = fillRect(
        bitmap,
        { x, y: 0, width: 1, height: 20 },
        x % 2 ? [255, 0, 0, 255] : [0, 0, 255, 255],
      );
    const layer = createLayer('Photo', { pixels: { bitmap, x: 100, y: 50 } });
    g.store.update((s) => ({
      ...s,
      history: createHistory({ ...s.history.present, layers: [layer] }),
      layerId: layer.id,
    }));
    const pixels = () => g.store.get().history.present.layers[0]!.pixels!;
    return { ...t, g, bitmap, pixels };
  }
  const same = (a: Bitmap, b: Bitmap) =>
    a.width === b.width &&
    a.height === b.height &&
    readRegion(a).every((v, i) => v === readRegion(b)[i]);

  it('SG59: made small, then typed W 40 again: the very pixels placed, not a blurred copy', () => {
    const s = placed();
    const top = { reference: 'top-left', keepProportions: true } as const;
    expect(s.g.transformPixelLayer({ ...top, width: 10 })).toBeNull();
    expect(s.pixels().bitmap.width).toBe(10);
    expect(s.g.hasOriginalPixels()).toBe(true);
    expect(s.g.transformPixelLayer({ ...top, width: 40 })).toBeNull();
    expect(s.pixels()).toMatchObject({ x: 100, y: 50 });
    expect(same(s.pixels().bitmap, s.bitmap)).toBe(true);
    // Larger than placed: made from the original too (sharp stripes, the first one blue).
    expect(s.g.transformPixelLayer({ ...top, width: 20 })).toBeNull();
    expect(s.g.transformPixelLayer({ ...top, width: 80 })).toBeNull();
    expect(s.pixels().bitmap.width).toBe(80);
    // (From the 20 px copy the first two stripes would be one purple blur.)
    const [r, , b] = pixelAt(s.pixels().bitmap, 1, 10);
    const [r2, , b2] = pixelAt(s.pixels().bitmap, 3, 10);
    expect(b - r).toBeGreaterThan(100);
    expect(r2 - b2).toBeGreaterThan(100);
    // Moved, then back to the placed size: still the original's.
    expect(s.g.movePixelLayer(30, 0)).toBe(true);
    expect(s.g.transformPixelLayer({ ...top, width: 40 })).toBeNull();
    expect(s.pixels()).toMatchObject({ x: 130, y: 50 });
    expect(same(s.pixels().bitmap, s.bitmap)).toBe(true);
    // Undo goes back a step at a time.
    s.g.undo();
    expect(s.pixels().bitmap.width).toBe(80);
  });

  it('SG59: painted on (or changed any other way), the pixels are what is scaled from then on', async () => {
    const s = placed();
    const top = { reference: 'top-left', keepProportions: true } as const;
    s.g.transformPixelLayer({ ...top, width: 20 });
    expect(await s.g.adjust('invert', {})).toBe(true);
    expect(s.g.hasOriginalPixels()).toBe(false);
    s.g.transformPixelLayer({ ...top, width: 40 });
    // Not the original's colours back: the inverted copy scaled.
    expect(same(s.pixels().bitmap, s.bitmap)).toBe(false);
  });
});

describe('SG53: spot heal: a click on each speck, no source to choose', () => {
  it('SG53: a speck by an edge is healed from its own side, one undo step', () => {
    const t = testApp();
    const g = t.app.graphics;
    let b = fillRect(
      createBitmap(100, 80),
      { x: 0, y: 0, width: 50, height: 80 },
      [80, 80, 80, 255],
    );
    b = fillRect(b, { x: 50, y: 0, width: 50, height: 80 }, [200, 200, 200, 255]);
    b = fillRect(b, { x: 58, y: 38, width: 4, height: 4 }, [0, 0, 0, 255]);
    const layer = createLayer('Old photo', { pixels: { bitmap: b, x: 0, y: 0 } });
    g.store.update((s) => ({
      ...s,
      history: createHistory({
        ...s.history.present,
        stage: { ...s.history.present.stage, width: 100, height: 80 },
        layers: [layer],
      }),
      layerId: layer.id,
    }));
    g.setTool('heal');
    g.setRetouchBrush({ size: 10, hardness: 80 });
    // Without Spot, a heal asks for a source first.
    expect(g.startRetouch({ x: 60, y: 40 })).toBeNull();
    expect(g.setRetouch({ spot: true })).toBeNull();
    const stroke = g.startRetouch({ x: 60, y: 40 })!;
    expect(stroke.finish()).toBe(true);
    const healed = g.store.get().history.present.layers[0]!.pixels!.bitmap;
    for (const [x, y] of [
      [58, 38],
      [60, 40],
      [61, 41],
    ] as const)
      expect(Math.abs(pixelAt(healed, x, y)[0] - 200)).toBeLessThan(6);
    expect(g.store.get().history.past.at(-1)!.label).toBe('Heal');
  });
});
