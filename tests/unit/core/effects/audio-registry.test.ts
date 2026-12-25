import { describe, expect, it } from 'vitest';
import {
  AUDIO_EFFECTS,
  audioEffectById,
  defaultParams,
  validateParams,
} from '../../../../src/core/effects/registry.ts';
import { noiseProfile } from '../../../../src/core/audio/dsp/noise.ts';
import { peak } from '../../../../src/core/audio/dsp/volume.ts';
import { EditError } from '../../../../src/core/model/errors.ts';

const RATE = 44100;
const sine = (amp: number, seconds = 0.1) =>
  Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => amp * Math.sin(i / 7));
const fx = (id: string) => {
  const def = audioEffectById(id);
  if (!def) throw new Error(`missing ${id}`);
  return def;
};

describe('audio effects in the registry (P6, P7, T5)', () => {
  it.each(AUDIO_EFFECTS.map((e) => [e.id, e] as const))(
    '%s has a label, a 11.2 syllabus point, a menu group and a "why"',
    (_, e) => {
      expect(e.id).toMatch(/^audio\./);
      expect(e.label.length).toBeGreaterThan(2);
      expect(e.syllabus).toMatch(/^11\.2 /);
      expect(e.why.length).toBeGreaterThan(40);
      expect(['Volume', 'Time & pitch', 'Space', 'Frequency', 'Repair & channels']).toContain(
        e.group,
      );
    },
  );

  it.each(AUDIO_EFFECTS.map((e) => [e.id, e] as const))(
    '%s works with its default settings',
    (_, e) => {
      const params = defaultParams(e);
      validateParams(e, params);
      const context = e.needsNoiseProfile
        ? { noiseProfile: noiseProfile([sine(0.5)], RATE) }
        : undefined;
      const out = e.process([sine(0.5)], RATE, params, context);
      expect(out).toHaveLength(1);
    },
  );

  it('has the M9 effects', () => {
    expect(AUDIO_EFFECTS.map((e) => e.id)).toEqual(
      expect.arrayContaining([
        'audio.amplify',
        'audio.normalise',
        'audio.fadein',
        'audio.fadeout',
        'audio.speed',
      ]),
    );
  });

  it('has the M10 effects so far', () => {
    expect(AUDIO_EFFECTS.map((e) => e.id)).toEqual(
      expect.arrayContaining([
        'audio.pitch',
        'audio.echo',
        'audio.delay',
        'audio.reverb',
        'audio.eq',
        'audio.highpass',
        'audio.lowpass',
      ]),
    );
  });

  it('a checkbox setting is a toggle with the values 0 and 1', () => {
    const allow = fx('audio.amplify').params.allowClipping!;
    expect([allow.toggle, allow.min, allow.max, allow.step]).toEqual([true, 0, 1, 1]);
  });

  describe('A4 Amplify', () => {
    const amplify = fx('audio.amplify');

    it('suggests the largest gain that does not clip (peak 0.5 → 6.02 dB)', () => {
      expect(amplify.suggest!([sine(0.5)], defaultParams(amplify)).gain).toBeCloseTo(6.02, 2);
    });

    it('−6 dB halves the level', () => {
      const out = amplify.process([sine(1)], RATE, { gain: -6, allowClipping: 0 });
      expect(peak(out)).toBeCloseTo(0.501, 2);
    });

    it('refuses to clip unless Allow clipping is ticked', () => {
      expect(() => amplify.check!([sine(0.5)], { gain: 10, allowClipping: 0 })).toThrow(EditError);
      expect(() => amplify.check!([sine(0.5)], { gain: 10, allowClipping: 0 })).toThrow(
        /at most 6\.0\d dB/,
      );
      expect(() => amplify.check!([sine(0.5)], { gain: 10, allowClipping: 1 })).not.toThrow();
      expect(() => amplify.check!([sine(0.5)], { gain: 6, allowClipping: 0 })).not.toThrow();
    });

    it('says what the new peak will be', () => {
      expect(amplify.note!([sine(0.5)], RATE, { gain: 0, allowClipping: 0 })).toMatch(
        /new peak.*−6\.0\d dB/i,
      );
    });
  });

  describe('A3 Normalise', () => {
    const normalise = fx('audio.normalise');

    it('removes the DC offset and sets the peak to −1 dB by default', () => {
      const offset = sine(0.3, 1).map((v) => v + 0.2);
      const [out] = normalise.process([offset], RATE, defaultParams(normalise));
      const mean = out!.reduce((s, v) => s + v, 0) / out!.length;
      expect(Math.abs(mean)).toBeLessThan(1e-3);
      expect(peak([out!])).toBeCloseTo(0.891, 2);
    });

    it('can only remove the DC offset', () => {
      const [out] = normalise.process([sine(0.3)], RATE, {
        ...defaultParams(normalise),
        normalisePeak: 0,
      });
      expect(peak([out!])).toBeCloseTo(0.3, 2);
    });

    it('Book A 11.26: a maximum above 0 dB is allowed but warns about clipping', () => {
      expect(normalise.params.peak!.max).toBeGreaterThanOrEqual(2);
      expect(normalise.note!([sine(0.3)], RATE, { ...defaultParams(normalise), peak: 2 })).toMatch(
        /clipped|distort/i,
      );
      expect(normalise.note!([sine(0.3)], RATE, defaultParams(normalise))).toBeNull();
    });
  });

  describe('A8 Change speed', () => {
    const speed = fx('audio.speed');

    it('multiplier and percent change stay in step', () => {
      expect(speed.link!({ speed: 1.4, percent: 0 }, 'speed').percent).toBeCloseTo(40);
      expect(speed.link!({ speed: 1, percent: -10 }, 'percent').speed).toBeCloseTo(0.9);
    });

    it('shows the new length (Book B: about 45 s → about 32 s at 1.4×)', () => {
      const note = speed.note!([new Float32Array(45 * 100)], 100, { speed: 1.4, percent: 40 });
      expect(note).toMatch(/45\.00 s → 32\.14 s/);
    });

    it('changes the length of the selection', () => {
      const [out] = speed.process([new Float32Array(1000)], RATE, { speed: 2, percent: 100 });
      expect(out!.length).toBe(500);
    });
  });

  describe('A21 Change tempo', () => {
    const tempo = fx('audio.tempo');

    it('sits beside Change speed and Change pitch, with a multiplier and a percent change', () => {
      expect(tempo.label).toBe('Change tempo…');
      expect(tempo.group).toBe('Time & pitch');
      expect(defaultParams(tempo)).toEqual({ tempo: 1, percent: 0 });
      const ids = AUDIO_EFFECTS.map((e) => e.id);
      expect(ids.indexOf('audio.tempo')).toBe(ids.indexOf('audio.speed') + 1);
    });

    it('multiplier and percent change stay in step', () => {
      expect(tempo.link!({ tempo: 1.25, percent: 0 }, 'tempo').percent).toBeCloseTo(25);
      expect(tempo.link!({ tempo: 1, percent: -20 }, 'percent').tempo).toBeCloseTo(0.8);
    });

    it('shows the new length, and that the pitch stays the same', () => {
      const note = tempo.note!([new Float32Array(45 * 100)], 100, { tempo: 1.4, percent: 40 });
      expect(note).toMatch(/45\.00 s → 32\.14 s/);
      expect(note).toMatch(/pitch stays the same/i);
    });

    it('changes the length of the selection, not the pitch', () => {
      const [out] = tempo.process([sine(0.5, 0.2)], RATE, { tempo: 2, percent: 100 });
      expect(out!.length).toBe(Math.round(0.1 * RATE));
    });

    it('says why: faster speech that does not sound squeaky', () => {
      expect(tempo.why).toMatch(/speech|voice/i);
      expect(tempo.why).toMatch(/squeaky/i);
      expect(tempo.why).toMatch(/pitch/i);
    });
  });

  describe('A22 Reverse', () => {
    const rev = fx('audio.reverse');

    it('needs no settings, so it applies at once from the Effect menu', () => {
      expect(rev.label).toBe('Reverse');
      expect(rev.params).toEqual({});
      expect(rev.group).toBe('Time & pitch');
    });

    it('plays the selection backwards, every channel, the same length', () => {
      const out = rev.process(
        [Float32Array.from([1, 2, 3]), Float32Array.from([4, 5, 6])],
        RATE,
        {},
      );
      expect(out).toEqual([Float32Array.from([3, 2, 1]), Float32Array.from([6, 5, 4])]);
    });

    it('says why: a strange sound effect, or hidden words', () => {
      expect(rev.why).toMatch(/backwards/i);
      expect(rev.why).toMatch(/effect/i);
    });
  });

  describe('A9 Change pitch', () => {
    const pitch = fx('audio.pitch');
    const start = defaultParams(pitch);
    const keys = pitch.params.fromKey!.choices!;

    it('offers the 12 keys and the two directions as drop-downs', () => {
      expect(keys).toHaveLength(12);
      expect([keys[0], keys[1], keys[5], keys[6]]).toEqual(['C', 'C♯ / D♭', 'F', 'F♯ / G♭']);
      expect(pitch.params.toKey!.choices).toEqual(keys);
      expect(pitch.params.direction!.choices).toEqual(['Up', 'Down']);
      expect([pitch.params.fromKey!.min, pitch.params.fromKey!.max]).toEqual([0, 11]);
    });

    it('Book B Task 11k: from C to F, up, is +5 semitones (+33.48 %)', () => {
      const p = pitch.link!({ ...start, fromKey: 0, toKey: 5 }, 'toKey');
      expect(p.semitones).toBe(5);
      expect(p.percent).toBeCloseTo(33.48, 2);
    });

    it('Activity 11f: from C♯ to F♯, up, is also +5 semitones', () => {
      const p = pitch.link!({ ...start, fromKey: 1, toKey: 6 }, 'toKey');
      expect(p.semitones).toBe(5);
    });

    it('from C to F, down, is −7 semitones', () => {
      const up = pitch.link!({ ...start, fromKey: 0, toKey: 5 }, 'toKey');
      const p = pitch.link!({ ...up, direction: 1 }, 'direction');
      expect(p.semitones).toBe(-7);
      expect(p.percent).toBeCloseTo(-33.26, 2);
    });

    it('Book A 11.20: lower by 5 % gives −0.89 semitones and keeps the keys in step', () => {
      const p = pitch.link!({ ...start, percent: -5 }, 'percent');
      expect(p.semitones).toBeCloseTo(-0.89, 2);
      expect(p.direction).toBe(1);
      expect(p.toKey).toBe(11); // C, down by about one semitone, is near B
    });

    it('semitones move the "to" key and the direction', () => {
      const p = pitch.link!({ ...start, fromKey: 9, semitones: 3 }, 'semitones');
      expect([p.toKey, p.direction]).toEqual([0, 0]); // A + 3 = C, up
      expect(p.percent).toBeCloseTo(18.92, 2);
    });

    it('shows the frequencies, and that the length stays the same', () => {
      const note = pitch.note!([sine(0.5)], RATE, { ...start, fromKey: 0, toKey: 5, semitones: 5 });
      expect(note).toMatch(/261\.6 Hz → 349\.2 Hz/);
      expect(note).toMatch(/length stays the same/i);
    });

    it('keeps the length of the selection', () => {
      const [out] = pitch.process([sine(0.5, 0.2)], RATE, { ...start, semitones: 5 });
      expect(out!.length).toBe(Math.round(0.2 * RATE));
    });
  });

  describe('A10 Echo', () => {
    const echo = fx('audio.echo');

    it('has a delay time and a decay factor (Audacity: 1 s and 0.5)', () => {
      expect(defaultParams(echo)).toEqual({ delay: 1, decay: 0.5, longer: 0 });
      expect([echo.params.decay!.min, echo.params.decay!.max]).toEqual([0, 1]);
      expect(echo.group).toBe('Space');
    });

    it('Book B Task 11o: 0.5 s and 0.8 — says when the echoes come and how loud', () => {
      const note = echo.note!([sine(0.1, 2)], RATE, { delay: 0.5, decay: 0.8 });
      expect(note).toMatch(/0\.50 s \(×0\.80\), 1\.00 s \(×0\.64\), 1\.50 s \(×0\.51\)/);
    });

    it('warns when the echoes add up to more than full level (clipping)', () => {
      expect(echo.note!([sine(0.9, 2)], RATE, { delay: 0.01, decay: 0.8 })).toMatch(/clipped/);
      expect(echo.note!([sine(0.1, 2)], RATE, { delay: 0.5, decay: 0.5 })).not.toMatch(/clipped/);
    });

    it('can make the sound longer until the echoes have died away, and says when they are cut', () => {
      const params = { delay: 0.5, decay: 0.5, longer: 1 };
      const [out] = echo.process([sine(0.5, 1)], RATE, params);
      // Half as loud each time: 10 echoes to fall 60 dB, 0.5 s apart.
      expect(out!.length).toBe(RATE + 5 * RATE);
      expect(echo.note!([sine(0.1, 1)], RATE, params)).toMatch(/1\.00 s → 6\.00 s/);
      expect(echo.note!([sine(0.1, 1)], RATE, { ...params, longer: 0 })).toMatch(
        /cut off at the end of the selection/i,
      );
      // An echo that never gets quieter does not go on for ever.
      const endless = echo.process([sine(0.1, 1)], RATE, { ...params, decay: 1 });
      expect(endless[0]!.length).toBeLessThanOrEqual(31 * RATE);
      const none = echo.process([sine(0.1, 1)], RATE, { ...params, decay: 0 });
      expect(none[0]!.length).toBe(RATE);
    });

    it('Echo, Delay and Reverb ring on, so touching clips are one sound to them', () => {
      for (const id of ['audio.echo', 'audio.delay', 'audio.reverb'])
        expect(fx(id).rings).toBe(true);
      expect(fx('audio.amplify').rings).toBeUndefined();
    });

    it('keeps the length of the selection', () => {
      const [out] = echo.process([sine(0.5, 1)], RATE, { delay: 0.5, decay: 0.8 });
      expect(out!.length).toBe(RATE);
    });
  });

  describe('A10 Delay', () => {
    const delay = fx('audio.delay');

    it('offers the three types as buttons, and the design screen 19 settings', () => {
      expect(delay.params.type!.choices).toEqual([
        'Regular',
        'Bouncing ball',
        'Reverse bouncing ball',
      ]);
      expect(defaultParams(delay)).toEqual({
        type: 0,
        delay: 0.5,
        echoes: 5,
        decayDb: 6,
        longer: 1,
      });
      expect(delay.params.longer!.toggle).toBe(true);
    });

    it('says what the type does and when the echoes come', () => {
      const note = (type: number) =>
        delay.note!([sine(0.1, 1)], RATE, { ...defaultParams(delay), delay: 1, echoes: 4, type });
      expect(note(0)).toMatch(/equal gaps.*1\.00, 2\.00, 3\.00, 4\.00 s/i);
      expect(note(1)).toMatch(/closer.*1\.00, 1\.75, 2\.25, 2\.50 s/i);
      expect(note(2)).toMatch(/further apart.*0\.25, 0\.75, 1\.50, 2\.50 s/i);
    });

    it('makes the sound longer for the last echo, unless told not to', () => {
      const params = { ...defaultParams(delay), delay: 0.5, echoes: 2 };
      expect(delay.process([sine(0.1, 1)], RATE, params)[0]!.length).toBe(2 * RATE);
      expect(delay.process([sine(0.1, 1)], RATE, { ...params, longer: 0 })[0]!.length).toBe(RATE);
      expect(delay.note!([sine(0.1, 1)], RATE, params)).toMatch(/1\.00 s → 2\.00 s/);
    });
  });

  describe('A11 Reverb', () => {
    const reverb = fx('audio.reverb');
    const start = defaultParams(reverb);

    it('starts as the Vocal preset: room size 60 %, reverberance 40 % (Book B 11.2.13)', () => {
      expect(reverb.params.preset!.choices).toEqual([
        'Custom',
        'Small room',
        'Vocal',
        'Hall',
        'Cathedral',
      ]);
      expect(start).toEqual({
        preset: 2,
        roomSize: 60,
        reverberance: 40,
        damping: 50,
        wet: 30,
        tail: 0,
      });
      expect(reverb.group).toBe('Space');
    });

    it('a preset sets the room; changing a setting makes it Custom', () => {
      const hall = reverb.link!({ ...start, preset: 3 }, 'preset');
      expect(hall.roomSize).toBeGreaterThan(start.roomSize!);
      expect(hall.reverberance).toBeGreaterThan(start.reverberance!);
      const more = reverb.link!({ ...start, reverberance: 50 }, 'reverberance'); // Book A 11.21
      expect(more).toEqual({ ...start, reverberance: 50, preset: 0 });
      expect(reverb.link!({ ...start, tail: 1 }, 'tail').preset).toBe(2);
    });

    it('says how long it rings on, and the new length when the tail is added', () => {
      const one = [sine(0.1, 1)];
      expect(reverb.note!(one, RATE, start)).toMatch(/rings on for about \d\.\d s/i);
      expect(reverb.note!(one, RATE, start)).toMatch(/cut off at the end of the selection/i);
      expect(reverb.note!(one, RATE, { ...start, tail: 1 })).not.toMatch(/cut off/i);
      expect(reverb.note!(one, RATE, { ...start, tail: 1 })).toMatch(/1\.00 s → \d\.\d\d s/);
    });

    it('keeps the length unless the tail is added (as Audacity)', () => {
      expect(reverb.process([sine(0.1, 1)], RATE, start)[0]!.length).toBe(RATE);
      expect(
        reverb.process([sine(0.1, 1)], RATE, { ...start, tail: 1 })[0]!.length,
      ).toBeGreaterThan(RATE);
    });
  });

  describe('A12 Graphic EQ', () => {
    const eq = fx('audio.eq');
    const start = defaultParams(eq);
    const bands = Object.keys(eq.params).filter((k) => eq.params[k]!.band);

    it('has 10 band sliders, 31 Hz to 16 kHz, ±20 dB, starting flat', () => {
      expect(bands.map((k) => eq.params[k]!.label)).toEqual([
        '31 Hz',
        '62 Hz',
        '125 Hz',
        '250 Hz',
        '500 Hz',
        '1 kHz',
        '2 kHz',
        '4 kHz',
        '8 kHz',
        '16 kHz',
      ]);
      expect(bands.every((k) => eq.params[k]!.min === -20 && eq.params[k]!.max === 20)).toBe(true);
      expect(bands.every((k) => start[k] === 0)).toBe(true);
      expect(eq.params.preset!.choices![start.preset!]).toBe('Flat');
      expect(eq.group).toBe('Frequency');
    });

    it('has the presets of design screen 20', () => {
      expect(eq.params.preset!.choices).toEqual([
        'Custom',
        'Flat',
        'Bass boost',
        'Bass cut',
        'Treble boost',
        'Treble cut',
        'Telephone',
        'Walkie-talkie',
      ]);
    });

    it('Treble boost is Book B 11.2.14: +2, +4, +7, +10, +10 from 1 kHz up', () => {
      const p = eq.link!({ ...start, preset: 4 }, 'preset');
      expect(bands.map((k) => p[k])).toEqual([0, 0, 0, 0, 0, 2, 4, 7, 10, 10]);
    });

    it('Bass boost raises the low bands; Telephone cuts the lows and highs', () => {
      const bass = eq.link!({ ...start, preset: 2 }, 'preset');
      expect(bass[bands[0]!]!).toBeGreaterThan(5);
      expect(bass[bands[9]!]).toBe(0);
      const phone = eq.link!({ ...start, preset: 6 }, 'preset');
      expect(phone[bands[0]!]!).toBeLessThan(-10);
      expect(phone[bands[9]!]!).toBeLessThan(-10);
      expect(phone[bands[5]!]!).toBeGreaterThanOrEqual(0);
    });

    it('moving a slider makes it Custom', () => {
      expect(eq.link!({ ...start, [bands[3]!]: 5 }, bands[3]!).preset).toBe(0);
    });

    it('says which frequencies get louder or quieter', () => {
      expect(eq.note!([sine(0.1)], RATE, start)).toMatch(/flat/i);
      const p = eq.link!({ ...start, preset: 4 }, 'preset');
      expect(eq.note!([sine(0.1)], RATE, p)).toMatch(
        /louder: 1 kHz \+2, 2 kHz \+4, 4 kHz \+7, 8 kHz \+10, 16 kHz \+10 dB/i,
      );
    });
  });

  describe('A12 High-pass and Low-pass filters', () => {
    const hp = fx('audio.highpass');
    const lp = fx('audio.lowpass');

    it('cut-off 1000 Hz and a roll-off of 6 dB per octave to start (design screen 17)', () => {
      expect(defaultParams(hp)).toEqual({ cutoff: 1000, rolloff: 0 });
      expect(hp.params.rolloff!.choices).toEqual(['6 dB', '12 dB', '24 dB', '36 dB', '48 dB']);
      expect(defaultParams(lp)).toEqual({ cutoff: 1000, rolloff: 0 });
      expect([hp.group, lp.group]).toEqual(['Frequency', 'Frequency']);
    });

    it('say how much quieter the tones they cut become', () => {
      expect(hp.note!([sine(0.1)], RATE, defaultParams(hp))).toMatch(
        /below 1000 Hz.*500 Hz −7 dB, 250 Hz −12 dB/,
      );
      expect(lp.note!([sine(0.1)], RATE, defaultParams(lp))).toMatch(
        /above 1000 Hz.*2000 Hz −7 dB, 4000 Hz −13 dB/,
      );
    });

    it('a cut-off at or above half the sample rate is brought down to what the rate can hold', () => {
      const [out] = lp.process([sine(0.5)], 8000, { cutoff: 6000, rolloff: 1 });
      expect(out!.every(Number.isFinite)).toBe(true);
    });
  });

  describe('A13 Noise reduction', () => {
    const nr = fx('audio.noise');
    const hiss = Float32Array.from(
      { length: RATE },
      (_, i) => 0.05 * Math.sin(i * 12.9898) * Math.sin(i * 78.233),
    );

    it('starts at 12 dB, sensitivity 6 and 3 bands of smoothing (Book B Task 11l)', () => {
      expect(defaultParams(nr)).toEqual({
        reductionDb: 12,
        sensitivity: 6,
        smoothing: 3,
        output: 0,
      });
      expect(nr.params.output!.choices).toEqual(['Reduce noise', 'Hear only what is removed']);
      expect(nr.group).toBe('Repair & channels');
    });

    it('needs a noise profile first (step 1)', () => {
      expect(nr.needsNoiseProfile).toBe(true);
      expect(() => nr.process([hiss], RATE, defaultParams(nr))).toThrow(EditError);
      expect(() => nr.process([hiss], RATE, defaultParams(nr))).toThrow(/noise profile/);
    });

    it('with a profile, makes the noise quieter; or gives only what is removed', () => {
      const context = { noiseProfile: noiseProfile([hiss], RATE) };
      const [out] = nr.process([hiss], RATE, defaultParams(nr), context);
      const rms = (a: Float32Array) => Math.sqrt(a.reduce((t, v) => t + v * v, 0) / a.length);
      expect(rms(out!)).toBeLessThan(rms(hiss) / 2);
      const [removed] = nr.process([hiss], RATE, { ...defaultParams(nr), output: 1 }, context);
      expect(rms(removed!)).toBeGreaterThan(rms(out!));
    });
  });

  describe('A19 Compressor', () => {
    const comp = fx('audio.compressor');
    const start = defaultParams(comp);

    it('starts as the Voice preset of design screen 18: −20 dB, 3:1, 0.2 s, 1 s, make-up on', () => {
      expect(comp.params.preset!.choices).toEqual(['Custom', 'Gentle', 'Voice', 'Music', 'Strong']);
      expect(start).toEqual({
        preset: 2,
        thresholdDb: -20,
        ratio: 3,
        attack: 0.2,
        release: 1,
        makeUp: 1,
      });
      expect(comp.group).toBe('Volume');
      expect(comp.syllabus).toMatch(/compression/);
    });

    it('a preset fills the settings; changing one makes it Custom', () => {
      const strong = comp.link!({ ...start, preset: 4 }, 'preset');
      expect(strong.ratio).toBeGreaterThan(start.ratio!);
      expect(comp.link!({ ...start, ratio: 4 }, 'ratio').preset).toBe(0);
      expect(comp.link!({ ...start, makeUp: 0 }, 'makeUp').preset).toBe(2);
    });

    it('explains the settings in words (design screen 18)', () => {
      expect(comp.note!([sine(0.5)], RATE, start)).toMatch(
        /louder than −20 dB are reduced: every 3 dB above the threshold comes out as 1 dB/,
      );
    });

    it('explains that it is not file compression (A19)', () => {
      expect(comp.why).toMatch(/file compression/i);
      expect(comp.why).toMatch(/smaller/i);
    });

    it('draws the input → output curve and the before / after levels', () => {
      const curve = comp.curve!(start);
      expect(curve(-30)).toBe(-30);
      expect(curve(-5)).toBeCloseTo(-15, 6);
      const after = comp.shape!({ ...start, makeUp: 0 }, [-30, -5]);
      expect(after[0]).toBe(-30);
      expect(after[1]).toBeCloseTo(-15, 6);
      expect(Math.max(...comp.shape!(start, [-30, -5]))).toBeCloseTo(0, 6); // make-up to 0 dB
      expect(comp.shape!(start, [-60, -5])[0]).toBe(-60); // silence stays silent
    });
  });

  it('A7 fades have no settings', () => {
    expect(Object.keys(fx('audio.fadein').params)).toEqual([]);
    expect(Object.keys(fx('audio.fadeout').params)).toEqual([]);
  });
});

describe('A23 Volume change: from one volume to another across the selection', () => {
  const change = fx('audio.volumechange');

  it('sits under Fade out in the Volume group, with a start and an end volume in %', () => {
    expect(change.label).toBe('Volume change…');
    expect(change.group).toBe('Volume');
    expect(defaultParams(change)).toEqual({ from: 100, to: 30 });
    expect(change.params.from!.unit).toBe('%');
    const ids = AUDIO_EFFECTS.map((e) => e.id);
    expect(ids.indexOf('audio.volumechange')).toBe(ids.indexOf('audio.fadeout') + 1);
  });

  it('goes in a straight line from the start volume to the end volume (100 % → 30 %)', () => {
    const ones = new Float32Array(101).fill(0.5);
    const [out] = change.process([ones, ones], RATE, { from: 100, to: 30 });
    expect(out![0]).toBeCloseTo(0.5, 6);
    expect(out![50]).toBeCloseTo(0.5 * 0.65, 6);
    expect(out![100]).toBeCloseTo(0.5 * 0.3, 6);
  });

  it('can make a part louder too, and the note warns when that clips', () => {
    const [out] = change.process([new Float32Array(3).fill(0.5)], RATE, { from: 100, to: 300 });
    expect(out![2]).toBeCloseTo(1.5, 6);
    expect(change.note!([new Float32Array(3).fill(0.5)], RATE, { from: 100, to: 300 })).toMatch(
      /clip/i,
    );
  });

  it('the note says how the volume goes: a straight line in %, over how long', () => {
    const note = change.note!([new Float32Array(400)], 100, { from: 100, to: 30 });
    expect(note).toBe(
      'The volume goes in a straight line from 100 % at the start of the selection to 30 % at its end (4.00 s).',
    );
  });

  it('says why: lowering music gradually, unlike a fade that goes to silence', () => {
    expect(change.why).toMatch(/fade/i);
    expect(change.why).toMatch(/voice/i);
  });
});

describe('A24 Remove silences: quiet parts shortened, so the sound gets shorter', () => {
  const remove = fx('audio.silences');
  /** 1 s of loud sound, `gap` s of near silence, 1 s of sound, at a rate of 1000 for easy sums. */
  const R = 1000;
  const loudAt = (i: number) => (i % 2 ? 0.5 : -0.5);
  const voice = (gap: number) => {
    const tone = (n: number) => Array.from({ length: n }, (_, i) => loudAt(i));
    return Float32Array.from([
      ...tone(R),
      ...new Array(Math.round(gap * R)).fill(0.001),
      ...tone(R),
    ]);
  };

  it('is in Repair & channels, with a threshold, how long a quiet part lasts and its new length', () => {
    expect(remove.label).toBe('Remove silences…');
    expect(remove.group).toBe('Repair & channels');
    expect(defaultParams(remove)).toEqual({ threshold: -40, minimum: 0.5, keep: 0.5 });
    expect(remove.params.threshold!.unit).toBe('dB');
    expect(remove.params.keep!.unit).toBe('s');
  });

  it('shortens a 2 s pause to 0.5 s: the sound is 1.5 s shorter, the speech is kept', () => {
    const params = defaultParams(remove);
    const [out] = remove.process([voice(2)], R, params);
    expect(out!.length).toBe(2.5 * R);
    expect(out![101]).toBe(loudAt(101)); // the first words as they were
    expect(out![out!.length - 1]).toBe(loudAt(R - 1)); // and the last
  });

  it('leaves pauses shorter than the length typed, and every channel loses the same part', () => {
    const params = defaultParams(remove);
    const left = voice(0.3);
    expect(remove.process([left], R, params)[0]!.length).toBe(left.length);
    const loud = voice(2).map((v, i) => (i === 1500 ? 0.9 : v)); // a click in the pause
    const out = remove.process([voice(2), loud], R, params);
    // Quiet only where every channel is quiet: the click splits the pause in two parts of ~0.5 s.
    expect(out[0]!.length).toBe(out[1]!.length);
  });

  it('the note shows how much time it saves before Apply', () => {
    const params = defaultParams(remove);
    expect(remove.note!([voice(2)], R, params)).toBe(
      '1 quiet part found: the selection gets 1.50 s shorter (4.00 s → 2.50 s).',
    );
    const two = Float32Array.from([...voice(2), ...new Array(3 * R).fill(0)]);
    expect(remove.note!([two], R, params)).toMatch(/^2 quiet parts found: .* 4\.00 s shorter/);
    expect(remove.note!([voice(0.2)], R, params)).toMatch(/no quiet part/i);
  });

  it('refuses to "shorten" a pause to more than the length that counts as one', () => {
    expect(() => remove.check!([voice(2)], { threshold: -40, minimum: 0.5, keep: 1 })).toThrow(
      EditError,
    );
  });

  it('says why: a recorded voiceover with long pauses is tightened', () => {
    expect(remove.why).toMatch(/voiceover/i);
    expect(remove.why).toMatch(/pause/i);
  });
});
