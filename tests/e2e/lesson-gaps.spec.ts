// SUGGESTIONS 26–38 in the real app: the gaps found by following the two lesson guides click by
// click (2026-12-23). What only the built app can show: real fonts, real layout at a small
// window, the native menu, FFmpeg's time for a late snapshot.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bundledFfmpeg, run } from '../integration/helpers/ffmpeg.ts';
import { answerDialogs, launchApp, menu, openTab, pickTool, viewHelper } from './app.ts';
import { audioMode, importAudio } from './audio.ts';

/** Set to a folder to keep pictures of the fixed screens. */
const SHOTS = process.env.ONEEDITOR_SHOTS;
let dir: string;

test.beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'mve-gaps-'));
  const { ffmpeg } = bundledFfmpeg();
  await run(ffmpeg, [
    ...['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=s=1920x1080:r=30:d=60'],
    ...['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p'],
    ...['-y', join(dir, 'Long.mp4')],
  ]);
  await run(ffmpeg, [
    ...['-v', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=400x200'],
    ...['-frames:v', '1', '-y', join(dir, 'Logo.png')],
  ]);
  await run(ffmpeg, [
    ...['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2'],
    ...['-y', join(dir, 'Voice.wav')],
  ]);
});
test.afterAll(() => rm(dir, { recursive: true, force: true }));

const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `gaps-${name}.png`) });
};
const mode = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Mode' }).getByRole('button', { name }).click();
/** Its words are all inside it (not cut off) and on one line. */
const oneLine = (l: Locator) =>
  l.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const lines = new Set([...range.getClientRects()].map((r) => Math.round(r.bottom / 6)));
    return el.scrollWidth <= el.clientWidth + 1 && lines.size <= 1;
  });

test('Graphics: a text box fits its new font at once; the grid from the View menu; Step and repeat', async () => {
  const { app, window: page } = await launchApp();
  await mode(page, 'Graphics');
  await pickTool(page, 'Text');
  await page.getByLabel('Stage', { exact: true }).click({ position: { x: 120, y: 90 } });
  const props = page.getByRole('complementary', { name: 'Properties' });
  const words = props.getByLabel('Words');
  await words.fill('Wildlife Kenya');
  await words.blur();
  const width = props.getByRole('textbox', { name: 'W', exact: true });
  const inter = await width.inputValue();
  await props.getByRole('button', { name: /^Font: / }).click();
  await page.getByRole('radio', { name: 'Poppins', exact: true }).click();
  await expect(width).not.toHaveValue(inter);
  // The list of fonts has loaded Poppins, but not its bold letters: those come now.
  await props.getByRole('button', { name: 'B Bold' }).click();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  const fitted = await width.inputValue();
  // Measured again by typing the size: the same width, so the first was right.
  const size = props.getByRole('textbox', { name: 'Size', exact: true });
  const was = await size.inputValue();
  await size.fill(String(Number(was) + 10));
  await size.press('Enter');
  await size.fill(was);
  await size.press('Enter');
  await expect(width).toHaveValue(fitted);

  await menu(app, 'View', 'Grid');
  await expect(await viewHelper(page, 'Grid')).toHaveAttribute('aria-checked', 'true');
  const spacing = page.getByLabel('Grid spacing');
  await spacing.fill('40');
  await spacing.press('Enter');
  await shot(page, 'grid');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu', { name: 'View options' })).toHaveCount(0);

  // Tab from the last setting passes "Why use this?" without covering Make copies.
  await props.getByRole('button', { name: 'Step and repeat…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Step and repeat' });
  await dialog.getByLabel('Move across').fill('40');
  await dialog.getByRole('button', { name: 'Why use this?' }).focus();
  await page.waitForTimeout(200);
  await expect(page.locator('.why-tip:visible')).toHaveCount(0);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: 'Make copies' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dialog).toHaveCount(0);
  await app.close();
});

test('Video: a logo and a picture-in-picture together; a late snapshot is quick; nothing is cut off', async () => {
  test.setTimeout(120_000);
  const { app, window: page } = await launchApp();
  await answerDialogs(app, { open: [join(dir, 'Long.mp4'), join(dir, 'Logo.png')] });
  await page.getByRole('button', { name: 'Import' }).click();
  await page.getByRole('button', { name: 'Add Long.mp4 to the timeline' }).click();
  await page.keyboard.press('Home');
  const over = (name: string) =>
    page.getByRole('button', { name: `Put ${name} over the video at the playhead` }).click();
  await over('Logo.png');
  await expect(page.getByRole('button', { name: 'Show for the whole video' })).toBeVisible();
  expect(await oneLine(page.getByRole('button', { name: 'Show for the whole video' }))).toBe(true);
  await over('Long.mp4');
  const track = page.getByLabel('Over the video track');
  await expect(track.getByRole('button')).toHaveCount(2);
  const [front, back] = [
    (await track.getByRole('button', { name: /Long\.mp4/ }).boundingBox())!,
    (await track.getByRole('button', { name: /Logo\.png/ }).boundingBox())!,
  ];
  expect(front.y + front.height).toBeLessThanOrEqual(back.y);
  const swap = page.getByRole('button', { name: 'Put behind Logo.png' });
  await expect(swap).toBeVisible();
  for (const row of await page.locator('.th.overlay .tn, .th.overlay .ts').all())
    expect(await oneLine(row)).toBe(true);
  await shot(page, 'overlay');
  await swap.click();
  await expect(page.getByRole('button', { name: 'Bring in front of Logo.png' })).toBeVisible();

  // Near the end of a minute of video.
  await page.getByLabel('Timeline zoom').fill('5');
  const ruler = page.locator('.timeline .ruler');
  await ruler.click({ position: { x: 5 * 58, y: 8 } });
  await page.getByRole('button', { name: 'Snapshot' }).click();
  const dialog = page.getByRole('dialog', { name: 'Snapshot' });
  await expect(dialog.getByLabel('File name')).toHaveValue(/^Snapshot_5\d\.\d\ds$/);
  const started = Date.now();
  await dialog.getByRole('button', { name: 'Add to media' }).click();
  await expect(dialog.getByRole('status', { name: 'Snapshot progress' })).toHaveText(/saving/i);
  await shot(page, 'snapshot');
  await expect(dialog).toHaveCount(0, { timeout: 60_000 });
  // It took more than a minute at 28 s; the whole 58 s are still read, but only once.
  expect(Date.now() - started).toBeLessThan(30_000);
  await openTab(page, 'Clip');
  await app.close();
});

test('Audio: the export box’s buttons stay on one line; pan is typed; the dialogs say what they do', async () => {
  const { app, window: page } = await launchApp();
  await audioMode(page);
  await importAudio(app, page, join(dir, 'Voice.wav'), 1);
  const pan = page.getByLabel('Exact pan of Voice');
  await pan.fill('-35');
  await pan.press('Enter');
  await expect(page.getByLabel('Pan of Voice', { exact: true })).toHaveValue('-0.35');
  await shot(page, 'audio-tracks');
  await menu(app, 'File', 'Export Audio…');
  const dialog = page.getByRole('dialog', { name: 'Export audio' });
  for (const name of ['Format', 'Bit rate']) {
    const group = dialog.getByRole('group', { name, exact: true });
    const box = (await group.boundingBox())!;
    for (const b of await group.getByRole('button').all()) {
      expect(await oneLine(b)).toBe(true);
      const r = (await b.boundingBox())!;
      expect(r.y >= box.y && r.y + r.height <= box.y + box.height + 0.5).toBe(true);
    }
  }
  const outer = (await dialog.boundingBox())!;
  for (const b of await dialog.getByRole('button').all()) {
    const r = await b.boundingBox();
    if (r) expect(r.x + r.width).toBeLessThanOrEqual(outer.x + outer.width);
  }
  await shot(page, 'audio-export');
  await app.close();
});

// SUGGESTIONS 39–42, found while writing the guides' Parts 5 and 6.

/** The colour in the middle of a small screenshot at a point of the window. */
async function shownAt(page: Page, x: number, y: number): Promise<number[]> {
  const png = await page.screenshot({ clip: { x: x - 2, y: y - 2, width: 5, height: 5 } });
  return page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(
      new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))]),
    );
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(bitmap, 0, 0);
    const [r, g, b] = ctx.getImageData(bitmap.width >> 1, bitmap.height >> 1, 1, 1).data;
    return [r!, g!, b!];
  }, png.toString('base64'));
}

test('Graphics: black painted on a layer mask hides the picture, white brings it back; Ungroup keeps the parts', async () => {
  const { app, window: page } = await launchApp();
  await mode(page, 'Graphics');
  await answerDialogs(app, { open: [join(dir, 'Logo.png')] }); // red, 400 × 200
  await menu(app, 'File', 'Open Picture as Image…');
  const layers = page.getByRole('complementary', { name: 'Layers' });
  await expect(layers.getByRole('button', { name: 'Add mask' })).toBeVisible();
  const box = (await page.getByRole('application', { name: 'Stage' }).boundingBox())!;
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const isRed = async () => {
    await page.mouse.move(box.x + 5, box.y + 5); // the brush's ring is not in the way
    const [r, g, b] = await shownAt(page, at.x, at.y);
    return r! > 200 && g! < 60 && b! < 60;
  };
  expect(await isRed()).toBe(true);
  await layers.getByRole('button', { name: 'Add mask' }).click();
  const paint = layers.getByRole('button', { name: 'Paint on mask' });
  await expect(paint).toHaveAttribute('aria-pressed', 'true');
  await pickTool(page, 'Paintbrush');
  const props = page.getByRole('complementary', { name: 'Properties' });
  await props.getByLabel('Size', { exact: true }).fill('60');
  await props.getByLabel('Size', { exact: true }).press('Enter');
  const stroke = async () => {
    await page.mouse.move(at.x - 20, at.y);
    await page.mouse.down();
    await page.mouse.move(at.x + 20, at.y, { steps: 5 });
    await page.mouse.up();
  };
  await stroke();
  await expect.poll(isRed).toBe(false);
  await shot(page, 'mask');
  expect(await oneLine(paint)).toBe(true);
  await props.getByRole('button', { name: 'Swap' }).click(); // white
  await stroke();
  await expect.poll(isRed).toBe(true);
  // Off: the same brush paints on the picture.
  await paint.click();
  await stroke();
  await expect.poll(isRed).toBe(false);
  await layers.getByRole('button', { name: 'Delete mask' }).click();
  expect(await isRed()).toBe(false);

  // The parts of a group stay selected when it is taken apart.
  await layers.getByRole('button', { name: 'Layer', exact: true }).click();
  for (const x of [0.2, 0.7]) {
    await pickTool(page, 'Rectangle'); // drawing one goes back to Select
    await page.mouse.move(box.x + box.width * x, box.y + 20);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * x + 40, box.y + 60, { steps: 3 });
    await page.mouse.up();
  }
  await pickTool(page, 'Select');
  await menu(app, 'Edit', 'Select All');
  await expect(page.getByText('2 selected')).toBeVisible();
  await page.keyboard.press('ControlOrMeta+g');
  await expect(page.getByText('1 selected')).toBeVisible();
  // Straight from the button and from a box just typed in, as a student does it.
  await props.getByRole('button', { name: 'Ungroup' }).click();
  await expect(page.getByText('2 selected')).toBeVisible();
  const opacity = props.getByRole('textbox', { name: 'Opacity', exact: true });
  await opacity.fill('50');
  await page.keyboard.press('ControlOrMeta+g');
  await expect(page.getByText('1 selected')).toBeVisible();
  await page.keyboard.press('ControlOrMeta+Shift+g');
  await expect(page.getByText('2 selected')).toBeVisible();
  await expect(opacity).toHaveValue('50');
  await app.close();
});

test('Video and Audio: the preview fills the frame as the export does; the start is scrolled to', async () => {
  const { app, window: page } = await launchApp();
  await answerDialogs(app, { open: [join(dir, 'Long.mp4')] });
  await page.getByRole('button', { name: 'Import' }).click();
  await page.getByRole('button', { name: 'Add Long.mp4 to the timeline' }).click();
  const clip = page.locator('[data-preview] video');
  await expect(clip).toBeVisible({ timeout: 60_000 });
  const fitted = async (how: string) => {
    await page.getByRole('button', { name: /^Project settings/ }).click();
    const d = page.getByRole('dialog', { name: 'Project settings' });
    await d.getByRole('radio', { name: 'Custom', exact: true }).check();
    await d.getByLabel('Width').fill('1080');
    await d.getByLabel('Height').fill('1920');
    await d.getByText(how).click();
    await d.getByRole('button', { name: 'Apply' }).click();
    await expect(d).toHaveCount(0);
    const box = (await page.locator('[data-preview]').boundingBox())!;
    // Near the top, in the middle: a bar when the wide clip is fitted, else the test card.
    return () => shownAt(page, box.x + box.width / 2, box.y + box.height * 0.1);
  };
  const dark = (c: number[]) => Math.max(...c) < 24;
  await expect.poll(async () => dark(await (await fitted('Fit with black bars'))())).toBe(true);
  const filled = await fitted('Crop to fill');
  await expect.poll(async () => dark(await filled())).toBe(false);
  await shot(page, 'crop-preview');

  const lanes = page.locator('.timeline .scroller');
  const left = () => lanes.evaluate((el) => el.scrollLeft);
  await page.getByLabel('Timeline zoom').fill('80');
  await page.getByRole('button', { name: 'Go to the end' }).click();
  await expect.poll(left).toBeGreaterThan(1000);
  await page.getByRole('button', { name: 'Go to the start' }).click();
  await expect.poll(left).toBe(0);
  // Scrolled away by hand, the playhead at the start already.
  await lanes.evaluate((el) => (el.scrollLeft = 900));
  await page.getByRole('button', { name: 'Go to the start' }).click();
  await expect.poll(left).toBe(0);

  await audioMode(page);
  await importAudio(app, page, join(dir, 'Voice.wav'), 1);
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Zoom in' }).click();
  const tracks = page.locator('.scroller:visible');
  await tracks.evaluate((el) => (el.scrollLeft = 900));
  await expect.poll(() => tracks.evaluate((el) => el.scrollLeft)).toBeGreaterThan(100);
  await page.getByRole('button', { name: 'Skip to start' }).click();
  await expect.poll(() => tracks.evaluate((el) => el.scrollLeft)).toBe(0);
  await app.close();
});
