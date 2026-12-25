// GV7, GV8 (M19): View ▸ Outline (every object as a thin line, to check and pick overlapping
// parts: O/N/25 Apple) and template layers (a picture placed faded and locked to draw over:
// M/26 Chip.png, O/N/22 Plane.jpg, J/22 Balloon1), in Animation and Graphics mode alike.
import type { AnimCommand } from '../animation-commands.ts';
import { findObject } from '../../core/animation/layers.ts';
import { markTemplate, placeTemplate } from '../../core/animation/template.ts';
import type { Id, Picture, ViewSettings } from '../../core/animation/types.ts';
import { EditError } from '../../core/model/errors.ts';
import { newId } from '../../core/model/factory.ts';
import { fileNameOf } from '../../core/project/relocate.ts';
import type { AnimationContext } from './context.ts';

/** AN2: how far apart the grid's lines can be, in px. */
export const GRID_SIZE = { min: 2, max: 1000 };

export function templateActions(ctx: AnimationContext) {
  const { store, patch, present, showError, run, services } = ctx;
  const { dialogs, engine } = services;

  /** A view setting is kept with the file, but is not an edit: nothing to undo. */
  function setView(change: (view: ViewSettings) => Partial<ViewSettings>): void {
    store.update((s) => {
      const doc = s.history.present;
      const view = { ...doc.view, ...change(doc.view) };
      return { ...s, history: { ...s.history, present: { ...doc, view } } };
    });
  }

  return {
    /** AN2: View ▸ Rulers, Grid and Snap (to the grid, guides and objects together) on or off. */
    toggleRulers: () => setView((v) => ({ rulers: !v.rulers })),
    toggleGrid: () => setView((v) => ({ grid: { ...v.grid, show: !v.grid.show } })),
    toggleSnap: () =>
      setView(({ snap }) => {
        const on = !(snap.grid || snap.guides || snap.objects);
        return { snap: { ...snap, grid: on, guides: on, objects: on } };
      }),

    /** AN2: the gap between the grid's lines, in px; the grid is shown. Returns why it cannot. */
    setGridSize(size: number): string | null {
      if (!(size >= GRID_SIZE.min && size <= GRID_SIZE.max)) {
        return `The grid spacing goes from ${GRID_SIZE.min} to ${GRID_SIZE.max} px.`;
      }
      setView((v) => ({ grid: { ...v.grid, size, show: true } }));
      return null;
    },

    /**
     * GV7: View ▸ Outline on or off. A view setting, kept with the file as the rulers and grid
     * are, but not an edit (nothing to undo, no unsaved work).
     */
    toggleOutline: () => setView((v) => ({ wireframe: !v.wireframe })),

    /**
     * GV8 *Place template…*: a picture chosen by the student on a new layer at the bottom named
     * "Template", fitted to the canvas, locked and faded; drawing goes on in the layer it was in.
     */
    async placeTemplate(): Promise<void> {
      const path = await dialogs.openPicture();
      if (!path) return;
      try {
        const info = await engine.probe(path);
        // FFmpeg calls a GIF a video (it can have several pictures); its first picture is shown.
        if ((info.kind !== 'image' && info.container !== 'gif') || !info.video)
          throw new EditError('Choose a picture file, such as a PNG or JPG.');
        const picture: Picture = present().pictures.find((p) => p.path === path) ?? {
          id: newId(),
          path,
          width: info.video.width,
          height: info.video.height,
        };
        const command: AnimCommand = {
          label: 'Place template',
          apply: (doc) => placeTemplate(doc, picture).doc,
        };
        if (run(command))
          patch({
            message: {
              kind: 'info',
              text: `Placed ${fileNameOf(path)} as a template: faded and locked, to draw over on another layer. It is never exported.`,
            },
          });
      } catch (error) {
        showError(error);
      }
    },

    /** GV8: the Template toggle on a layer: faded, locked and never exported, or back again. */
    toggleTemplate(id: Id): void {
      const on = !present().layers.find((l) => l.id === id)?.template;
      const command: AnimCommand = {
        label: on ? 'Template layer' : 'Not a template',
        apply: (doc) => markTemplate(doc, id, on),
      };
      // A locked layer's objects cannot stay selected.
      if (run(command) && on)
        patch({
          selection: ctx.liveSelection().filter((o) => findObject(present(), o)?.layerId !== id),
        });
    },
  };
}
