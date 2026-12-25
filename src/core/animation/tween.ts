// AN9, AN13: keyframes per property and the values in between (tweening). Pure functions on
// tracks and objects; the app's commands wrap them so each change is one undo step.
import { EditError } from '../model/errors.ts';
import { roughTextWidth } from './factory.ts';
import { lineHeightOf } from './text-layout.ts';
import { pivotInBox, setSize, shiftedMotion } from './geometry.ts';
import { isShapeValue, morphShapes, shapeOf } from './morph.ts';
import { flattenCurves, pointAtFraction, polylineOf, type Polyline } from './path.ts';
import { isGradientColour, MAX_SKEW } from './rules.ts';
import { opaqueOf } from '../colour.ts';
import type {
  AnimObject,
  Easing,
  Keyframe,
  EaseCurve,
  KeyValue,
  MotionPath,
  PathObject,
  ShapeValue,
  Track,
  TweenProperty,
} from './types.ts';

export const EASINGS: readonly { id: Easing; label: string; hint: string }[] = [
  { id: 'linear', label: 'Linear', hint: 'The same speed all the way' },
  { id: 'ease-in', label: 'Ease in', hint: 'Starts slowly, then speeds up' },
  { id: 'ease-out', label: 'Ease out', hint: 'Starts fast, then slows to a stop' },
  { id: 'ease-in-out', label: 'Ease in and out', hint: 'Slow at both ends' },
  { id: 'bounce', label: 'Bounce', hint: 'Lands and bounces to a stop' },
  // 2026-11-18: the professional eases.
  { id: 'back-out', label: 'Overshoot', hint: 'Goes a little past the end, then settles back' },
  { id: 'back-in', label: 'Anticipate', hint: 'Pulls back a little before it goes' },
  { id: 'elastic', label: 'Elastic', hint: 'Springs past the end and back, like a spring' },
  { id: 'custom', label: 'Custom curve', hint: 'Your own curve: drag its two handles' },
];

/** 2026-11-18: the curve a new custom ease starts with (CSS's ease-in-out). */
export const DEFAULT_CURVE: EaseCurve = [0.42, 0, 0.58, 1];
/** How far above 1 or below 0 a custom curve's handles may go. */
export const CURVE_REACH = 2;

/** 2026-11-18: a custom curve's handles are refused when they cannot make a curve over time. */
export function checkCurve(curve: readonly number[]): void {
  const [x1, y1, x2, y2] = curve;
  if (curve.length !== 4 || ![x1, y1, x2, y2].every((n) => Number.isFinite(n)))
    throw new EditError('A custom curve has two handles, each with two numbers.');
  if (x1! < 0 || x1! > 1 || x2! < 0 || x2! > 1)
    throw new EditError(
      'A handle of the curve must stay between the start and the end across (0–1).',
    );
  if ([y1!, y2!].some((y) => y < -CURVE_REACH + 1 || y > CURVE_REACH))
    throw new EditError(
      `A handle of the curve must be between ${1 - CURVE_REACH} and ${CURVE_REACH} up.`,
    );
}

/** The cubic-bezier from (0, 0) to (1, 1) with these handles, at time t: x(s) = t solved for s. */
function bezierEase([x1, y1, x2, y2]: EaseCurve, t: number): number {
  const at = (a: number, b: number, s: number) =>
    3 * a * s * (1 - s) ** 2 + 3 * b * s * s * (1 - s) + s ** 3;
  let lo = 0;
  let hi = 1;
  let s = t;
  for (let i = 0; i < 60; i++) {
    s = (lo + hi) / 2;
    if (at(x1, x2, s) < t) lo = s;
    else hi = s;
  }
  return at(y1, y2, s);
}

export const TWEEN_PROPERTIES: readonly { id: TweenProperty; label: string }[] = [
  { id: 'x', label: 'X' },
  { id: 'y', label: 'Y' },
  { id: 'width', label: 'W' },
  { id: 'height', label: 'H' },
  { id: 'rotation', label: 'Rotation' },
  { id: 'skewX', label: 'Skew horizontal' },
  { id: 'skewY', label: 'Skew vertical' },
  { id: 'opacity', label: 'Opacity' },
  { id: 'fillColour', label: 'Fill colour' },
  { id: 'strokeColour', label: 'Outline colour' },
  { id: 'strokeWidth', label: 'Outline width' },
  { id: 'radius', label: 'Corner radius' },
  { id: 'size', label: 'Font size' },
  { id: 'text', label: 'Words' },
  { id: 'shape', label: 'Shape' },
  { id: 'picture', label: 'Picture' },
];

/** The CSS-style bounce used by the text animations too: lands, then bounces smaller and smaller. */
function bounceOut(t: number): number {
  const n1 = 7.5625;
  const d1 = 2.75;
  if (t < 1 / d1) return n1 * t * t;
  if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
  if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
  return n1 * (t -= 2.625 / d1) * t + 0.984375;
}

/** Maps the share of the way through a tween (0–1) to the share of the change. */
export function ease(easing: Easing, t: number, curve?: EaseCurve): number {
  const u = Math.max(0, Math.min(1, t));
  switch (easing) {
    case 'back-out': {
      // The "back" ease of Penner's easing equations (CSS and Animate presets use it too).
      const c1 = 1.70158;
      return 1 + (c1 + 1) * (u - 1) ** 3 + c1 * (u - 1) ** 2;
    }
    case 'back-in': {
      const c1 = 1.70158;
      return (c1 + 1) * u ** 3 - c1 * u ** 2;
    }
    case 'elastic':
      return u === 0 || u === 1
        ? u
        : 2 ** (-10 * u) * Math.sin(((u * 10 - 0.75) * 2 * Math.PI) / 3) + 1;
    case 'custom':
      return curve && u > 0 && u < 1 ? bezierEase(curve, u) : u;
    case 'linear':
      return u;
    case 'ease-in':
      return u * u * u;
    case 'ease-out':
      return 1 - (1 - u) ** 3;
    case 'ease-in-out':
      return u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2;
    case 'bounce':
      return bounceOut(u);
  }
}

const hex2 = (n: number) =>
  Math.round(Math.max(0, Math.min(255, n)))
    .toString(16)
    .padStart(2, '0');

/** Mixes two colours in RGB, as the coursebook's colour tween; hex in, lower-case hex out. */
function mixColours(a: string, b: string, t: number): string {
  // G8 (M23): a gradient's colours may have their own opacity (#rrggbbaa); it is mixed too.
  const channels = (c: string) =>
    [1, 3, 5, 7].map((i) => (i === 7 && c.length < 9 ? 255 : parseInt(c.slice(i, i + 2), 16)));
  const ca = channels(a);
  const cb = channels(b);
  const mixed = ca.map((v, i) => hex2(v + (cb[i]! - v) * t));
  return `#${mixed.slice(0, 3).join('')}${a.length > 7 || b.length > 7 ? mixed[3] : ''}`;
}

/** The value `t` (0–1) of the way from `a` to `b`: numbers, colours and shapes blend; words switch at the end. */
export function interpolate(a: KeyValue, b: KeyValue, t: number): KeyValue {
  if (isShapeValue(a) && isShapeValue(b)) return morphShapes(a, b, t);
  if (typeof a === 'number' && typeof b === 'number') return a + (b - a) * t;
  if (typeof a === 'string' && typeof b === 'string' && isGradientColour(a) && isGradientColour(b))
    return mixColours(a, b, t);
  return t >= 1 ? b : a;
}

/** The property's value at a frame: the first value before the first keyframe, the last after the last. */
export function valueAt(track: Track, frame: number): KeyValue {
  const keys = track.keyframes;
  if (keys.length === 0) throw new EditError('The track has no keyframes.');
  const first = keys[0]!;
  const last = keys[keys.length - 1]!;
  let f = frame;
  const period = last.frame - first.frame;
  if (track.repeat !== undefined && period > 0 && f > last.frame) {
    const plays = Math.floor((f - first.frame) / period);
    if (track.repeat === 'end' || plays <= track.repeat)
      f = first.frame + ((f - first.frame) % period);
  }
  if (f <= first.frame) return first.value;
  if (f >= last.frame) return last.value;
  let i = 0;
  while (keys[i + 1]!.frame <= f) i++;
  const from = keys[i]!;
  const to = keys[i + 1]!;
  if (from.hold) return from.value;
  const t = (f - from.frame) / (to.frame - from.frame);
  return interpolate(from.value, to.value, ease(from.easing, t, from.curve));
}

const checkFrame = (frame: number): void => {
  if (!Number.isInteger(frame)) throw new EditError('A keyframe sits on a whole frame.');
  if (frame < 0) throw new EditError('A keyframe cannot be before frame 0.');
};

/** Adds a keyframe (or replaces the one on that frame), keeping the list sorted. */
export function setKeyframe(
  track: Track,
  key: { frame: number; value: KeyValue; easing?: Easing; hold?: boolean },
): Track {
  checkFrame(key.frame);
  const existing = track.keyframes.find((k) => k.frame === key.frame);
  const keyframe: Keyframe = {
    frame: key.frame,
    value: key.value,
    easing: key.easing ?? existing?.easing ?? 'linear',
    hold: key.hold ?? existing?.hold ?? false,
  };
  const keyframes = [...track.keyframes.filter((k) => k.frame !== key.frame), keyframe].sort(
    (a, b) => a.frame - b.frame,
  );
  return { ...track, keyframes };
}

const keyframeOn = (track: Track, frame: number): Keyframe => {
  const key = track.keyframes.find((k) => k.frame === frame);
  if (!key) throw new EditError(`There is no keyframe on frame ${frame}.`);
  return key;
};

export function removeKeyframe(track: Track, frame: number): Track {
  keyframeOn(track, frame);
  return { ...track, keyframes: track.keyframes.filter((k) => k.frame !== frame) };
}

export function moveKeyframe(track: Track, frame: number, toFrame: number): Track {
  const key = keyframeOn(track, frame);
  return setKeyframe(removeKeyframe(track, frame), { ...key, frame: toFrame });
}

/** Alt-drag: the keyframe is copied to another frame. */
export function copyKeyframe(track: Track, frame: number, toFrame: number): Track {
  return setKeyframe(track, { ...keyframeOn(track, frame), frame: toFrame });
}

/** Task 1.2: the keyframes are mirrored after the last one, so the motion runs back to the start. */
export function reversed(track: Track): Track {
  const keys = track.keyframes;
  if (keys.length < 2) throw new EditError('Reverse needs at least two keyframes.');
  const last = keys[keys.length - 1]!;
  const mirrored = keys
    .slice(0, -1)
    .reverse()
    .map((k) => ({ ...k, frame: last.frame + (last.frame - k.frame) }));
  return { ...track, keyframes: [...keys, ...mirrored] };
}

export function withRepeat(track: Track, repeat: 'end' | number | undefined): Track {
  if (typeof repeat === 'number' && (!Number.isInteger(repeat) || repeat < 1))
    throw new EditError('Repeat needs a whole number of times, 1 or more.');
  const rest = { ...track };
  delete rest.repeat;
  return repeat === undefined ? rest : { ...rest, repeat };
}

// ---- objects ----

export const trackOf = (object: AnimObject, property: TweenProperty): Track | undefined =>
  object.tracks?.find((t) => t.property === property);

const DEFAULT_STROKE_COLOUR = '#1e222a';

/** The object's own (un-tweened) value of a property. */
export function propertyOf(object: AnimObject, property: TweenProperty): KeyValue {
  switch (property) {
    case 'fillColour':
      return object.fill.kind === 'solid' || object.fill.kind === 'pattern'
        ? object.fill.colour
        : object.fill.kind === 'none'
          ? '#000000'
          : opaqueOf(object.fill.from);
    case 'strokeColour':
      return object.stroke?.colour ?? DEFAULT_STROKE_COLOUR;
    case 'strokeWidth':
      return object.stroke?.width ?? 0;
    case 'radius':
      if (object.kind !== 'rect') throw new EditError('Only a rectangle has a corner radius.');
      return object.radius;
    case 'size':
      if (object.kind !== 'text') throw new EditError('Only text has a font size.');
      return object.size;
    case 'text':
      if (object.kind !== 'text') throw new EditError('Only text has words.');
      return object.text;
    case 'shape':
      return shapeOf(object);
    case 'picture':
      if (object.kind !== 'picture') throw new EditError('Only a picture shows a picture.');
      return object.pictureId;
    case 'skewX':
    case 'skewY':
      return object[property] ?? 0;
    default:
      return object[property];
  }
}

const num = (v: KeyValue): number => (typeof v === 'number' ? v : Number(v));
const str = (v: KeyValue): string => String(v);

/** AN10: the object drawn as the outline of a shape keyframe, in its own box. */
function asShape(o: AnimObject, v: ShapeValue): PathObject {
  if (o.kind === 'text' || o.kind === 'picture' || o.kind === 'button' || o.kind === 'group')
    throw new EditError('Only shapes can morph: not text, pictures, buttons or groups.');
  const { id, name, x, y, width, height, rotation, opacity, fill, stroke, tracks, paths } = o;
  // Its mirror, skew and pivot (AN23, AN25, AN27) stay as they were: only the outline changes.
  const { flipX, flipY, skewX, skewY, pivot } = o;
  return {
    kind: 'path',
    id,
    name,
    x,
    y,
    width,
    height,
    rotation,
    opacity,
    fill,
    ...(stroke ? { stroke } : {}),
    ...(tracks ? { tracks } : {}),
    ...(paths ? { paths } : {}),
    ...(flipX ? { flipX } : {}),
    ...(flipY ? { flipY } : {}),
    ...(skewX !== undefined ? { skewX } : {}),
    ...(skewY !== undefined ? { skewY } : {}),
    ...(pivot ? { pivot } : {}),
    points: v.points.map((p) => ({ x: p.x * width, y: p.y * height })),
    closed: v.closed,
  };
}

/** The object with one property set (its own value, not a keyframe). */
export function withProperty<T extends AnimObject>(
  object: T,
  property: TweenProperty,
  value: KeyValue,
): T {
  return setOne(object, property, value) as T;
}

function setOne(object: AnimObject, property: TweenProperty, value: KeyValue): AnimObject {
  switch (property) {
    case 'fillColour':
      return { ...object, fill: { kind: 'solid', colour: str(value) } };
    case 'strokeColour':
      // SG55: its other settings (opacity, ends, corners) kept.
      return {
        ...object,
        stroke: {
          ...object.stroke,
          colour: str(value),
          width: object.stroke?.width ?? 0,
          dash: object.stroke?.dash ?? 'solid',
        },
      };
    case 'strokeWidth':
      return {
        ...object,
        stroke: {
          ...object.stroke,
          colour: object.stroke?.colour ?? DEFAULT_STROKE_COLOUR,
          width: num(value),
          dash: object.stroke?.dash ?? 'solid',
        },
      };
    case 'radius':
      if (object.kind !== 'rect') throw new EditError('Only a rectangle has a corner radius.');
      return { ...object, radius: num(value) };
    case 'size': {
      if (object.kind !== 'text') throw new EditError('Only text has a font size.');
      // The box follows the letters, from its top-left corner: as wide per px of size as it was
      // (from nothing: as the words are roughly), and a line height per line.
      const size = num(value);
      const perPx = object.size > 0 ? object.width / object.size : roughTextWidth(object.text, 1);
      const lines = object.text.split('\n').length;
      // AN26: bent words keep their shape, so their box scales as a whole.
      const height =
        object.curve && object.size > 0
          ? (object.height / object.size) * size
          : lines * lineHeightOf({ size, lineSpacing: object.lineSpacing });
      return { ...object, size, width: perPx * size, height };
    }
    case 'text':
      if (object.kind !== 'text') throw new EditError('Only text has words.');
      return { ...object, text: str(value) };
    case 'shape':
      if (!isShapeValue(value)) throw new EditError('A shape keyframe needs an outline.');
      return asShape(object, value);
    case 'picture':
      if (object.kind !== 'picture') throw new EditError('Only a picture shows a picture.');
      return { ...object, pictureId: str(value) };
    case 'width':
    case 'height': {
      const width = property === 'width' ? num(value) : object.width;
      const height = property === 'height' ? num(value) : object.height;
      return setSize(object, width, height);
    }
    default:
      return { ...object, [property]: num(value) };
  }
}

const withTrack = <T extends AnimObject>(object: T, track: Track): T => {
  const others = (object.tracks ?? []).filter((t) => t.property !== track.property);
  const tracks = track.keyframes.length === 0 ? others : [...others, track];
  return tracks.length === 0 ? stripTracks(object) : { ...object, tracks };
};

function stripTracks<T extends AnimObject>(object: T): T {
  const rest = { ...object };
  delete rest.tracks;
  return rest;
}

/**
 * Setting a property at a frame makes a keyframe. With no track yet, a change at frame 0 is
 * just the object's own value; a change later makes the track, with the first keyframe at
 * frame 0 holding the value the object had.
 */
export function setPropertyAt<T extends AnimObject>(
  object: T,
  property: TweenProperty,
  frame: number,
  value: KeyValue,
  easing?: Easing,
): T {
  checkFrame(frame);
  const current = propertyOf(object, property);
  const track = trackOf(object, property);
  if (!track) {
    if (frame === 0) return withProperty(object, property, value);
    const started: Track = {
      property,
      keyframes: [{ frame: 0, value: current, easing: easing ?? 'linear', hold: false }],
    };
    return withTrack(object, setKeyframe(started, { frame, value, easing }));
  }
  return withTrack(object, setKeyframe(track, { frame, value, easing }));
}

/** *Insert keyframe*: fixes the value the property has at that frame. */
export function insertKeyframe<T extends AnimObject>(
  object: T,
  property: TweenProperty,
  frame: number,
): T {
  checkFrame(frame);
  const track = trackOf(object, property);
  const value = track ? valueAt(track, frame) : propertyOf(object, property);
  const base: Track = track ?? { property, keyframes: [] };
  return withTrack(object, setKeyframe(base, { frame, value }));
}

/**
 * Pilot feedback 2026-11-18 (AN9): every property's keyframe on `frame` removed at once (as
 * Animate's Clear Keyframe), for a keyframe made by mistake; a track left empty goes.
 */
export function removeKeyframesAt<T extends AnimObject>(object: T, frame: number): T {
  const tracks = (object.tracks ?? []).filter((t) => t.keyframes.some((k) => k.frame === frame));
  if (tracks.length === 0) throw new EditError(`There is no keyframe on frame ${frame}.`);
  return tracks.reduce(
    (o, t) => withTrack(o, { ...t, keyframes: t.keyframes.filter((k) => k.frame !== frame) }),
    object,
  );
}

export function setTrack<T extends AnimObject>(object: T, track: Track): T {
  return withTrack(object, track);
}

// A motion path's polyline is worked out once and kept with it (paths are immutable).
const polylines = new WeakMap<MotionPath, Polyline>();
const polylineFor = (m: MotionPath): Polyline => {
  let line = polylines.get(m);
  if (!line) {
    line = polylineOf(flattenCurves(m.points, m.closed), m.closed);
    polylines.set(m, line);
  }
  return line;
};

/** AN11: the path that places the object at a frame: the one running, or the last one before. */
function pathAt(paths: readonly MotionPath[], frame: number): MotionPath {
  let current = paths[0]!;
  for (const p of paths) if (p.from <= frame) current = p;
  return current;
}

/**
 * AN11: the object on its path at a frame, turned with it when oriented. It is the point it
 * turns about (AN27; its centre unless another is chosen) that follows the path.
 */
function onPath<T extends AnimObject>(o: T, m: MotionPath, frame: number): T {
  const t = (Math.max(m.from, Math.min(m.to, frame)) - m.from) / (m.to - m.from);
  // 2026-11-18: round it `laps` times, each lap eased; it ends at the end, not back at the start.
  const laps = m.laps ?? 1;
  const round = t * laps;
  const lap = t >= 1 ? 1 : round - Math.floor(round);
  const along = ease(m.easing, lap);
  // Backwards: from its end, facing the other way.
  const p = pointAtFraction(polylineFor(m), m.reverse ? 1 - along : along, m.even);
  const pivot = pivotInBox(o);
  return {
    ...o,
    x: p.x - pivot.x,
    y: p.y - pivot.y,
    ...(m.orient ? { rotation: o.rotation + p.angle + (m.reverse ? 180 : 0) } : {}),
  };
}

/**
 * 2026-11-18: an ease that goes past its end (Overshoot, Elastic, a custom curve) stops at what
 * the object can be: opacity 0–100 %, sizes and outlines not below 0, a skew inside its limit.
 */
function withinLimits(property: TweenProperty, value: KeyValue): KeyValue {
  if (typeof value !== 'number') return value;
  switch (property) {
    case 'opacity':
      return Math.max(0, Math.min(100, value));
    case 'width':
    case 'height':
    case 'strokeWidth':
    case 'radius':
    case 'size':
      return Math.max(0, value);
    case 'skewX':
    case 'skewY':
      return Math.max(-MAX_SKEW, Math.min(MAX_SKEW, value));
    default:
      return value;
  }
}

/**
 * The object as it is at a frame: every track applied; a group's children too (AN13). With shape
 * keyframes (AN10) a shape is drawn as a path, whatever kind it was drawn as.
 */
export function objectAt<T extends AnimObject>(object: T, frame: number): T {
  let o: T = object;
  // A text's font size goes first: it scales the box, and width or height keyframes (Properties
  // keys the measured box with the size) then give the box exactly, not scaled a second time.
  // The shape goes last, so it is drawn in the box the size keyframes give (AN10).
  const tracks = object.tracks ?? [];
  const middle = (p: TweenProperty) => p !== 'shape' && p !== 'size';
  for (const track of [
    ...tracks.filter((t) => t.property === 'size'),
    ...tracks.filter((t) => middle(t.property)),
    ...tracks.filter((t) => t.property === 'shape'),
  ]) {
    if (track.keyframes.length === 0) continue;
    o = withProperty(o, track.property, withinLimits(track.property, valueAt(track, frame)));
  }
  if (object.paths?.length) o = onPath(o, pathAt(object.paths, frame), frame);
  if (o.kind === 'group') return { ...o, children: o.children.map((c) => objectAt(c, frame)) };
  return o;
}

/** True when any keyframe makes the object (or a part of a group) move. */
export const isAnimated = (object: AnimObject): boolean =>
  (object.tracks ?? []).some((t) => t.keyframes.length > 0) ||
  (object.kind === 'group' && object.children.some(isAnimated));

const NUMBER_KEYS = ['x', 'y', 'width', 'height', 'rotation', 'opacity'] as const;
/** AN25: tweened like the turn; absent (0) on most objects, so only keyed when they are used. */
const SKEW_KEYS = ['skewX', 'skewY'] as const;
/** Never copied as plain changes: they are the object's identity, its motion, or follow its size. */
const DERIVED = new Set(['id', 'tracks', 'children', 'fill', 'stroke']);
const resized = (a: AnimObject, b: AnimObject) => a.width !== b.width || a.height !== b.height;
const TWEENED = new Set<string>([...NUMBER_KEYS, ...SKEW_KEYS, 'radius', 'size', 'text']);

const dropTracks = <T extends AnimObject>(o: T, gone: TweenProperty[]): T => {
  if (!o.tracks) return o;
  const tracks = o.tracks.filter((t) => !gone.includes(t.property));
  if (tracks.length > 0) return { ...o, tracks };
  const rest = { ...o };
  delete rest.tracks;
  return rest;
};

/**
 * AN9: an edit made with the playhead on a frame — a drag, a resize, a turn, a number typed in
 * the Properties panel. `change` gets the object as it is at that frame; every tweenable value
 * it changes becomes a keyframe there (or, on a still object at frame 0, a plain change), and
 * every other change (the name, a gradient, the dash, bold…) is plain.
 */
export function editAt<T extends AnimObject>(object: T, frame: number, change: (now: T) => T): T {
  const now = objectAt(object, frame);
  const next = change(now);
  const n = now as unknown as Record<string, unknown>;
  const x = next as unknown as Record<string, unknown>;
  const plain: Record<string, unknown> = {};
  // Only text has a font size keyframe; a button's label size (AN18) is a plain change.
  const tweened = (key: string) => TWEENED.has(key) && !(key === 'size' && next.kind !== 'text');
  for (const key of Object.keys(x))
    if (
      !DERIVED.has(key) &&
      !tweened(key) &&
      // A path's points follow its size; a star's number of points is a plain change.
      !(key === 'points' && next.kind === 'path') &&
      // SG58: so do a cut-out's holes when its size changes (copied here as well, they were
      // scaled twice: shrunk too much and moved towards the top left).
      !(key === 'holes' && next.kind === 'path' && resized(now, next)) &&
      x[key] !== n[key]
    )
      plain[key] = x[key];
  let result = { ...object, ...plain } as T;
  // AN11: on a path, a move takes the path with it (its position keyframes are not used).
  const path = object.paths?.length ? object.paths : undefined;
  if (path && (x.x !== n.x || x.y !== n.y)) {
    const dx = (x.x as number) - (n.x as number);
    const dy = (x.y as number) - (n.y as number);
    result = { ...result, paths: path.map((p) => shiftedMotion(p, dx, dy)) };
  }
  const key = (property: TweenProperty, value: KeyValue) => {
    result = setPropertyAt(result, property, frame, value);
  };
  const changed = (p: string) => p in x && x[p] !== n[p];
  // Position and size are one property each, as in Animate and Hype: moving only X at a frame
  // also fixes Y there, so the object does not drift on its way to that keyframe.
  const paired = (p: string) =>
    (p === 'x' && changed('y')) ||
    (p === 'y' && changed('x')) ||
    (p === 'width' && changed('height')) ||
    (p === 'height' && changed('width'));
  // A text's size goes first, as in objectAt: it scales the box, then the box is keyed exactly.
  for (const property of ['size', ...NUMBER_KEYS, ...SKEW_KEYS, 'radius', 'text'] as const)
    // (On a still object at frame 0 the partner is set to the value it has: nothing changes.)
    if (path && (property === 'x' || property === 'y')) continue;
    else if (!tweened(property)) continue;
    else if (changed(property) || paired(property)) key(property, (x[property] ?? 0) as KeyValue);
  // The fill: a new colour is a keyframe; a change of kind (to a gradient, or none) is plain.
  if (next.fill !== now.fill) {
    if (next.fill.kind === 'solid' && now.fill.kind === 'solid') {
      if (next.fill.colour !== now.fill.colour) key('fillColour', next.fill.colour);
    } else result = { ...dropTracks(result, ['fillColour']), fill: next.fill };
  }
  // The outline: colour and width are keyframes; the dash, or adding / removing it, is plain.
  if (next.stroke !== now.stroke) {
    if (next.stroke && now.stroke) {
      if (next.stroke.colour !== now.stroke.colour) key('strokeColour', next.stroke.colour);
      if (next.stroke.width !== now.stroke.width) key('strokeWidth', next.stroke.width);
      if (next.stroke.dash !== now.stroke.dash && result.stroke)
        result = { ...result, stroke: { ...result.stroke, dash: next.stroke.dash } };
      // SG55: the ends and corners are plain changes.
      for (const part of ['cap', 'join'] as const)
        if (next.stroke[part] !== now.stroke[part] && result.stroke)
          result = { ...result, stroke: { ...result.stroke, [part]: next.stroke[part] } };
      // G12 (M19): the outline's own opacity is a plain change too (100 %: none is saved).
      if (next.stroke.opacity !== now.stroke.opacity && result.stroke) {
        const stroke = { ...result.stroke, opacity: next.stroke.opacity };
        if (stroke.opacity === undefined) delete stroke.opacity;
        result = { ...result, stroke };
      }
    } else if (next.stroke) result = { ...result, stroke: next.stroke };
    else {
      result = dropTracks(result, ['strokeColour', 'strokeWidth']);
      const rest = { ...result };
      delete rest.stroke;
      result = rest;
    }
  }
  return result;
}

/** The properties *Insert keyframe ▸ All* fixes for this kind of object. */
export function keyableProperties(object: AnimObject): TweenProperty[] {
  return [
    ...NUMBER_KEYS,
    ...(object.skewX || object.skewY || trackOf(object, 'skewX') || trackOf(object, 'skewY')
      ? SKEW_KEYS
      : []),
    ...(object.fill.kind === 'solid' ? (['fillColour'] as const) : []),
    ...(object.stroke ? (['strokeColour', 'strokeWidth'] as const) : []),
    ...(object.kind === 'rect' ? (['radius'] as const) : []),
    ...(object.kind === 'text' ? (['size'] as const) : []),
  ];
}

/**
 * AN10: *Morph into…* — at `frame` the object takes the target's outline, box and colours: a
 * shape keyframe (the first one, at frame 0, is the object's own outline) and keyframes for the
 * position, size, fill and outline, so all of them change together.
 */
export function morphInto<T extends AnimObject>(object: T, target: AnimObject, frame: number): T {
  const shape = shapeOf(target);
  shapeOf(object);
  const boxed = editAt(object, frame, (now) => ({
    ...now,
    x: target.x,
    y: target.y,
    width: target.width,
    height: target.height,
    // A solid colour tweens to the target's; a gradient or no fill is kept, as drawn.
    fill: target.fill.kind === 'solid' && now.fill.kind === 'solid' ? target.fill : now.fill,
    ...(target.stroke ? { stroke: target.stroke } : {}),
  }));
  return setPropertyAt(boxed, 'shape', frame, shape);
}
