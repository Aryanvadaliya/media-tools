import imageCompression from 'browser-image-compression';
import JSZip from 'jszip';

export interface CompressedImageResult {
  originalName: string;
  originalSize: number;
  compressedSize: number;
  blob: Blob;
  filename: string;
}

export async function compressImages(
  files: File[],
  quality: number,
  maxWidthOrHeight: number | undefined,
  onProgress?: (percent: number) => void
): Promise<CompressedImageResult[]> {
  const results: CompressedImageResult[] = [];

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const compressed = await imageCompression(file, {
      initialQuality: quality,
      maxWidthOrHeight: maxWidthOrHeight || undefined,
      useWebWorker: true,
      alwaysKeepResolution: !maxWidthOrHeight,
    });

    results.push({
      originalName: file.name,
      originalSize: file.size,
      compressedSize: compressed.size,
      blob: compressed,
      filename: `compressed-${file.name}`,
    });

    onProgress?.(Math.round(((i + 1) / files.length) * 100));
  }

  return results;
}

export async function zipCompressedImages(
  results: CompressedImageResult[]
): Promise<Blob> {
  const zip = new JSZip();
  results.forEach((item) => {
    zip.file(item.filename, item.blob);
  });
  return zip.generateAsync({ type: 'blob' });
}
