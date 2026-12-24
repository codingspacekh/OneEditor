// SUGGESTIONS 26: a bundled font is read from its file the first time it is used, so a text box
// measured at once is measured with a stand-in font. When the real font has arrived the box is
// measured again, in the same undo step.
import type { AnimationApp } from '../../app/animation.ts';
import { fontOf } from '../../core/animation/draw.ts';
import type { Id, TextObject } from '../../core/animation/types.ts';
import { textBox } from './measure.ts';

/** The part of the page's `document.fonts` used here. */
export interface FontLoader {
  check(font: string, text?: string): boolean;
  load(font: string, text?: string): Promise<unknown>;
}

const pageFonts = (): FontLoader | undefined =>
  typeof document === 'undefined' ? undefined : (document.fonts as FontLoader | undefined);

/** Fits the boxes of these texts to their words again once their fonts have loaded. */
export async function fitWhenLoaded(
  anim: AnimationApp,
  ids: readonly Id[],
  {
    fonts = pageFonts(),
    measure = textBox,
  }: {
    fonts?: FontLoader | undefined;
    measure?: (t: TextObject) => { width: number; height: number };
  } = {},
): Promise<void> {
  if (!fonts) return;
  await Promise.all(
    ids.map(async (id) => {
      const t = anim.objectAtPlayhead(id);
      if (t?.kind !== 'text' || fonts.check(fontOf(t), t.text)) return;
      // A font that cannot be read leaves the box as it is.
      const arrived = await fonts.load(fontOf(t), t.text).then(
        () => true,
        () => false,
      );
      if (arrived) anim.refitText(t, measure);
    }),
  );
}
