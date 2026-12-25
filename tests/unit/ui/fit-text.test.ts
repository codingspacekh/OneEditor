// SUGGESTIONS 26: the first use of a font measured the words with a stand-in font (Poppins Bold:
// 348.50 px wide instead of 417.91), so Align put them off centre. The box is measured again once
// the font has loaded, as part of the same undo step.
import { describe, expect, it } from 'vitest';
import type { TextObject } from '../../../src/core/animation/types.ts';
import { fitWhenLoaded, type FontLoader } from '../../../src/ui/animation/fit-text.ts';
import { testApp } from '../../helpers/test-app.ts';

/** The fonts of a page where `font` arrives when `arrive` is called. */
function fonts() {
  let loaded = false;
  let arrive = (): void => {};
  const set: FontLoader = {
    check: () => loaded,
    load: () =>
      new Promise((done) => {
        arrive = () => {
          loaded = true;
          done([]);
        };
      }),
  };
  return { set, arrive: () => arrive(), isLoaded: () => loaded };
}

function withText() {
  const { app } = testApp();
  const anim = app.graphics;
  anim.addText({ x: 10, y: 20 }, 'Kenya');
  const text = () => anim.store.get().history.present.layers[0]!.objects[0] as TextObject;
  const steps = () => anim.store.get().history.past.length;
  const f = fonts();
  /** 100 px with the stand-in font, 140 px with the real one. */
  const measure = () => ({ width: f.isLoaded() ? 140 : 100, height: 50 });
  const choose = (font: string) => {
    anim.setProperties({ font, ...measure() });
    return fitWhenLoaded(anim, [text().id], { fonts: f.set, measure });
  };
  return { anim, text, steps, f, choose, measure };
}

describe('a text box measured again when its font has loaded', () => {
  it('fits the words in the real font, in the same undo step', async () => {
    const s = withText();
    const done = s.choose('Poppins');
    const steps = s.steps();
    expect(s.text().width).toBe(100);
    s.f.arrive();
    await done;
    expect(s.text()).toMatchObject({ font: 'Poppins', width: 140, height: 50, x: 10, y: 20 });
    expect(s.steps()).toBe(steps);
    s.anim.undo();
    expect(s.text().font).toBe('Inter');
    s.anim.redo();
    expect(s.text()).toMatchObject({ font: 'Poppins', width: 140 });
  });

  it('leaves the text alone when it was changed, undone or deleted meanwhile', async () => {
    const s = withText();
    const done = s.choose('Poppins');
    s.anim.undo();
    const before = s.text();
    s.f.arrive();
    await done;
    expect(s.text()).toBe(before);

    const again = withText();
    const wait = again.choose('Poppins');
    again.anim.deleteSelection();
    again.f.arrive();
    await expect(wait).resolves.toBeUndefined();
  });

  it('does nothing when the font is there already, or cannot load', async () => {
    const s = withText();
    const before = s.anim.store.get().history.present;
    const ready: FontLoader = { check: () => true, load: () => Promise.reject(new Error('no')) };
    await fitWhenLoaded(s.anim, [s.text().id], { fonts: ready, measure: s.measure });
    const broken: FontLoader = { ...ready, check: () => false };
    await fitWhenLoaded(s.anim, [s.text().id], { fonts: broken, measure: () => s.text() });
    expect(s.anim.store.get().history.present).toBe(before);
  });
});
