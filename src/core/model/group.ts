// SG87: a group of captions and items over the video (a lower third: a panel picture and two
// lines of words) moves, is timed and fades as one. Pure functions on the project: they return a
// new project and never change the one given.
import { EditError } from './errors.ts';
import { fitOverlay, overlayDuration, validateOverlay } from './overlay.ts';
import type { Seconds } from './time.ts';
import { setItemDuration } from './timeline.ts';
import type { Id, OverlayItem, Project, TextItem } from './types.ts';

const EPSILON = 1e-9;

/** The group an item (a caption, subtitle, credits or an item over the video) is in, if any. */
export function groupOf(p: Project, id: Id): Id | undefined {
  return (
    p.timeline.text.find((t) => t.id === id)?.group ??
    p.timeline.overlay?.find((o) => o.id === id)?.group
  );
}

/** The items of the group: those on the text track and those over the video. */
export function groupMembers(p: Project, group: Id): { text: TextItem[]; overlay: OverlayItem[] } {
  return {
    text: p.timeline.text.filter((t) => t.group === group),
    overlay: (p.timeline.overlay ?? []).filter((o) => o.group === group),
  };
}

/** The project with its text and overlay tracks changed: each changed overlay is checked and fitted. */
function withChanged(
  p: Project,
  text: (t: TextItem) => TextItem,
  overlay: (o: OverlayItem) => OverlayItem,
  group: Id,
): Project {
  const texts = p.timeline.text.map((t) => (t.group === group ? text(t) : t));
  const before = p.timeline.overlay ?? [];
  const changed = before.map((o) => (o.group === group ? validateOverlay(overlay(o)) : o));
  // Each moved item must still fit on one of the two tracks with the others where they now are.
  const fitted = changed.map((o) =>
    o.group === group
      ? fitOverlay(
          changed.filter((x) => x.id !== o.id),
          o,
        )
      : o,
  );
  const timeline: Project['timeline'] = { ...p.timeline, text: texts, overlay: fitted };
  if (!fitted.length) delete timeline.overlay;
  return { ...p, timeline };
}

/** Moves every item of the group by `delta` seconds (none may start before 0). */
export function shiftGroup(p: Project, group: Id, delta: Seconds): Project {
  const { text, overlay } = groupMembers(p, group);
  if ([...text, ...overlay].some((i) => i.start + delta < -EPSILON)) {
    throw new EditError('The group cannot start before 0.00 s.');
  }
  const at = (start: Seconds) => Math.max(0, start + delta);
  return withChanged(
    p,
    (t) => ({ ...t, start: at(t.start) }),
    (o) => ({ ...o, start: at(o.start) }),
    group,
  );
}

/**
 * Every item of the group shows `delta` seconds longer (or shorter), so they still end together
 * as they did. A video over the video keeps its own length (it is trimmed instead).
 */
export function lengthenGroup(p: Project, group: Id, delta: Seconds): Project {
  return withChanged(
    p,
    (t) => setItemDuration(t, t.duration + delta),
    (o) => (o.type === 'video' ? o : { ...o, duration: overlayDuration(o) + delta }),
    group,
  );
}

/** Every item of the group fades in and out for the same time (0: no fade). */
export function fadeGroup(p: Project, group: Id, fades: { in: Seconds; out: Seconds }): Project {
  if (!(fades.in >= 0 && fades.out >= 0)) throw new EditError('Fades cannot be negative.');
  return withChanged(
    p,
    (t) => {
      if (fades.in + fades.out > t.duration + EPSILON) {
        throw new EditError('The fades are longer than the text is shown. Make them shorter.');
      }
      return { ...t, fadeIn: fades.in, fadeOut: fades.out };
    },
    (o) => {
      const next = { ...o };
      delete next.fadeIn;
      delete next.fadeOut;
      return {
        ...next,
        ...(fades.in ? { fadeIn: fades.in } : {}),
        ...(fades.out ? { fadeOut: fades.out } : {}),
      };
    },
    group,
  );
}

/** Puts `other` in the same group as `id` (a new group if neither is in one), or takes it out. */
export function setGrouped(
  p: Project,
  id: Id,
  other: Id,
  together: boolean,
  newGroup: Id,
): Project {
  const exists = (x: Id) =>
    p.timeline.text.some((t) => t.id === x) || (p.timeline.overlay ?? []).some((o) => o.id === x);
  if (!exists(id) || !exists(other) || id === other) {
    throw new EditError('This item could not be found. It may already have been deleted.');
  }
  const mine = groupOf(p, id);
  const theirs = groupOf(p, other);
  const set = <T extends { id: Id; group?: Id }>(
    item: T,
    change: (item: T) => Id | undefined,
  ): T => {
    const group = change(item);
    const next = { ...item };
    delete next.group;
    return group ? { ...next, group } : next;
  };
  let change: <T extends { id: Id; group?: Id }>(item: T) => Id | undefined;
  if (together) {
    const group = mine ?? theirs ?? newGroup;
    change = (item) =>
      item.id === id || item.id === other || (theirs && item.group === theirs) ? group : item.group;
  } else {
    // Taken out; a group left with one item is no group.
    const left = theirs
      ? [...p.timeline.text, ...(p.timeline.overlay ?? [])].filter(
          (i) => i.group === theirs && i.id !== other,
        )
      : [];
    change = (item) =>
      item.id === other || (left.length < 2 && item.group === theirs) ? undefined : item.group;
  }
  const overlay = (p.timeline.overlay ?? []).map((o) => set(o, change));
  const timeline: Project['timeline'] = {
    ...p.timeline,
    text: p.timeline.text.map((t) => set(t, change)),
    overlay,
  };
  if (!overlay.length) delete timeline.overlay;
  return { ...p, timeline };
}
