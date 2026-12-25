// SG83 and SG49: a picture over the video moved across and down, and coming in or going out.
// The preview's box at a moment (overlayBoxAt) is where FFmpeg's scale and overlay put it in the
// export: the filters' own expressions are worked out here by FFmpeg's rules and compared.
import { describe, expect, it } from 'vitest';
import { createMediaAsset } from '../../../../src/core/model/factory.ts';
import { createOverlayItem } from '../../../../src/core/model/overlay.ts';
import type { OverlayItem, OverlayMove, TextPosition } from '../../../../src/core/model/types.ts';
import {
  overlayBox,
  overlayBoxAt,
  overlayGrow,
  overlayPosition,
  overlayScale,
} from '../../../../src/core/render/overlay.ts';

type Size = { width: number; height: number };

/** FFmpeg's expression functions, as av_expr_eval has them. */
function evaluate(expr: string, vars: Record<string, number>): number {
  const js = expr.replace(/[a-z_]+/g, (name) => (name in vars ? String(vars[name]) : `f.${name}`));
  const f = {
    min: Math.min,
    max: Math.max,
    trunc: Math.trunc,
    pow: Math.pow,
    clip: (x: number, lo: number, hi: number) => Math.min(Math.max(x, lo), hi),
    round: (n: number) => Math.sign(n) * Math.round(Math.abs(n)),
  };
  return (new Function('f', `return (${js});`) as (fs: typeof f) => number)(f);
}
const arg = (filter: string, key: string) =>
  (new RegExp(`${key}='([^']*)'`).exec(filter) ?? new RegExp(`${key}=([^:,]*)`).exec(filter))![1]!;

/** Where the export has it at time t: the size, then (SG49) the growing, then the place. */
function throughFfmpeg(frame: Size, source: Size, item: OverlayItem, t: number) {
  const scale = overlayScale(frame, item);
  let width = Math.trunc(evaluate(arg(scale, 'w'), { iw: source.width, ih: source.height }));
  let height = Math.trunc(
    evaluate(arg(scale, 'h'), { iw: source.width, ih: source.height, ow: width }),
  );
  const grow = overlayGrow(item);
  if (grow) {
    const w = Math.trunc(evaluate(arg(grow, 'w'), { iw: width, ih: height, t }));
    height = Math.trunc(evaluate(arg(grow, 'h'), { iw: width, ih: height, ow: w, t }));
    width = w;
  }
  const position = overlayPosition(item);
  const vars = {
    main_w: frame.width,
    main_h: frame.height,
    overlay_w: width,
    overlay_h: height,
    t,
  };
  const even = (n: number) => Math.trunc(n) & ~1;
  return {
    x: even(evaluate(arg(position, 'x'), vars)),
    y: even(evaluate(arg(position, 'y'), vars)),
    width,
    height,
  };
}

const HD = { width: 1920, height: 1080 };
const logo = createMediaAsset({ id: 'logo', kind: 'image', path: 'Logo.png' });
const picture = (over: Partial<OverlayItem> = {}) =>
  ({ ...createOverlayItem(logo, 2, { id: 'o', duration: 6 }), ...over }) as OverlayItem;

describe('SG83 a picture over the video moved across and down', () => {
  it('SG83: Move right 30 % and Move down 10 % from the top-left corner', () => {
    const box = overlayBox(
      HD,
      { width: 400, height: 200 },
      { position: 'top-left', widthPercent: 25, margin: 20, right: 30, down: 10 },
    );
    expect(box).toEqual({ x: 20 + 576, y: 20 + 108, width: 480, height: 240 });
  });

  it('SG83: it is kept on the screen, however far it is moved', () => {
    const placement = { position: 'bottom-right' as const, widthPercent: 25, margin: 20 };
    const far = overlayBox(HD, { width: 400, height: 200 }, { ...placement, right: 50, down: 50 });
    expect(far).toMatchObject({ x: 1920 - 480, y: 1080 - 240 });
    const back = overlayBox(HD, { width: 400, height: 200 }, { ...placement, right: -100 });
    expect(back.x).toBe(0);
  });

  const positions: TextPosition[] = ['top-left', 'centre', 'bottom-right', 'top', 'left'];
  it.each(positions.flatMap((position) => [-40, -7, 0, 13, 80].map((right) => [position, right])))(
    'SG83: the preview puts it where the export does (%s, %s %)',
    (position, right) => {
      const item = picture({ position: position as TextPosition, right: right as number, down: 9 });
      for (const source of [
        { width: 400, height: 200 },
        { width: 333, height: 777 },
      ]) {
        expect(overlayBoxAt(item, 3, HD, source)).toEqual(throughFfmpeg(HD, source, item, 3));
      }
    },
  );
});

describe('SG49 a picture over the video slides in and grows', () => {
  const source = { width: 400, height: 200 };

  it('SG49: slides in from the left: off the screen at its start, in place after the entrance', () => {
    const item = picture({ entrance: 'slide-left', moveSeconds: 1 });
    const rest = overlayBox(HD, source, item);
    expect(overlayBoxAt(item, 2, HD, source).x).toBe(-rest.width);
    expect(overlayBoxAt(item, 3, HD, source)).toEqual(rest);
    expect(overlayBoxAt(item, 5, HD, source)).toEqual(rest);
    // On its way: eased (most of the way there half way through).
    const half = overlayBoxAt(item, 2.5, HD, source).x;
    expect(half).toBeGreaterThan(-rest.width + 0.75 * (rest.x + rest.width) - 2);
    expect(half).toBeLessThan(rest.x);
  });

  it('SG49: grows from nothing where it is placed, and shrinks away at its end', () => {
    const item = picture({ entrance: 'grow', exit: 'grow', moveSeconds: 0.5 });
    const rest = overlayBox(HD, source, item);
    const start = overlayBoxAt(item, 2, HD, source);
    expect(start.width).toBeLessThanOrEqual(4);
    expect(overlayBoxAt(item, 4, HD, source)).toEqual(rest);
    expect(overlayBoxAt(item, 7.9, HD, source).width).toBeLessThan(rest.width / 2);
  });

  const moves: OverlayMove[] = ['slide-left', 'slide-right', 'slide-top', 'slide-bottom', 'grow'];
  it.each(moves.map((m) => [m]))('SG49: %s in the preview is %s in the export', (move) => {
    const item = picture({
      entrance: move,
      exit: move,
      moveSeconds: 0.8,
      position: 'bottom-right',
      right: -5,
    });
    for (const t of [2, 2.1, 2.4, 2.79, 3, 5, 7.3, 7.7, 7.99]) {
      expect(overlayBoxAt(item, t, HD, source)).toEqual(throughFfmpeg(HD, source, item, t));
    }
  });

  it('SG49: a picture that does not move needs no growing filter', () => {
    expect(overlayGrow(picture())).toBe('');
    expect(overlayGrow(picture({ entrance: 'slide-left' }))).toBe('');
  });
});
