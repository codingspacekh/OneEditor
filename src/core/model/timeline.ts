// Timeline rules (V2, V3, V12, V14). Pure functions: they return new objects and never
// change the ones they are given.
import { EditError } from './errors.ts';
import type { Seconds } from './time.ts';
import { volumeChangesWithin } from './volume-changes.ts';
import type {
  ClipFade,
  ClipTurn,
  AudioItem,
  Id,
  ImageClip,
  MainItem,
  MediaAsset,
  SpeedRamp,
  TextItem,
  TitleSlide,
  VideoClip,
} from './types.ts';

/** Shortest item allowed on any track. */
export const MIN_DURATION: Seconds = 0.1;
export const MIN_SPEED = 0.25;
export const MAX_SPEED = 4;
/** SG85: a clip without sound (or with its sound removed) may play up to this fast (time-lapse). */
export const MAX_SPEED_SILENT = 16;
const EPSILON = 1e-9;

export interface LaidOutItem {
  item: MainItem;
  start: Seconds;
  end: Seconds;
}

export function itemDuration(item: MainItem): Seconds {
  return item.type === 'video' ? (item.out - item.in) / item.speed : item.duration;
}

/** Start and end of every main-track item: they play one after another with no gaps. */
/** How long item `index` overlaps the one before it (its transition; never longer than either). */
export function transitionOverlap(items: readonly MainItem[], index: number): Seconds {
  const item = items[index];
  const before = items[index - 1];
  if (!item?.transitionIn || !before) return 0;
  return Math.min(item.transitionIn.duration, itemDuration(before), itemDuration(item));
}

/** Where each item sits on the main track; a transition starts an item before the last one ends. */
export function layoutMain(items: readonly MainItem[]): LaidOutItem[] {
  let end = 0;
  return items.map((item, index) => {
    const start = end - transitionOverlap(items, index);
    end = start + itemDuration(item);
    return { item, start, end };
  });
}

export function mainTrackDuration(items: readonly MainItem[]): Seconds {
  return layoutMain(items).at(-1)?.end ?? 0;
}

export function findMainItemAt(
  items: readonly MainItem[],
  time: Seconds,
): { index: number; offset: Seconds } | null {
  const layout = layoutMain(items);
  const index = layout.findIndex((l) => time >= l.start && time < l.end);
  return index < 0 ? null : { index, offset: time - layout[index]!.start };
}

/**
 * V3 "Insert at the playhead": where a new item goes. At the start of an item (within one
 * `frame`), before it; inside an item, after it; past the last item (or on an empty track), at
 * the end. During a transition the playhead is in the item going out, so the new item goes
 * before the one coming in.
 */
export function insertIndexAt(items: readonly MainItem[], time: Seconds, frame: Seconds): number {
  const layout = layoutMain(items);
  const atStart = layout.findIndex((l) => Math.abs(time - l.start) <= frame + EPSILON);
  if (atStart >= 0) return atStart;
  const hit = findMainItemAt(items, time);
  return hit ? hit.index + 1 : items.length;
}

export function trimVideo(
  clip: VideoClip,
  range: { in: Seconds; out: Seconds },
  asset: MediaAsset,
): VideoClip {
  const length = asset.duration ?? 0;
  if (range.in < 0) throw new EditError('The start point cannot be before 0.00 s.');
  if (range.out <= range.in) throw new EditError('The end point must be after the start point.');
  if (range.out > length + EPSILON) {
    throw new EditError(
      `The end point cannot be after the end of the clip (${length.toFixed(2)} s).`,
    );
  }
  assertMinDuration((range.out - range.in) / clip.speed);
  return { ...clip, in: range.in, out: range.out };
}

/**
 * One speed for the whole clip (V14); it replaces a speed ramp. Up to 4× with sound; SG85: a
 * clip that is `silent` (no sound, or its sound removed) up to 16×.
 */
export function setVideoSpeed(clip: VideoClip, speed: number, silent = false): VideoClip {
  if (!(speed >= MIN_SPEED && speed <= MAX_SPEED_SILENT)) {
    const max = silent ? MAX_SPEED_SILENT : MAX_SPEED;
    throw new EditError(`Speed must be between ${MIN_SPEED}× and ${max}×.`);
  }
  if (speed > MAX_SPEED && !silent) {
    throw new EditError(
      `Above ${MAX_SPEED}× a clip plays without sound: tick Remove sound first (on the Audio tab), or choose ${MAX_SPEED}× or less.`,
    );
  }
  assertMinDuration((clip.out - clip.in) / speed);
  const changed: VideoClip = { ...clip, speed };
  delete changed.ramp;
  return changed;
}

/**
 * SG51: the speed glides from `ramp.from` to `ramp.to` across the clip; `speed` becomes their
 * average, so the clip's length is still (out − in) / speed. Equal speeds, or null, leave one
 * speed (null keeps the average).
 */
export function setSpeedRamp(clip: VideoClip, ramp: SpeedRamp | null): VideoClip {
  const plain: VideoClip = { ...clip };
  delete plain.ramp;
  if (!ramp) return plain;
  const ok = (v: number) => v >= MIN_SPEED && v <= MAX_SPEED_SILENT;
  if (!(ok(ramp.from) && ok(ramp.to))) {
    throw new EditError(`A speed ramp must go between ${MIN_SPEED}× and ${MAX_SPEED_SILENT}×.`);
  }
  const speed = (ramp.from + ramp.to) / 2;
  assertMinDuration((clip.out - clip.in) / speed);
  if (Math.abs(ramp.from - ramp.to) < EPSILON) return { ...plain, speed: ramp.from };
  return { ...plain, speed, ramp: { from: ramp.from, to: ramp.to } };
}

/** SG51: how fast the clip plays `offset` seconds after its start (timeline time). */
export function rampSpeedAt(clip: VideoClip, offset: Seconds): number {
  if (!clip.ramp) return clip.speed;
  const { from, to } = clip.ramp;
  return from + ((to - from) * offset) / itemDuration(clip);
}

/** SG51: the seconds of the source played `offset` seconds after the clip's start (from `in`). */
export function rampSourceTime(clip: VideoClip, offset: Seconds): Seconds {
  if (!clip.ramp) return offset * clip.speed;
  const { from, to } = clip.ramp;
  return from * offset + ((to - from) * offset * offset) / (2 * itemDuration(clip));
}

export function setItemDuration<T extends ImageClip | TitleSlide | TextItem>(
  item: T,
  duration: Seconds,
): T {
  assertMinDuration(duration);
  return { ...item, duration };
}

/** Splits a main-track item `offset` seconds after its start (timeline time). */
export function splitMainItem(
  item: MainItem,
  offset: Seconds,
  [idA, idB]: [Id, Id],
): [MainItem, MainItem] {
  assertMinDuration(offset);
  assertMinDuration(itemDuration(item) - offset);
  // Filters stay on both parts; the fade in, transition and pan & zoom belong to the start,
  // the fade out to the end.
  const rest = { ...item };
  delete rest.transitionIn;
  delete rest.panZoom;
  const first = item.fade ? { fade: { ...item.fade, out: 0 } } : {};
  const second = item.fade ? { fade: { ...item.fade, in: 0 } } : {};
  if (item.type === 'video' && rest.type === 'video') {
    const cut = item.in + rampSourceTime(item, offset);
    if (item.ramp) {
      // SG51: each part ramps on from where the other stops.
      const middle = rampSpeedAt(item, offset);
      const part = (clip: VideoClip, from: number, to: number): VideoClip =>
        setSpeedRamp({ ...clip, speed: (from + to) / 2 }, { from, to });
      return [
        part({ ...item, ...first, id: idA, out: cut }, item.ramp.from, middle),
        part({ ...rest, ...second, id: idB, in: cut }, middle, item.ramp.to),
      ];
    }
    return [
      { ...item, ...first, id: idA, out: cut },
      { ...rest, ...second, id: idB, in: cut },
    ];
  }
  if (item.type === 'video' || rest.type === 'video') throw new Error('unreachable');
  return [
    { ...item, ...first, id: idA, duration: offset },
    { ...rest, ...second, id: idB, duration: item.duration - offset },
  ];
}

/** The look of two joined parts: the first part's, with the second part's fade out. */
function joinedLook(a: MainItem, b: MainItem): { fade?: ClipFade } {
  return a.fade || b.fade
    ? {
        fade: {
          in: a.fade?.in ?? 0,
          out: b.fade?.out ?? 0,
          colour: a.fade?.colour ?? b.fade?.colour ?? 'black',
        },
      }
    : {};
}

/** Joins two neighbouring parts that came from splitting the same piece. Keeps the first id. */
export function joinMainItems(a: MainItem, b: MainItem): MainItem {
  const sameFilters = JSON.stringify(a.effects ?? []) === JSON.stringify(b.effects ?? []);
  if (sameFilters && a.type === 'video' && b.type === 'video' && continuesVideo(a, b)) {
    const joined: VideoClip = { ...a, ...joinedLook(a, b), out: b.out };
    // SG51: two parts of one ramp are that ramp again.
    return a.ramp && b.ramp
      ? setSpeedRamp(
          { ...joined, speed: (a.ramp.from + b.ramp.to) / 2 },
          { from: a.ramp.from, to: b.ramp.to },
        )
      : joined;
  }
  if (
    sameFilters &&
    a.type === 'image' &&
    b.type === 'image' &&
    a.assetId === b.assetId &&
    sameTurn(a, b)
  ) {
    return { ...a, ...joinedLook(a, b), duration: a.duration + b.duration };
  }
  if (sameFilters && a.type === 'title' && b.type === 'title' && sameTitle(a, b)) {
    return { ...a, ...joinedLook(a, b), duration: a.duration + b.duration };
  }
  throw new EditError(
    'Only parts of the same clip that were split can be joined. Clips placed one after another are already joined (spliced).',
  );
}

/** How long a music or voiceover clip plays on the timeline. */
export function audioDuration(item: AudioItem): Seconds {
  return (item.out - item.in) / (item.speed ?? 1);
}

/** V13: a sound's speed, like a video clip's (V14); 1× is stored as no speed. */
export function setAudioSpeed(item: AudioItem, speed: number): AudioItem {
  if (!(speed >= MIN_SPEED && speed <= MAX_SPEED)) {
    throw new EditError(`Speed must be between ${MIN_SPEED}× and ${MAX_SPEED}×.`);
  }
  assertMinDuration((item.out - item.in) / speed);
  const changed: AudioItem = { ...item, speed };
  if (speed === 1) delete changed.speed;
  return changed;
}

/** Splits a sound `offset` seconds after its start (timeline time). */
export function splitAudioItem(
  item: AudioItem,
  offset: Seconds,
  [idA, idB]: [Id, Id],
): [AudioItem, AudioItem] {
  assertMinDuration(offset);
  assertMinDuration(audioDuration(item) - offset);
  const cut = item.in + offset * (item.speed ?? 1);
  const at = item.start + offset;
  return [
    withVolumeChanges({ ...item, id: idA, out: cut, fadeOut: 0 }, item.start, at),
    withVolumeChanges(
      { ...item, id: idB, start: at, in: cut, fadeIn: 0 },
      at,
      item.start + audioDuration(item),
    ),
  ];
}

/** V13: a part of a split sound keeps the volume changes heard on it (none: not saved). */
function withVolumeChanges(part: AudioItem, start: Seconds, end: Seconds): AudioItem {
  if (!part.volumeChanges) return part;
  const kept = volumeChangesWithin(part.volumeChanges, start, end);
  if (kept.length) return { ...part, volumeChanges: kept };
  const copy = { ...part };
  delete copy.volumeChanges;
  return copy;
}

/** Joins two sounds that came from splitting one and still play one after the other. */
export function joinAudioItems(a: AudioItem, b: AudioItem): AudioItem {
  const continues =
    a.assetId === b.assetId &&
    (a.speed ?? 1) === (b.speed ?? 1) &&
    a.volume === b.volume &&
    a.duck === b.duck &&
    Math.abs(a.out - b.in) < EPSILON &&
    Math.abs(a.start + audioDuration(a) - b.start) < EPSILON;
  if (!continues) {
    throw new EditError(
      'Only parts of the same sound that were split, and still play one after the other, can be joined.',
    );
  }
  const joined: AudioItem = { ...a, out: b.out, fadeOut: b.fadeOut };
  // V13: the volume changes of both parts, each once, in time order.
  const changes = [...(a.volumeChanges ?? []), ...(b.volumeChanges ?? [])]
    .filter((c, i, all) => all.findIndex((o) => JSON.stringify(o) === JSON.stringify(c)) === i)
    .sort((x, y) => x.from - y.from);
  if (changes.length) joined.volumeChanges = changes;
  return joined;
}

/** V13: Video mode's audio tracks, top to bottom (types.ts AudioTracks). */
export const AUDIO_TRACK_COUNT = 4;
export const AUDIO_TRACK_NAMES = ['Music', 'Voiceover', 'Effects 1', 'Effects 2'] as const;
/** Where "Move to …" puts a sound. */
export const AUDIO_TRACK_PLACES = [
  'music track',
  'voiceover track',
  'effects track 1',
  'effects track 2',
] as const;

/** Items on one audio track may touch but must not overlap. */
export function assertFitsInTrack(track: readonly AudioItem[], item: AudioItem): void {
  const end = item.start + audioDuration(item);
  const clash = track.find(
    (o) =>
      o.id !== item.id &&
      item.start < o.start + audioDuration(o) - EPSILON &&
      o.start < end - EPSILON,
  );
  if (clash) {
    throw new EditError(
      'This audio overlaps another clip on the same track. Move it or use the other track.',
    );
  }
}

function continuesVideo(a: VideoClip, b: VideoClip): boolean {
  return (
    a.assetId === b.assetId &&
    sameTurn(a, b) &&
    sameSpeed(a, b) &&
    a.muted === b.muted &&
    a.volume === b.volume &&
    Math.abs(a.out - b.in) < EPSILON
  );
}

/** The same speed, or (SG51) one ramp: the second part starts as fast, and speeds up as fast. */
function sameSpeed(a: VideoClip, b: VideoClip): boolean {
  if (!a.ramp && !b.ramp) return a.speed === b.speed;
  if (!a.ramp || !b.ramp) return false;
  const slope = (c: VideoClip & { ramp: SpeedRamp }) => (c.ramp.to - c.ramp.from) / itemDuration(c);
  return (
    Math.abs(a.ramp.to - b.ramp.from) < 1e-6 &&
    Math.abs(
      slope(a as VideoClip & { ramp: SpeedRamp }) - slope(b as VideoClip & { ramp: SpeedRamp }),
    ) < 1e-6
  );
}

/** V19: both parts are turned and flipped the same way. */
function sameTurn(a: ClipTurn, b: ClipTurn): boolean {
  return (a.turn ?? 0) === (b.turn ?? 0) && !a.flipH === !b.flipH && !a.flipV === !b.flipV;
}

function sameTitle(a: TitleSlide, b: TitleSlide): boolean {
  return (
    a.text === b.text &&
    JSON.stringify(a.background) === JSON.stringify(b.background) &&
    JSON.stringify(a.style) === JSON.stringify(b.style)
  );
}

function assertMinDuration(duration: Seconds): void {
  if (duration < MIN_DURATION - EPSILON) {
    throw new EditError(
      `A clip or part of a clip must last at least ${MIN_DURATION.toFixed(2)} s.`,
    );
  }
}
