import { useState } from 'react';
import { Loader2, Sparkles } from 'lucide-react';
import { ToolLayout } from '../components/ToolLayout';
import { Dropzone } from '../components/Dropzone';
import { FileList, QueuedFile } from '../components/FileList';
import {
  buildPdfFromFiles,
  MarginOption,
  OrientationOption,
  PageSizeOption,
  QualityOption,
} from '../lib/pdf/combine';
import { downloadBlob, stripExtension } from '../lib/download';

interface Props {
  mode: 'combine' | 'jpg-to-pdf';
}

export function CombineAndJpgToPdfPage({ mode }: Props) {
  const [items, setItems] = useState<QueuedFile[]>([]);
  const [pageSize, setPageSize] = useState<PageSizeOption>('a4');
  const [orientation, setOrientation] = useState<OrientationOption>('portrait');
  const [margins, setMargins] = useState<MarginOption>('small');
  const [quality, setQuality] = useState<QualityOption>('balanced');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const isCombine = mode === 'combine';

  const handleAddFiles = (files: File[]) => {
    setError(null);
    const next = files.map((file) => ({
      id: crypto.randomUUID(),
      file,
      meta: file.type.startsWith('image/') ? 'Image' : 'PDF',
      rotation: 0,
    }));
    setItems((prev) => [...prev, ...next]);
  };

  const handleRotate = (id: string) => {
    setItems((prev) =>
      prev.map((item) =>
        item.id === id
          ? { ...item, rotation: ((item.rotation ?? 0) + 90) % 360 }
          : item
      )
    );
  };

  const handleMove = (index: number, direction: -1 | 1) => {
    setItems((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      [copy[index], copy[target]] = [copy[target], copy[index]];
      return copy;
    });
  };

  const handleGenerate = async () => {
    if (items.length === 0) return;
    setBusy(true);
    setProgress(0);
    setError(null);
    try {
      const blob = await buildPdfFromFiles(
        items.map((i) => ({ file: i.file, rotation: i.rotation ?? 0 })),
        { pageSize, orientation, margins, quality },
        setProgress
      );
      const base =
        items.length === 1
          ? stripExtension(items[0].file.name)
          : isCombine
          ? 'combined-document'
          : 'images-to-pdf';
      downloadBlob(blob, `${base}.pdf`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate PDF.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ToolLayout
      title={isCombine ? 'Combine Images & PDFs' : 'JPG to PDF'}
      description={
        isCombine
          ? 'Mix JPG, PNG, WebP images and PDF documents in one list — no double conversion needed.'
          : 'Convert multiple JPG, JPEG, PNG, or WebP images into a single formatted PDF document.'
      }
      left={
        <>
          <Dropzone
            accept={
              isCombine
                ? 'application/pdf,image/jpeg,image/png,image/webp'
                : 'image/jpeg,image/png,image/webp'
            }
            formatsLabel={isCombine ? 'PDF, JPG, PNG, WebP' : 'JPG, JPEG, PNG, WebP'}
            onFiles={handleAddFiles}
          />
          <FileList
            items={items}
            onMove={handleMove}
            onRotate={handleRotate}
            onRemove={(id) => setItems((prev) => prev.filter((i) => i.id !== id))}
            onClear={() => setItems([])}
          />
        </>
      }
      right={
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 sm:p-6 space-y-5">
          <h2 className="text-lg font-semibold">PDF Setup Options</h2>

          <div className="space-y-4">
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">Page Size (for images)</span>
              <select
                value={pageSize}
                onChange={(e) => setPageSize(e.target.value as PageSizeOption)}
                className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              >
                <option value="a4">A4 (Standard)</option>
                <option value="letter">US Letter</option>
                <option value="fit">Fit to Image Size</option>
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-sm font-medium">Orientation</span>
              <select
                value={orientation}
                disabled={pageSize === 'fit'}
                onChange={(e) => setOrientation(e.target.value as OrientationOption)}
                className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm disabled:opacity-50"
              >
                <option value="portrait">Portrait</option>
                <option value="landscape">Landscape</option>
                <option value="auto">Auto (Smart Match)</option>
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-sm font-medium">Margins</span>
              <select
                value={margins}
                onChange={(e) => setMargins(e.target.value as MarginOption)}
                className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              >
                <option value="none">No Margins (Full Bleed)</option>
                <option value="small">Small Margins (10px)</option>
                <option value="large">Large Margins (20px)</option>
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-sm font-medium">Image Quality Compression</span>
              <select
                value={quality}
                onChange={(e) => setQuality(e.target.value as QualityOption)}
                className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              >
                <option value="high">High Quality (Original Resolution)</option>
                <option value="balanced">Balanced (Recommended)</option>
                <option value="small">Small File Size (High compression)</option>
              </select>
            </label>
          </div>

          {error && (
            <p className="text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 p-3 rounded-xl">
              {error}
            </p>
          )}

          <button
            type="button"
            disabled={items.length === 0 || busy}
            onClick={handleGenerate}
            className="w-full h-12 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 text-white font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            {busy ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Generating PDF ({progress}%)
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                Generate PDF
              </>
            )}
          </button>
        </div>
      }
    />
  );
}
