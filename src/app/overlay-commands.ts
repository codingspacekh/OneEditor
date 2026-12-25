// V20: editing commands for pictures and videos over the video (P4): each is one undo step. The
// rules live in core/model/overlay.ts. The overlay track is left out of the project while empty.
import { EditError } from '../core/model/errors.ts';
import {
  fitOverlay,
  swapOverlayOrder,
  trimOverlayVideo,
  validateOverlay,
} from '../core/model/overlay.ts';
import type { Seconds } from '../core/model/time.ts';
import { mainTrackDuration, MIN_DURATION } from '../core/model/timeline.ts';
import type {
  AudioTrackIndex,
  Id,
  OverlayItem,
  OverlayMove,
  OverlayPlacement,
  Project,
} from '../core/model/types.ts';
import { newId } from '../core/model/factory.ts';
import { fadeGroup, lengthenGroup, setGrouped, shiftGroup } from '../core/model/group.ts';
import type { Command } from './history.ts';

const GONE = 'This item could not be found. It may already have been deleted.';

export function addOverlayItem(item: OverlayItem): Command {
  return {
    label: 'Add over the video',
    apply: (p) => {
      // SG86: a sound wave is drawn from an audio track, not from a file.
      if (item.type !== 'wave') {
        const asset = p.media.find((m) => m.id === item.assetId);
        if (!asset) throw new EditError('Import the file into the media bin first.');
        if (asset.kind !== item.type) {
          throw new EditError('Only a picture or a video can go over the video.');
        }
      }
      const track = p.timeline.overlay ?? [];
      return withOverlay(p, [...track, fitOverlay(track, validateOverlay(item))]);
    },
  };
}

/** When it appears (typed to 0.01 s, or dragged along its track). */
export function moveOverlayItem(id: Id, start: Seconds): Command {
  return {
    label: 'Move',
    apply: (p) => {
      if (!(start >= 0)) throw new EditError('It cannot start before 0.00 s.');
      // SG87: in a group, the whole group moves.
      const item = (p.timeline.overlay ?? []).find((o) => o.id === id);
      if (item?.group) return shiftGroup(p, item.group, start - item.start);
      return updateOverlay(p, id, (o) => ({ ...o, start }));
    },
  };
}

/** How long a picture shows. */
export function setOverlayDuration(id: Id, duration: Seconds): Command {
  return {
    label: 'Change duration',
    apply: (p) => {
      const item = (p.timeline.overlay ?? []).find((o) => o.id === id);
      if (item?.type === 'video') {
        throw new EditError('Use trim to change the length of a video over the video.');
      }
      // SG87: in a group, every item shows as much longer (or shorter).
      if (item?.group) return lengthenGroup(p, item.group, duration - item.duration);
      return updateOverlay(p, id, (o) => ({ ...o, duration }));
    },
  };
}

/** Plays only part of a video over the video. */
export function trimOverlay(id: Id, range: { in: Seconds; out: Seconds }): Command {
  return {
    label: 'Trim',
    apply: (p) =>
      updateOverlay(p, id, (item) => {
        if (item.type !== 'video') {
          throw new EditError('A picture is not trimmed. Change its duration instead.');
        }
        const asset = p.media.find((m) => m.id === item.assetId);
        if (!asset) throw new EditError('Import the file into the media bin first.');
        return trimOverlayVideo(item, range, asset);
      }),
  };
}

/** Its width (% of the frame), one of the nine places and the margin. */
export function setOverlayPlacement(id: Id, change: Partial<OverlayPlacement>): Command {
  return {
    label: 'Change place and size',
    apply: (p) =>
      updateOverlay(p, id, (item) => {
        const next = { ...item, ...change };
        // SG83: not moved is not saved (so older versions open the project as before).
        if (next.right === 0) delete next.right;
        if (next.down === 0) delete next.down;
        return next;
      }),
  };
}

/**
 * SG49: how it comes in and goes out (null: it just appears or goes) and how long that takes.
 * Unused settings are not saved.
 */
export function setOverlayMotion(
  id: Id,
  change: {
    entrance?: OverlayMove | null;
    exit?: OverlayMove | null;
    moveSeconds?: Seconds;
  },
): Command {
  return {
    label: 'Change movement',
    apply: (p) =>
      updateOverlay(p, id, (item) => {
        const next = { ...item };
        for (const key of ['entrance', 'exit', 'moveSeconds'] as const) {
          if (!(key in change)) continue;
          const value = change[key];
          delete next[key];
          if (value !== null && value !== undefined) Object.assign(next, { [key]: value });
        }
        if (!next.entrance && !next.exit) delete next.moveSeconds;
        return next;
      }),
  };
}

/** SG86: which audio track a sound wave draws, and its colour. */
export function setSoundWave(
  id: Id,
  change: { track?: AudioTrackIndex; colour?: string },
): Command {
  return {
    label: 'Change sound wave',
    apply: (p) =>
      updateOverlay(p, id, (item) => {
        if (item.type !== 'wave')
          throw new EditError('Only a sound wave has a track and a colour.');
        return { ...item, ...change };
      }),
  };
}

/**
 * SG87: moves, times and fades `other` with this one (a lower third's panel and its two lines),
 * or no longer. Captions, subtitles and items over the video can be grouped.
 */
export function groupWith(id: Id, other: Id, together: boolean, group: Id = newId()): Command {
  return {
    label: together ? 'Group' : 'Ungroup',
    apply: (p) => setGrouped(p, id, other, together, group),
  };
}

/** Of two that show at once, which is in front: this one goes behind, or comes in front. */
export function swapOverlay(id: Id, inFront = false): Command {
  return {
    label: inFront ? 'Bring in front' : 'Put behind',
    apply: (p) => {
      const track = p.timeline.overlay ?? [];
      if (!track.some((o) => o.id === id)) throw new EditError(GONE);
      return withOverlay(p, swapOverlayOrder(track, id));
    },
  };
}

/** 1 = solid, 0.5 = half see-through. */
export function setOverlayOpacity(id: Id, opacity: number): Command {
  return {
    label: 'Change opacity',
    apply: (p) => updateOverlay(p, id, (item) => ({ ...item, opacity })),
  };
}

/** Fades in and out; 0 and 0 removes the fades. */
export function setOverlayFades(id: Id, fades: { in: Seconds; out: Seconds }): Command {
  return {
    label: 'Change fade',
    apply: (p) => {
      // SG87: in a group, every item fades the same.
      const group = (p.timeline.overlay ?? []).find((o) => o.id === id)?.group;
      if (group) return fadeGroup(p, group, fades);
      return updateOverlay(p, id, (item) => {
        const next = { ...item };
        delete next.fadeIn;
        delete next.fadeOut;
        return {
          ...next,
          ...(fades.in !== 0 ? { fadeIn: fades.in } : {}),
          ...(fades.out !== 0 ? { fadeOut: fades.out } : {}),
        };
      });
    },
  };
}

/** A video over the video's own sound: on or off, and how loud (0–200 %). */
export function setOverlaySound(id: Id, change: { muted?: boolean; volume?: number }): Command {
  return {
    label:
      change.muted === false
        ? 'Turn sound on'
        : change.muted === true
          ? 'Remove sound'
          : 'Change volume',
    apply: (p) =>
      updateOverlay(p, id, (item) => {
        if (item.type !== 'video') throw new EditError('Only a video over the video has sound.');
        return { ...item, ...change };
      }),
  };
}

/** A picture (a logo) shown from the start to the end of the video. */
export function showOverlayForWholeVideo(id: Id): Command {
  return {
    label: 'Show for the whole video',
    apply: (p) => {
      const length = mainTrackDuration(p.timeline.main);
      if (length < MIN_DURATION) throw new EditError('Add a clip to the timeline first.');
      return updateOverlay(p, id, (item) => {
        if (item.type === 'video') {
          throw new EditError('A video over the video plays for its own length. Trim it instead.');
        }
        return { ...item, start: 0, duration: length };
      });
    },
  };
}

// ---- helpers ----

function updateOverlay(p: Project, id: Id, change: (item: OverlayItem) => OverlayItem): Project {
  const track = p.timeline.overlay ?? [];
  const old = track.find((o) => o.id === id);
  if (!old) throw new EditError(GONE);
  const changed = fitOverlay(track, validateOverlay(change(old)));
  return withOverlay(
    p,
    track.map((o) => (o.id === id ? changed : o)),
  );
}

/** The overlay track, left out of the project when it is empty (so older versions open it). */
export function withOverlay(p: Project, overlay: OverlayItem[]): Project {
  const timeline: Project['timeline'] = { ...p.timeline, overlay };
  if (!overlay.length) delete timeline.overlay;
  return { ...p, timeline };
}
