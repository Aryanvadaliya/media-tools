import { useState } from 'react';
import { Download, Loader2, RefreshCw } from 'lucide-react';
import { ToolLayout } from '../components/ToolLayout';
import { Dropzone } from '../components/Dropzone';
import { FileList, QueuedFile } from '../components/FileList';
import {
  ConvertedImageResult,
  convertImages,
  TargetImageFormat,
  zipConvertedImages,
} from '../lib/image/convert';
import { downloadBlob, formatBytes } from '../lib/download';

export function ImageConverterPage() {
  const [items, setItems] = useState<QueuedFile[]>([]);
  const [format, setFormat] = useState<TargetImageFormat>('jpeg');
  const [quality, setQuality] = useState(0.9);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [results, setResults] = useState<ConvertedImageResult[]>([]);
  const [error, setError] = useState<string | null>(null);

  const handleConvert = async () => {
    if (items.length === 0) return;
    setBusy(true);
    setProgress(0);
    setError(null);
    setResults([]);
    try {
      const out = await convertImages(
        items.map((i) => i.file),
        format,
        quality,
        setProgress
      );
      setResults(out);
      if (out.length === 1) {
        downloadBlob(out[0].blob, out[0].filename);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to convert images.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadAll = async () => {
    if (results.length === 0) return;
    const blob = await zipConvertedImages(results);
    downloadBlob(blob, `converted-${format}.zip`);
  };

  return (
    <ToolLayout
      title="Image Converter"
      description="Batch convert images between JPG, PNG, and WebP locally in your browser."
      left={
        <>
          <Dropzone
            accept="image/jpeg,image/png,image/webp,image/gif,image/bmp"
            formatsLabel="JPG, PNG, WebP, BMP, GIF"
            onFiles={(files) => {
              setError(null);
              setResults([]);
              setItems((prev) => [
                ...prev,
                ...files.map((file) => ({ id: crypto.randomUUID(), file })),
              ]);
            }}
          />
          <FileList
            items={items}
            reorderable={false}
            onRemove={(id) => setItems((prev) => prev.filter((i) => i.id !== id))}
            onClear={() => {
              setItems([]);
              setResults([]);
            }}
          />

          {results.length > 0 && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">
                  Converted Files ({results.length})
                </h3>
                {results.length > 1 && (
                  <button
                    type="button"
                    onClick={handleDownloadAll}
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download All (.zip)
                  </button>
                )}
              </div>

              <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {results.map((r) => (
                  <li
                    key={r.filename}
                    className="py-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="font-medium truncate">{r.filename}</p>
                      <p className="text-xs text-slate-500">{formatBytes(r.size)}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => downloadBlob(r.blob, r.filename)}
                      className="px-3 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 text-xs font-medium shrink-0 cursor-pointer"
                    >
                      Save
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      }
      right={
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 sm:p-6 space-y-5">
          <h2 className="text-lg font-semibold">Output Format</h2>

          <div className="space-y-4">
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">Convert To</span>
              <select
                value={format}
                onChange={(e) => setFormat(e.target.value as TargetImageFormat)}
                className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              >
                <option value="jpeg">JPG (.jpg)</option>
                <option value="png">PNG (.png — Lossless)</option>
                <option value="webp">WebP (.webp — Modern Compact)</option>
              </select>
            </label>

            {format !== 'png' && (
              <label className="block space-y-1.5">
                <span className="text-sm font-medium">
                  Quality ({Math.round(quality * 100)}%)
                </span>
                <input
                  type="range"
                  min={0.3}
                  max={1}
                  step={0.05}
                  value={quality}
                  onChange={(e) => setQuality(Number(e.target.value))}
                  className="w-full accent-blue-600"
                />
              </label>
            )}
          </div>

          {error && (
            <p className="text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 p-3 rounded-xl">
              {error}
            </p>
          )}

          <button
            type="button"
            disabled={items.length === 0 || busy}
            onClick={handleConvert}
            className="w-full h-12 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 text-white font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            {busy ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Converting ({progress}%)
              </>
            ) : (
              <>
                <RefreshCw className="w-4 h-4" />
                Convert {items.length > 1 ? `${items.length} Images` : 'Image'}
              </>
            )}
          </button>
        </div>
      }
    />
  );
}
