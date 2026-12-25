// V20: a picture or video over the video. Its size and place in the frame, worked out the way
// FFmpeg's scale and overlay filters do it, so the preview puts it on the same pixels as the
// export. Pure: strings and numbers only.
import { DEFAULT_MOVE_SECONDS, overlayDuration } from '../model/overlay.ts';
import type { OverlayItem, OverlayMove, OverlayPlacement } from '../model/types.ts';
import { num } from './filters.ts';

interface Size {
  width: number;
  height: number;
}

/** Where it sits in the frame, in the project's pixels. */
export interface OverlayBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The widest and tallest it may be: its width % of the frame, and the frame's (even) height. */
function limits(frame: Size, widthPercent: number): Size {
  return {
    width: Math.max(1, Math.round((frame.width * widthPercent) / 100)),
    height: frame.height - (frame.height % 2),
  };
}

/** The across (x) or down (y) place: against the start edge, the end edge, or in the middle. */
function along(
  position: OverlayPlacement['position'],
  axis: 'x' | 'y',
): 'start' | 'end' | 'middle' {
  const [startWord, endWord] = axis === 'x' ? ['left', 'right'] : ['top', 'bottom'];
  const words = position.split('-');
  return words.includes(startWord) ? 'start' : words.includes(endWord) ? 'end' : 'middle';
}

/** The picture's size: its width % of the frame, keeping its shape, never taller (even pixels). */
function sizeOf(frame: Size, source: Size, widthPercent: number): Size {
  const most = limits(frame, widthPercent);
  const width = Math.max(
    2,
    2 * Math.trunc(Math.min(most.width, (most.height * source.width) / source.height) / 2),
  );
  const height = Math.max(
    2,
    Math.min(most.height, 2 * Math.round((width * source.height) / source.width / 2)),
  );
  return { width, height };
}

/** SG83: Move right / Move down as a part of the frame, as the export's expressions have it. */
const shift = (percent: number | undefined) => Number(num((percent ?? 0) / 100));

/**
 * Where its top-left corner goes for its size (before cutting to even pixels): against the
 * start edge, the end edge or in the middle; a margin bigger than the room left keeps it inside
 * the frame; SG83 then moved right and down, and kept on the screen.
 */
function restingPlace(
  frame: Size,
  size: Size,
  placement: OverlayPlacement,
): { x: number; y: number } {
  const place = (axis: 'x' | 'y') => {
    const room = axis === 'x' ? frame.width - size.width : frame.height - size.height;
    const side = along(placement.position, axis);
    const at =
      side === 'start'
        ? Math.min(room, placement.margin)
        : side === 'end'
          ? Math.max(0, room - placement.margin)
          : room / 2;
    const by = shift(axis === 'x' ? placement.right : placement.down);
    if (!by) return at;
    return Math.max(0, Math.min(room, at + (axis === 'x' ? frame.width : frame.height) * by));
  };
  return { x: place('x'), y: place('y') };
}

/**
 * The picture at its size (its width % of the frame, keeping its shape, never taller than the
 * frame; even numbers of pixels) and where its top-left corner goes. A margin bigger than the room
 * left keeps it inside the frame. FFmpeg cuts x and y to even pixels on a yuv420 picture.
 */
export function overlayBox(frame: Size, source: Size, placement: OverlayPlacement): OverlayBox {
  const size = sizeOf(frame, source, placement.widthPercent);
  const at = restingPlace(frame, size, placement);
  return { x: Math.trunc(at.x) & ~1, y: Math.trunc(at.y) & ~1, ...size };
}

/** SG86: a sound wave's picture: its width % of the frame, a quarter as tall (even pixels). */
export function waveSize(frame: Size, widthPercent: number): Size {
  const width = Math.max(2, 2 * Math.round((frame.width * widthPercent) / 100 / 2));
  return { width, height: Math.max(2, 2 * Math.round(width / 4 / 2)) };
}

/** SG49: the timing of an entrance and an exit. */
interface Moving {
  start: number;
  end: number;
  seconds: number;
  entrance?: OverlayMove | undefined;
  exit?: OverlayMove | undefined;
}
const movingOf = (item: OverlayItem): Moving => ({
  start: item.start,
  end: item.start + overlayDuration(item),
  seconds: item.moveSeconds ?? DEFAULT_MOVE_SECONDS,
  entrance: item.entrance,
  exit: item.exit,
});
/** Eased (fast, then slowing into place): 0 at the edge of the screen, 1 in place. */
const ease = (p: number) => 1 - Math.pow(1 - p, 3);
const clip = (p: number) => Math.min(Math.max(p, 0), 1);
/** How far in (1 = in place) the entrance and the exit are at time t. */
function progressAt(m: Moving, t: number): { in: number; out: number } {
  return {
    in: m.entrance ? ease(clip((t - m.start) / m.seconds)) : 1,
    out: m.exit ? ease(clip((m.end - t) / m.seconds)) : 1,
  };
}
/** The same as FFmpeg expressions of t. */
function progressExpr(m: Moving): { in: string; out: string } {
  const e = (p: string) => `(1-pow(1-${p},3))`;
  return {
    in: e(`clip((t-${num(m.start)})/${num(m.seconds)},0,1)`),
    out: e(`clip((${num(m.end)}-t)/${num(m.seconds)},0,1)`),
  };
}
/** SG49: the size a growing (or shrinking) picture is at, as a part of its size (never 0). */
function growAt(m: Moving, p: { in: number; out: number }): number {
  return (
    (m.entrance === 'grow' ? Math.max(0.01, p.in) : 1) *
    (m.exit === 'grow' ? Math.max(0.01, p.out) : 1)
  );
}

/**
 * SG49 for the preview: where it is and how big at `time` (timeline time), with its entrance and
 * exit; as overlayBox when it is still.
 */
export function overlayBoxAt(
  item: OverlayItem,
  time: number,
  frame: Size,
  source: Size,
): OverlayBox {
  const m = movingOf(item);
  const p = progressAt(m, time);
  const full = sizeOf(frame, source, item.widthPercent);
  const s = growAt(m, p);
  const size =
    s === 1
      ? full
      : {
          width: Math.max(2, 2 * Math.trunc((full.width * s) / 2)),
          height: Math.max(2, 2 * Math.trunc((full.height * s) / 2)),
        };
  const at = restingPlace(frame, size, item);
  const moved = (axis: 'x' | 'y') => {
    let v = at[axis];
    const rest = v;
    const length = axis === 'x' ? size.width : size.height;
    const edge = axis === 'x' ? frame.width : frame.height;
    for (const [move, e] of [
      [m.entrance, p.in],
      [m.exit, p.out],
    ] as const) {
      const away = slideAway(move, axis);
      if (away === 'start') v -= (rest + length) * (1 - e);
      if (away === 'end') v += (edge - rest) * (1 - e);
    }
    return Math.trunc(v) & ~1;
  };
  return { x: moved('x'), y: moved('y'), ...size };
}

/** Which way a slide goes off the screen on this axis, if it does. */
function slideAway(move: OverlayMove | undefined, axis: 'x' | 'y'): 'start' | 'end' | null {
  if (axis === 'x') return move === 'slide-left' ? 'start' : move === 'slide-right' ? 'end' : null;
  return move === 'slide-top' ? 'start' : move === 'slide-bottom' ? 'end' : null;
}

/** SG49: FFmpeg scale for a growing picture, after its size is set ('' when it does not grow). */
export function overlayGrow(item: OverlayItem): string {
  const m = movingOf(item);
  if (m.entrance !== 'grow' && m.exit !== 'grow') return '';
  const p = progressExpr(m);
  const s = [
    m.entrance === 'grow' ? `max(0.01,${p.in})` : '',
    m.exit === 'grow' ? `max(0.01,${p.out})` : '',
  ]
    .filter(Boolean)
    .join('*');
  return `scale=w='max(2,2*trunc(iw*(${s})/2))':h='max(2,2*trunc(ih*(${s})/2))':eval=frame`;
}

/** FFmpeg scale filter for overlayBox's size (iw, ih: the picture's own size). */
export function overlayScale(frame: Size, placement: OverlayPlacement): string {
  const most = limits(frame, placement.widthPercent);
  const w = `max(2,2*trunc(min(${most.width},${most.height}*iw/ih)/2))`;
  const h = `max(2,min(${most.height},2*round(ow*ih/iw/2)))`;
  return `scale=w='${w}':h='${h}'`;
}

/**
 * FFmpeg overlay's x and y for overlayBox's place; SG83 moved right and down; SG49 with the
 * item's entrance and exit (t: timeline time).
 */
export function overlayPosition(placement: OverlayPlacement | OverlayItem): string {
  const m = 'start' in placement ? movingOf(placement) : null;
  const p = m && progressExpr(m);
  const expr = (axis: 'x' | 'y') => {
    const room = axis === 'x' ? 'main_w-overlay_w' : 'main_h-overlay_h';
    const margin = num(placement.margin);
    const side = along(placement.position, axis);
    const at =
      side === 'start'
        ? `min(${room},${margin})`
        : side === 'end'
          ? `max(0,${room}-${margin})`
          : `(${room})/2`;
    const by = shift(axis === 'x' ? placement.right : placement.down);
    const rest = by
      ? `max(0,min(${room},${at}+${axis === 'x' ? 'main_w' : 'main_h'}*${num(by)}))`
      : at;
    if (!m || !p) return rest;
    const length = axis === 'x' ? 'overlay_w' : 'overlay_h';
    const edge = axis === 'x' ? 'main_w' : 'main_h';
    let v = rest;
    for (const [move, e] of [
      [m.entrance, p.in],
      [m.exit, p.out],
    ] as const) {
      const away = slideAway(move, axis);
      if (away === 'start') v += `-(${rest}+${length})*(1-${e})`;
      if (away === 'end') v += `+(${edge}-(${rest}))*(1-${e})`;
    }
    return v;
  };
  return `x='${expr('x')}':y='${expr('y')}'`;
}

/**
 * The picture's stream, moved to its start, at its size, see-through as set and faded (in
 * timeline time, as text is): what follows `[k:v]`.
 */
export function overlayPicture(item: OverlayItem, frame: Size): string {
  const start = item.start;
  const end = start + overlayDuration(item);
  const fadeIn = item.fadeIn ?? 0;
  const fadeOut = item.fadeOut ?? 0;
  const see = item.opacity < 1 ? `,colorchannelmixer=aa=${num(item.opacity)}` : '';
  const fades =
    (fadeIn > 0 ? `,fade=t=in:st=${num(start)}:d=${num(fadeIn)}:alpha=1` : '') +
    (fadeOut > 0 ? `,fade=t=out:st=${num(end - fadeOut)}:d=${num(fadeOut)}:alpha=1` : '');
  const alpha = see || fades ? `,format=rgba${see}${fades}` : '';
  const grow = overlayGrow(item);
  return `setpts=PTS-STARTPTS+${num(start)}/TB,${overlayScale(frame, item)}${alpha}${grow ? `,${grow}` : ''}`;
}

/** A video over the video's own sound, faded with its picture and moved to its start. */
export function overlaySound(item: OverlayItem, sampleRate: number, format: string): string {
  const length = overlayDuration(item);
  const volume = item.type === 'video' && item.volume !== 1 ? `,volume=${num(item.volume)}` : '';
  const fadeIn = item.fadeIn ?? 0;
  const fadeOut = item.fadeOut ?? 0;
  const fades =
    (fadeIn > 0 ? `,afade=t=in:st=0:d=${num(fadeIn)}` : '') +
    (fadeOut > 0 ? `,afade=t=out:st=${num(length - fadeOut)}:d=${num(fadeOut)}` : '');
  return `asetpts=PTS-STARTPTS,${format}${volume}${fades},adelay=${Math.round(item.start * sampleRate)}S:all=1`;
}
