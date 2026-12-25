// SUGGESTIONS 52–69 on screen: the Graphics gaps found by the lesson guides' Parts 7–9
// (2026-12-24), as a student meets them in the Properties panel, the menus and the dialogs.
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { tick } from 'svelte';
import App from '../../../src/ui/App.svelte';
import { animUi } from '../../../src/ui/animation/animation-ui.svelte.ts';
import { testApp } from '../../helpers/test-app.ts';
import { createHistory } from '../../../src/app/history.ts';
import { createLayer } from '../../../src/core/animation/factory.ts';
import {
  contentBounds,
  createBitmap,
  fillRect,
  pixelAt,
} from '../../../src/core/graphics/pixels/raster.ts';

async function open() {
  animUi.dialog = null;
  animUi.safeZones = false;
  const t = testApp();
  render(App, { props: { app: t.app } });
  await fireEvent.click(
    within(screen.getByRole('navigation', { name: 'Mode' })).getByRole('button', {
      name: 'Graphics',
    }),
  );
  const editor = t.app.graphics;
  const doc = () => editor.store.get().history.present;
  return { ...t, editor, doc };
}

const typeIn = async (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label, { exact: true }), { target: { value } });
const field = (label: string) => screen.getByLabelText(label, { exact: true }) as HTMLInputElement;

describe('SUGGESTIONS 52–69 in Graphics mode', () => {
  it('SG62: an outline of 0.75 pt is kept and shown to two decimals', async () => {
    const s = await open();
    await s.editor.newImage({
      name: 'Rule',
      size: { width: 600, height: 400, units: 'px', dpi: 300 },
      background: '#ffffff',
    });
    s.editor.addShape('rect', { x: 10, y: 10, width: 80, height: 80 });
    await tick();
    await typeIn('Outline width in points', '0.75');
    await tick();
    expect(field('Outline width in points').value).toBe('0.75');
    const o = s.doc().layers[0]!.objects[0]!;
    // 0.75 pt at 300 dpi = 3.125 px.
    expect(o.stroke!.width).toBeCloseTo(3.125, 3);
  });

  it('SG55, SG67: Stroke ▸ Ends, Corners and the Hand-drawn style', async () => {
    const s = await open();
    s.editor.addLine({ x: 10, y: 10 }, { x: 100, y: 60 });
    await tick();
    expect(field('Ends').value).toBe('round');
    expect(field('Corners').value).toBe('round');
    await fireEvent.change(field('Ends'), { target: { value: 'square' } });
    await fireEvent.change(field('Corners'), { target: { value: 'miter' } });
    await fireEvent.change(field('Style'), { target: { value: 'rough' } });
    const o = s.doc().layers[0]!.objects[0]!;
    expect(o.stroke).toMatchObject({ cap: 'square', join: 'miter', dash: 'rough' });
    const style = field('Style') as unknown as HTMLSelectElement;
    expect([...style.options].map((x) => x.textContent)).toEqual([
      'Solid',
      'Dashed',
      'Dotted',
      'Hand-drawn',
    ]);
  });

  it('SG54: Image settings ▸ Bleed shows the trim line; the PDF is made with it and crop marks', async () => {
    const s = await open();
    await s.editor.newImage({
      name: 'Flyer',
      size: { width: 148, height: 210, units: 'mm', dpi: 150 },
      background: '#ffffff',
    });
    await tick();
    await fireEvent.click(screen.getByRole('button', { name: 'Image settings…' }));
    const d = within(screen.getByRole('dialog', { name: 'Image settings' }));
    // The size as typed (148 mm), not as its 874 px come back (147.99 mm).
    expect((d.getByLabelText('Width', { exact: true }) as HTMLInputElement).value).toBe('148.00');
    await fireEvent.change(d.getByLabelText('Bleed', { exact: true }), { target: { value: '3' } });
    expect(d.getByText(/3 mm of each edge is cut off/)).toBeTruthy();
    await fireEvent.click(d.getByRole('button', { name: 'Apply' }));
    expect(s.doc().graphic!.bleedMm).toBe(3);
    expect(s.doc().graphic!.size).toEqual({ width: 148, height: 210, units: 'mm' });
    // The trim line on the canvas, 3 mm (at 150 dpi: 17.7 px) in from each edge.
    const trim = screen.getByRole('img', { name: /Trim line/ });
    expect(Number(trim.getAttribute('x'))).toBeCloseTo((3 / 25.4) * 150, 3);
    s.editor.undo();
    await tick();
    expect(screen.queryByRole('img', { name: /Trim line/ })).toBeNull();
    s.editor.redo();
    await tick();

    await fireEvent.click(screen.getByRole('button', { name: 'Export' }));
    const e = within(screen.getByRole('dialog', { name: 'Export image' }));
    await fireEvent.click(e.getByRole('radio', { name: /PDF/ }));
    await fireEvent.click(e.getByLabelText(/Crop marks/));
    s.dialogs.exportGraphic.mockResolvedValueOnce('/work/Flyer.pdf');
    await fireEvent.click(e.getByRole('button', { name: 'Export…' }));
    await new Promise((r) => setTimeout(r, 0));
    const [, page, print] = s.pageAssets.svgToPdf.mock.calls.at(-1)!;
    expect(page.width).toBeCloseTo(148 / 25.4, 4);
    expect(print).toEqual({ bleed: expect.closeTo(3 / 25.4, 3), marks: true });
  });

  it('SG69: View options ▸ Safe zones shades the parts a phone app covers, never exported', async () => {
    const s = await open();
    await s.editor.newImage({
      name: 'Cover',
      size: { width: 720, height: 1280, units: 'px', dpi: 72 },
      background: '#ffffff',
    });
    await tick();
    expect(screen.queryByRole('img', { name: /Safe zones/ })).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: 'View options' }));
    await fireEvent.click(screen.getByRole('menuitemcheckbox', { name: /Safe zones/ }));
    const zones = screen.getByRole('img', { name: /Safe zones/ });
    const rects = [...zones.querySelectorAll('rect')].map((r) =>
      ['x', 'y', 'width', 'height'].map((a) => Number(r.getAttribute(a))),
    );
    // The top 0–166 px and the bottom 1050–1280 px are covered.
    expect(rects[0]).toEqual([0, 0, 720, 166]);
    expect(rects[1]).toEqual([0, 1050, 720, 230]);
    expect(s.doc().view).not.toHaveProperty('safeZones');
  });

  it('SG56, SG66, SG68: Export ▸ several widths, a part, slices, or a text’s different words', async () => {
    const s = await open();
    await s.editor.newImage({
      name: 'Carousel',
      size: { width: 4320, height: 1350, units: 'px', dpi: 72 },
      background: '#ffffff',
    });
    s.editor.addText({ x: 100, y: 100 }, 'Step 1');
    await tick();
    await fireEvent.click(screen.getByRole('button', { name: 'Export' }));
    const d = within(screen.getByRole('dialog', { name: 'Export image' }));
    await fireEvent.click(d.getByRole('radio', { name: /PNG/ }));

    // SG66: slices, 3 across at first (4320 / 1350), typed 4.
    await fireEvent.change(d.getByLabelText('Export'), { target: { value: 'slices' } });
    expect((d.getByLabelText('Across') as HTMLInputElement).value).toBe('3');
    await fireEvent.input(d.getByLabelText('Across'), { target: { value: '4' } });
    expect(d.getByText(/4 files into a folder you choose, each 1080 × 1350 px/)).toBeTruthy();
    // SG56: and each at two widths: 8 files.
    await fireEvent.change(d.getByLabelText('Size'), { target: { value: 'widths' } });
    await fireEvent.input(d.getByLabelText('Widths'), { target: { value: '1080, 540' } });
    expect(d.getByText(/8 files into a folder you choose, 1080, 540 px wide/)).toBeTruthy();
    await fireEvent.input(d.getByLabelText('Widths'), { target: { value: 'big' } });
    expect(d.getByText(/widths in pixels/)).toBeTruthy();
    expect((d.getByRole('button', { name: 'Export…' }) as HTMLButtonElement).disabled).toBe(true);
    await fireEvent.change(d.getByLabelText('Size'), { target: { value: 'canvas' } });

    // SG66: a part of the canvas.
    await fireEvent.change(d.getByLabelText('Export'), { target: { value: 'area' } });
    await fireEvent.input(d.getByLabelText('Left'), { target: { value: '1080' } });
    await fireEvent.input(d.getByLabelText('Part width'), { target: { value: '1080' } });
    expect(d.getByText(/1080 × 1350 px/)).toBeTruthy();

    // SG68: the selected text's words, one file each.
    const values = d.getByRole('option', { name: /different words/ }) as HTMLOptionElement;
    expect(values.disabled).toBe(false);
    await fireEvent.change(d.getByLabelText('Export'), { target: { value: 'values' } });
    await fireEvent.input(d.getByLabelText('Words'), { target: { value: '1, 2, 3, 4' } });
    expect(d.getByText(/4 files into a folder you choose/)).toBeTruthy();
    s.dialogs.chooseFolder.mockResolvedValueOnce('/work/steps');
    await fireEvent.click(d.getByRole('button', { name: 'Export…' }));
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
    expect([...s.bytes.keys()].filter((k) => k.startsWith('/work/steps/'))).toEqual([
      '/work/steps/Carousel_1.png',
      '/work/steps/Carousel_2.png',
      '/work/steps/Carousel_3.png',
      '/work/steps/Carousel_4.png',
    ]);
  });

  it('SG53: Heal ▸ Spot heal: no source line, a hint for clicking each speck', async () => {
    const s = await open();
    await s.editor.newImage({
      name: 'Old photo',
      size: { width: 100, height: 80, units: 'px', dpi: 72 },
      background: '#ffffff',
    });
    s.editor.addPixelLayer();
    s.editor.setTool('heal');
    await tick();
    expect(screen.getByTestId('clone-source').textContent).toMatch(/No source yet/);
    await fireEvent.click(screen.getByRole('checkbox', { name: /Spot heal/ }));
    await tick();
    expect(s.editor.retouchOptions().spot).toBe(true);
    expect(screen.queryByTestId('clone-source')).toBeNull();
    expect(screen.getByText(/Click each speck/)).toBeTruthy();
    expect(screen.getByLabelText('Copy from')).toBeTruthy();
  });

  it('SG59: Pixel layer says when the original is kept to make new sizes from', async () => {
    const s = await open();
    await s.editor.newImage({
      name: 'Ad',
      size: { width: 100, height: 80, units: 'px', dpi: 72 },
      background: '#ffffff',
    });
    s.editor.addPixelLayer();
    await tick();
    expect(screen.queryByTestId('original-kept')).toBeNull();
    expect(s.editor.transformPixelLayer({ width: 50, keepProportions: true })).toBeNull();
    await tick();
    expect(screen.getByTestId('original-kept').textContent).toMatch(/Original kept/);
  });

  it('SG52: a drag while the app is busy: the release’s own place, and a lost release ends the drag', async () => {
    const s = await open();
    const g = s.editor;
    let bitmap = fillRect(
      createBitmap(200, 100),
      { x: 0, y: 0, width: 200, height: 100 },
      [255, 255, 255, 255],
    );
    bitmap = fillRect(bitmap, { x: 0, y: 0, width: 1, height: 1 }, [0, 0, 0, 255]);
    const photo = createLayer('Photo', { pixels: { bitmap, x: 0, y: 0 } });
    g.store.update((st) => ({
      ...st,
      history: createHistory({ ...st.history.present, layers: [photo] }),
      layerId: photo.id,
    }));
    g.setZoom(1);
    await tick();
    const stage = screen.getByRole('application', { name: 'Stage' });
    const mouse = { pointerType: 'mouse', button: 0 };
    // Rectangle select: the last moves never came, only the release at (104, 60).
    g.setTool('select-rect');
    await fireEvent.pointerDown(stage, { clientX: 10, clientY: 10, buttons: 1, ...mouse });
    await fireEvent.pointerMove(window, { clientX: 60, clientY: 40, buttons: 1, ...mouse });
    await fireEvent.pointerUp(window, { clientX: 104, clientY: 60, ...mouse });
    expect(contentBounds(g.pixelSelection()!)).toEqual({ x: 10, y: 10, width: 94, height: 50 });
    g.deselectPixels();

    // A brush stroke whose release was lost: the next move with no button held ends it there;
    // the next press starts a stroke of its own (no band from the old place to the new).
    g.setTool('paintbrush');
    g.setBrush({ size: 4, hardness: 100 });
    const steps = () => g.store.get().history.past.length;
    const before = steps();
    await fireEvent.pointerDown(stage, { clientX: 20, clientY: 20, buttons: 1, ...mouse });
    await fireEvent.pointerMove(window, { clientX: 30, clientY: 20, buttons: 1, ...mouse });
    await fireEvent.pointerMove(window, { clientX: 150, clientY: 80, buttons: 0, ...mouse });
    expect(steps()).toBe(before + 1);
    const painted = () => g.store.get().history.present.layers[0]!.pixels!.bitmap;
    expect(pixelAt(painted(), 90, 50)).toEqual([255, 255, 255, 255]);
    // Pressed again with the first release never seen: the first drag ends first.
    await fireEvent.pointerDown(stage, { clientX: 150, clientY: 20, buttons: 1, ...mouse });
    await fireEvent.pointerMove(window, { clientX: 160, clientY: 20, buttons: 1, ...mouse });
    await fireEvent.pointerDown(stage, { clientX: 150, clientY: 80, buttons: 1, ...mouse });
    await fireEvent.pointerMove(window, { clientX: 160, clientY: 80, buttons: 1, ...mouse });
    await fireEvent.pointerUp(window, { clientX: 160, clientY: 80, ...mouse });
    expect(steps()).toBe(before + 3);
    // Nothing painted between the two strokes.
    expect(pixelAt(painted(), 155, 50)).toEqual([255, 255, 255, 255]);
  });
});
