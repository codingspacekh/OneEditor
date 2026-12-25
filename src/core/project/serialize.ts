// P1: reading and writing .mve project files (JSON).
import { ProjectFileError } from '../model/errors.ts';
import type { Project } from '../model/types.ts';
import { AUDIO_TRACK_COUNT } from '../model/timeline.ts';
import { CURRENT_SCHEMA, DAMAGED, migrate, type ProjectDocument } from './migrate.ts';

export function serializeProject(project: Project): string {
  return `${JSON.stringify(project, null, 2)}\n`;
}

export function deserializeProject(text: string): Project {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new ProjectFileError(DAMAGED);
  }
  if (!isObject(raw)) throw new ProjectFileError(DAMAGED);
  const doc = migrate(raw);
  if (!isProject(doc)) throw new ProjectFileError(DAMAGED);
  return doc;
}

// ---- shape checks: enough to refuse files that are not projects or are damaged ----

type Obj = Record<string, unknown>;
const isObject = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isString = (v: unknown): v is string => typeof v === 'string';
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const has = (o: Obj, keys: string[], check: (v: unknown) => boolean) =>
  keys.every((k) => check(o[k]));
const listOf = (v: unknown, check: (item: Obj) => boolean) =>
  Array.isArray(v) && v.every((item) => isObject(item) && check(item));

function isProject(doc: ProjectDocument): doc is ProjectDocument & Project {
  const { settings, timeline } = doc;
  return (
    doc.schemaVersion === CURRENT_SCHEMA &&
    isString(doc.name) &&
    isObject(settings) &&
    has(settings, ['width', 'height', 'fps'], isNumber) &&
    has(settings, ['aspect', 'background'], isString) &&
    (settings.fit === undefined || isString(settings.fit)) &&
    listOf(doc.media, isMediaAsset) &&
    isObject(timeline) &&
    listOf(timeline.main, isMainItem) &&
    listOf(timeline.text, isTextItem) &&
    Array.isArray(timeline.audio) &&
    timeline.audio.length >= 2 &&
    timeline.audio.length <= AUDIO_TRACK_COUNT &&
    timeline.audio.every((track) => listOf(track, isAudioItem)) &&
    (timeline.overlay === undefined || listOf(timeline.overlay, isOverlayItem)) &&
    (doc.audioMode === undefined || isAudioMode(doc.audioMode))
  );
}

function isAudioMode(a: unknown): boolean {
  return (
    isObject(a) &&
    isNumber(a.rate) &&
    listOf(
      a.tracks,
      (t) =>
        has(t, ['id', 'name'], isString) &&
        has(t, ['gain', 'pan'], isNumber) &&
        [t.bits, t.channels].every((n) => n === undefined || isNumber(n)) &&
        listOf(
          t.clips,
          (c) =>
            has(c, ['id', 'file'], isString) &&
            isNumber(c.offset) &&
            [c.in, c.out].every((n) => n === undefined || isNumber(n)),
        ),
    )
  );
}

function isMediaAsset(m: Obj): boolean {
  return (
    has(m, ['id', 'path'], isString) &&
    ['video', 'image', 'audio'].includes(m.kind as string) &&
    (m.duration === undefined || isNumber(m.duration)) &&
    (m.hasAudio === undefined || typeof m.hasAudio === 'boolean') &&
    (m.soundEffect === undefined || isString(m.soundEffect))
  );
}

function isMainItem(m: Obj): boolean {
  if (!isString(m.id) || !hasValidLook(m)) return false;
  switch (m.type) {
    case 'video':
      return (
        isString(m.assetId) &&
        hasValidTurn(m) &&
        has(m, ['in', 'out', 'speed', 'volume'], isNumber) &&
        typeof m.muted === 'boolean' &&
        // SG51: a speed ramp (absent in older files).
        (m.ramp === undefined || (isObject(m.ramp) && has(m.ramp, ['from', 'to'], isNumber)))
      );
    case 'image':
      return isString(m.assetId) && isNumber(m.duration) && hasValidTurn(m);
    case 'title':
      return (
        isString(m.text) && isNumber(m.duration) && isObject(m.background) && isObject(m.style)
      );
    default:
      return false;
  }
}

/** V19: an optional turn of a quarter, half or three quarters, and flips (absent in older files). */
function hasValidTurn(m: Obj): boolean {
  const flag = (f: unknown) => f === undefined || typeof f === 'boolean';
  return (
    (m.turn === undefined || [90, 180, 270].includes(m.turn as number)) &&
    flag(m.flipH) &&
    flag(m.flipV)
  );
}

/** Optional M7 settings: fade, filters, pan & zoom, transition (absent in older files). */
function hasValidLook(m: Obj): boolean {
  const optional = (value: unknown, check: (o: Obj) => boolean) =>
    value === undefined || (isObject(value) && check(value as Obj));
  const frame = (f: unknown) => isObject(f) && has(f as Obj, ['zoom', 'x', 'y'], isNumber);
  return (
    optional(
      m.fade,
      (f) => has(f, ['in', 'out'], isNumber) && ['black', 'white'].includes(f.colour as string),
    ) &&
    (m.effects === undefined ||
      (Array.isArray(m.effects) &&
        m.effects.every(
          (e) =>
            isObject(e) &&
            isString((e as Obj).effectId) &&
            isObject((e as Obj).params) &&
            Object.values((e as Obj).params as Obj).every(isNumber),
        ))) &&
    optional(
      m.panZoom,
      (z) =>
        frame(z.from) &&
        frame(z.to) &&
        [z.start, z.end].every((t) => t === undefined || isNumber(t)),
    ) &&
    optional(m.transitionIn, (t) => isString(t.effectId) && isNumber(t.duration))
  );
}

function isTextItem(t: Obj): boolean {
  return (
    ['caption', 'subtitle', 'credits'].includes(t.kind as string) &&
    has(t, ['id', 'text'], isString) &&
    has(t, ['start', 'duration'], isNumber) &&
    isObject(t.style) &&
    // SG87: a group (absent in older files).
    (t.group === undefined || isString(t.group))
  );
}

/** V20: a picture or video over the video (absent in older files). */
function isOverlayItem(o: Obj): boolean {
  const kind =
    o.type === 'image'
      ? isNumber(o.duration) && isString(o.assetId)
      : o.type === 'video'
        ? has(o, ['in', 'out', 'volume'], isNumber) &&
          typeof o.muted === 'boolean' &&
          isString(o.assetId)
        : // SG86: a sound wave of an audio track.
          o.type === 'wave' &&
          isNumber(o.duration) &&
          [0, 1, 2, 3].includes(o.track as number) &&
          isString(o.colour);
  const optional = (v: unknown, check: (v: unknown) => boolean) => v === undefined || check(v);
  return (
    kind &&
    has(o, ['id', 'position'], isString) &&
    has(o, ['start', 'widthPercent', 'margin', 'opacity'], isNumber) &&
    [o.fadeIn, o.fadeOut].every((n) => n === undefined || isNumber(n)) &&
    (o.above === undefined || typeof o.above === 'boolean') &&
    // SG83, SG49, SG87 (absent in older files).
    [o.right, o.down, o.moveSeconds].every((n) => optional(n, isNumber)) &&
    [o.entrance, o.exit, o.group].every((n) => optional(n, isString))
  );
}

function isAudioItem(a: Obj): boolean {
  return (
    has(a, ['id', 'assetId'], isString) &&
    has(a, ['start', 'in', 'out', 'volume', 'fadeIn', 'fadeOut'], isNumber) &&
    (a.duck === undefined || typeof a.duck === 'boolean') &&
    // SG46: what the music is lowered under (absent in older files).
    (a.duckUnder === undefined || ['clips', 'both'].includes(a.duckUnder as string)) &&
    (a.speed === undefined || isNumber(a.speed)) &&
    (a.volumeChanges === undefined || listOf(a.volumeChanges, isVolumeChange))
  );
}

/** V13: a volume change inside a sound (absent in older files). */
function isVolumeChange(c: Obj): boolean {
  return has(c, ['from', 'to', 'volume'], isNumber) && (c.ramp === undefined || isNumber(c.ramp));
}
