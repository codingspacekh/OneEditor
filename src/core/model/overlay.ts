// V20: a picture or video over the video (a logo in a corner, picture-in-picture). The rules of
// the overlay track. Pure functions: they return new objects and never change the ones given.
import { EditError } from './errors.ts';
import { DEFAULT_STILL_DURATION, newId } from './factory.ts';
import type { Seconds } from './time.ts';
import { MIN_DURATION } from './timeline.ts';
import type {
  AudioTrackIndex,
  Id,
  MediaAsset,
  OverlayItem,
  OverlayMedia,
  OverlayMove,
  OverlayVideo,
  OverlayWave,
  TextPosition,
} from './types.ts';

const EPSILON = 1e-9;
const POSITIONS: readonly TextPosition[] = [
  'top-left',
  'top',
  'top-right',
  'left',
  'centre',
  'right',
  'bottom-left',
  'bottom',
  'bottom-right',
];

/** SG49: the ways in and out, [value, name as an entrance, name as an exit]. */
export const OVERLAY_MOVES: readonly [OverlayMove, string, string][] = [
  ['slide-left', 'Slide in from the left', 'Slide out to the left'],
  ['slide-right', 'Slide in from the right', 'Slide out to the right'],
  ['slide-top', 'Slide in from the top', 'Slide out of the top'],
  ['slide-bottom', 'Slide in from the bottom', 'Slide out of the bottom'],
  ['grow', 'Grow', 'Shrink'],
];
/** SG49: an entrance or exit takes 1 s unless the student says otherwise. */
export const DEFAULT_MOVE_SECONDS: Seconds = 1;

/** How long it shows on the timeline. */
export function overlayDuration(item: OverlayItem): Seconds {
  return item.type === 'video' ? item.out - item.in : item.duration;
}

/**
 * A new picture (a logo: top right) or video (picture-in-picture: bottom right, its own sound
 * off) over the video from `start`, a quarter of the frame wide.
 */
export function createOverlayItem(
  asset: MediaAsset,
  start: Seconds,
  { id, duration }: { id?: Id; duration?: Seconds } = {},
): OverlayMedia {
  const base = { id: id ?? newId(), assetId: asset.id, start, widthPercent: 25, margin: 20 };
  if (asset.kind === 'image') {
    return {
      type: 'image',
      ...base,
      duration: duration ?? DEFAULT_STILL_DURATION,
      position: 'top-right',
      opacity: 1,
    };
  }
  if (asset.kind === 'video' && asset.duration !== undefined) {
    return {
      type: 'video',
      ...base,
      in: 0,
      out: asset.duration,
      position: 'bottom-right',
      opacity: 1,
      muted: true,
      volume: 1,
    };
  }
  throw new EditError('Only a picture or a video can go over the video.');
}

/** SG86: a sound wave of an audio track (white, 60 % of the width, at the bottom). */
export function createSoundWave(
  start: Seconds,
  duration: Seconds,
  track: AudioTrackIndex,
  { id }: { id?: Id } = {},
): OverlayWave {
  return {
    type: 'wave',
    id: id ?? newId(),
    start,
    duration,
    track,
    colour: '#ffffff',
    position: 'bottom',
    widthPercent: 60,
    margin: 40,
    opacity: 1,
  };
}

// Two things can be over the video at once (a logo in a corner while a picture-in-picture plays):
// each is on one of two tracks, the one in front (`above`) drawn over the other. On one track
// items may touch but never overlap.

const overlap = (a: OverlayItem, b: OverlayItem): boolean =>
  a.id !== b.id &&
  a.start < b.start + overlayDuration(b) - EPSILON &&
  b.start < a.start + overlayDuration(a) - EPSILON;

/** On the other track; `above` is left out of the project when it is not used. */
function flipped<T extends OverlayItem>(item: T): T {
  const { above, ...rest } = item;
  return (above ? rest : { ...rest, above: true }) as T;
}

/** The item on the track it fits on: its own when it is free, else the other; refused if neither. */
export function fitOverlay<T extends OverlayItem>(others: readonly OverlayItem[], item: T): T {
  const taken = (above: boolean) =>
    others.some((o) => (o.above ?? false) === above && overlap(o, item));
  if (!taken(item.above ?? false)) return item;
  if (!taken(!item.above)) return flipped(item);
  throw new EditError(
    'Two pictures or videos are already over the video at that time. Move this one, or make one of them shorter.',
  );
}

/** The items as they are drawn: those behind first, those in front last. */
export function backToFront(items: readonly OverlayItem[]): OverlayItem[] {
  return [...items.filter((o) => !o.above), ...items.filter((o) => o.above)];
}

/** The items that show at the same time as this one, for some of it. */
export function overlappingOverlays(items: readonly OverlayItem[], id: Id): OverlayItem[] {
  const item = items.find((o) => o.id === id);
  return item ? items.filter((o) => overlap(o, item)) : [];
}

/**
 * The item in front goes behind, or the other way round. What overlaps it changes track with it
 * (and what overlaps that), so everything still fits.
 */
export function swapOverlayOrder(items: readonly OverlayItem[], id: Id): OverlayItem[] {
  const moving = new Set<Id>([id]);
  for (const next of moving) for (const o of overlappingOverlays(items, next)) moving.add(o.id);
  return items.map((o) => (moving.has(o.id) ? flipped(o) : o));
}

/** Plays only part of a video over the video (as V2 trims a clip). */
export function trimOverlayVideo(
  item: OverlayVideo,
  range: { in: Seconds; out: Seconds },
  asset: MediaAsset,
): OverlayVideo {
  const length = asset.duration ?? 0;
  if (range.in < 0) throw new EditError('The start point cannot be before 0.00 s.');
  if (range.out <= range.in) throw new EditError('The end point must be after the start point.');
  if (range.out > length + EPSILON) {
    throw new EditError(
      `The end point cannot be after the end of the clip (${length.toFixed(2)} s).`,
    );
  }
  return validateOverlay({ ...item, in: range.in, out: range.out });
}

/** Checks every setting of an item over the video; returns it when all is well. */
export function validateOverlay<T extends OverlayItem>(item: T): T {
  if (!(item.start >= 0)) throw new EditError('It cannot start before 0.00 s.');
  if (!(overlayDuration(item) >= MIN_DURATION - EPSILON)) {
    throw new EditError(`It must show for at least ${MIN_DURATION.toFixed(2)} s.`);
  }
  if (!POSITIONS.includes(item.position)) {
    throw new EditError('Choose one of the nine places on the screen.');
  }
  if (!(item.widthPercent >= 1 && item.widthPercent <= 100)) {
    throw new EditError('The width must be between 1 and 100 % of the video’s width.');
  }
  if (!(item.margin >= 0)) throw new EditError('The margin cannot be less than 0 pixels.');
  if (item.right !== undefined && !(Math.abs(item.right) <= 100)) {
    throw new EditError('Move right must be between −100 and 100 % of the screen’s width.');
  }
  if (item.down !== undefined && !(Math.abs(item.down) <= 100)) {
    throw new EditError('Move down must be between −100 and 100 % of the screen’s height.');
  }
  const moves = [item.entrance, item.exit].filter((m) => m !== undefined);
  if (moves.some((m) => !OVERLAY_MOVES.some(([value]) => value === m))) {
    throw new EditError('This movement is not available in this version of OneEditor.');
  }
  const moveSeconds = item.moveSeconds ?? DEFAULT_MOVE_SECONDS;
  if (moves.length && !(moveSeconds >= MIN_DURATION - EPSILON)) {
    throw new EditError(`The movement must last at least ${MIN_DURATION.toFixed(2)} s.`);
  }
  if (moves.length * moveSeconds > overlayDuration(item) + EPSILON) {
    throw new EditError('The entrance and exit are longer than it is shown. Make them shorter.');
  }
  if (item.type === 'wave') {
    if (!/^#[0-9a-f]{6}$/i.test(item.colour)) throw new EditError('Choose a colour.');
    if (![0, 1, 2, 3].includes(item.track)) {
      throw new EditError('Choose the music, voiceover or a sound effects track.');
    }
  }
  if (!(item.opacity >= 0 && item.opacity <= 1)) {
    throw new EditError('Opacity must be between 0 % and 100 %.');
  }
  const fadeIn = item.fadeIn ?? 0;
  const fadeOut = item.fadeOut ?? 0;
  if (!(fadeIn >= 0 && fadeOut >= 0)) throw new EditError('Fades cannot be negative.');
  if (fadeIn + fadeOut > overlayDuration(item) + EPSILON) {
    throw new EditError('The fades are longer than it is shown. Make them shorter.');
  }
  if (item.type === 'video' && !(item.volume >= 0 && item.volume <= 2)) {
    throw new EditError('Volume must be between 0 % and 200 %.');
  }
  return item;
}
