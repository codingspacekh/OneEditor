// V15 colour correction: brightness, contrast and saturation in one effect; SG50 with white
// balance (Warmth: more red and less blue, or the other way; Tint: less green or more).
import type { EffectDef } from '../types.ts';

const percent = (label: string) => ({ label, unit: '%', min: -100, max: 100, step: 1, default: 0 });

export const colour: EffectDef = {
  id: 'video.colour',
  label: 'Colour correction',
  syllabus: '11.1 colour correction',
  why: 'Colour correction fixes clips that are too dark, too flat or too colourful, and makes clips filmed at different times look as if they belong together.',
  params: {
    brightness: percent('Brightness'),
    contrast: percent('Contrast'),
    saturation: percent('Saturation'),
    warmth: percent('Warmth'),
    tint: percent('Tint'),
  },
  render: ({ brightness = 0, contrast = 0, saturation = 0, warmth = 0, tint = 0 }) => {
    const parts = [
      brightness !== 0 && `brightness=${brightness / 100}`,
      contrast !== 0 && `contrast=${1 + contrast / 100}`,
      saturation !== 0 && `saturation=${1 + saturation / 100}`,
    ].filter(Boolean);
    const eq = parts.length ? `eq=${parts.join(':')}` : '';
    const gains = balanceGains(warmth, tint);
    const mixer = gains ? `colorchannelmixer=rr=${gains.r}:gg=${gains.g}:bb=${gains.b}` : '';
    return [eq, mixer].filter(Boolean).join(',');
  },
  preview: ({ brightness = 0, contrast = 0, saturation = 0, warmth = 0, tint = 0 }) =>
    `brightness(${1 + brightness / 100}) contrast(${1 + contrast / 100}) saturate(${1 + saturation / 100})` +
    (balanceGains(warmth, tint) ? ` url(#${balanceId(warmth, tint)})` : ''),
};

/** How much each colour is kept (1 = as filmed), or null when the white balance is unchanged. */
export function balanceGains(
  warmth: number,
  tint: number,
): { r: number; g: number; b: number } | null {
  if (!warmth && !tint) return null;
  const round = (n: number) => Number(n.toFixed(4));
  return {
    r: round(1 + (0.25 * warmth) / 100),
    g: round(1 - (0.2 * tint) / 100),
    b: round(1 - (0.25 * warmth) / 100),
  };
}

/** SG50: the id of the preview's SVG colour matrix for this white balance. */
export const balanceId = (warmth: number, tint: number) => `oe-balance-${warmth}-${tint}`;
