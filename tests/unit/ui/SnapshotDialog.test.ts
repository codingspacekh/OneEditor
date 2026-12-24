import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/svelte';
import App from '../../../src/ui/App.svelte';
import { testApp } from '../../helpers/test-app.ts';

async function open() {
  const t = testApp();
  await t.importFiles('/m/clip.mp4');
  t.app.addToTimeline(t.app.store.get().history.present.media[0]!.id);
  t.app.setPlayhead(6);
  render(App, { props: { app: t.app } });
  await fireEvent.click(screen.getByRole('button', { name: 'Snapshot' }));
  return { ...t, dialog: screen.getByRole('dialog', { name: 'Snapshot' }) };
}

describe('snapshot dialog (V10, screen 09)', () => {
  it('starts at the playhead and steps one frame at a time, moving the preview', async () => {
    const { app, dialog } = await open();
    expect(dialog.textContent).toContain('00:06.00');
    await fireEvent.click(screen.getByRole('button', { name: 'Next frame' }));
    expect(app.store.get().playhead).toBeCloseTo(6 + 1 / 30, 10);
    await fireEvent.click(screen.getByRole('button', { name: 'Previous frame' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Previous frame' }));
    expect(app.store.get().playhead).toBeCloseTo(6 - 1 / 30, 10);
  });

  it('adds a TIFF with text hidden straight to the media and the timeline for 10 s (Book A 11.11, Task 11d)', async () => {
    const { app } = await open();
    expect((screen.getByLabelText(/hide text/i) as HTMLInputElement).checked).toBe(true);
    await fireEvent.click(screen.getByLabelText('TIFF'));
    await fireEvent.click(screen.getByLabelText(/add to the timeline/i));
    await fireEvent.change(screen.getByLabelText('Show it for'), { target: { value: '10' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Add to media' }));
    await screen.findByText('Added Snapshot_6.00s.tiff to the media.');
    expect(app.store.get().history.present.media.map((m) => m.path)).toContain(
      '/cache/snapshots/Snapshot_6.00s.tiff',
    );
    const main = app.store.get().history.present.timeline.main;
    expect(main.map((m) => m.type)).toEqual(['video', 'image']);
    expect(main[1]).toMatchObject({ duration: 10 });
    expect(screen.queryByRole('dialog', { name: 'Snapshot' })).toBeNull();
  });

  it('the picture can be given a file name (Book B practice question 3: "Bali1")', async () => {
    const { app } = await open();
    const name = screen.getByLabelText('File name') as HTMLInputElement;
    expect(name.value).toBe('Snapshot_6.00s');
    await fireEvent.click(screen.getByRole('button', { name: 'Next frame' }));
    expect(name.value).toBe('Snapshot_6.03s'); // follows the frame until the student types one
    await fireEvent.input(name, { target: { value: 'Bali1' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Previous frame' }));
    expect(name.value).toBe('Bali1');
    await fireEvent.click(screen.getByRole('button', { name: 'Add to media' }));
    await screen.findByText('Added Bali1.png to the media.');
    expect(app.store.get().history.present.media.map((m) => m.path)).toContain(
      '/cache/snapshots/Bali1.png',
    );
  });

  it('says it is saving while the picture is made, and cannot be left half done', async () => {
    const { app } = await open();
    let done = (): void => {};
    vi.spyOn(app, 'snapshot').mockReturnValue(new Promise((r) => (done = () => r('id'))));
    await fireEvent.click(screen.getByRole('button', { name: 'Add to media' }));
    expect(screen.getByRole('status', { name: 'Snapshot progress' }).textContent).toMatch(
      /saving the picture/i,
    );
    const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
    expect(button('Saving…').disabled).toBe(true);
    expect(button('Cancel').disabled).toBe(true);
    done();
    await vi.waitFor(() => expect(screen.queryByRole('dialog', { name: 'Snapshot' })).toBeNull());
  });

  it('explains why a still is useful (T5) and can be cancelled', async () => {
    await open();
    expect(screen.getByText(/background for captions or credits/i)).toBeTruthy();
    await fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog', { name: 'Snapshot' })).toBeNull();
  });
});
