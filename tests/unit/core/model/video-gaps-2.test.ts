// SUGGESTIONS 47–51, 82–87 in the model: Move right, overlay offsets and movement, speed ramps,
// a higher speed for silent clips and the sound wave over the video.
import { describe, expect, it } from 'vitest';
import { EditError } from '../../../../src/core/model/errors.ts';
import { createMediaAsset, createVideoClip } from '../../../../src/core/model/factory.ts';
import {
  createOverlayItem,
  createSoundWave,
  overlayDuration,
  validateOverlay,
} from '../../../../src/core/model/overlay.ts';
import {
  itemDuration,
  joinMainItems,
  rampSourceTime,
  rampSpeedAt,
  setSpeedRamp,
  setVideoSpeed,
  splitMainItem,
  trimVideo,
} from '../../../../src/core/model/timeline.ts';
import type { VideoClip } from '../../../../src/core/model/types.ts';

const city = createMediaAsset({ id: 'city', kind: 'video', path: 'City.mp4', duration: 55 });
const logo = createMediaAsset({ id: 'logo', kind: 'image', path: 'Logo.png' });
const clip = (from = 0, to = 55): VideoClip =>
  trimVideo(createVideoClip(city, { id: 'v' }), { in: from, out: to }, city);

describe('SG85 speed above 4× for a clip without sound', () => {
  it('SG85: a silent clip may go up to 16×; a clip with sound stops at 4× and says why', () => {
    expect(itemDuration(setVideoSpeed(clip(), 16, true))).toBeCloseTo(55 / 16, 9);
    expect(itemDuration(setVideoSpeed(clip(), 8, true))).toBeCloseTo(6.875, 9);
    expect(() => setVideoSpeed(clip(), 8)).toThrow(
      /Above 4× a clip plays without sound: tick Remove sound first/,
    );
    expect(() => setVideoSpeed(clip(), 17, true)).toThrow('Speed must be between 0.25× and 16×.');
    expect(() => setVideoSpeed(clip(), 0.2, true)).toThrow('Speed must be between 0.25× and 16×.');
  });

  it('SG85: one speed replaces a ramp', () => {
    const ramped = setSpeedRamp(clip(0, 10), { from: 1, to: 3 });
    expect(setVideoSpeed(ramped, 2)).not.toHaveProperty('ramp');
  });
});

describe('SG51 a smooth speed ramp inside one clip', () => {
  it('SG51: the clip speeds up evenly from 1× to 3×: it lasts the source ÷ the average speed', () => {
    const r = setSpeedRamp(clip(0, 10), { from: 1, to: 3 });
    expect(r.ramp).toEqual({ from: 1, to: 3 });
    expect(r.speed).toBe(2);
    expect(itemDuration(r)).toBe(5);
    // Speed at the start, half way and the end; the source time read at each moment.
    expect(rampSpeedAt(r, 0)).toBe(1);
    expect(rampSpeedAt(r, 2.5)).toBe(2);
    expect(rampSpeedAt(r, 5)).toBe(3);
    expect(rampSourceTime(r, 0)).toBe(0);
    expect(rampSourceTime(r, 2.5)).toBeCloseTo(2.5 + 0.5 * 0.4 * 2.5 ** 2, 9);
    expect(rampSourceTime(r, 5)).toBeCloseTo(10, 9);
  });

  it('SG51: equal speeds are one speed; null removes the ramp and keeps the average', () => {
    expect(setSpeedRamp(clip(0, 10), { from: 2, to: 2 })).not.toHaveProperty('ramp');
    const r = setSpeedRamp(clip(0, 10), { from: 1, to: 3 });
    const plain = setSpeedRamp(r, null);
    expect(plain).not.toHaveProperty('ramp');
    expect(plain.speed).toBe(2);
  });

  it('SG51: a ramp is 0.25× to 16× and the clip must still last 0.1 s', () => {
    expect(() => setSpeedRamp(clip(0, 10), { from: 0.1, to: 2 })).toThrow(
      'A speed ramp must go between 0.25× and 16×.',
    );
    expect(() => setSpeedRamp(clip(0, 0.5), { from: 15, to: 16 })).toThrow(EditError);
  });

  it('SG51: split in two keeps the same motion: each part ramps on from where the other stops', () => {
    const r = setSpeedRamp(clip(0, 10), { from: 1, to: 3 });
    const [a, b] = splitMainItem(r, 2.5, ['a', 'b']) as [VideoClip, VideoClip];
    expect(a.ramp).toEqual({ from: 1, to: 2 });
    expect(b.ramp).toEqual({ from: 2, to: 3 });
    expect(a.out).toBeCloseTo(rampSourceTime(r, 2.5), 9);
    expect(b.in).toBeCloseTo(a.out, 9);
    expect(itemDuration(a)).toBeCloseTo(2.5, 9);
    expect(itemDuration(b)).toBeCloseTo(2.5, 9);
    // Joined again: the one ramp it was.
    const joined = joinMainItems(a, b) as VideoClip;
    expect(joined.ramp).toEqual({ from: 1, to: 3 });
    expect(itemDuration(joined)).toBeCloseTo(5, 9);
  });
});

describe('SG83 and SG49 a picture over the video: offsets and movement', () => {
  const picture = createOverlayItem(logo, 0, { id: 'o', duration: 5 });

  it('SG83: Move right and Move down are −100 to 100 % of the screen', () => {
    expect(validateOverlay({ ...picture, right: 30, down: -20 }).right).toBe(30);
    expect(() => validateOverlay({ ...picture, right: 120 })).toThrow(
      'Move right must be between −100 and 100 % of the screen’s width.',
    );
    expect(() => validateOverlay({ ...picture, down: -101 })).toThrow(
      'Move down must be between −100 and 100 % of the screen’s height.',
    );
  });

  it('SG49: the entrance and exit take 0.1 s or more, and fit in the time it shows', () => {
    expect(validateOverlay({ ...picture, entrance: 'slide-left', moveSeconds: 0.5 }).entrance).toBe(
      'slide-left',
    );
    expect(() => validateOverlay({ ...picture, entrance: 'grow', moveSeconds: 0 })).toThrow(
      'The movement must last at least 0.10 s.',
    );
    expect(() =>
      validateOverlay({ ...picture, entrance: 'grow', exit: 'grow', moveSeconds: 3 }),
    ).toThrow('The entrance and exit are longer than it is shown. Make them shorter.');
    expect(() => validateOverlay({ ...picture, entrance: 'jump' as 'grow' })).toThrow(
      'This movement is not available in this version of OneEditor.',
    );
  });
});

describe('SG86 a sound wave over the video', () => {
  it('SG86: a wave of the voiceover, white, 60 % wide at the bottom', () => {
    const wave = createSoundWave(2, 8, 1, { id: 'w' });
    expect(wave).toEqual({
      type: 'wave',
      id: 'w',
      start: 2,
      duration: 8,
      track: 1,
      colour: '#ffffff',
      position: 'bottom',
      widthPercent: 60,
      margin: 40,
      opacity: 1,
    });
    expect(overlayDuration(wave)).toBe(8);
    expect(() => validateOverlay({ ...wave, colour: 'white' })).toThrow('Choose a colour.');
    expect(() => validateOverlay({ ...wave, track: 5 as 1 })).toThrow(
      'Choose the music, voiceover or a sound effects track.',
    );
  });
});
