// SUGGESTIONS 52–69 in the real app: the Graphics gaps found by the lesson guides' Parts 7–9
// (2026-12-24). What only the built app can show: Chromium's real PDF (its page size exact to the
// hundredth of a point, the trim box, crop marks), the bundled fonts drawn by the real canvas
// (Anton inside its box), several files written by one export, the native menu.
import { expect, test, type Page } from '@playwright/test';
import { mkdir, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bundledFfmpeg, run } from '../integration/helpers/ffmpeg.ts';
import { answerDialogs, launchApp, menu, pickTool } from './app.ts';

let dir: string;
test.beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'mve-graphics-gaps-'));
});
test.afterAll(() => rm(dir, { recursive: true, force: true }));

const MM = 72 / 25.4;

const mode = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Mode' }).getByRole('button', { name }).click();

async function type(page: Page, label: string, value: string) {
  const box = page.getByLabel(label, { exact: true });
  await box.fill(value);
  await box.press('Tab');
}

/** A PNG's width and height from its header. */
const pngSize = (b: Uint8Array) => ({
  width: (b[16]! << 24) | (b[17]! << 16) | (b[18]! << 8) | b[19]!,
  height: (b[20]! << 24) | (b[21]! << 16) | (b[22]! << 8) | b[23]!,
});

/** A picture's pixels as FFmpeg decodes them (RGBA, row by row). */
async function rgba(file: string): Promise<Uint8Array> {
  const raw = join(dir, `${Math.random().toString(36).slice(2)}.rgba`);
  await run(bundledFfmpeg().ffmpeg, [
    ...['-v', 'error', '-i', file, '-frames:v', '1', '-vf', 'format=rgba'],
    ...['-f', 'rawvideo', '-y', raw],
  ]);
  return readFile(raw);
}

/** A PDF's last box of a kind (the incremental update's), as [x0, y0, x1, y1] in pt. */
function lastBox(pdf: string, kind: 'MediaBox' | 'TrimBox' | 'BleedBox'): number[] {
  const all = [...pdf.matchAll(new RegExp(`/${kind}\\s*\\[([^\\]]*)\\]`, 'g'))];
  expect(all.length).toBeGreaterThan(0);
  return all.at(-1)![1]!.trim().split(/\s+/).map(Number);
}
const sizeOf = (b: number[]) => [b[2]! - b[0]!, b[3]! - b[1]!];

async function exportImage(
  page: Page,
  format: RegExp,
  set?: (box: ReturnType<Page['getByRole']>) => Promise<void>,
) {
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const box = page.getByRole('dialog', { name: 'Export image' });
  await box.getByRole('radio', { name: format }).check();
  if (set) await set(box);
  await box.getByRole('button', { name: 'Export…' }).click();
  await expect(box).toBeHidden({ timeout: 60_000 });
}

test('SG54, SG69: a 216 × 303 mm flyer with 3 mm bleed: the PDF page exact, a trim box, crop marks; safe zones never printed', async () => {
  test.setTimeout(180_000);
  const { app, window: page } = await launchApp();
  await mode(page, 'Graphics');
  await page.getByRole('button', { name: 'New image' }).click();
  const make = page.getByRole('dialog', { name: 'New image' });
  await make.getByLabel('Units').selectOption('mm');
  await type(page, 'Width', '216');
  await type(page, 'Height', '303');
  await make.getByLabel('Resolution').fill('100');
  await make.getByLabel('Resolution').press('Tab');
  await make.getByRole('button', { name: 'Create' }).click();
  await expect(make).toBeHidden();

  // SG54: the bleed in Image settings; the trim line on the stage.
  await page.getByRole('button', { name: /^Image settings:/ }).click();
  const settings = page.getByRole('dialog', { name: 'Image settings' });
  await type(page, 'Bleed', '3');
  await expect(settings.getByText(/Bleed: 3 mm of each edge/)).toBeVisible();
  await settings.getByRole('button', { name: 'Apply' }).click();
  await expect(settings).toBeHidden();
  await expect(page.getByRole('img', { name: /Trim line/ })).toBeAttached();

  // SG69: View ▸ Safe Zones shows the zones on the stage, and the menu turns them off again.
  await menu(app, 'View', 'Safe Zones');
  await expect(page.getByRole('img', { name: /Safe zones/ })).toBeAttached();

  // The PDF: the page 216 × 303 mm to the hundredth of a point (not 215.9 mm, US Letter's width).
  const plain = join(dir, 'Flyer.pdf');
  await answerDialogs(app, { exportTo: plain });
  await exportImage(page, /PDF/);
  const text = (await readFile(plain)).toString('latin1');
  const [w, h] = sizeOf(lastBox(text, 'MediaBox'));
  expect(Math.abs(w! - 216 * MM)).toBeLessThan(0.01);
  expect(Math.abs(h! - 303 * MM)).toBeLessThan(0.01);
  const [tw, th] = sizeOf(lastBox(text, 'TrimBox'));
  expect(Math.abs(tw! - 210 * MM)).toBeLessThan(0.01);
  expect(Math.abs(th! - 297 * MM)).toBeLessThan(0.01);
  // The safe zones are a guide on the stage only.
  expect(text).not.toMatch(/Safe zones/);

  // With crop marks: a 10 mm margin round the page for them, the trim box still A4.
  const marked = join(dir, 'Flyer marks.pdf');
  await answerDialogs(app, { exportTo: marked });
  await exportImage(page, /PDF/, (box) =>
    box.getByRole('checkbox', { name: /Crop marks/ }).check(),
  );
  const withMarks = (await readFile(marked)).toString('latin1');
  const [mw, mh] = sizeOf(lastBox(withMarks, 'MediaBox'));
  expect(Math.abs(mw! - 236 * MM)).toBeLessThan(0.01);
  expect(Math.abs(mh! - 323 * MM)).toBeLessThan(0.01);
  const [tw2] = sizeOf(lastBox(withMarks, 'TrimBox'));
  expect(Math.abs(tw2! - 210 * MM)).toBeLessThan(0.01);
  await menu(app, 'View', 'Safe Zones');
  await expect(page.getByRole('img', { name: /Safe zones/ })).toHaveCount(0);
  await app.close();
});

test('SG64, SG56, SG66, SG68: Anton drawn inside its box; widths, slices and words exported as several files', async () => {
  test.setTimeout(180_000);
  const { app, window: page } = await launchApp();
  await mode(page, 'Graphics');
  // SG64: a big Anton number, its box's top at Y 100 on the 1280 × 720 canvas.
  await pickTool(page, 'Text');
  await page.getByLabel('Stage', { exact: true }).click({ position: { x: 120, y: 90 } });
  const props = page.getByRole('complementary', { name: 'Properties' });
  const words = props.getByLabel('Words');
  await words.fill('Step 25');
  await words.blur();
  await props.getByRole('button', { name: /^Font: / }).click();
  await page.getByRole('radio', { name: 'Anton', exact: true }).click();
  const size = props.getByRole('textbox', { name: 'Size', exact: true });
  await size.fill('200');
  await size.press('Enter');
  const y = props.getByRole('textbox', { name: 'Y', exact: true });
  await y.fill('100');
  await y.press('Enter');
  await page.evaluate(() => document.fonts.ready);
  const x = Number(await props.getByRole('textbox', { name: 'X', exact: true }).inputValue());
  const w = Number(await props.getByRole('textbox', { name: 'W', exact: true }).inputValue());
  const png = join(dir, 'Anton.png');
  await answerDialogs(app, { exportTo: png });
  await exportImage(page, /PNG/);
  const pixels = await rgba(png);
  const inked = (row: number) => {
    let n = 0;
    for (let c = Math.max(0, Math.floor(x)); c < Math.min(1280, Math.ceil(x + w)); c++) {
      const at = (row * 1280 + c) * 4;
      if (pixels[at]! < 128 && pixels[at + 3]! > 128) n++;
    }
    return n;
  };
  // Nothing above the box (Anton's digits stood 0.14 em above it); the letters start just below.
  for (let row = 60; row < 100; row++) expect(inked(row)).toBe(0);
  expect([...Array(60).keys()].some((i) => inked(100 + i) > 0)).toBe(true);

  // SG56: several widths at once, into a folder.
  const widths = join(dir, 'widths');
  await mkdir(widths);
  await answerDialogs(app, { open: [widths] });
  await exportImage(page, /PNG/, async (box) => {
    await box.getByLabel('Size').selectOption('widths');
    await box.getByLabel('Widths').fill('640, 320');
  });
  const made = (await readdir(widths)).sort();
  expect(made).toHaveLength(2);
  const sizes = await Promise.all(made.map(async (f) => pngSize(await readFile(join(widths, f)))));
  expect(sizes.map((s) => s.width).sort((a, b) => a - b)).toEqual([320, 640]);
  expect(sizes.find((s) => s.width === 640)!.height).toBe(360);

  // SG66: the canvas cut into 2 slices across.
  const slices = join(dir, 'slices');
  await mkdir(slices);
  await answerDialogs(app, { open: [slices] });
  await exportImage(page, /PNG/, async (box) => {
    await box.getByLabel('Export').selectOption('slices');
    await box.getByLabel('Across').fill('2');
  });
  const cut = (await readdir(slices)).sort();
  expect(cut).toHaveLength(2);
  expect(cut[0]).toMatch(/_1\.png$/);
  for (const f of cut)
    expect(pngSize(await readFile(join(slices, f)))).toEqual({ width: 640, height: 720 });

  // SG68: the selected text with each word in turn, one SVG each.
  const steps = join(dir, 'steps');
  await mkdir(steps);
  await answerDialogs(app, { open: [steps] });
  await exportImage(page, /SVG/, async (box) => {
    await box.getByLabel('Export').selectOption('values');
    await box.getByLabel('Words').fill('Step 1\nStep 2\nStep 3');
  });
  const badges = (await readdir(steps)).sort();
  expect(badges).toHaveLength(3);
  expect(await readFile(join(steps, badges[2]!), 'utf8')).toContain('Step 3');
  await app.close();
});

test('SG57: Edit ▸ Paste in Place puts the copy exactly over the original', async () => {
  const { app, window: page } = await launchApp();
  await mode(page, 'Graphics');
  await pickTool(page, 'Rectangle');
  const stage = page.getByRole('application', { name: 'Stage' });
  const box = (await stage.boundingBox())!;
  await page.mouse.move(box.x + 100, box.y + 80);
  await page.mouse.down();
  await page.mouse.move(box.x + 220, box.y + 160, { steps: 5 });
  await page.mouse.up();
  const props = page.getByRole('complementary', { name: 'Properties' });
  const x = await props.getByRole('textbox', { name: 'X', exact: true }).inputValue();
  // Copied as Ctrl/Cmd + C does (the window is in the background, so the menu's Copy has no
  // focused page to copy from).
  await page.evaluate(() =>
    document.dispatchEvent(
      new ClipboardEvent('copy', { bubbles: true, clipboardData: new DataTransfer() }),
    ),
  );
  await menu(app, 'Edit', 'Paste in Place');
  const layers = page.getByRole('complementary', { name: 'Layers' });
  await expect(layers.getByText('Rectangle 2')).toBeVisible();
  await expect(props.getByRole('textbox', { name: 'X', exact: true })).toHaveValue(x);
  await app.close();
});
