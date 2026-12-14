import { createCanvas, loadImage } from '@napi-rs/canvas';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const pdfRoot = path.dirname(require.resolve('pdfjs-dist/package.json'));

export type PageImage = { name: string; w: number; h: number; png: Buffer; tiles: { name: string; png: Buffer }[] };
/** long edge of the overview image and of the high-resolution render that the zoom tiles are cut from */
const OVERVIEW = 1560, DETAIL = 4400, COLS = 3, ROWS = 2, OVERLAP = 0.08;

function cut(src: any, sw: number, sh: number, stem: string): PageImage {
  const k = Math.min(1, OVERVIEW / Math.max(sw, sh)), w = Math.round(sw * k), h = Math.round(sh * k);
  const full = createCanvas(w, h); full.getContext('2d').drawImage(src, 0, 0, w, h);
  const tiles: PageImage['tiles'] = [];
  if (Math.max(sw, sh) > OVERVIEW * 1.3) {
    const landscape = sw >= sh, cols = landscape ? COLS : ROWS, rows = landscape ? ROWS : COLS;
    const tw = sw / cols, th = sh / rows, ox = tw * OVERLAP, oy = th * OVERLAP;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const x = Math.max(0, c * tw - ox), y = Math.max(0, r * th - oy), x2 = Math.min(sw, (c + 1) * tw + ox), y2 = Math.min(sh, (r + 1) * th + oy);
      const cw = Math.round(x2 - x), ch = Math.round(y2 - y), t = createCanvas(cw, ch);
      t.getContext('2d').drawImage(src, x, y, cw, ch, 0, 0, cw, ch);
      tiles.push({ name: `${stem}-zoom-r${r + 1}c${c + 1}.png`, png: t.toBuffer('image/png') });
    }
  }
  return { name: `${stem}.png`, w, h, png: full.toBuffer('image/png'), tiles };
}

/** Renders every page of a PDF to an overview image plus zoom tiles. */
export async function renderPdf(data: Buffer, stem: string, onPage?: (n: number, total: number) => void, maxPages = Infinity): Promise<PageImage[]> {
  const pdfjs: any = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(data), useSystemFonts: true, isEvalSupported: false,
    standardFontDataUrl: path.join(pdfRoot, 'standard_fonts') + path.sep, cMapUrl: path.join(pdfRoot, 'cmaps') + path.sep, cMapPacked: true, verbosity: 0,
  }).promise;
  if (doc.numPages > maxPages) { await doc.destroy(); throw new Error(`it has ${doc.numPages} pages; attach at most ${maxPages} (split the PDF, or attach the pages that matter)`); }
  const out: PageImage[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i), base = page.getViewport({ scale: 1 });
    const scale = DETAIL / Math.max(base.width, base.height), vp = page.getViewport({ scale });
    const canvas = createCanvas(Math.round(vp.width), Math.round(vp.height)), ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx as any, viewport: vp }).promise;
    out.push(cut(canvas, canvas.width, canvas.height, doc.numPages > 1 ? `${stem}-p${String(i).padStart(2, '0')}` : stem));
    page.cleanup(); onPage?.(i, doc.numPages);
  }
  await doc.destroy();
  return out;
}

/** An uploaded photo or scan: an overview plus zoom tiles when it is large. */
export async function renderImage(data: Buffer, stem: string): Promise<PageImage[]> {
  const img = await loadImage(data);
  return [cut(img, img.width, img.height, stem)];
}

/**
 * The text a PDF carries (CAD exports and typed price lists usually have it), page by page, in reading order.
 * Exact numbers from here are more reliable than reading them off an image. Empty for scanned PDFs.
 */
export async function pdfText(data: Buffer): Promise<string> {
  const pdfjs: any = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data: new Uint8Array(data), isEvalSupported: false, verbosity: 0, cMapUrl: path.join(pdfRoot, 'cmaps') + path.sep, cMapPacked: true }).promise;
  const pages: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i), content = await page.getTextContent();
    // group text items into lines by their baseline, top to bottom, then left to right
    const lines = new Map<number, { x: number; s: string }[]>();
    for (const it of content.items as { str: string; transform: number[] }[]) {
      if (!it.str?.trim()) continue;
      const y = Math.round(it.transform[5] / 3) * 3;
      (lines.get(y) || lines.set(y, []).get(y)!).push({ x: it.transform[4], s: it.str });
    }
    const text = [...lines.entries()].sort((a, b) => b[0] - a[0]).map(([, xs]) => xs.sort((a, b) => a.x - b.x).map(x => x.s).join(' ')).join('\n');
    pages.push(`--- page ${i} ---\n${text}`);
    page.cleanup();
  }
  await doc.destroy();
  const all = pages.join('\n\n');
  return all.replace(/--- page \d+ ---\n/g, '').trim() ? all : '';
}
