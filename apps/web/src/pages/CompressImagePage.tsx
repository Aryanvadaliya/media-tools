import { useState } from 'react';
import { Download, Loader2, Minimize2 } from 'lucide-react';
import { ToolLayout } from '../components/ToolLayout';
import { Dropzone } from '../components/Dropzone';
import { FileList, QueuedFile } from '../components/FileList';
import {
  CompressedImageResult,
  compressImages,
  zipCompressedImages,
} from '../lib/image/compress';
import { downloadBlob, formatBytes } from '../lib/download';

export function CompressImagePage() {
  const [items, setItems] = useState<QueuedFile[]>([]);
  const [quality, setQuality] = useState(0.75);
  const [maxDim, setMaxDim] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [results, setResults] = useState<CompressedImageResult[]>([]);
  const [error, setError] = useState<string | null>(null);

  const handleCompress = async () => {
    if (items.length === 0) return;
    setBusy(true);
    setProgress(0);
    setError(null);
    setResults([]);
    try {
      const parsedMax = maxDim.trim() ? Number(maxDim) : undefined;
      const out = await compressImages(
        items.map((i) => i.file),
        quality,
        parsedMax && parsedMax > 0 ? parsedMax : undefined,
        setProgress
      );
      setResults(out);
      if (out.length === 1) {
        downloadBlob(out[0].blob, out[0].filename);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to compress images.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadAll = async () => {
    if (results.length === 0) return;
    const blob = await zipCompressedImages(results);
    downloadBlob(blob, 'compressed-images.zip');
  };

  return (
    <ToolLayout
      title="Compress Image"
      description="Batch compress JPG, PNG, and WebP images offline with custom quality and max resolution."
      left={
        <>
          <Dropzone
            accept="image/jpeg,image/png,image/webp"
            formatsLabel="JPG, PNG, WebP"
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
                <h3 className="text-sm font-semibold">Compressed Results</h3>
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
                      <p className="font-medium truncate">{r.originalName}</p>
                      <p className="text-xs text-slate-500">
                        {formatBytes(r.originalSize)} →{' '}
                        <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                          {formatBytes(r.compressedSize)}
                        </span>
                      </p>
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
          <h2 className="text-lg font-semibold">Compression Options</h2>

          <div className="space-y-4">
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">
                Quality ({Math.round(quality * 100)}%)
              </span>
              <input
                type="range"
                min={0.2}
                max={1}
                step={0.05}
                value={quality}
                onChange={(e) => setQuality(Number(e.target.value))}
                className="w-full accent-blue-600"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-sm font-medium">
                Max Width / Height (px, optional)
              </span>
              <input
                type="number"
                min={100}
                placeholder="Keep original resolution"
                value={maxDim}
                onChange={(e) => setMaxDim(e.target.value)}
                className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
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
            onClick={handleCompress}
            className="w-full h-12 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 text-white font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            {busy ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Compressing ({progress}%)
              </>
            ) : (
              <>
                <Minimize2 className="w-4 h-4" />
                Compress {items.length > 1 ? `${items.length} Images` : 'Image'}
              </>
            )}
          </button>
        </div>
      }
    />
  );
}
