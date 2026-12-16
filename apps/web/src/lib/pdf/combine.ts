import { degrees, PDFDocument } from 'pdf-lib';

export interface CombineInputItem {
  file: File;
  rotation?: number;
}

export type PageSizeOption = 'a4' | 'letter' | 'fit';
export type OrientationOption = 'portrait' | 'landscape' | 'auto';
export type MarginOption = 'none' | 'small' | 'large';
export type QualityOption = 'high' | 'balanced' | 'small';

export interface CombineOptions {
  pageSize: PageSizeOption;
  orientation: OrientationOption;
  margins: MarginOption;
  quality: QualityOption;
}

const PAGE_DIMENSIONS = {
  a4: { width: 595.28, height: 841.89 },
  letter: { width: 612, height: 792 },
};

const MARGIN_POINTS: Record<MarginOption, number> = {
  none: 0,
  small: 10,
  large: 20,
};

const QUALITY_SETTINGS: Record<QualityOption, { jpegQuality: number; maxDim: number }> = {
  high: { jpegQuality: 0.95, maxDim: 4000 },
  balanced: { jpegQuality: 0.82, maxDim: 2200 },
  small: { jpegQuality: 0.6, maxDim: 1400 },
};

async function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Failed to load image: ${file.name}`));
    };
    img.src = url;
  });
}

async function imageToJpegBytes(
  file: File,
  quality: QualityOption,
  rotation = 0
): Promise<{ bytes: Uint8Array; width: number; height: number }> {
  const img = await loadImageElement(file);
  const { jpegQuality, maxDim } = QUALITY_SETTINGS[quality];

  let targetW = img.naturalWidth;
  let targetH = img.naturalHeight;

  if (targetW > maxDim || targetH > maxDim) {
    const ratio = Math.min(maxDim / targetW, maxDim / targetH);
    targetW = Math.round(targetW * ratio);
    targetH = Math.round(targetH * ratio);
  }

  const normalizedRot = ((rotation % 360) + 360) % 360;
  const swapAxes = normalizedRot === 90 || normalizedRot === 270;
  const canvasW = swapAxes ? targetH : targetW;
  const canvasH = swapAxes ? targetW : targetH;

  const canvas = document.createElement('canvas');
  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvasW, canvasH);

  ctx.save();
  ctx.translate(canvasW / 2, canvasH / 2);
  ctx.rotate((normalizedRot * Math.PI) / 180);
  ctx.drawImage(img, -targetW / 2, -targetH / 2, targetW, targetH);
  ctx.restore();

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed to encode image'))),
      'image/jpeg',
      jpegQuality
    );
  });

  const arrayBuffer = await blob.arrayBuffer();
  return {
    bytes: new Uint8Array(arrayBuffer),
    width: canvasW,
    height: canvasH,
  };
}

export async function buildPdfFromFiles(
  inputs: CombineInputItem[],
  options: CombineOptions,
  onProgress?: (percent: number) => void
): Promise<Blob> {
  const pdfDoc = await PDFDocument.create();
  const margin = MARGIN_POINTS[options.margins];

  for (let i = 0; i < inputs.length; i++) {
    const { file, rotation = 0 } = inputs[i];
    const isPdf =
      file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');

    if (isPdf) {
      const srcBytes = await file.arrayBuffer();
      const srcDoc = await PDFDocument.load(srcBytes);
      const copied = await pdfDoc.copyPages(srcDoc, srcDoc.getPageIndices());
      copied.forEach((p) => {
        if (rotation !== 0) {
          const current = p.getRotation().angle;
          p.setRotation(degrees((current + rotation) % 360));
        }
        pdfDoc.addPage(p);
      });
    } else {
      const { bytes, width: imgW, height: imgH } = await imageToJpegBytes(
        file,
        options.quality,
        rotation
      );
      const embedded = await pdfDoc.embedJpg(bytes);

      let pageW: number;
      let pageH: number;

      if (options.pageSize === 'fit') {
        pageW = imgW + margin * 2;
        pageH = imgH + margin * 2;
      } else {
        const base = PAGE_DIMENSIONS[options.pageSize];
        const isLandscape =
          options.orientation === 'landscape' ||
          (options.orientation === 'auto' && imgW > imgH);

        pageW = isLandscape ? base.height : base.width;
        pageH = isLandscape ? base.width : base.height;
      }

      const page = pdfDoc.addPage([pageW, pageH]);
      const availW = Math.max(10, pageW - margin * 2);
      const availH = Math.max(10, pageH - margin * 2);
      const scale = Math.min(availW / imgW, availH / imgH);

      const drawW = imgW * scale;
      const drawH = imgH * scale;
      const x = (pageW - drawW) / 2;
      const y = (pageH - drawH) / 2;

      page.drawImage(embedded, { x, y, width: drawW, height: drawH });
    }

    onProgress?.(Math.round(((i + 1) / inputs.length) * 100));
  }

  const outBytes = await pdfDoc.save();
  return new Blob([new Uint8Array(outBytes)], { type: 'application/pdf' });
}
