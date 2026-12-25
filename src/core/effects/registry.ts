// The effect registry (P6): every filter and transition the app offers. Adding an effect is one
// definition plus one line here — the inspector settings, preview, export and help follow.
import { EditError } from '../model/errors.ts';
import type { EffectInstance } from '../model/types.ts';
import { compressor } from './audio/compressor.ts';
import { delay, echo } from './audio/echo.ts';
import { graphicEqualiser, highPassFilter, lowPassFilter } from './audio/filters.ts';
import { noiseReduction } from './audio/noise.ts';
import { pitch } from './audio/pitch.ts';
import { reverb } from './audio/reverb.ts';
import { reverse } from './audio/reverse.ts';
import { silences } from './audio/silences.ts';
import { speed } from './audio/speed.ts';
import { tempo } from './audio/tempo.ts';
import { volumeChange } from './audio/volume-change.ts';
import { amplify, fadeIn, fadeOut, normalise } from './audio/volume.ts';
import { TRANSITION_LIST } from './transitions/transitions.ts';
import type { AudioEffectDef, Described, EffectDef, Params, TransitionDef } from './types.ts';
import { blur, invert, sharpen } from './video/blur.ts';
import { balanceGains, balanceId, colour } from './video/colour.ts';
import { blackWhite, cyan, sepia } from './video/tones.ts';

export const EFFECTS: readonly EffectDef[] = [
  colour,
  blackWhite,
  sepia,
  cyan,
  blur,
  sharpen,
  invert,
];
export const TRANSITIONS: readonly TransitionDef[] = TRANSITION_LIST;
/** Audio mode's Effect menu (A3, A4, A7–A13, A19, A21–A24), in menu order. */
export const AUDIO_EFFECTS: readonly AudioEffectDef[] = [
  amplify,
  normalise,
  compressor,
  fadeIn,
  fadeOut,
  volumeChange,
  speed,
  tempo,
  pitch,
  reverse,
  echo,
  delay,
  reverb,
  graphicEqualiser,
  highPassFilter,
  lowPassFilter,
  noiseReduction,
  silences,
];

export const effectById = (id: string): EffectDef | undefined => EFFECTS.find((e) => e.id === id);
export const transitionById = (id: string): TransitionDef | undefined =>
  TRANSITIONS.find((t) => t.id === id);
export const audioEffectById = (id: string): AudioEffectDef | undefined =>
  AUDIO_EFFECTS.find((e) => e.id === id);

export function defaultParams(def: Pick<Described, 'params'>): Params {
  return Object.fromEntries(Object.entries(def.params).map(([k, p]) => [k, p.default]));
}

/** Checks every value against its limits, with a message the student understands. */
export function validateParams(def: Pick<Described, 'params'>, params: Params): void {
  for (const [key, spec] of Object.entries(def.params)) {
    const value = params[key];
    if (
      typeof value !== 'number' ||
      !Number.isFinite(value) ||
      value < spec.min ||
      value > spec.max
    ) {
      throw new EditError(`${spec.label} must be between ${spec.min} and ${spec.max}.`);
    }
  }
}

function requireEffect(id: string): EffectDef {
  const def = effectById(id);
  if (!def) throw new EditError('This effect is not available in this version of OneEditor.');
  return def;
}

/** The FFmpeg filter chain for a list of effects ('' when none changes anything). */
export function filtersFor(effects: readonly EffectInstance[]): string {
  return effects
    .map((e) =>
      requireEffect(e.effectId).render({
        ...defaultParams(requireEffect(e.effectId)),
        ...e.params,
      }),
    )
    .filter((f) => f !== '')
    .join(',');
}

/** The CSS filter for the preview of a list of effects. */
export function previewFilter(effects: readonly EffectInstance[]): string {
  return effects
    .map((e) => {
      const def = effectById(e.effectId);
      return def ? def.preview({ ...defaultParams(def), ...e.params }) : '';
    })
    .filter(Boolean)
    .join(' ');
}

/**
 * SG50: the colour matrices the preview's CSS filters point to (url(#id)), one per colour
 * correction with a white balance: an SVG feColorMatrix's values for each.
 */
export function whiteBalance(effects: readonly EffectInstance[]): { id: string; values: string }[] {
  return effects.flatMap((e) => {
    if (e.effectId !== colour.id) return [];
    const warmth = e.params.warmth ?? 0;
    const tint = e.params.tint ?? 0;
    const gains = balanceGains(warmth, tint);
    if (!gains) return [];
    const { r, g, b } = gains;
    return [
      {
        id: balanceId(warmth, tint),
        values: `${r} 0 0 0 0 0 ${g} 0 0 0 0 0 ${b} 0 0 0 0 0 1 0`,
      },
    ];
  });
}
