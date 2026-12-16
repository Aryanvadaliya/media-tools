import type { PDFPageProxy } from 'pdfjs-dist';

export async function ocrPdfPage(page: PDFPageProxy): Promise<string[]> {
  const { createWorker } = await import('tesseract.js');

  const viewport = page.getViewport({ scale: 2.0 });
  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport }).promise;

  const worker = await createWorker('eng');
  try {
    const {
      data: { text },
    } = await worker.recognize(canvas);
    return text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
  } finally {
    await worker.terminate();
  }
}
