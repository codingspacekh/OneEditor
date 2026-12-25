// SG69: View ▸ Safe zones for phone videos (TikTok, Instagram Reels, YouTube Shorts), shown on
// the canvas while editing and never exported. On a 9:16 cover the apps put their own buttons,
// names and captions over the top, the bottom and the right-hand side; words and faces belong in
// the clear box between. The zones are fractions of the canvas, the strictest of the three apps
// (a 720 × 1280 cover: the top 0–167 px and the bottom 1053–1280 px).
import type { Bounds } from '../animation/geometry.ts';

/** The share of the canvas each zone takes. */
export const SAFE_ZONE_SHARE = { top: 0.13, bottom: 0.18, left: 0.06, right: 0.14 } as const;

export interface SafeZones {
  /** The parts the apps cover: the top, the bottom, then the left and right between them. */
  covered: Bounds[];
  /** The clear box for words and faces. */
  safe: Bounds;
}

/** SG69: the zones of a canvas `width` × `height` px, in whole px. */
export function safeZones(width: number, height: number): SafeZones {
  const top = Math.round(height * SAFE_ZONE_SHARE.top);
  const bottom = Math.round(height * (1 - SAFE_ZONE_SHARE.bottom));
  const left = Math.round(width * SAFE_ZONE_SHARE.left);
  const right = Math.round(width * (1 - SAFE_ZONE_SHARE.right));
  return {
    covered: [
      { x: 0, y: 0, width, height: top },
      { x: 0, y: bottom, width, height: height - bottom },
      { x: 0, y: top, width: left, height: bottom - top },
      { x: right, y: top, width: width - right, height: bottom - top },
    ],
    safe: { x: left, y: top, width: right - left, height: bottom - top },
  };
}

/** SG69: whether a canvas is a tall phone picture (about 9:16), where the zones are meant for. */
export const isPhoneShape = (width: number, height: number): boolean =>
  Math.abs(width / height - 9 / 16) < 0.02;
