// G11 (M19): a PDF of the image (the workbook's "save as PDF"). The PDF is printed by the main
// process from the image's SVG (D5: Electron's printToPDF, no PDF library), so its shapes stay
// vector; the page is the image's printed size — its pixels at its resolution, or the printed
// width asked for — with no margins, so an A4 image at 300 dpi is an A4 page (8.27 × 11.69 in).
import { EditError } from '../model/errors.ts';
import type { AnimationDoc } from '../animation/types.ts';
import { bleedPx, graphicOf, printedSize } from './document.ts';
import { exportPixels, type ExportSize } from './export.ts';
import { roundIn, type Unit } from './units.ts';

/** A PDF page, in inches. */
export interface PdfPage {
  width: number;
  height: number;
}

/** The largest page a PDF can hold on a side (14 400 points), in inches. */
export const MAX_PDF_INCHES = 200;

const PER_INCH: Readonly<Record<Exclude<Unit, 'px'>, number>> = {
  cm: 2.54,
  mm: 25.4,
  in: 1,
  pt: 72,
};

/** G11: the page of a PDF of `doc` exported at `size`, in inches; why not, as an EditError. */
export function pdfPageSize(doc: AnimationDoc, size: ExportSize = { by: 'canvas' }): PdfPage {
  // The pixel size is checked as for every export (a printed width of 0 is refused there).
  const px = exportPixels(doc.stage, graphicOf(doc).dpi, size);
  const page =
    size.by === 'print'
      ? // A printed width is kept exactly (10 cm is 10 cm, not the pixels it was rounded to).
        {
          width: size.unit === 'px' ? size.width / size.dpi : size.width / PER_INCH[size.unit],
          height: 0,
        }
      : // G6 (benchmark): the size typed (80 mm), not its whole pixels (79.9 mm).
        {
          ...((size.by === 'canvas' && printedSize(doc)) || {
            width: px.width / px.dpi,
            height: px.height / px.dpi,
          }),
        };
  if (size.by === 'print') page.height = (page.width * doc.stage.height) / doc.stage.width;
  if (page.width > MAX_PDF_INCHES || page.height > MAX_PDF_INCHES)
    throw new EditError(
      `That page would be ${pdfPageLabel(page, 'in')}: a PDF page can be at most ${MAX_PDF_INCHES} inches (5 m) on a side. Choose a smaller size or a higher resolution.`,
    );
  return page;
}

/** SG54: the image's bleed on a page `page` inches big (the bleed scales with the page). */
export function pdfBleed(doc: AnimationDoc, page: PdfPage): number {
  return (bleedPx(doc) / doc.stage.width) * page.width;
}

/** "21 × 29.7 cm" in the image's units; a screen image's page is said in inches. */
export function pdfPageLabel(page: PdfPage, units: Unit): string {
  const unit = units === 'px' ? 'in' : units;
  const side = (inches: number) => roundIn(inches * PER_INCH[unit], unit);
  return `${side(page.width)} × ${side(page.height)} ${unit}`;
}

const inches = (n: number): string => `${Math.round(n * 10_000) / 10_000}in`;

/** SG54: a box on a PDF page, in inches from the page's top left. */
export interface PdfBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * SG54: how an image is laid on its PDF page. `page` is the page as it should be; `paper` what
 * Chromium is asked to print on, a little bigger (it rounds a page to whole points, or to a paper
 * size near it: 216 mm came out 215.9 mm, Letter's width), the page then cut to `page` exactly
 * (fitPdfBoxes). With a bleed, `trim` is where the page is cut after printing (the PDF's trim
 * box) and `bleed` the whole image (its bleed box); with crop marks, the image is in a margin that
 * holds them.
 */
export interface PdfLayout {
  page: PdfPage;
  paper: PdfPage;
  image: PdfBox;
  trim?: PdfBox;
  bleed?: PdfBox;
  marks: boolean;
}

/** SG54: what the paper is made bigger by, in inches (4 points). */
export const PDF_PAPER_EXTRA = 4 / 72;
/** SG54: the margin round the image that holds the crop marks, in inches (10 mm). */
export const MARK_MARGIN = 10 / 25.4;
/** SG54: a crop mark stops this far (inches, 2 mm) from the image, so it is never in the bleed. */
const MARK_GAP = 2 / 25.4;

/**
 * SG54: the layout of a PDF of an image printed `image` inches big, `bleed` inches of each edge
 * cut off after printing; with crop marks, in a margin round it.
 */
export function pdfLayout(image: PdfPage, bleed = 0, marks = false): PdfLayout {
  const m = marks ? MARK_MARGIN : 0;
  const page = { width: image.width + 2 * m, height: image.height + 2 * m };
  const box = { x: m, y: m, width: image.width, height: image.height };
  const b = Math.max(0, Math.min(bleed, image.width / 2 - 1e-6, image.height / 2 - 1e-6));
  return {
    page,
    paper: { width: page.width + PDF_PAPER_EXTRA, height: page.height + PDF_PAPER_EXTRA },
    image: box,
    ...(b > 0 || marks
      ? {
          trim: { x: m + b, y: m + b, width: image.width - 2 * b, height: image.height - 2 * b },
          bleed: box,
        }
      : {}),
    marks,
  };
}

/** SG54: the crop marks, as lines (inches) along the trim's edges, out in the margin. */
export function cropMarks(layout: PdfLayout): { x1: number; y1: number; x2: number; y2: number }[] {
  const { trim, image, page } = layout;
  if (!layout.marks || !trim) return [];
  const end = MARK_GAP / 2;
  const [left, right] = [image.x - MARK_GAP, image.x + image.width + MARK_GAP];
  const [top, bottom] = [image.y - MARK_GAP, image.y + image.height + MARK_GAP];
  const lines = [];
  for (const y of [trim.y, trim.y + trim.height])
    lines.push(
      { x1: end, y1: y, x2: left, y2: y },
      { x1: right, y1: y, x2: page.width - end, y2: y },
    );
  for (const x of [trim.x, trim.x + trim.width])
    lines.push(
      { x1: x, y1: end, x2: x, y2: top },
      { x1: x, y1: bottom, x2: x, y2: page.height - end },
    );
  return lines;
}

/**
 * G11: the page the main process prints: the SVG alone, at exactly its size with no margins (the
 * CSS page size, so nothing is scaled to fit a paper size). SG54: on paper a little bigger (cut
 * to the page afterwards), in the crop marks' margin when there are marks.
 */
export function pdfPageHtml(svg: string, layout: PdfLayout | PdfPage): string {
  const l = 'paper' in layout ? layout : pdfLayout(layout);
  const [pw, ph] = [inches(l.paper.width), inches(l.paper.height)];
  const body = svg.replace(/^\s*<\?xml[^>]*\?>\s*/, '');
  const pt = (n: number) => Math.round(n * 72 * 1000) / 1000;
  // The page at the paper's bottom left (the extra paper above it), so once the paper is cut to
  // the page its media box starts at 0 0, as a print shop expects.
  const drop = l.paper.height - l.page.height;
  const marks = cropMarks(l)
    .map((m) => `<line x1="${pt(m.x1)}" y1="${pt(m.y1)}" x2="${pt(m.x2)}" y2="${pt(m.y2)}"/>`)
    .join('');
  const overlay = marks
    ? `<svg class="marks" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${pt(l.page.width)} ${pt(l.page.height)}" stroke="#000000" stroke-width="0.25" fill="none">${marks}</svg>`
    : '';
  return (
    '<!DOCTYPE html>\n<html><head><meta charset="utf-8"><style>' +
    `@page { size: ${pw} ${ph}; margin: 0; } ` +
    'html, body { margin: 0; padding: 0; overflow: hidden; } ' +
    `body > svg { display: block; position: absolute; left: ${inches(l.image.x)}; top: ${inches(l.image.y + drop)}; width: ${inches(l.image.width)}; height: ${inches(l.image.height)}; }` +
    (overlay
      ? ` body > svg.marks { left: 0; top: ${inches(drop)}; width: ${inches(l.page.width)}; height: ${inches(l.page.height)}; }`
      : '') +
    `</style></head><body>${body}${overlay}</body></html>\n`
  );
}

const latin1 = (bytes: Uint8Array): string => {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return text;
};

/**
 * SG54: the printed PDF's page cut to the layout's page exactly (its media box), with a trim box
 * and a bleed box when it has them, by an incremental update (the page written again at the end,
 * so nothing before moves). A PDF not laid out as Chromium's (one page, an xref table) is given
 * back as it was.
 */
export function fitPdfBoxes(bytes: Uint8Array, layout: PdfLayout): Uint8Array {
  const text = latin1(bytes);
  const pageAt = /(\d+) 0 obj\s*(<<\s*\/Type\s*\/Page\b(?!s)[\s\S]*?)\s*endobj/.exec(text);
  const tail = /trailer\s*(<<[\s\S]*?>>)\s*startxref\s*(\d+)\s*%%EOF\s*$/.exec(text);
  if (!pageAt || !tail || (text.match(/\/Type\s*\/Page\b(?!s)/g) ?? []).length !== 1) return bytes;
  const media = /\/MediaBox\s*\[\s*([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s*\]/.exec(
    pageAt[2]!,
  );
  const size = /\/Size\s+(\d+)/.exec(tail[1]!);
  if (!media || !size) return bytes;
  const [x0, y0, , top] = media.slice(1).map(Number) as [number, number, number, number];
  const n = (v: number) => `${Math.round(v * 10_000) / 10_000}`;
  // The page's top: the paper's, less what it was made bigger by (pdfPageHtml puts the page at
  // the bottom); on the paper's bottom when it comes within half a point (exactly 0 0).
  let pageTop = top - (layout.paper.height - layout.page.height) * 72;
  if (Math.abs(pageTop - layout.page.height * 72 - y0) < 0.5)
    pageTop = y0 + layout.page.height * 72;
  const rect = (b: PdfBox) =>
    `[${n(x0 + b.x * 72)} ${n(pageTop - (b.y + b.height) * 72)} ${n(x0 + (b.x + b.width) * 72)} ${n(pageTop - b.y * 72)}]`;
  const page = { x: 0, y: 0, ...layout.page };
  let dict = pageAt[2]!.replace(media[0], `/MediaBox ${rect(page)}`);
  dict = dict.replace(/\/(TrimBox|BleedBox|CropBox)\s*\[[^\]]*\]/g, '');
  if (layout.trim && layout.bleed)
    dict = dict.replace(
      />>\s*$/,
      `\n/TrimBox ${rect(layout.trim)}\n/BleedBox ${rect(layout.bleed)}>>`,
    );
  const keep = (key: string) => new RegExp(`/${key}\\s+[^/>]+`).exec(tail[1]!)?.[0]?.trim();
  const start = text.endsWith('\n') ? text : `${text}\n`;
  const object = `${pageAt[1]} 0 obj\n${dict}\nendobj\n`;
  const xrefAt = start.length + object.length;
  const trailer = [
    `/Size ${size[1]}`,
    keep('Root'),
    keep('Info'),
    /\/ID\s*\[[^\]]*\]/.exec(tail[1]!)?.[0],
    `/Prev ${tail[2]}`,
  ].filter(Boolean);
  const update =
    object +
    `xref\n${pageAt[1]} 1\n${String(start.length).padStart(10, '0')} 00000 n \n` +
    `trailer\n<<${trailer.join('\n')}>>\nstartxref\n${xrefAt}\n%%EOF\n`;
  const all = start + update;
  const out = new Uint8Array(all.length);
  for (let i = 0; i < all.length; i++) out[i] = all.charCodeAt(i);
  return out;
}
