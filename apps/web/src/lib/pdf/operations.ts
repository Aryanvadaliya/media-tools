import { PDFDocument } from 'pdf-lib';
import JSZip from 'jszip';
import { pdfjsLib } from './pdfjs';
import { stripExtension } from '../download';

export async function mergePdfs(
  files: File[],
  onProgress?: (percent: number) => void
): Promise<Blob> {
  const merged = await PDFDocument.create();
  for (let i = 0; i < files.length; i++) {
    const bytes = await files[i].arrayBuffer();
    const doc = await PDFDocument.load(bytes);
    const pages = await merged.copyPages(doc, doc.getPageIndices());
    pages.forEach((p) => merged.addPage(p));
    onProgress?.(Math.round(((i + 1) / files.length) * 100));
  }
  const out = await merged.save();
  return new Blob([new Uint8Array(out)], { type: 'application/pdf' });
}

export function parsePageRanges(input: string, maxPages: number): number[] {
  const indices = new Set<number>();
  const parts = input
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  for (const part of parts) {
    if (part.includes('-')) {
      const [startStr, endStr] = part.split('-').map((s) => s.trim());
      const start = Math.max(1, parseInt(startStr, 10));
      const end = Math.min(maxPages, parseInt(endStr, 10));
      if (!Number.isNaN(start) && !Number.isNaN(end) && start <= end) {
        for (let p = start; p <= end; p++) indices.add(p - 1);
      }
    } else {
      const page = parseInt(part, 10);
      if (!Number.isNaN(page) && page >= 1 && page <= maxPages) {
        indices.add(page - 1);
      }
    }
  }

  return Array.from(indices).sort((a, b) => a - b);
}

export type SplitMode = 'ranges' | 'every-n' | 'all-pages';

export async function splitPdf(
  file: File,
  mode: SplitMode,
  rangeText: string,
  everyN: number
): Promise<{ blob: Blob; filename: string }> {
  const bytes = await file.arrayBuffer();
  const srcDoc = await PDFDocument.load(bytes);
  const totalPages = srcDoc.getPageCount();
  const baseName = stripExtension(file.name);

  if (mode === 'ranges') {
    const selected = parsePageRanges(rangeText, totalPages);
    if (selected.length === 0) {
      throw new Error(`No valid pages found. Document has ${totalPages} pages.`);
    }
    const outDoc = await PDFDocument.create();
    const copied = await outDoc.copyPages(srcDoc, selected);
    copied.forEach((p) => outDoc.addPage(p));
    const saved = await outDoc.save();
    return {
      blob: new Blob([new Uint8Array(saved)], { type: 'application/pdf' }),
      filename: `${baseName}-extracted.pdf`,
    };
  }

  const zip = new JSZip();
  const step = mode === 'all-pages' ? 1 : Math.max(1, everyN);

  for (let start = 0; start < totalPages; start += step) {
    const end = Math.min(start + step, totalPages);
    const indices: number[] = [];
    for (let i = start; i < end; i++) indices.push(i);

    const chunkDoc = await PDFDocument.create();
    const copied = await chunkDoc.copyPages(srcDoc, indices);
    copied.forEach((p) => chunkDoc.addPage(p));
    const saved = await chunkDoc.save();

    const label =
      step === 1 ? `page-${start + 1}` : `pages-${start + 1}-to-${end}`;
    zip.file(`${baseName}-${label}.pdf`, saved);
  }

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  return {
    blob: zipBlob,
    filename: `${baseName}-split.zip`,
  };
}

export interface RenderedPageImage {
  pageNumber: number;
  blob: Blob;
  filename: string;
  previewUrl: string;
}

export async function pdfToImages(
  file: File,
  format: 'jpeg' | 'png',
  scale: number,
  quality: number,
  onProgress?: (percent: number) => void
): Promise<RenderedPageImage[]> {
  const data = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjsLib.getDocument({ data }).promise;
  const total = pdf.numPages;
  const baseName = stripExtension(file.name);
  const results: RenderedPageImage[] = [];
  const mime = format === 'jpeg' ? 'image/jpeg' : 'image/png';
  const ext = format === 'jpeg' ? 'jpg' : 'png';

  for (let i = 1; i <= total; i++) {
    const page = await pdf.getPage(i);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');

    if (format === 'jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    await page.render({ canvasContext: ctx, viewport }).promise;

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Failed to render page'))),
        mime,
        format === 'jpeg' ? quality : undefined
      );
    });

    results.push({
      pageNumber: i,
      blob,
      filename: `${baseName}-page-${i}.${ext}`,
      previewUrl: URL.createObjectURL(blob),
    });

    onProgress?.(Math.round((i / total) * 100));
  }

  return results;
}

export async function zipRenderedImages(
  images: RenderedPageImage[],
  zipFilename: string
): Promise<{ blob: Blob; filename: string }> {
  const zip = new JSZip();
  images.forEach((img) => {
    zip.file(img.filename, img.blob);
  });
  const blob = await zip.generateAsync({ type: 'blob' });
  return { blob, filename: zipFilename };
}

export async function unlockPdf(
  file: File,
  password: string,
  onProgress?: (percent: number) => void
): Promise<Blob> {
  const data = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjsLib.getDocument({
    data,
    password: password || undefined,
  }).promise;

  const outDoc = await PDFDocument.create();
  const total = pdf.numPages;

  for (let i = 1; i <= total; i++) {
    const page = await pdf.getPage(i);
    const viewport = page.getViewport({ scale: 2.0 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport }).promise;

    const jpgBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Failed to encode page'))),
        'image/jpeg',
        0.92
      );
    });

    const jpgBytes = new Uint8Array(await jpgBlob.arrayBuffer());
    const embedded = await outDoc.embedJpg(jpgBytes);
    const origViewport = page.getViewport({ scale: 1.0 });
    const outPage = outDoc.addPage([origViewport.width, origViewport.height]);
    outPage.drawImage(embedded, {
      x: 0,
      y: 0,
      width: origViewport.width,
      height: origViewport.height,
    });

    onProgress?.(Math.round((i / total) * 100));
  }

  const saved = await outDoc.save();
  return new Blob([new Uint8Array(saved)], { type: 'application/pdf' });
}

export type CompressionPreset = 'low' | 'medium' | 'high';

const COMPRESS_SETTINGS: Record<CompressionPreset, { scale: number; quality: number }> = {
  low: { scale: 1.5, quality: 0.82 },
  medium: { scale: 1.2, quality: 0.62 },
  high: { scale: 0.95, quality: 0.42 },
};

export async function compressPdf(
  file: File,
  preset: CompressionPreset,
  onProgress?: (percent: number) => void
): Promise<Blob> {
  const { scale, quality } = COMPRESS_SETTINGS[preset];
  const data = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjsLib.getDocument({ data }).promise;
  const outDoc = await PDFDocument.create();
  const total = pdf.numPages;

  for (let i = 1; i <= total; i++) {
    const page = await pdf.getPage(i);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport }).promise;

    const jpgBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Failed to encode page'))),
        'image/jpeg',
        quality
      );
    });

    const jpgBytes = new Uint8Array(await jpgBlob.arrayBuffer());
    const embedded = await outDoc.embedJpg(jpgBytes);
    const origViewport = page.getViewport({ scale: 1.0 });
    const outPage = outDoc.addPage([origViewport.width, origViewport.height]);
    outPage.drawImage(embedded, {
      x: 0,
      y: 0,
      width: origViewport.width,
      height: origViewport.height,
    });

    onProgress?.(Math.round((i / total) * 100));
  }

  const saved = await outDoc.save({ useObjectStreams: true });
  return new Blob([new Uint8Array(saved)], { type: 'application/pdf' });
}
