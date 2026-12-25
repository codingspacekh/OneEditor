// SUGGESTIONS 44–51 and 80–87 in the real app: a time-lapse (16× without sound, repeated, a
// speed ramp), a voiceover with its sound wave, a sliding lower third grouped with its caption,
// subtitles from an SRT file and back, music lowered under the clips' own sound, and the export
// FFmpeg makes of it all.
import { expect, test, type Page } from '@playwright/test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bundledFfmpeg, run } from '../integration/helpers/ffmpeg.ts';
import { answerDialogs, exportVideo, launchApp, menu, openTab } from './app.ts';

/** Set to a folder to keep pictures of the new screens. */
const SHOTS = process.env.ONEEDITOR_SHOTS;
let dir: string;

test.beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'mve-gaps2-'));
  const { ffmpeg } = bundledFfmpeg();
  await run(ffmpeg, [
    ...['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=s=1280x720:r=30:d=60'],
    ...['-f', 'lavfi', '-i', 'sine=frequency=330:duration=60'],
    ...['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-shortest'],
    ...['-y', join(dir, 'Clouds.mp4')],
  ]);
  await run(ffmpeg, [
    ...['-v', 'error', '-f', 'lavfi', '-i', 'color=c=blue:s=600x120'],
    ...['-frames:v', '1', '-y', join(dir, 'Panel.png')],
  ]);
  await run(ffmpeg, [
    ...['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=3'],
    ...['-y', join(dir, 'Voice.wav')],
  ]);
  await writeFile(
    join(dir, 'Talk.srt'),
    '1\r\n00:00:00,500 --> 00:00:02,000\r\nWelcome to Kenya\r\n\r\n2\r\n00:00:02,500 --> 00:00:04,000\r\n<i>The clouds</i>\r\n',
  );
});
test.afterAll(() => rm(dir, { recursive: true, force: true }));

const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `gaps2-${name}.png`) });
};
const typeIn = async (page: Page, label: string, value: string) => {
  const box = page.getByLabel(label, { exact: true });
  await box.fill(value);
  await box.press('Enter');
};

/** The length in seconds and the streams of a file, as ffprobe reads them. */
async function probe(path: string): Promise<{ duration: number; streams: string[] }> {
  const { stdout } = await run(bundledFfmpeg().ffprobe, [
    ...['-v', 'error', '-show_entries', 'format=duration:stream=codec_type', '-of', 'json'],
    path,
  ]);
  const json = JSON.parse(stdout) as {
    format: { duration: string };
    streams: { codec_type: string }[];
  };
  return { duration: Number(json.format.duration), streams: json.streams.map((s) => s.codec_type) };
}

test('Video: a time-lapse, a voiceover and its sound wave, a sliding lower third, subtitles in and out', async () => {
  test.setTimeout(300_000);
  const { app, window: page } = await launchApp();
  const clips = page.locator('.video-lane');
  await answerDialogs(app, { open: [join(dir, 'Clouds.mp4'), join(dir, 'Panel.png')] });
  await page.getByRole('button', { name: 'Import' }).click();
  await page.getByRole('button', { name: 'Add Clouds.mp4 to the timeline' }).click();
  await clips.getByRole('button', { name: /Clouds\.mp4/ }).click();

  // SG85: 16× once the sound is removed (a minute of clouds in 3.75 s).
  await openTab(page, 'Audio');
  await page.getByLabel('Remove sound').check();
  await openTab(page, 'Clip');
  await page.getByRole('button', { name: '16×', exact: true }).click();
  await expect(page.getByText(/faster than 4×, a clip plays without its sound/i)).toBeVisible();
  // SG84: played twice.
  await page.getByRole('button', { name: 'Repeat ×2' }).click();
  await expect(clips.getByRole('button', { name: /Clouds\.mp4/ })).toHaveCount(2);
  // SG51: the first copy slows from 16× to 8× (an average of 12×: 5 s).
  await clips
    .getByRole('button', { name: /Clouds\.mp4/ })
    .first()
    .click();
  await page.getByLabel('Change speed smoothly').check();
  await expect(page.getByLabel('End speed', { exact: true })).toHaveValue('8');
  await expect(page.getByText('is not heard during a speed ramp')).toBeVisible();
  await shot(page, 'ramp');

  // SG48: a voiceover from the toolbar, at the start.
  await page.keyboard.press('Home');
  await answerDialogs(app, { open: [join(dir, 'Voice.wav')] });
  await page.getByRole('button', { name: 'Add voiceover' }).click();
  await expect(
    page.getByLabel('Voiceover track').getByRole('button', { name: /Voice/ }),
  ).toHaveCount(1);
  // SG86: its sound wave over the video.
  await page.getByRole('button', { name: 'Add a sound wave over the video' }).click();
  await expect(page.getByText(/sound wave of the voiceover/i)).toBeVisible();
  await expect(page.locator('.overlays svg.wave rect')).toHaveCount(24);

  // SG49, SG83: a panel slides in from the left, moved right and down from the bottom left.
  await page.keyboard.press('Home');
  await page.getByRole('button', { name: 'Put Panel.png over the video at the playhead' }).click();
  await page.getByRole('button', { name: 'Bottom left', exact: true }).click();
  await typeIn(page, 'Move right', '5');
  await typeIn(page, 'Move down', '-10');
  await page.getByLabel('Comes in').selectOption('slide-left');
  await page.getByLabel('Goes out').selectOption('slide-bottom');
  await typeIn(page, 'Movement time', '0.5');
  // SG81: a third item at the same time is refused with a clear message.
  await page.getByRole('button', { name: 'Put Clouds.mp4 over the video at the playhead' }).click();
  await expect(
    page.getByText(/Clouds\.mp4 was not added: .* already over the video/),
  ).toBeVisible();

  // SG87: a caption grouped with the panel moves with it.
  await page.getByRole('button', { name: 'Add caption' }).click();
  const panel = page.getByLabel('Over the video track').getByRole('button', { name: /Panel\.png/ });
  await panel.click();
  await page
    .getByRole('group', { name: 'Moves with this' })
    .getByRole('checkbox', { name: /caption/i })
    .check();
  await typeIn(page, 'Starts at', '1');
  await shot(page, 'lower-third');

  // SG45: subtitles from an SRT file, then saved as VTT.
  await answerDialogs(app, {
    open: [join(dir, 'Talk.srt')],
    exportTo: join(dir, 'Talk.vtt'),
  });
  await menu(app, 'File', 'Import Subtitles…');
  await expect(page.getByText('Added 2 subtitles from Talk.srt.')).toBeVisible();
  await menu(app, 'File', 'Export Subtitles…');
  await expect(page.getByText(/Saved 2 subtitles to Talk\.vtt/)).toBeVisible();
  const vtt = await readFile(join(dir, 'Talk.vtt'), 'utf8');
  expect(vtt).toMatch(/^WEBVTT/);
  expect(vtt).toContain('00:00:00.500 --> 00:00:02.000\nWelcome to Kenya');
  expect(vtt).toContain('The clouds');

  // The export: 5 s + 3.75 s, with the voiceover's sound.
  const output = join(dir, 'Clouds out.mp4');
  await answerDialogs(app, { exportTo: output });
  await exportVideo(page, output);
  const { duration, streams } = await probe(output);
  expect(duration).toBeGreaterThan(8.5);
  expect(duration).toBeLessThan(9.1);
  expect(streams).toEqual(['video', 'audio']);
  await app.close();
});
