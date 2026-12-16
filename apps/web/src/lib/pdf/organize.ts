import { degrees, PDFDocument } from 'pdf-lib';
import { pdfjsLib } from './pdfjs';

export interface OrganizedPageItem {
  id: string;
  pageNumber: number; // 1-based original page number
  pageIndex: number;  // 0-based original page index
  rotation: number;   // added rotation in degrees (0, 90, 180, 270)
  previewUrl: string;
}

export async function renderPdfThumbnails(
  file: File,
  onProgress?: (percent: number) => void
): Promise<OrganizedPageItem[]> {
  const data = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjsLib.getDocument({ data }).promise;
  const total = pdf.numPages;
  const items: OrganizedPageItem[] = [];

  for (let i = 1; i <= total; i++) {
    const page = await pdf.getPage(i);
    const viewport = page.getViewport({ scale: 0.65 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport }).promise;

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Failed to render thumbnail'))),
        'image/jpeg',
        0.75
      );
    });

    items.push({
      id: crypto.randomUUID(),
      pageNumber: i,
      pageIndex: i - 1,
      rotation: 0,
      previewUrl: URL.createObjectURL(blob),
    });

    onProgress?.(Math.round((i / total) * 100));
  }

  return items;
}

export async function saveOrganizedPdf(
  file: File,
  pages: Pick<OrganizedPageItem, 'pageIndex' | 'rotation'>[]
): Promise<Blob> {
  if (pages.length === 0) {
    throw new Error('Keep at least 1 page to save the PDF.');
  }

  const srcBytes = await file.arrayBuffer();
  const srcDoc = await PDFDocument.load(srcBytes);
  const outDoc = await PDFDocument.create();

  const copied = await outDoc.copyPages(
    srcDoc,
    pages.map((p) => p.pageIndex)
  );

  copied.forEach((page, idx) => {
    const added = pages[idx].rotation;
    if (added !== 0) {
      const current = page.getRotation().angle;
      page.setRotation(degrees((current + added) % 360));
    }
    outDoc.addPage(page);
  });

  const saved = await outDoc.save();
  return new Blob([new Uint8Array(saved)], { type: 'application/pdf' });
}
