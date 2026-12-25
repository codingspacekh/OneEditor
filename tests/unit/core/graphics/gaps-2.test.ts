// SUGGESTIONS 52–69 in the core: the Graphics gaps found by the lesson guides' Parts 7–9
// (2026-12-24), as plain functions on the document.
import { describe, expect, it } from 'vitest';
import { combineObjects, combineShapes } from '../../../../src/core/animation/combine.ts';
import { drawStage, type StageCanvas } from '../../../../src/core/animation/draw.ts';
import {
  deserializeAnimation as parseAnimation,
  pixelFiles,
  serializeAnimation,
} from '../../../../src/core/animation/serialize.ts';
import { createLayer } from '../../../../src/core/animation/factory.ts';
import { readGraphicFile, writeGraphicFile } from '../../../../src/core/graphics/mveg.ts';
import {
  bitmapFromRGBA,
  createBitmap,
  fillRect,
  readRegion,
} from '../../../../src/core/graphics/pixels/raster.ts';
import {
  fingerprint,
  originalOf,
  transformPixels,
  transformPlan,
} from '../../../../src/core/graphics/pixels/transform.ts';
import { webCompression as NODE_COMPRESSION } from '../../../../src/core/image/deflate.ts';
import { spotOffset } from '../../../../src/core/graphics/pixels/heal.ts';
import { rasterSource } from '../../../../src/core/graphics/pixels/retouch.ts';
import { stageSvg } from '../../../../src/core/animation/svg-export.ts';
import {
  createAnimation,
  createEllipse,
  createLine,
  createRect,
} from '../../../../src/core/animation/factory.ts';
import {
  addObject,
  copiesAbove,
  duplicateObjects,
  groupObjects,
  pasteObjects,
  ungroup,
  uniqueName,
} from '../../../../src/core/animation/layers.ts';
import type { AnimationDoc, AnimObject } from '../../../../src/core/animation/types.ts';
import { EditError } from '../../../../src/core/model/errors.ts';
import { createGraphic } from '../../../../src/core/graphics/document.ts';
import { resizeCanvas } from '../../../../src/core/graphics/image-size.ts';
import { readSvg } from '../../../../src/core/graphics/svg-import.ts';
import {
  imageOfArea,
  parseValues,
  parseWidths,
  slicesOf,
  withWords,
} from '../../../../src/core/graphics/export.ts';
import { createText } from '../../../../src/core/animation/factory.ts';
import { textDrop } from '../../../../src/core/text/fonts.ts';
import type { TextObject } from '../../../../src/core/animation/types.ts';
import {
  cropMarks,
  fitPdfBoxes,
  pdfLayout,
  pdfPageHtml,
  pdfPageSize,
} from '../../../../src/core/graphics/pdf.ts';

const named = (o: AnimObject, name: string): AnimObject => ({ ...o, name });
const rect = (x: number, y: number, w: number, h: number, name = 'Rectangle') =>
  named(createRect({ x, y, width: w, height: h }), name);

function docWith(...objects: AnimObject[]): AnimationDoc {
  let doc = createAnimation({ name: 'Gaps' });
  for (const o of objects) doc = addObject(doc, doc.layers[0]!.id, o);
  return doc;
}
const names = (doc: AnimationDoc) => doc.layers[0]!.objects.map((o) => o.name);

describe('SG61, SG65: copies are numbered once, like Counter 2, Counter 3', () => {
  it('SG65: a copy of "Dot 20" is "Dot 21", not "Dot 20 2"', () => {
    const dots = Array.from({ length: 20 }, (_, i) =>
      rect(i * 20, 0, 10, 10, i === 0 ? 'Dot' : `Dot ${i + 1}`),
    );
    const doc = docWith(...dots);
    expect(uniqueName(doc, 'Dot 20')).toBe('Dot 21');
    expect(uniqueName(doc, 'Dot')).toBe('Dot 21');
    expect(uniqueName(doc, 'Star')).toBe('Star');
    // Step and repeat of the last dot: Dot 21, Dot 22…
    const last = doc.layers[0]!.objects.at(-1)!;
    const { doc: next } = copiesAbove(doc, last.id, 3, (c) => c);
    expect(names(next).slice(-3)).toEqual(['Dot 21', 'Dot 22', 'Dot 23']);
  });

  it('SG65: a duplicate of every dot gives each its own next number, never two numbers', () => {
    const doc = docWith(rect(0, 0, 10, 10, 'Dot'), rect(20, 0, 10, 10, 'Dot 2'));
    const { doc: next } = duplicateObjects(
      doc,
      doc.layers[0]!.objects.map((o) => o.id),
    );
    expect(names(next)).toEqual(['Dot', 'Dot 3', 'Dot 2', 'Dot 4']);
  });

  it('SG65: a big number (a year) is part of the name, not a count', () => {
    const doc = docWith(rect(0, 0, 10, 10, 'Logo 2024'));
    expect(uniqueName(doc, 'Logo 2024')).toBe('Logo 2024 2');
  });

  it('SG61: a pasted group, ungrouped, has parts named apart from the first group’s', () => {
    let doc = docWith(
      rect(0, 0, 10, 10, 'Mark'),
      rect(20, 0, 10, 10, 'Name'),
      rect(40, 0, 10, 10, 'Tagline'),
    );
    const grouped = groupObjects(
      doc,
      doc.layers[0]!.objects.map((o) => o.id),
    );
    doc = grouped.doc;
    const pasted = pasteObjects(doc, doc.layers[0]!.id, [grouped.group], [], 0);
    doc = ungroup(pasted.doc, pasted.ids[0]!);
    const all = doc.layers[0]!.objects;
    expect(all[0]!.kind).toBe('group');
    expect(all.slice(1).map((o) => o.name)).toEqual(['Mark 2', 'Name 2', 'Tagline 2']);
    // The first group ungrouped keeps its parts' own names (they are free again).
    const back = ungroup(doc, all[0]!.id);
    expect(names(back).slice(0, 3)).toEqual(['Mark', 'Name', 'Tagline']);
  });

  it('SG61: Cut out with three stripes leaves pieces named one each', () => {
    const doc = docWith(
      rect(0, 0, 100, 100, 'Sun bottom'),
      rect(-10, 20, 120, 10, 'Stripe'),
      rect(-10, 50, 120, 10, 'Stripe 2'),
      rect(-10, 80, 120, 10, 'Stripe 3'),
    );
    const { doc: next } = combineObjects(
      doc,
      doc.layers[0]!.objects.map((o) => o.id),
      'cutOut',
    );
    expect(names(next)).toEqual(['Sun bottom', 'Sun bottom 2', 'Sun bottom 3', 'Sun bottom 4']);
  });
});

describe('SG63: a Union that cannot make one shape says so', () => {
  it('SG63: shapes that do not overlap are explained, nothing changes', () => {
    const body = named(createEllipse({ x: 0, y: 0, width: 100, height: 60 }), 'Bubble body');
    const tail = rect(120, 70, 20, 20, 'Tail');
    expect(() => combineShapes([body, tail], 'union')).toThrow(EditError);
    expect(() => combineShapes([body, tail], 'union')).toThrow(/do not overlap/);
    // Overlapping, one shape as before.
    expect(combineShapes([body, rect(80, 20, 40, 20)], 'union')).toHaveLength(1);
  });
});

describe('SG60: Canvas size colours only the added area', () => {
  const post = () => {
    let doc = createGraphic({
      name: 'Post',
      size: { width: 1080, height: 1350, units: 'px', dpi: 72 },
      background: '#FFF8E7',
    });
    doc = addObject(doc, doc.layers[0]!.id, rect(100, 100, 300, 80, 'Headline'));
    return doc;
  };

  it('SG60 new area colour only in the added strip: the background stays cream', () => {
    const doc = resizeCanvas(post(), {
      width: 1080,
      height: 1500,
      anchor: 'top',
      background: '#1D3557',
    });
    expect(doc.stage).toMatchObject({ width: 1080, height: 1500, background: '#FFF8E7' });
    const area = doc.layers[0]!;
    expect(area.name).toBe('New area');
    expect(area.objects).toHaveLength(1);
    expect(area.objects[0]).toMatchObject({
      kind: 'rect',
      x: 0,
      y: 1350,
      width: 1080,
      height: 150,
      fill: { kind: 'solid', colour: '#1D3557' },
    });
    expect(area.objects[0]!.stroke).toBeUndefined();
    // The drawing is where it was, above the new area.
    expect(doc.layers[1]!.objects[0]).toMatchObject({ name: 'Headline', x: 100, y: 100 });
  });

  it('SG60: centred, the strips go all round; the same colour as the background adds nothing', () => {
    const doc = resizeCanvas(post(), {
      width: 1280,
      height: 1450,
      anchor: 'centre',
      background: '#1D3557',
    });
    const strips = doc.layers[0]!.objects.map(({ x, y, width, height }) => ({
      x,
      y,
      width,
      height,
    }));
    expect(strips).toEqual([
      { x: 0, y: 0, width: 1280, height: 50 },
      { x: 0, y: 1400, width: 1280, height: 50 },
      { x: 0, y: 50, width: 100, height: 1350 },
      { x: 1180, y: 50, width: 100, height: 1350 },
    ]);
    const same = resizeCanvas(post(), {
      width: 1280,
      height: 1450,
      anchor: 'centre',
      background: '#FFF8E7',
    });
    expect(same.layers).toHaveLength(1);
    // Smaller: a crop, no new area.
    const smaller = resizeCanvas(post(), {
      width: 500,
      height: 500,
      anchor: 'centre',
      background: '#1D3557',
    });
    expect(smaller.layers).toHaveLength(1);
    expect(smaller.stage.background).toBe('#FFF8E7');
  });

  it('SG60: a transparent new area round a cream picture keeps the picture cream', () => {
    const doc = resizeCanvas(post(), {
      width: 1080,
      height: 1500,
      anchor: 'top',
      background: 'none',
    });
    expect(doc.stage.background).toBe('none');
    expect(doc.layers[0]!.objects).toEqual([
      expect.objectContaining({
        name: 'Background',
        x: 0,
        y: 0,
        width: 1080,
        height: 1350,
        fill: { kind: 'solid', colour: '#FFF8E7' },
      }),
    ]);
  });
});

/** A canvas that records the line settings and the path drawn for each stroke. */
function lineRecorder() {
  const strokes: { cap: string; join: string; points: number; dash: number[] }[] = [];
  let points = 0;
  let dash: number[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(target, key: string) {
      if (key in target) return target[key];
      if (key === 'withLayer' || key === 'withFilters' || key === 'measureText') return undefined;
      return (...args: unknown[]) => {
        if (key === 'beginPath') points = 0;
        if (key === 'moveTo' || key === 'lineTo' || key === 'bezierCurveTo') points++;
        if (key === 'setLineDash') dash = args[0] as number[];
        if (key === 'stroke')
          strokes.push({
            cap: String(target.lineCap),
            join: String(target.lineJoin),
            points,
            dash,
          });
        if (key === 'createLinearGradient' || key === 'createRadialGradient')
          return { addColorStop: () => {} };
        return undefined;
      };
    },
    set(target, key: string, value: unknown) {
      target[key] = value;
      return true;
    },
  }) as unknown as StageCanvas;
  return { ctx, strokes };
}

describe('SG55: line ends and corners', () => {
  const tick = {
    ...createLine({ x: 10, y: 10 }, { x: 110, y: 60 }),
    stroke: { colour: '#000000', width: 12, dash: 'solid' as const },
  };

  it('SG55: as before when not chosen (round on a solid line, flat on a dashed one)', () => {
    const { ctx, strokes } = lineRecorder();
    drawStage(ctx, docWith(tick, { ...tick, stroke: { ...tick.stroke, dash: 'dashed' } }));
    expect(strokes.map((s) => [s.cap, s.join])).toEqual([
      ['round', 'round'],
      ['butt', 'round'],
    ]);
  });

  it('SG55: the ends and corners chosen are drawn and kept in the SVG (and so the PDF)', () => {
    const flat = {
      ...tick,
      stroke: { ...tick.stroke, cap: 'butt' as const, join: 'miter' as const },
    };
    const square = {
      ...tick,
      stroke: { ...tick.stroke, cap: 'square' as const, join: 'bevel' as const },
    };
    const { ctx, strokes } = lineRecorder();
    drawStage(ctx, docWith(flat, square));
    expect(strokes.map((s) => [s.cap, s.join])).toEqual([
      ['butt', 'miter'],
      ['square', 'bevel'],
    ]);
    const svg = stageSvg(docWith(flat, square));
    expect(svg).toContain('stroke-linecap="butt" stroke-linejoin="miter" stroke-miterlimit="10"');
    expect(svg).toContain('stroke-linecap="square" stroke-linejoin="bevel"');
  });

  it('SG55: a dotted line keeps round dots when Flat is chosen (flat dots would not show)', () => {
    const { ctx, strokes } = lineRecorder();
    drawStage(ctx, docWith({ ...tick, stroke: { ...tick.stroke, dash: 'dotted', cap: 'butt' } }));
    expect(strokes[0]!.cap).toBe('round');
  });

  it('SG55: an SVG’s round ends and bevelled corners are kept when it is imported', () => {
    const { objects } = readSvg(
      '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><path d="M10 10 L50 50 L90 10" fill="none" stroke="#000" stroke-width="6" stroke-linecap="square" stroke-linejoin="bevel"/></svg>',
    );
    expect(objects[0]!.stroke).toMatchObject({ cap: 'square', join: 'bevel' });
  });

  it('SG55: saved and opened again; an old file has none', () => {
    const doc = docWith({
      ...tick,
      stroke: { ...tick.stroke, cap: 'square', join: 'bevel' },
    });
    const back = parseAnimation(serializeAnimation(doc));
    expect(back.layers[0]!.objects[0]!.stroke).toMatchObject({ cap: 'square', join: 'bevel' });
    const odd = serializeAnimation(doc).replace('"square"', '"pointy"');
    expect(() => parseAnimation(odd)).toThrow();
  });
});

describe('SG67: a hand-drawn outline', () => {
  const box = {
    ...rect(20, 20, 200, 120, 'Sticker'),
    stroke: { colour: '#000000', width: 4, dash: 'rough' as const },
  };

  it('SG67: drawn as wobbly lines, twice, the same every time (no flicker, the same export)', () => {
    const one = lineRecorder();
    drawStage(one.ctx, docWith(box));
    // One stroke of two lines round the box (so a see-through one is even), many short lines
    // each, not its 4 sides.
    expect(one.strokes).toHaveLength(1);
    expect(one.strokes[0]!.points).toBeGreaterThan(80);
    expect(one.strokes[0]!.dash).toEqual([]);
    const two = lineRecorder();
    drawStage(two.ctx, docWith(box));
    expect(two.strokes).toEqual(one.strokes);
    const svg = stageSvg(docWith(box));
    expect(svg).toEqual(stageSvg(docWith(box)));
  });

  it('SG67: the wobble stays close to the outline and the fill is the shape’s own', () => {
    const svg = stageSvg(docWith({ ...box, fill: { kind: 'solid', colour: '#ff0000' } }));
    const numbers = [...svg.matchAll(/<path d="([^"]+)"[^>]*stroke="#000000"/g)].flatMap((m) =>
      [...m[1]!.matchAll(/-?\d+(?:\.\d+)?/g)].map((n) => Number(n[0])),
    );
    expect(numbers.length).toBeGreaterThan(80);
    const xs = numbers.filter((_, i) => i % 2 === 0);
    expect(Math.min(...xs)).toBeGreaterThan(20 - 6);
    expect(Math.max(...xs)).toBeLessThan(220 + 6);
    expect(svg).toContain('fill="#ff0000"');
  });
});

/** A one-page PDF laid out as Chromium's (Skia) are: objects, an xref table, a trailer. */
function chromiumPdf(media: string): Uint8Array {
  const objects = [
    '<</Title (p.html)\n/Creator (Chromium)>>',
    `<</Type /Page\n/Resources <<>>\n/MediaBox [${media}]\n/Contents 3 0 R\n/Parent 4 0 R>>`,
    '<</Length 8>> stream\n0 0 m\nS\nendstream',
    '<</Type /Pages\n/Count 1\n/Kids [2 0 R]>>',
    '<</Type /Catalog\n/Pages 4 0 R>>',
  ];
  let text = '%PDF-1.4\n';
  const at: number[] = [];
  objects.forEach((o, i) => {
    at.push(text.length);
    text += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = text.length;
  text += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const a of at) text += `${String(a).padStart(10, '0')} 00000 n \n`;
  text += `trailer\n<</Size ${objects.length + 1}\n/Root 5 0 R\n/Info 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(text);
}

const boxOf = (text: string, name: string) =>
  [...text.matchAll(new RegExp(`/${name} \\[([^\\]]+)\\]`, 'g'))]
    .at(-1)?.[1]!
    .split(' ')
    .map(Number);

describe('SG54: a PDF with bleed, a trim box and crop marks; its page exactly the size typed', () => {
  const card = () =>
    createGraphic({
      name: 'Flyer',
      size: { width: 216, height: 303, units: 'mm', dpi: 300 },
      background: '#ffffff',
    });

  it('SG54: 216 × 303 mm is printed on paper a little bigger, then cut to 216 × 303 mm exactly', () => {
    const page = pdfPageSize(card());
    const layout = pdfLayout(page);
    expect(layout.paper.width).toBeGreaterThan(page.width);
    // The page is put at the paper's bottom left (the 4 points over it at the top).
    expect(pdfPageHtml('<svg></svg>', layout)).toMatch(
      /body > svg \{[^}]*left: 0in; top: 0\.0556in;/,
    );
    // Chromium gave 612 × 858.96 points (215.9 mm wide) for 612.28 × 858.9.
    const printed = chromiumPdf('0 0 616 863');
    const out = new TextDecoder('latin1').decode(fitPdfBoxes(printed, layout));
    const media = boxOf(out, 'MediaBox')!;
    expect(((media[2]! - media[0]!) / 72) * 25.4).toBeCloseTo(216, 3);
    expect(((media[3]! - media[1]!) / 72) * 25.4).toBeCloseTo(303, 3);
    // The page was printed at the paper's bottom left: its box starts at 0 0.
    expect(media.slice(0, 2)).toEqual([0, 0]);
    expect(media[3]).toBeCloseTo((303 / 25.4) * 72, 3);
    expect(out).not.toContain('/TrimBox');
  });

  it('SG54: the update is a well-formed incremental update: the old file kept, a new xref and trailer', () => {
    // A 3 × 2 in page printed on paper 4 points bigger.
    const printed = chromiumPdf('0 0 220 148');
    const bytes = fitPdfBoxes(printed, pdfLayout({ width: 3, height: 2 }, 0.125));
    const text = new TextDecoder('latin1').decode(bytes);
    expect(text.startsWith(new TextDecoder('latin1').decode(printed))).toBe(true);
    const startxref = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(text)![1]);
    expect(text.slice(startxref, startxref + 4)).toBe('xref');
    const entry = /xref\n2 1\n(\d{10}) 00000 n /.exec(text.slice(startxref))!;
    expect(text.slice(Number(entry[1]), Number(entry[1]) + 9)).toBe('2 0 obj\n<');
    expect(text).toMatch(/\/Prev \d+>>\nstartxref/);
    expect(text).toMatch(/\/Root 5 0 R/);
    // Trim 1/8 in in from every edge of the 3 × 2 in page; bleed: the whole picture.
    expect(boxOf(text, 'TrimBox')).toEqual([9, 9, 216 - 9, 144 - 9]);
    expect(boxOf(text, 'BleedBox')).toEqual([0, 0, 216, 144]);
    // Something not laid out as expected is left alone.
    const odd = new TextEncoder().encode('%PDF-1.7\nnot a page');
    expect(fitPdfBoxes(odd, pdfLayout({ width: 3, height: 2 }))).toBe(odd);
  });

  it('SG54: crop marks lie in a 10 mm margin, along the trim, never in the bleed', () => {
    const layout = pdfLayout({ width: 4, height: 3 }, 3 / 25.4, true);
    const m = 10 / 25.4;
    expect(layout.page.width).toBeCloseTo(4 + 2 * m, 6);
    expect(layout.image).toMatchObject({ x: m, y: m });
    expect(layout.trim!.x).toBeCloseTo(m + 3 / 25.4, 6);
    const lines = cropMarks(layout);
    expect(lines).toHaveLength(8);
    for (const l of lines) {
      const inside = (x: number, y: number) =>
        x > m - 1e-9 && x < m + 4 + 1e-9 && y > m - 1e-9 && y < m + 3 + 1e-9;
      expect(inside(l.x1, l.y1) || inside(l.x2, l.y2)).toBe(false);
    }
    const html = pdfPageHtml('<svg xmlns="http://www.w3.org/2000/svg"></svg>', layout);
    expect(html.match(/<line /g)).toHaveLength(8);
    expect(html).toContain(`left: ${Math.round(m * 10000) / 10000}in`);
    // Without marks, no margin and no lines.
    expect(pdfPageHtml('<svg></svg>', pdfLayout({ width: 4, height: 3 }))).not.toContain('<line');
  });
});

describe('SG56, SG66, SG68: the lists and parts several files are made from', () => {
  it('SG56: widths typed as a list; nonsense explained', () => {
    expect(parseWidths('1024, 512, 180, 48')).toEqual([1024, 512, 180, 48]);
    expect(parseWidths('1024 512px 512')).toEqual([1024, 512]);
    expect(() => parseWidths('')).toThrow(/widths in pixels/);
    expect(() => parseWidths('100, big')).toThrow(EditError);
    expect(() => parseWidths('0')).toThrow(EditError);
  });

  it('SG68: values one a line, or with commas', () => {
    expect(parseValues('1, 2, 3, 4')).toEqual(['1', '2', '3', '4']);
    expect(parseValues('Step one\nStep two, again\n')).toEqual(['Step one', 'Step two, again']);
    expect(() => parseValues(' ,  ')).toThrow(EditError);
  });

  it('SG66: slices share out the pixels; a part must be on the canvas', () => {
    const doc = docWith(rect(0, 0, 10, 10));
    const wide = { ...doc, stage: { ...doc.stage, width: 1001, height: 300 } };
    const slices = slicesOf(wide, 4, 1);
    expect(slices.map((p) => p.doc.stage.width)).toEqual([250, 251, 250, 250]);
    expect(slices.map((p) => p.name)).toEqual(['1', '2', '3', '4']);
    expect(slicesOf(wide, 2, 2).map((p) => [p.doc.stage.width, p.doc.stage.height])).toEqual([
      [501, 150],
      [500, 150],
      [501, 150],
      [500, 150],
    ]);
    expect(() => slicesOf(wide, 1, 1)).toThrow(/2 or more/);
    expect(imageOfArea(wide, { x: 10, y: 20, width: 100, height: 50 }).stage).toMatchObject({
      width: 100,
      height: 50,
    });
    expect(() => imageOfArea(wide, { x: 950, y: 0, width: 100, height: 50 })).toThrow(
      /on the canvas/,
    );
  });

  it('SG68: new words keep a centred text centred, a right-aligned one at its right edge', () => {
    const per = (line: string) => line.length * 10;
    const make = (align: 'left' | 'centre' | 'right') =>
      ({ ...createText('Step 1', { x: 100, y: 50 }), align, width: 60, height: 58 }) as TextObject;
    for (const [align, x] of [
      ['centre', 95],
      ['right', 90],
      ['left', 100],
    ] as const) {
      const doc = docWith(make(align));
      const t = withWords(doc, doc.layers[0]!.objects[0]!.id, 'Step 10', per).layers[0]!
        .objects[0] as TextObject;
      expect([t.text, t.width, t.x]).toEqual(['Step 10', 70, x]);
    }
  });
});

describe('SG64: tall fonts draw inside their text box', () => {
  /** Where each text's letters are drawn from (fillText's y), in the stage's px. */
  function drawnTops(t: TextObject): number[] {
    const tops: number[] = [];
    let dy = 0;
    const target: Record<string, unknown> = {};
    const ctx = new Proxy(target, {
      get(_, key: string) {
        if (key in target) return target[key];
        if (key === 'withLayer' || key === 'withFilters') return undefined;
        return (...args: unknown[]) => {
          if (key === 'translate') dy += args[1] as number;
          if (key === 'setTransform' || key === 'resetTransform') dy = 0;
          if (key === 'fillText') tops.push(dy + (args[2] as number));
          if (key === 'measureText') return { width: String(args[0]).length * t.size * 0.5 };
          if (key === 'createLinearGradient' || key === 'createRadialGradient')
            return { addColorStop: () => {} };
          return undefined;
        };
      },
      set(_, key: string, value: unknown) {
        target[key] = value;
        return true;
      },
    }) as unknown as StageCanvas;
    drawStage(ctx, docWith(t));
    return tops;
  }
  const at = (font: string, extra: Partial<TextObject> = {}): TextObject => ({
    ...(createText('25', { x: 0, y: 0 }) as TextObject),
    font,
    size: 250,
    width: 300,
    height: 300,
    ...extra,
  });

  it('SG64: Anton at 250 px is drawn 0.141 em lower, so its letters start at the box top', () => {
    expect(textDrop(at('Anton'))).toBeCloseTo(35.25, 2);
    expect(textDrop(at('Inter'))).toBe(0);
    expect(textDrop(at('Righteous'))).toBe(0);
    expect(textDrop(at('Poppins'))).toBe(0);
    expect(textDrop(at('Poppins', { bold: true }))).toBeGreaterThan(0);
    // Pacifico's ink is taller than the line: centred in it.
    expect(textDrop(at('Pacifico')) / 250).toBeCloseTo(0.1, 2);
    const [inter] = drawnTops(at('Inter'));
    const [anton] = drawnTops(at('Anton'));
    expect(anton! - inter!).toBeCloseTo(35.25, 1);
    // Curved, and letter-spaced text too.
    const [curved] = drawnTops(at('Anton', { curve: 30 }));
    const [curvedInter] = drawnTops(at('Inter', { curve: 30 }));
    expect(curved! - curvedInter!).toBeCloseTo(35.25, 1);
    const [spaced] = drawnTops(at('Anton', { letterSpacing: 100 }));
    const [spacedInter] = drawnTops(at('Inter', { letterSpacing: 100 }));
    expect(spaced! - spacedInter!).toBeCloseTo(35.25, 1);
  });
});

describe('SG59: a layer’s original pixels in the file', () => {
  const stripes = () => {
    let b = createBitmap(8, 4);
    for (let x = 0; x < 8; x += 2)
      b = fillRect(b, { x, y: 0, width: 1, height: 4 }, [255, 0, 0, 255]);
    return b;
  };
  function scaledLayer(): AnimationDoc {
    const doc = createGraphic({
      name: 'Ad',
      size: { width: 40, height: 40, units: 'px', dpi: 72 },
      background: '#ffffff',
    });
    const p = { bitmap: stripes(), x: 2, y: 3 };
    const plan = transformPlan(p, { a: 0.5, b: 0, c: 0, d: 0.5, e: 1, f: 1.5 });
    const done = plan.keep(transformPixels(plan.from, plan.matrix, 'bicubic'));
    return { ...doc, layers: [createLayer('Photo', { pixels: done }), ...doc.layers] };
  }

  it('SG59: saved and opened again with it; without its PNG (saved by an older version) it opens without', async () => {
    const doc = scaledLayer();
    expect(doc.layers[0]!.pixels!.original).toBeDefined();
    const bytes = await writeGraphicFile(doc, NODE_COMPRESSION);
    const back = await readGraphicFile(bytes, NODE_COMPRESSION);
    const kept = back.layers[0]!.pixels!.original!;
    expect(kept.matrix).toEqual(doc.layers[0]!.pixels!.original!.matrix);
    expect(readRegion(kept.bitmap)).toEqual(readRegion(stripes()));
    expect(originalOf(back.layers[0]!.pixels!)).toBeDefined();
    // The reference without the PNG.
    const text = serializeAnimation(doc);
    const files = new Map(pixelFiles(doc).map((f) => [f.file, f.raster]));
    files.delete('pixels/0-original.png');
    const opened = parseAnimation(text, (f) => files.get(f));
    expect(opened.layers[0]!.pixels!.original).toBeUndefined();
    expect(() => parseAnimation(text.replace('"made"', '"make"'), (f) => files.get(f))).toThrow(
      /damaged/,
    );
  });
});

describe('SG59: a bitmap’s fingerprint', () => {
  it('SG59: the same pixels, however their tiles are kept, have the same fingerprint', () => {
    let b = createBitmap(300, 20);
    b = fillRect(b, { x: 0, y: 0, width: 10, height: 10 }, [1, 2, 3, 255]);
    expect(b.tiles[1]).toBeNull();
    const read = bitmapFromRGBA(300, 20, readRegion(b));
    expect(fingerprint(read)).toBe(fingerprint(b));
    expect(fingerprint(fillRect(b, { x: 290, y: 0, width: 1, height: 1 }, [9, 9, 9, 9]))).not.toBe(
      fingerprint(b),
    );
  });
});

describe('SG53: spot heal finds its own source', () => {
  it('SG53: round a speck by an edge, the source is on the speck’s side and clear of another speck', () => {
    // Left half grey 80, right half 200; specks (black, 4 × 4) at (58, 38) and (58, 56).
    let b = fillRect(
      createBitmap(100, 80),
      { x: 0, y: 0, width: 50, height: 80 },
      [80, 80, 80, 255],
    );
    b = fillRect(b, { x: 50, y: 0, width: 50, height: 80 }, [200, 200, 200, 255]);
    b = fillRect(b, { x: 58, y: 38, width: 4, height: 4 }, [0, 0, 0, 255]);
    b = fillRect(b, { x: 58, y: 56, width: 4, height: 4 }, [0, 0, 0, 255]);
    const area = { x: 55, y: 35, width: 10, height: 10 };
    const at = spotOffset(rasterSource(b), area, { x: 0, y: 0, width: 100, height: 80 })!;
    const src = { x: area.x + at.dx, y: area.y + at.dy, width: 10, height: 10 };
    // Not across the edge, not over the other speck.
    expect(src.x).toBeGreaterThanOrEqual(50);
    const overlaps = src.x < 62 && src.x + 10 > 58 && src.y < 60 && src.y + 10 > 56;
    expect(overlaps).toBe(false);
    // No room: none.
    expect(spotOffset(rasterSource(b), area, { x: 50, y: 30, width: 20, height: 20 })).toBeNull();
  });
});
