// SUGGESTIONS 44–51 and 80–87 in the screens: the Inspector, the Audio inspector, the Over the
// video inspector, the toolbar, the timeline and the preview.
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { setClipMuted } from '../../../src/app/commands.ts';
import type { ProbeInfo } from '../../../src/core/ports.ts';
import App from '../../../src/ui/App.svelte';
import Inspector from '../../../src/ui/Inspector.svelte';
import { menuActions } from '../../../src/ui/menu-actions.ts';
import Preview from '../../../src/ui/Preview.svelte';
import Timeline from '../../../src/ui/Timeline.svelte';
import { IMAGE, testApp, VIDEO } from '../../helpers/test-app.ts';

const MUSIC: ProbeInfo = {
  kind: 'audio',
  container: 'mp3',
  duration: 30,
  sizeBytes: 1,
  audio: { codec: 'mp3', sampleRate: 44100, channels: 2 },
};
const field = (name: string) => screen.getByLabelText(name) as HTMLInputElement;
const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } });

async function withClip() {
  const t = testApp({ '/m/clip.mp4': VIDEO, '/m/Logo.png': IMAGE, '/m/music.mp3': MUSIC });
  await t.importFiles('/m/clip.mp4', '/m/Logo.png', '/m/music.mp3');
  const id = (path: string) =>
    t.app.store.get().history.present.media.find((m) => m.path === path)!.id;
  t.app.addToTimeline(id('/m/clip.mp4'));
  const project = () => t.app.store.get().history.present;
  const clip = () => project().timeline.main[0]!;
  return { ...t, id, project, clip };
}

describe('SG85 faster than 4× for a clip without sound', () => {
  it('SG85: 8× and 16× once the sound is removed; the hint says it plays without sound', async () => {
    const { app, clip } = await withClip();
    app.edit(setClipMuted(clip().id, true));
    app.select(clip().id);
    render(Inspector, { props: { app } });
    await fireEvent.click(screen.getByRole('button', { name: '16×' }));
    expect(clip()).toMatchObject({ speed: 16 });
    expect(screen.getByText(/faster than 4×, a clip plays without its sound/i)).toBeTruthy();
  });

  it('SG85: with its sound, 8× is explained and changes nothing', async () => {
    const { app, clip } = await withClip();
    app.select(clip().id);
    render(Inspector, { props: { app } });
    await fireEvent.click(screen.getByRole('button', { name: '8×' }));
    expect(screen.getByRole('alert').textContent).toMatch(/remove sound first/i);
    expect(clip()).toMatchObject({ speed: 1 });
  });
});

describe('SG51 a smooth speed ramp', () => {
  it('SG51: ticked, a start and end speed; the hint says the sound is not heard', async () => {
    const { app, clip } = await withClip();
    app.select(clip().id);
    render(Inspector, { props: { app } });
    await fireEvent.click(screen.getByLabelText('Change speed smoothly'));
    await type('Start speed', '1');
    await type('End speed', '3');
    expect(clip()).toMatchObject({ speed: 2, ramp: { from: 1, to: 3 } });
    expect(screen.getByText(/not heard during a speed ramp/i)).toBeTruthy();
    expect(screen.getByText('5.00 s')).toBeTruthy();
    await fireEvent.click(screen.getByLabelText('Change speed smoothly'));
    expect(clip()).not.toHaveProperty('ramp');
  });
});

describe('SG84 repeat a short clip', () => {
  it('SG84: Repeat ×3 and Loop to fill', async () => {
    const { app, clip, project } = await withClip();
    app.select(clip().id);
    render(Inspector, { props: { app } });
    await fireEvent.click(screen.getByRole('button', { name: 'Repeat ×3' }));
    expect(project().timeline.main).toHaveLength(3);
    app.undo();
    app.select(clip().id);
    await type('Loop to fill', '25');
    expect(project().timeline.main.map((m) => m.type === 'video' && m.out)).toEqual([10, 10, 5]);
  });
});

describe('SG44 and SG47 captions', () => {
  it('SG44: Duplicate puts a copy right after it, selected; SG47: Move right', async () => {
    const t = testApp();
    t.app.setPlayhead(2);
    t.app.addText('caption');
    render(Inspector, { props: { app: t.app } });
    const text = () => t.app.store.get().history.present.timeline.text;
    await type('Move right', '-20');
    expect(text()[0]!.style.right).toBe(-20);
    await fireEvent.click(screen.getByRole('button', { name: 'Duplicate' }));
    expect(text()).toHaveLength(2);
    expect(text()[1]).toMatchObject({ start: text()[0]!.start + text()[0]!.duration });
    expect(text()[1]!.style.right).toBe(-20);
    expect(t.app.store.get().selection).toBe(text()[1]!.id);
  });
});

describe('SG46 music lowered under the clip’s own sound', () => {
  it('SG46: Lower under ▸ The clips’ own sound', async () => {
    const { app, id, project } = await withClip();
    app.setPlayhead(0);
    app.addToTimeline(id('/m/music.mp3'));
    render(Inspector, { props: { app } });
    await fireEvent.click(screen.getByLabelText(/lower under voiceover/i));
    await fireEvent.change(screen.getByLabelText('Lower under'), { target: { value: 'clips' } });
    expect(project().timeline.audio[0][0]).toMatchObject({ duck: true, duckUnder: 'clips' });
  });
});

describe('SG48 Add voiceover beside Add music', () => {
  it('SG48: the toolbar button puts a sound on the voiceover track', async () => {
    const { app, dialogs, project } = await withClip();
    dialogs.openMedia.mockResolvedValueOnce(['/m/music.mp3']);
    render(App, { props: { app } });
    await fireEvent.click(screen.getByRole('button', { name: 'Add voiceover' }));
    await expect.poll(() => project().timeline.audio[1]).toHaveLength(1);
  });
});

describe('SG49, SG83, SG86, SG87 over the video', () => {
  it('SG83: Move right and Move down; SG49: comes in and goes out with a movement time', async () => {
    const { app, id, project } = await withClip();
    app.addOverTheVideo(id('/m/Logo.png'));
    render(Inspector, { props: { app } });
    const item = () => project().timeline.overlay![0]!;
    await type('Move right', '10');
    await type('Move down', '-5');
    await fireEvent.change(screen.getByLabelText('Comes in'), {
      target: { value: 'slide-left' },
    });
    await fireEvent.change(screen.getByLabelText('Goes out'), { target: { value: 'grow' } });
    await type('Movement time', '0.5');
    expect(item()).toMatchObject({
      right: 10,
      down: -5,
      entrance: 'slide-left',
      exit: 'grow',
      moveSeconds: 0.5,
    });
  });

  it('SG86: + Wave on the timeline adds a sound wave; its track and colour', async () => {
    const { app, id, project } = await withClip();
    app.setPlayhead(0);
    app.addToTimeline(id('/m/music.mp3'));
    render(Timeline, { props: { app } });
    await fireEvent.click(screen.getByRole('button', { name: 'Add a sound wave over the video' }));
    const wave = () => project().timeline.overlay![0]!;
    expect(wave()).toMatchObject({ type: 'wave', track: 0 });
    const lane = screen.getByLabelText('Over the video track');
    expect(within(lane).getByRole('button', { name: /sound wave \(music\)/i })).toBeTruthy();
    render(Inspector, { props: { app } });
    expect(screen.getByText(/sound wave of the music/i)).toBeTruthy();
    await fireEvent.change(screen.getByLabelText('Sound of'), { target: { value: '1' } });
    expect(wave()).toMatchObject({ track: 1 });
  });

  it('SG86: the preview draws the wave as bars in its colour', async () => {
    const { app, id } = await withClip();
    app.setPlayhead(0);
    app.addToTimeline(id('/m/music.mp3'));
    app.addSoundWave();
    const { container } = render(Preview, { props: { app } });
    const bars = container.querySelectorAll('.overlay svg.wave rect');
    expect(bars.length).toBe(24);
    expect(bars[0]!.getAttribute('fill')).toBe('#ffffff');
  });

  it('SG87: a lower third: the caption ticked in Group moves with the panel', async () => {
    const { app, id, project } = await withClip();
    app.setPlayhead(1);
    app.addOverTheVideo(id('/m/Logo.png'));
    const panel = project().timeline.overlay![0]!;
    app.addText('caption');
    app.select(panel.id);
    render(Inspector, { props: { app } });
    const group = screen.getByRole('group', { name: 'Moves with this' });
    await fireEvent.click(within(group).getByRole('checkbox', { name: /caption/i }));
    await type('Starts at', '3');
    expect(project().timeline.text[0]!.start).toBe(3);
  });
});

describe('SG45 File ▸ Import and Export Subtitles', () => {
  it('SG45: the menu actions read an SRT file and save one', async () => {
    const { app, dialogs, disk, project } = await withClip();
    disk.set('/m/talk.srt', '1\n00:00:01,000 --> 00:00:02,500\nHello\n');
    dialogs.openSubtitles.mockResolvedValueOnce('/m/talk.srt');
    await menuActions(app).importSubtitles();
    expect(project().timeline.text).toMatchObject([
      { kind: 'subtitle', text: 'Hello', start: 1, duration: 1.5 },
    ]);
    dialogs.saveSubtitles.mockResolvedValueOnce('/m/out.vtt');
    await menuActions(app).exportSubtitles();
    expect(disk.get('/m/out.vtt')).toMatch(/^WEBVTT/);
  });
});
