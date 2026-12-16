import JSZip from 'jszip';
import { stripExtension } from '../download';

export type TargetImageFormat = 'jpeg' | 'png' | 'webp';

export interface ConvertedImageResult {
  originalName: string;
  filename: string;
  blob: Blob;
  size: number;
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Failed to load ${file.name}`));
    };
    img.src = url;
  });
}

export async function convertImages(
  files: File[],
  targetFormat: TargetImageFormat,
  quality: number,
  onProgress?: (percent: number) => void
): Promise<ConvertedImageResult[]> {
  const mime = `image/${targetFormat}`;
  const ext = targetFormat === 'jpeg' ? 'jpg' : targetFormat;
  const results: ConvertedImageResult[] = [];

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const img = await loadImage(file);
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');

    if (targetFormat === 'jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(img, 0, 0);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error(`Failed to convert ${file.name}`))),
        mime,
        targetFormat === 'png' ? undefined : quality
      );
    });

    results.push({
      originalName: file.name,
      filename: `${stripExtension(file.name)}.${ext}`,
      blob,
      size: blob.size,
    });

    onProgress?.(Math.round(((i + 1) / files.length) * 100));
  }

  return results;
}

export async function zipConvertedImages(
  results: ConvertedImageResult[]
): Promise<Blob> {
  const zip = new JSZip();
  results.forEach((r) => zip.file(r.filename, r.blob));
  return zip.generateAsync({ type: 'blob' });
}
