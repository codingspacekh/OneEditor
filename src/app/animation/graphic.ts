// Graphics mode's own actions (M18): a new image of a chosen size, the image settings (canvas,
// resolution, units, background), cropping the canvas (G8), align and distribute (G5, in
// Animation mode too), exporting PNG, JPG, SVG and PDF (M19) at a size and of the chosen objects
// (G11), and what is sent to Animation mode (GL3). M21: each layer exported in a file of its own
// (G11), and pixel layers sent to Animation mode as pictures. M23: GIF, BMP, TIFF and PNG at a
// colour depth by our own writers (D5), and never over the photo the image was opened from (GC2).
import * as cmd from '../animation-commands.ts';
import { findObject, pictureIdsOf } from '../../core/animation/layers.ts';
import type { AnimObject, AnimationDoc, Picture } from '../../core/animation/types.ts';
import {
  alignMoves,
  distributeMoves,
  type AlignEdge,
  type AlignTo,
  type DistributeAxis,
  type DistributeBy,
} from '../../core/graphics/align.ts';
import {
  createGraphic,
  drawingBounds,
  graphicOf,
  type NewImage,
} from '../../core/graphics/document.ts';
import {
  exportPixels,
  FORMAT_INFO,
  imageOfObjects,
  imageOfArea,
  imagesOfEach,
  imagesOfLayers,
  jpegQuality,
  MAX_EXPORT_FILES,
  slicesOf,
  svgDimensions,
  valueName,
  withWords,
  type ExportSize,
  type GraphicExportOptions,
} from '../../core/graphics/export.ts';
import { fontOf } from '../../core/animation/draw.ts';
import { pdfBleed, pdfPageLabel, pdfPageSize } from '../../core/graphics/pdf.ts';
import { jpegWithDpi, pngWithDpi } from '../../core/image/dpi.ts';
import { stateAt } from '../../core/animation/state.ts';
import { createPicture } from '../../core/animation/factory.ts';
import { rasterPng } from '../../core/graphics/mveg.ts';
import { isLayerShown } from '../../core/graphics/pixels/clipping.ts';
import { applyMask } from '../../core/graphics/pixels/pixel-layers.ts';
import { webCompression } from '../../core/image/deflate.ts';
import { encodeBitmap, encodeOptions, type BitmapFormat } from '../../core/image/encode/index.ts';
import { newId } from '../../core/model/factory.ts';
import { withoutTemplates } from '../../core/animation/template.ts';
import { EditError } from '../../core/model/errors.ts';
import { fileNameOf } from '../../core/project/relocate.ts';
import type { AnimationContext } from './context.ts';
import { svgDocument } from './exporting.ts';

const ALIGN_LABELS: Record<AlignEdge, string> = {
  left: 'Align left',
  centre: 'Align centres',
  right: 'Align right',
  top: 'Align top',
  middle: 'Align middles',
  bottom: 'Align bottom',
};

const isBitmapFormat = (format: string): format is BitmapFormat =>
  format === 'png' || format === 'gif' || format === 'bmp' || format === 'tiff';

export function graphicActions(
  ctx: AnimationContext,
  startWith: (doc: AnimationDoc) => Promise<boolean>,
) {
  const { store, patch, present, showError, run, edit, liveSelection } = ctx;
  const { dialogs, files, renderer } = ctx.services;

  /** The selected objects as they are shown at the playhead, in the order chosen. */
  function chosenNow(): AnimObject[] {
    const { frame } = store.get();
    const shown = stateAt(present(), frame);
    return liveSelection().flatMap((id) => {
      const found = findObject(shown, id);
      return found ? [found.object] : [];
    });
  }

  /** One file's bytes (or text, for an SVG) for an image document. */
  async function fileOf(doc: AnimationDoc, options: GraphicExportOptions) {
    const { dpi } = graphicOf(doc);
    const size = exportPixels(doc.stage, dpi, options.size);
    const scaled =
      size.width !== doc.stage.width || size.height !== doc.stage.height
        ? { width: size.width, height: size.height }
        : undefined;
    if (options.format === 'svg') {
      const { svg, missing } = await svgDocument(ctx, doc, 0, svgDimensions(doc, options.size));
      return { text: svg, size, missing };
    }
    if (options.format === 'pdf') {
      // G11 (M19): the same SVG, printed by the main process on a page of its printed size.
      const page = pdfPageSize(doc, options.size);
      const { svg, missing } = await svgDocument(ctx, doc, 0, svgDimensions(doc, options.size));
      // SG54: with its bleed (a trim box) and crop marks if asked.
      const print = { bleed: pdfBleed(doc, page), marks: options.cropMarks === true };
      return { bytes: await ctx.services.pageAssets.svgToPdf(svg, page, print), size, missing };
    }
    if (options.format === 'jpg') {
      const jpeg = await renderer.renderJpeg(doc, {
        quality: jpegQuality(options.quality),
        background: options.background ?? '#ffffff',
        ...(scaled ? { size: scaled } : {}),
      });
      return { bytes: jpegWithDpi(jpeg, size.dpi), size, missing: [] };
    }
    const format = options.format;
    const encoding = encodeOptions({ ...options, format }, size.dpi);
    // A 32-bit PNG (the default) is the canvas's own, as before M23: as quick as our writer on 12
    // megapixels (both about 2 s) and the one the papers' tests were made with.
    if (format === 'png' && encoding.depth === 32) {
      const png = await (scaled ? renderer.renderPng(doc, 0, scaled) : renderer.renderPng(doc, 0));
      return { bytes: pngWithDpi(png, size.dpi), size, missing: [] };
    }
    // G11 (M23): the other depths and formats by our own writers (D5), from the stage's pixels.
    const pixels = await (scaled ? renderer.renderPixels(doc, scaled) : renderer.renderPixels(doc));
    const image = {
      width: pixels.width,
      height: pixels.height,
      data:
        pixels.data instanceof Uint8ClampedArray
          ? pixels.data
          : Uint8ClampedArray.from(pixels.data),
    };
    return {
      bytes: await encodeBitmap(format, image, encoding, webCompression),
      size,
      missing: [],
    };
  }

  /**
   * SG68: the image once for each word, the selected text (one only) taking each in turn, its
   * box measured in its own font; named after the image and the word (Step_1).
   */
  async function eachValue(
    doc: AnimationDoc,
    ids: readonly string[],
    values: readonly string[],
    base: string,
  ): Promise<{ name: string; doc: AnimationDoc }[]> {
    const text = ids.length === 1 ? findObject(doc, ids[0]!)?.object : undefined;
    if (text?.kind !== 'text')
      throw new EditError('Select the one text whose words change from file to file.');
    if (values.length === 0) throw new EditError('Type the words for each file.');
    const font = fontOf(text);
    const measure = await renderer.textWidths([font]);
    const used = new Set<string>();
    return values.map((value) => {
      let name = `${base}_${valueName(value)}`;
      for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base}_${valueName(value)} ${n}`;
      used.add(name.toLowerCase());
      return { name, doc: withWords(doc, text.id, value, (line) => measure(font, line)) };
    });
  }

  /** "C:\\Photos\\Castle.jpg" is "c:/photos/castle.JPG": Windows and macOS do not mind case. */
  const sameFile = (a: string, b: string): boolean =>
    a.replace(/\\/g, '/').toLowerCase() === b.replace(/\\/g, '/').toLowerCase();

  /** GC2 (M23): "Castle.jpg" → "Castle-edited.jpg", a name that is not the original's. */
  const editedName = (path: string): string => fileNameOf(path).replace(/(\.[^.]*)?$/, '-edited$1');

  /** GC2 (M23): refuses to save over the photo (or SVG) the image was opened from. */
  function keepOriginal(outputs: readonly string[]): void {
    const original = store.get().original;
    if (!original) return;
    const over = outputs.find((o) => sameFile(o, original));
    if (over)
      throw new EditError(
        `${fileNameOf(over)} is the file this image was opened from: saving over it would lose the original. Export it with another name, such as ${editedName(over)}.`,
      );
  }

  return {
    /** G1: a new image of the size, resolution and background chosen. False when it stayed. */
    async newImage(image: NewImage): Promise<string | null> {
      let doc: AnimationDoc;
      try {
        doc = createGraphic(image);
      } catch (error) {
        return error instanceof EditError ? error.message : String(error);
      }
      await startWith(doc);
      return null;
    },

    /** G1, G10: the canvas size, resolution, units or background; or why not. */
    setImage: (change: Parameters<typeof cmd.setImage>[0]): string | null =>
      edit(cmd.setImage(change)),

    /** G8: the canvas cropped to the selected objects, or to the whole drawing. */
    cropCanvas(to: 'selection' | 'drawing'): void {
      const ids = liveSelection();
      if (to === 'selection' && ids.length === 0) {
        patch({ message: { kind: 'error', text: 'Select what to crop the canvas to first.' } });
        return;
      }
      const shown = stateAt(present(), store.get().frame);
      const box = drawingBounds(shown, to === 'selection' ? new Set(ids) : undefined);
      if (!box) {
        patch({
          message: { kind: 'error', text: 'There is nothing drawn to crop the canvas to.' },
        });
        return;
      }
      run(cmd.cropCanvas(box, to === 'selection' ? 'Crop to selection' : 'Fit canvas to drawing'));
    },

    /** G5: lines the selection up (one object: with the canvas). */
    align(edge: AlignEdge, to: AlignTo): void {
      const objects = chosenNow();
      const target = objects.length === 1 ? 'canvas' : to;
      const moves = alignMoves(objects, edge, target, present().stage);
      if (moves.length) run(cmd.moveEach(moves, ALIGN_LABELS[edge], store.get().frame));
    },

    /** G5: spaces three or more selected objects evenly. */
    distribute(axis: DistributeAxis, by: DistributeBy): void {
      const objects = chosenNow();
      if (objects.length < 3) {
        patch({ message: { kind: 'error', text: 'Select three or more objects to distribute.' } });
        return;
      }
      const moves = distributeMoves(objects, axis, by);
      const label = axis === 'horizontal' ? 'Distribute across' : 'Distribute down';
      if (moves.length) run(cmd.moveEach(moves, label, store.get().frame));
    },

    /**
     * G11: exports the image (or the selected objects, or each one in a file of its own in a
     * folder chosen) as PNG, JPG or SVG (M19: PDF; M23: GIF, BMP, TIFF, at a colour depth), with
     * its resolution in the file, never over the file it was opened from (GC2). Returns the files.
     */
    async exportImage(options: GraphicExportOptions): Promise<string[] | null> {
      if (store.get().busy) return null;
      // GV8 (M19): a template layer is never exported.
      const doc = withoutTemplates(present());
      const what = options.what ?? 'image';
      const ids = liveSelection();
      const info = FORMAT_INFO[options.format];
      let parts: { name: string; doc: AnimationDoc; size?: ExportSize }[];
      try {
        if ((what === 'selection' || what === 'each') && ids.length === 0)
          throw new EditError('Select the objects to export first, or export the whole image.');
        const single = ids.length === 1 ? findObject(doc, ids[0]!)?.object.name : undefined;
        const base = ctx.fileBase();
        parts =
          what === 'each'
            ? imagesOfEach(doc, ids)
            : what === 'layers'
              ? imagesOfLayers(doc)
              : what === 'slices'
                ? // SG66: a carousel's slides: Carousel_1, Carousel_2…
                  slicesOf(doc, options.slices?.across ?? 2, options.slices?.down ?? 1).map(
                    (p) => ({ name: `${base}_${p.name}`, doc: p.doc }),
                  )
                : what === 'values'
                  ? // SG68: one design, a file for each word: Step_1 … Step_4.
                    await eachValue(doc, ids, options.values ?? [], base)
                  : [
                      {
                        name: what === 'selection' && single ? single : base,
                        doc:
                          what === 'selection'
                            ? imageOfObjects(doc, ids)
                            : what === 'area'
                              ? imageOfArea(doc, options.area ?? { x: 0, y: 0, ...doc.stage })
                              : doc,
                      },
                    ];
        // SG56: each at several widths (an app icon at 1024, 512, 180 and 48 px): Icon_1024…
        if (options.widths?.length) {
          const widths = options.widths;
          parts = parts.flatMap((p) =>
            widths.map((w) => ({
              name: `${p.name}_${w}`,
              doc: p.doc,
              size: { by: 'width', px: w } as const,
            })),
          );
        }
        if (parts.length > MAX_EXPORT_FILES)
          throw new EditError(
            `That would make ${parts.length} files: at most ${MAX_EXPORT_FILES} at once.`,
          );
        // The sizes are checked before any save box.
        for (const p of parts)
          exportPixels(p.doc.stage, graphicOf(doc).dpi, p.size ?? options.size);
        // G11 (M19): and a PDF's page.
        if (options.format === 'pdf')
          for (const p of parts)
            pdfPageSize({ ...p.doc, graphic: graphicOf(doc) }, p.size ?? options.size);
        if (options.format === 'jpg') jpegQuality(options.quality);
        // M23: and a bitmap's colour depth and options.
        if (isBitmapFormat(options.format))
          encodeOptions({ ...options, format: options.format }, graphicOf(doc).dpi);
      } catch (error) {
        showError(error);
        return null;
      }
      let outputs: string[];
      if (what === 'each' || what === 'layers' || parts.length > 1) {
        const dir = await dialogs.chooseFolder(
          `Choose the folder for the ${parts.length} ${info.extension.toUpperCase()} files`,
        );
        if (!dir) return null;
        const sep = dir.includes('\\') && !dir.includes('/') ? '\\' : '/';
        const nameFor = ctx.services.fileName ?? ((n: string) => n);
        outputs = parts.map((p) => `${dir}${sep}${nameFor(p.name)}.${info.extension}`);
      } else {
        // GC2 (M23): the photo's own name and format offered as another name.
        const original = store.get().original;
        const name = parts[0]!.name;
        const own = original && sameFile(fileNameOf(original), `${name}.${info.extension}`);
        const output = await dialogs.exportGraphic(own ? `${name}-edited` : name, options.format);
        if (!output) return null;
        outputs = [output];
      }
      try {
        keepOriginal(outputs);
      } catch (error) {
        showError(error);
        return null;
      }
      patch({ busy: 'Exporting…' });
      try {
        const missing = new Set<string>();
        let made = parts[0]
          ? exportPixels(parts[0].doc.stage, graphicOf(doc).dpi, parts[0].size ?? options.size)
          : null;
        for (const [i, p] of parts.entries()) {
          const file = await fileOf(
            { ...p.doc, graphic: graphicOf(doc) },
            { ...options, size: p.size ?? options.size },
          );
          made = file.size;
          for (const m of file.missing) missing.add(m);
          if ('text' in file && file.text !== undefined) await files.write(outputs[i]!, file.text);
          else await files.writeBytes(outputs[i]!, file.bytes!);
        }
        const names = outputs.map((o) => fileNameOf(o));
        const page = () =>
          pdfPageLabel(
            pdfPageSize({ ...parts[0]!.doc, graphic: graphicOf(doc) }, options.size),
            graphicOf(doc).units,
          );
        const sized =
          parts.length !== 1 || !made
            ? ''
            : options.format === 'pdf'
              ? ` (a ${page()} page)`
              : ` (${made.width} × ${made.height} px${options.format === 'svg' ? '' : `, ${made.dpi} dpi`})`;
        const lost = missing.size ? ` without ${[...missing].join(', ')}: could not be read` : '';
        patch({
          message: {
            kind: 'info',
            text: `Saved ${names.length > 3 ? `${names.length} files: ${names.slice(0, 3).join(', ')}…` : names.join(', ')}${sized}${lost}.`,
          },
        });
        return outputs;
      } catch (error) {
        showError(error);
        return null;
      } finally {
        patch({ busy: null });
      }
    },

    /**
     * GL3: objects sent from Graphics mode arrive here on a layer of their own, where they were
     * drawn, selected. Returns how many arrived.
     */
    receive(layerName: string, sent: { objects: AnimObject[]; pictures: Picture[] }): number {
      let ids: string[] = [];
      let layerId = '';
      const ok = run(
        cmd.receiveObjects(layerName, sent, (layer, made) => {
          layerId = layer;
          ids = made;
        }),
      );
      if (!ok) return 0;
      patch({ selection: ids, layerId, tool: 'select' });
      return ids.length;
    },

    /**
     * GL3: what goes to Animation mode: the selected objects, or everything on the visible layers,
     * with the pictures they show. G2 (M21): with nothing selected, each pixel layer shown goes as
     * a picture (its PNG saved in the app's folder, its layer mask applied, at its opacity), in its
     * place among the layers. Null when there is nothing.
     */
    async toSend(): Promise<{ objects: AnimObject[]; pictures: Picture[] } | null> {
      // GV8 (M19): a template stays behind.
      const doc = withoutTemplates(present());
      const ids = liveSelection();
      const made: Picture[] = [];
      const objects: AnimObject[] = [];
      if (ids.length)
        for (const id of ids) {
          const found = findObject(doc, id);
          if (found) objects.push(found.object);
        }
      else
        for (const [i, layer] of doc.layers.entries()) {
          if (!isLayerShown(doc.layers, i) || layer.mask) continue;
          if (!layer.pixels) {
            objects.push(...layer.objects);
            continue;
          }
          const { bitmap, mask, x, y } = layer.pixels;
          const png = await rasterPng(mask ? applyMask(bitmap, mask) : bitmap, webCompression);
          const picture: Picture = {
            id: newId(),
            path: await files.saveImage(`layer-${newId()}`, png),
            width: bitmap.width,
            height: bitmap.height,
          };
          made.push(picture);
          objects.push({
            ...createPicture(picture, { x, y }),
            name: layer.name,
            // A layer's opacity is 0–1; an object's is 0–100 %.
            opacity: Math.round((layer.opacity ?? 1) * 100),
            // G14 (M22): its effects go with it, as the picture's filters.
            ...(layer.effects?.length ? { filters: layer.effects } : {}),
          });
        }
      if (objects.length === 0) return null;
      const used = new Set(pictureIdsOf(objects));
      return {
        objects,
        pictures: [...doc.pictures.filter((p) => used.has(p.id)), ...made],
      };
    },
  };
}
