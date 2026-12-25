// AN22: the frame at the playhead as an SVG picture (O/N/25 Apple: "Save the image as an .svg
// file"). The stage is drawn by the same drawStage as the preview and every export, through a
// canvas that writes SVG elements instead of pixels, so the picture matches the stage: each shape
// a path (its fill and outline on one element), gradients, text as text, pictures inside as data,
// masks as clip paths. Pure: no DOM. G2, GB1 (M21): a layer's blend mode as mix-blend-mode, a
// clipping mask as an SVG mask of its base, a pixel layer as an <image> of its PNG.
import { drawStage, type CanvasGradientLike, type LayerHow, type StageCanvas } from './draw.ts';
import type { Bitmap } from '../graphics/pixels/raster.ts';
import type { AnimationDoc, Id, ObjectFilter } from './types.ts';
import { bevelShadows, shadowDeviation, type PatternTile } from './appearance.ts';
import { fontFaceRule, genericFamily, subsetFaceRule, type FontFile } from '../text/fonts.ts';

type Matrix = [number, number, number, number, number, number];

const TAU = 2 * Math.PI;

/** Up to 3 decimals, no "-0", no trailing zeros. */
function n(v: number): string {
  const r = Math.round(v * 1000) / 1000;
  return String(Object.is(r, -0) ? 0 : r);
}

/** A canvas font without its size: '700 48px "Inter"' → '700 "Inter"' (AN22 text tops). */
export const fontKey = (font: string): string => font.replace(/ [\d.]+px /, ' ');

const escape = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** a × b: b's step first, then a's (as an SVG transform list "a b"). */
function times(a: Matrix, b: Matrix): Matrix {
  return [
    a[0] * b[0] + a[2] * b[1],
    a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3],
    a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4],
    a[1] * b[4] + a[3] * b[5] + a[5],
  ];
}

/** The step back of a matrix; null when there is none (squashed flat). */
function inverse([a, b, c, d, e, f]: Matrix): Matrix | null {
  const det = a * d - b * c;
  if (Math.abs(det) < 1e-12) return null;
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
}

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];
const sameMatrix = (a: Matrix, b: Matrix) => a.every((v, i) => Math.abs(v - b[i]!) < 1e-9);

class Gradient implements CanvasGradientLike {
  readonly stops: string[] = [];
  readonly id: string;
  private readonly tag: string;
  private readonly attrs: string;
  /** From the gradient's own coordinates to the stage (AN25: a skewed box); null: the same. */
  private readonly base: Matrix | null;
  /** AN6: the transform of the text it fills, whose own space it is read in. */
  private element: Matrix | null = null;
  constructor(id: string, tag: string, attrs: string, base: Matrix | null) {
    this.id = id;
    this.tag = tag;
    this.attrs = attrs;
    this.base = base;
  }
  addColorStop(offset: number, colour: string): void {
    // G8 (M23): a colour with its own opacity as stop-opacity (not every reader takes #rrggbbaa).
    const alpha = /^#[0-9a-f]{8}$/i.test(colour) ? parseInt(colour.slice(7), 16) / 255 : 1;
    const own = alpha < 1 ? ` stop-opacity="${n(alpha)}"` : '';
    this.stops.push(
      `<stop offset="${n(offset)}" stop-color="${escape(alpha < 1 ? colour.slice(0, 7) : colour)}"${own}/>`,
    );
  }
  /**
   * AN6: the gradient for an element placed by the transform `m` (text): an SVG reads its
   * gradient in the element's own space, so it takes the way back from the stage first. Used
   * by an element with another transform, it is copied under `id`.
   */
  forElement(m: Matrix, id: () => string): Gradient {
    if (this.element === null) {
      this.element = m;
      return this;
    }
    if (sameMatrix(this.element, m)) return this;
    const copy = new Gradient(id(), this.tag, this.attrs, this.base);
    copy.stops.push(...this.stops);
    copy.element = m;
    return copy;
  }
  toString(): string {
    const back = this.element ? inverse(this.element) : null;
    const m = back ? times(back, this.base ?? IDENTITY) : this.base;
    const transform = m ? ` gradientTransform="matrix(${m.map(n).join(' ')})"` : '';
    return `<${this.tag} id="${this.id}" gradientUnits="userSpaceOnUse"${transform}${this.attrs}>${this.stops.join('')}</${this.tag}>`;
  }
}

/**
 * G12 (M19): a pattern fill as an SVG <pattern>: its tile's elements, repeated in stage space
 * (the tile's matrix after the transform where it was made), or, for text, in the text's own.
 */
class Pattern {
  readonly id: string;
  private readonly size: { width: number; height: number };
  private readonly content: string;
  private readonly base: Matrix;
  private element: Matrix | null = null;
  constructor(id: string, size: { width: number; height: number }, content: string, base: Matrix) {
    this.id = id;
    this.size = size;
    this.content = content;
    this.base = base;
  }
  /** As a gradient's: read in the text's space, copied under `id` for another transform. */
  forElement(m: Matrix, id: () => string): Pattern {
    if (this.element === null) {
      this.element = m;
      return this;
    }
    if (sameMatrix(this.element, m)) return this;
    const copy = new Pattern(id(), this.size, this.content, this.base);
    copy.element = m;
    return copy;
  }
  toString(): string {
    const back = this.element ? inverse(this.element) : null;
    const m = back ? times(back, this.base) : this.base;
    return (
      `<pattern id="${this.id}" patternUnits="userSpaceOnUse" width="${n(this.size.width)}" height="${n(this.size.height)}"` +
      ` patternTransform="matrix(${m.map(n).join(' ')})">${this.content}</pattern>`
    );
  }
}

/**
 * G14 (M19): the effects as SVG filter primitives, each on the result of the one before (as the
 * stage draws them). Shadows and glows go under what they are cast from; inner shadows and the
 * bevel's light and shade over it, inside its edge only. In sRGB, as a canvas mixes colours.
 */
function filterSvg(id: string, filters: readonly ObjectFilter[], width: number, height: number) {
  const parts: string[] = [];
  let input = 'SourceGraphic';
  const flood = (colour: string, opacity: number, result: string) =>
    `<feFlood flood-color="${escape(colour)}" flood-opacity="${n(opacity / 100)}" result="${result}"/>`;
  const shadow = (
    r: string,
    f: { colour: string; dx: number; dy: number; blur: number; opacity: number },
  ) => {
    parts.push(
      `<feGaussianBlur in="${input}" stdDeviation="${n(shadowDeviation(f.blur))}" result="${r}b"/>`,
      `<feOffset in="${r}b" dx="${n(f.dx)}" dy="${n(f.dy)}" result="${r}o"/>`,
      flood(f.colour, f.opacity, `${r}c`),
      `<feComposite in="${r}c" in2="${r}o" operator="in" result="${r}s"/>`,
      `<feMerge result="${r}"><feMergeNode in="${r}s"/><feMergeNode in="${input}"/></feMerge>`,
    );
    input = r;
  };
  const inner = (
    r: string,
    f: { colour: string; dx: number; dy: number; blur: number; opacity: number },
  ) => {
    parts.push(
      flood(f.colour, f.opacity, `${r}c`),
      `<feComposite in="${r}c" in2="${input}" operator="out" result="${r}i"/>`,
      `<feGaussianBlur in="${r}i" stdDeviation="${n(shadowDeviation(f.blur))}" result="${r}b"/>`,
      `<feOffset in="${r}b" dx="${n(f.dx)}" dy="${n(f.dy)}" result="${r}o"/>`,
      `<feComposite in="${r}o" in2="${input}" operator="in" result="${r}s"/>`,
      `<feMerge result="${r}"><feMergeNode in="${input}"/><feMergeNode in="${r}s"/></feMerge>`,
    );
    input = r;
  };
  filters.forEach((f, i) => {
    const r = `r${i + 1}`;
    switch (f.kind) {
      case 'blur':
        parts.push(`<feGaussianBlur in="${input}" stdDeviation="${n(f.radius)}" result="${r}"/>`);
        input = r;
        break;
      case 'dropShadow':
        shadow(r, f);
        break;
      case 'glow':
        shadow(r, { ...f, dx: 0, dy: 0 });
        break;
      case 'innerShadow':
        inner(r, f);
        break;
      case 'bevel': {
        const [light, shade] = bevelShadows(f);
        inner(`${r}l`, light);
        inner(r, shade);
        break;
      }
      case 'stroke': {
        // G10 (M23): outside: the shape grown by the width, under it; inside: the ring between
        // its edge and the shape shrunk, over it; centred: half each way, over it.
        const out = f.position === 'outside' ? f.width : f.position === 'centred' ? f.width / 2 : 0;
        const inn = f.position === 'inside' ? f.width : f.position === 'centred' ? f.width / 2 : 0;
        parts.push(flood(f.colour, f.opacity, `${r}c`));
        if (out > 0)
          parts.push(
            `<feMorphology in="${input}" operator="dilate" radius="${n(out)}" result="${r}d"/>`,
          );
        if (inn > 0)
          parts.push(
            `<feMorphology in="${input}" operator="erode" radius="${n(inn)}" result="${r}e"/>`,
          );
        if (inn === 0) {
          parts.push(
            `<feComposite in="${r}c" in2="${r}d" operator="in" result="${r}s"/>`,
            `<feMerge result="${r}"><feMergeNode in="${r}s"/><feMergeNode in="${input}"/></feMerge>`,
          );
        } else {
          parts.push(
            `<feComposite in="${r}c" in2="${out > 0 ? `${r}d` : input}" operator="in" result="${r}f"/>`,
            `<feComposite in="${r}f" in2="${r}e" operator="out" result="${r}s"/>`,
            `<feMerge result="${r}"><feMergeNode in="${input}"/><feMergeNode in="${r}s"/></feMerge>`,
          );
        }
        input = r;
        break;
      }
    }
  });
  return (
    `<filter id="${id}" filterUnits="userSpaceOnUse" x="0" y="0" width="${n(width)}" height="${n(height)}"` +
    ` color-interpolation-filters="sRGB">${parts.join('')}</filter>`
  );
}

/** The drawing's picture: what options.image gives drawStage for a picture with data. */
interface Href {
  href: string;
}

/** A StageCanvas that records what is drawn as SVG. */
class SvgCanvas implements StageCanvas {
  globalAlpha = 1;
  fillStyle: string | object = '#000000';
  strokeStyle: string | object = '#000000';
  lineWidth = 1;
  lineCap = 'butt';
  lineJoin = 'miter';
  font = '10px sans-serif';
  textAlign = 'start';
  textBaseline = 'alphabetic';
  /** G2 (M21): a pixel layer's blend mode (drawStage sets it for drawBitmap). */
  globalCompositeOperation = 'source-over';

  private readonly textTops: Readonly<Record<string, number>>;
  /** G2, GB1 (M21): each pixel layer's PNG (its mask applied) as a data URL, by layer id. */
  private readonly bitmaps: Readonly<Record<string, string>>;
  /** G4: the small font made for each canvas font used (its letters only), by font string. */
  private readonly subsets: Readonly<Record<string, string>>;
  /** AN26: how wide words are in a font, as the stage measures them (curved text). */
  measureText?: (text: string) => { width: number };
  constructor(
    textTops: Readonly<Record<string, number>> = {},
    measure?: (font: string, text: string) => number,
    bitmaps: Readonly<Record<string, string>> = {},
    subsets: Readonly<Record<string, string>> = {},
  ) {
    this.textTops = textTops;
    this.bitmaps = bitmaps;
    this.subsets = subsets;
    if (measure) this.measureText = (text) => ({ width: measure(this.font, text) });
  }

  private m: Matrix = [1, 0, 0, 1, 0, 0];
  private dash: number[] = [];
  private path: string[] = [];
  private at: { x: number; y: number } | null = null;
  private stack: { state: Partial<SvgCanvas>; m: Matrix; dash: number[]; groups: number }[] = [];
  private groups = 0;
  private readonly gradients: Gradient[] = [];
  private readonly clips: string[] = [];
  /** G12, G14 (M19): the pattern fills, and the effects (written once the stage's size is known). */
  private readonly patterns: Pattern[] = [];
  private readonly filters: ((width: number, height: number) => string)[] = [];
  private readonly body: string[] = [];
  /**
   * G2 (M21): the layers withLayer has open, each with where its content starts in `body` and, once
   * a layer is clipped to it, the mask made of that content.
   */
  private readonly open: { start: number; mask?: string }[] = [];
  private readonly all: { start: number; mask?: string } = { start: 0 };
  private readonly masks: ((width: number, height: number) => string)[] = [];
  /** A filled path waiting for its outline, so both go on one element. */
  private pending: { d: string; attrs: string; fill?: string; alpha?: number } | null = null;

  // ---- state ----

  save(): void {
    this.flush();
    const { globalAlpha, fillStyle, strokeStyle, lineWidth, lineCap, lineJoin } = this;
    const { font, textAlign, textBaseline, globalCompositeOperation } = this;
    this.stack.push({
      state: {
        globalCompositeOperation,
        globalAlpha,
        fillStyle,
        strokeStyle,
        lineWidth,
        lineCap,
        lineJoin,
        font,
        textAlign,
        textBaseline,
      },
      m: [...this.m],
      dash: [...this.dash],
      groups: this.groups,
    });
    this.groups = 0;
  }

  restore(): void {
    this.flush();
    for (; this.groups > 0; this.groups--) this.body.push('</g>');
    const top = this.stack.pop();
    if (!top) return;
    Object.assign(this, top.state);
    this.m = top.m;
    this.dash = top.dash;
    this.groups = top.groups;
  }

  translate(x: number, y: number): void {
    const [a, b, c, d, e, f] = this.m;
    this.m = [a, b, c, d, e + a * x + c * y, f + b * x + d * y];
  }

  scale(x: number, y: number): void {
    const [a, b, c, d, e, f] = this.m;
    this.m = [a * x, b * x, c * y, d * y, e, f];
  }

  /** AN25: a skew (or any matrix), after what is set already, as a canvas does. */
  transform(a2: number, b2: number, c2: number, d2: number, e2: number, f2: number): void {
    const [a, b, c, d, e, f] = this.m;
    this.m = [
      a * a2 + c * b2,
      b * a2 + d * b2,
      a * c2 + c * d2,
      b * c2 + d * d2,
      a * e2 + c * f2 + e,
      b * e2 + d * f2 + f,
    ];
  }

  /** Only turned (and moved): a circle stays a circle and an arc is an SVG arc. */
  private isTurnOnly(): boolean {
    const [a, b, c, d] = this.m;
    return Math.abs(a - d) < 1e-9 && Math.abs(b + c) < 1e-9;
  }

  /** Turned, mirrored or moved, not skewed: a gradient made on the stage looks the same. */
  private isUnskewed(): boolean {
    const [a, b, c, d] = this.m;
    return Math.abs(a * c + b * d) < 1e-9 && Math.abs(a * a + b * b - (c * c + d * d)) < 1e-9;
  }

  rotate(r: number): void {
    const [a, b, c, d, e, f] = this.m;
    const cos = Math.cos(r);
    const sin = Math.sin(r);
    this.m = [a * cos + c * sin, b * cos + d * sin, c * cos - a * sin, d * cos - b * sin, e, f];
  }

  setLineDash(segments: number[]): void {
    this.dash = [...segments];
  }

  private point(x: number, y: number): { x: number; y: number } {
    const [a, b, c, d, e, f] = this.m;
    return { x: a * x + c * y + e, y: b * x + d * y + f };
  }

  // ---- paths (kept in stage coordinates, as a canvas does) ----

  beginPath(): void {
    this.flush();
    this.path = [];
    this.at = null;
  }

  closePath(): void {
    this.path.push('Z');
  }

  moveTo(x: number, y: number): void {
    this.at = this.point(x, y);
    this.path.push(`M${n(this.at.x)} ${n(this.at.y)}`);
  }

  lineTo(x: number, y: number): void {
    this.at = this.point(x, y);
    this.path.push(`L${n(this.at.x)} ${n(this.at.y)}`);
  }

  bezierCurveTo(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number): void {
    const p = [this.point(c1x, c1y), this.point(c2x, c2y), this.point(x, y)];
    this.path.push(`C${p.map((q) => `${n(q.x)} ${n(q.y)}`).join(' ')}`);
    this.at = p[2]!;
  }

  arc(x: number, y: number, r: number, start: number, end: number): void {
    this.ellipse(x, y, r, r, 0, start, end);
  }

  ellipse(x: number, y: number, rx: number, ry: number, rot: number, start: number, end: number) {
    const local = (t: number) => ({
      x: x + rx * Math.cos(t) * Math.cos(rot) - ry * Math.sin(t) * Math.sin(rot),
      y: y + rx * Math.cos(t) * Math.sin(rot) + ry * Math.sin(t) * Math.cos(rot),
    });
    const begin = local(start);
    const first = this.point(begin.x, begin.y);
    this.path.push(`${this.at ? 'L' : 'M'}${n(first.x)} ${n(first.y)}`);
    const sweep = Math.min(end - start, TAU);
    if (!this.isTurnOnly()) return this.curvedArc(local, start, sweep, rx, ry, rot);
    // A whole turn is two halves: one SVG arc cannot end where it starts.
    const pieces = Math.abs(sweep) >= TAU - 1e-9 ? 2 : 1;
    const turn = (Math.atan2(this.m[1], this.m[0]) + rot) * (180 / Math.PI);
    for (let i = 1; i <= pieces; i++) {
      const piece = sweep / pieces;
      const p = local(start + piece * i);
      const q = this.point(p.x, p.y);
      const large = Math.abs(piece) >= Math.PI - 1e-9 ? 1 : 0;
      this.path.push(
        `A${n(rx)} ${n(ry)} ${n(turn)} ${large} ${piece > 0 ? 1 : 0} ${n(q.x)} ${n(q.y)}`,
      );
      this.at = q;
    }
  }

  /**
   * An arc drawn skewed (AN25) or mirrored (AN23), which an SVG arc cannot be: Bézier curves, a
   * quarter turn or less each, through the arc's own points (exact enough to see no difference).
   */
  private curvedArc(
    local: (t: number) => { x: number; y: number },
    start: number,
    sweep: number,
    rx: number,
    ry: number,
    rot: number,
  ): void {
    const pieces = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 2) - 1e-9));
    const piece = sweep / pieces;
    const handle = (4 / 3) * Math.tan(piece / 4);
    // The arc's direction at t, in the box (before the matrix).
    const along = (t: number) => ({
      x: -rx * Math.sin(t) * Math.cos(rot) - ry * Math.cos(t) * Math.sin(rot),
      y: -rx * Math.sin(t) * Math.sin(rot) + ry * Math.cos(t) * Math.cos(rot),
    });
    for (let i = 0; i < pieces; i++) {
      const t0 = start + piece * i;
      const t1 = t0 + piece;
      const [p0, p1, d0, d1] = [local(t0), local(t1), along(t0), along(t1)];
      this.bezierCurveTo(
        p0.x + handle * d0.x,
        p0.y + handle * d0.y,
        p1.x - handle * d1.x,
        p1.y - handle * d1.y,
        p1.x,
        p1.y,
      );
    }
  }

  private get d(): string {
    return this.path.join('');
  }

  private paint(style: string | object): string {
    return style instanceof Gradient || style instanceof Pattern
      ? `url(#${style.id})`
      : escape(String(style));
  }

  private opacity(): string {
    return this.globalAlpha === 1 ? '' : ` opacity="${n(this.globalAlpha)}"`;
  }

  private strokeAttrs(): string {
    const dash = this.dash.length ? ` stroke-dasharray="${this.dash.map(n).join(' ')}"` : '';
    return (
      ` stroke="${this.paint(this.strokeStyle)}" stroke-width="${n(this.lineWidth)}"` +
      ` stroke-linecap="${this.lineCap}" stroke-linejoin="${this.lineJoin}"` +
      // SG55: sharp corners as the canvas draws them (SVG's own limit is 4, the canvas's 10).
      `${this.lineJoin === 'miter' ? ' stroke-miterlimit="10"' : ''}${dash}`
    );
  }

  private flush(): void {
    if (!this.pending) return;
    this.body.push(`<path d="${this.pending.d}"${this.pending.attrs}/>`);
    this.pending = null;
  }

  fill(rule?: 'nonzero' | 'evenodd'): void {
    this.flush();
    const evenodd = rule === 'evenodd' ? ' fill-rule="evenodd"' : '';
    const fill = ` fill="${this.paint(this.fillStyle)}"${evenodd}`;
    this.pending = { d: this.d, attrs: `${fill}${this.opacity()}`, fill, alpha: this.globalAlpha };
  }

  stroke(): void {
    const { pending } = this;
    if (pending?.d === this.d && pending.fill !== undefined && pending.alpha !== this.globalAlpha) {
      // G12 (M19): the fill and the outline each with its own opacity, still on one element.
      const own = (what: string, a: number | undefined) => (a === 1 ? '' : ` ${what}="${n(a!)}"`);
      pending.attrs = `${pending.fill}${own('fill-opacity', pending.alpha)}${own('stroke-opacity', this.globalAlpha)}${this.strokeAttrs()}`;
    } else if (pending?.d === this.d) pending.attrs += this.strokeAttrs();
    else {
      this.flush();
      this.pending = { d: this.d, attrs: ` fill="none"${this.opacity()}${this.strokeAttrs()}` };
    }
    this.flush();
  }

  clip(): void {
    this.flush();
    const id = `c${this.clips.length + 1}`;
    this.clips.push(`<clipPath id="${id}"><path d="${this.d}"/></clipPath>`);
    this.body.push(`<g clip-path="url(#${id})">`);
    this.groups++;
  }

  /**
   * A see-through group: its parts in one <g> with the opacity, so overlaps are no darker. G2
   * (M21): a layer in its blend mode (mix-blend-mode), or clipped to what the layer it is drawn
   * in has drawn so far (its base): an SVG mask of that content, made white so its alpha is what
   * shows (as the canvas's destination-in), in every SVG viewer.
   */
  withLayer(alpha: number, draw: (layer: StageCanvas) => void, how: LayerHow = {}): void {
    this.flush();
    const opacity = alpha === 1 ? '' : ` opacity="${n(alpha)}"`;
    const blend = how.blend ? ` style="mix-blend-mode:${escape(how.blend)}"` : '';
    const mask = how.clip ? this.baseMask() : '';
    this.body.push(`<g${opacity}${mask ? ` mask="url(#${mask})"` : ''}${blend}>`);
    this.open.push({ start: this.body.length });
    this.save();
    this.globalAlpha = 1;
    this.globalCompositeOperation = 'source-over';
    draw(this);
    this.restore();
    this.open.pop();
    this.body.push('</g>');
  }

  /**
   * G2 (M21): a mask of what the open layer has drawn so far (its base), made once; outside any
   * layer, of everything drawn so far.
   */
  private baseMask(): string {
    const parent = this.open.at(-1) ?? this.all;
    if (parent.mask) return parent.mask;
    const id = this.masks.length + 1;
    this.body.splice(parent.start, 0, `<g id="b${id}">`);
    this.body.push('</g>');
    parent.mask = `m${id}`;
    this.masks.push(
      (width, height) =>
        `<mask id="m${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="${n(width)}" height="${n(height)}"><use href="#b${id}" filter="url(#white)"/></mask>`,
    );
    return parent.mask;
  }

  /** G14 (M19): the object in a <g> with its effects as one SVG filter. */
  withFilters(filters: readonly ObjectFilter[], draw: (layer: StageCanvas) => void): void {
    this.flush();
    const id = `f${this.filters.length + 1}`;
    const list = [...filters];
    this.filters.push((width, height) => filterSvg(id, list, width, height));
    this.body.push(`<g filter="url(#${id})">`);
    this.save();
    draw(this);
    this.restore();
    this.body.push('</g>');
  }

  private newPatternId(): string {
    return `p${this.patterns.length + 1}`;
  }

  /** G12 (M19): a pattern fill: its tile drawn as SVG elements inside a <pattern>. */
  patternOf(tile: PatternTile): object {
    const inside = new SvgCanvas();
    tile.draw(inside);
    inside.flush();
    const content = inside.body.join('');
    const size = { width: tile.width, height: tile.height };
    const pattern = new Pattern(this.newPatternId(), size, content, times(this.m, tile.matrix));
    this.patterns.push(pattern);
    return pattern;
  }

  // ---- rectangles, text and pictures ----

  private isPlain(): boolean {
    const [a, b, c, d] = this.m;
    return a === 1 && b === 0 && c === 0 && d === 1;
  }

  private rectPath(x: number, y: number, w: number, h: number): void {
    this.beginPath();
    this.moveTo(x, y);
    this.lineTo(x + w, y);
    this.lineTo(x + w, y + h);
    this.lineTo(x, y + h);
    this.closePath();
  }

  fillRect(x: number, y: number, w: number, h: number): void {
    this.flush();
    if (!this.isPlain()) {
      this.rectPath(x, y, w, h);
      return this.fill();
    }
    const p = this.point(x, y);
    this.body.push(
      `<rect x="${n(p.x)}" y="${n(p.y)}" width="${n(w)}" height="${n(h)}" fill="${this.paint(this.fillStyle)}"${this.opacity()}/>`,
    );
  }

  /** A new SVG starts empty: there is nothing to clear. */
  clearRect(): void {}

  strokeRect(x: number, y: number, w: number, h: number): void {
    this.rectPath(x, y, w, h);
    this.stroke();
  }

  private matrixAttr(): string {
    return ` transform="matrix(${this.m.map(n).join(' ')})"`;
  }

  private text(text: string, x: number, y: number, paint: string): void {
    this.flush();
    const font = /^(italic )?(\d+) ([\d.]+)px "(.*)"$/.exec(this.font);
    const [, italic, weight, size, family] = font ?? [];
    const anchor = { left: 'start', start: 'start', center: 'middle', right: 'end', end: 'end' };
    // Text drawn from the top of the em square (as the stage draws it) goes on the baseline the
    // app measured for the font: "text-before-edge" follows the font's own ascender instead,
    // which puts a tall-lettered font (Pacifico) far lower than the stage shows it.
    const top = font && this.textBaseline === 'top' ? this.textTops[fontKey(this.font)] : undefined;
    if (top !== undefined) y += top * Number(size);
    const baseline =
      top !== undefined
        ? 'alphabetic'
        : this.textBaseline === 'top'
          ? 'text-before-edge'
          : this.textBaseline === 'middle'
            ? 'central'
            : 'alphabetic';
    // G4: the font made of just the letters used first, where there is one.
    const subset = this.subsets[this.font];
    const families = `${subset ? `'${escape(subset)}', ` : ''}'${escape(family ?? '')}'`;
    const fontAttrs = font
      ? ` font-family="${families}, ${genericFamily(family!)}" font-size="${size}" font-weight="${weight}"${italic ? ' font-style="italic"' : ''}`
      : '';
    this.body.push(
      `<text x="${n(x)}" y="${n(y)}"${fontAttrs} text-anchor="${anchor[this.textAlign as keyof typeof anchor] ?? 'start'}" dominant-baseline="${baseline}" xml:space="preserve"${paint}${this.opacity()}${this.matrixAttr()}>${escape(text)}</text>`,
    );
  }

  fillText(text: string, x: number, y: number): void {
    // AN6: a gradient is read in the text's own space, where its transform puts it.
    const style =
      this.fillStyle instanceof Gradient
        ? this.fillStyle.forElement([...this.m], () => this.newGradientId())
        : this.fillStyle instanceof Pattern
          ? this.fillStyle.forElement([...this.m], () => this.newPatternId())
          : this.fillStyle;
    if (style instanceof Gradient && !this.gradients.includes(style)) this.gradients.push(style);
    if (style instanceof Pattern && !this.patterns.includes(style)) this.patterns.push(style);
    this.text(text, x, y, ` fill="${this.paint(style)}"`);
  }

  strokeText(text: string, x: number, y: number): void {
    this.text(text, x, y, ` fill="none"${this.strokeAttrs()}`);
  }

  drawImage(image: unknown, x: number, y: number, w: number, h: number): void {
    this.flush();
    const { href } = image as Href;
    this.body.push(
      `<image href="${escape(href)}" x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" preserveAspectRatio="none"${this.opacity()}${this.matrixAttr()}/>`,
    );
  }

  /**
   * G2, GB1 (M21): a pixel layer as an <image> of its PNG where it lies, at its opacity and in its
   * blend mode; a layer whose PNG is not given is left out.
   */
  drawBitmap(bitmap: Bitmap, x: number, y: number, key: string): void {
    this.flush();
    const href = this.bitmaps[key];
    if (!href) return;
    const op = this.globalCompositeOperation;
    const blend = op !== 'source-over' ? ` style="mix-blend-mode:${escape(op)}"` : '';
    this.body.push(
      `<image href="${escape(href)}" x="${n(x)}" y="${n(y)}" width="${bitmap.width}" height="${bitmap.height}" preserveAspectRatio="none"${this.opacity()}${blend}${this.matrixAttr()}/>`,
    );
  }

  // ---- gradients, in stage coordinates where they are made ----

  private newGradientId(): string {
    return `g${this.gradients.length + 1}`;
  }

  createLinearGradient(x0: number, y0: number, x1: number, y1: number): CanvasGradientLike {
    // AN25: a skewed gradient is made in the box and leans with it (a gradientTransform).
    const skewed = !this.isUnskewed();
    const a = skewed ? { x: x0, y: y0 } : this.point(x0, y0);
    const b = skewed ? { x: x1, y: y1 } : this.point(x1, y1);
    const g = new Gradient(
      this.newGradientId(),
      'linearGradient',
      ` x1="${n(a.x)}" y1="${n(a.y)}" x2="${n(b.x)}" y2="${n(b.y)}"`,
      skewed ? [...this.m] : null,
    );
    this.gradients.push(g);
    return g;
  }

  createRadialGradient(
    x0: number,
    y0: number,
    _r0: number,
    x1: number,
    y1: number,
    r1: number,
  ): CanvasGradientLike {
    const skewed = !this.isUnskewed();
    const c = skewed ? { x: x1, y: y1 } : this.point(x1, y1);
    // AN6: it starts from its centre (fx, fy), unless a canvas was asked otherwise.
    const f = skewed ? { x: x0, y: y0 } : this.point(x0, y0);
    const focus =
      Math.abs(f.x - c.x) > 1e-9 || Math.abs(f.y - c.y) > 1e-9
        ? ` fx="${n(f.x)}" fy="${n(f.y)}"`
        : '';
    const g = new Gradient(
      this.newGradientId(),
      'radialGradient',
      ` cx="${n(c.x)}" cy="${n(c.y)}"${focus} r="${n(r1)}"`,
      skewed ? [...this.m] : null,
    );
    this.gradients.push(g);
    return g;
  }

  /** The finished SVG document. */
  finish(
    width: number,
    height: number,
    styles: readonly string[] = [],
    shown: { width: string; height: string } = { width: `${width}`, height: `${height}` },
  ): string {
    this.flush();
    for (; this.groups > 0; this.groups--) this.body.push('</g>');
    const style = styles.length ? [`<style>${styles.join('\n')}</style>`] : [];
    const defs = [
      ...style,
      ...this.gradients.map(String),
      ...this.patterns.map(String),
      ...this.filters.map((f) => f(width, height)),
      ...this.clips,
      // G2 (M21): the clipping masks, and the filter that makes their content white.
      ...this.masks.map((f) => f(width, height)),
      ...(this.masks.length
        ? [
            `<filter id="white" filterUnits="userSpaceOnUse" x="0" y="0" width="${n(width)}" height="${n(height)}" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 1 0"/></filter>`,
          ]
        : []),
    ];
    return (
      `<svg xmlns="http://www.w3.org/2000/svg" width="${shown.width}" height="${shown.height}" viewBox="0 0 ${width} ${height}">\n` +
      (defs.length ? `<defs>${defs.join('')}</defs>\n` : '') +
      this.body.join('\n') +
      '\n</svg>\n'
    );
  }
}

/**
 * AN22: the stage at `frame` as an SVG document. `pictures` gives each picture used as a data URL
 * (one the app could not read is drawn as the stage draws a missing picture: a dashed box);
 * `fonts` the bundled fonts its text uses, put inside so it looks the same on any computer
 * (9626/04 M/J/18 TTS10 in a script font, M/J/21 GlobalLogo in a sans-serif); `textTops` where
 * each font's baseline sits below the top the stage draws text from (StageRenderer.textTops);
 * `measure` how wide words are in a font, as the stage measures them (StageRenderer.textWidths),
 * so curved text (AN26) has its letters where the stage puts them. `shown`: the width and height
 * written on the SVG, e.g. "10cm" (G11, M18: an image's printed size); absent: the stage in px.
 * `bitmaps` (G2, GB1, M21): each pixel layer's PNG, its mask applied, as a data URL by layer id.
 * `subsets` (G4, benchmark 2026-11-17): for a canvas font its text uses ('700 48px "Inter"'), a
 * font of just the letters used, carried instead of the whole file (`fonts` then holds only
 * those for which none could be made).
 */
export function stageSvg(
  doc: AnimationDoc,
  frame = 0,
  pictures: Readonly<Record<Id, string>> = {},
  fonts: readonly { face: FontFile; url: string }[] = [],
  textTops: Readonly<Record<string, number>> = {},
  measure?: (font: string, text: string) => number,
  shown?: { width: string; height: string },
  bitmaps: Readonly<Record<Id, string>> = {},
  subsets: readonly { font: string; family: string; url: string }[] = [],
): string {
  const canvas = new SvgCanvas(
    textTops,
    measure,
    bitmaps,
    Object.fromEntries(subsets.map((f) => [f.font, f.family])),
  );
  drawStage(canvas, doc, {
    frame,
    image: (id) => (pictures[id] ? ({ href: pictures[id] } satisfies Href) : null),
  });
  return canvas.finish(
    doc.stage.width,
    doc.stage.height,
    [
      ...fonts.map((f) => fontFaceRule(f.face, f.url)),
      ...subsets.map((f) => {
        const [, italic, weight] = /^(italic )?(\d+) /.exec(f.font) ?? [];
        return subsetFaceRule(f.family, !!italic, Number(weight ?? 400), f.url);
      }),
    ],
    shown,
  );
}
