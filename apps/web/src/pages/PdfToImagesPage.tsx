import { useEffect, useState } from 'react';
import { Download, FileImage, Loader2 } from 'lucide-react';
import { ToolLayout } from '../components/ToolLayout';
import { Dropzone } from '../components/Dropzone';
import { FileList, QueuedFile } from '../components/FileList';
import {
  pdfToImages,
  RenderedPageImage,
  zipRenderedImages,
} from '../lib/pdf/operations';
import { downloadBlob, stripExtension } from '../lib/download';

interface Props {
  format: 'jpeg' | 'png';
}

export function PdfToImagesPage({ format }: Props) {
  const [items, setItems] = useState<QueuedFile[]>([]);
  const [scale, setScale] = useState(2);
  const [quality, setQuality] = useState(0.9);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [results, setResults] = useState<RenderedPageImage[]>([]);
  const [error, setError] = useState<string | null>(null);

  const label = format === 'jpeg' ? 'JPG' : 'PNG';

  useEffect(() => {
    return () => {
      results.forEach((r) => URL.revokeObjectURL(r.previewUrl));
    };
  }, [results]);

  const handleAddFiles = (files: File[]) => {
    setError(null);
    setResults([]);
    setItems([{ id: crypto.randomUUID(), file: files[0] }]);
  };

  const handleConvert = async () => {
    if (items.length === 0) return;
    setBusy(true);
    setProgress(0);
    setError(null);
    setResults([]);
    try {
      const rendered = await pdfToImages(
        items[0].file,
        format,
        scale,
        quality,
        setProgress
      );
      setResults(rendered);
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to convert PDF to ${label}.`);
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadAll = async () => {
    if (results.length === 0 || items.length === 0) return;
    const base = stripExtension(items[0].file.name);
    const { blob, filename } = await zipRenderedImages(
      results,
      `${base}-${label.toLowerCase()}.zip`
    );
    downloadBlob(blob, filename);
  };

  return (
    <ToolLayout
      title={`PDF to ${label}`}
      description={`Convert all pages of a PDF document into high-resolution ${label} images.`}
      left={
        <>
          <Dropzone
            accept="application/pdf"
            multiple={false}
            formatsLabel="PDF (Single File)"
            onFiles={handleAddFiles}
          />
          <FileList
            items={items}
            reorderable={false}
            onRemove={() => {
              setItems([]);
              setResults([]);
            }}
          />

          {results.length > 0 && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">
                  Rendered Pages ({results.length})
                </h3>
                <button
                  type="button"
                  onClick={handleDownloadAll}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download All (.zip)
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {results.map((page) => (
                  <div
                    key={page.pageNumber}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50 dark:bg-slate-900"
                  >
                    <img
                      src={page.previewUrl}
                      alt={`Page ${page.pageNumber}`}
                      className="w-full h-36 object-contain bg-white"
                    />
                    <div className="p-2 flex items-center justify-between gap-1">
                      <span className="text-xs font-medium">Page {page.pageNumber}</span>
                      <button
                        type="button"
                        onClick={() => downloadBlob(page.blob, page.filename)}
                        className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      }
      right={
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 sm:p-6 space-y-5">
          <h2 className="text-lg font-semibold">Output Options</h2>

          <div className="space-y-4">
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">Resolution Scale</span>
              <select
                value={scale}
                onChange={(e) => setScale(Number(e.target.value))}
                className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              >
                <option value={1}>Standard (72 DPI)</option>
                <option value={2}>High (144 DPI — Recommended)</option>
                <option value={3}>Ultra (216 DPI)</option>
              </select>
            </label>

            {format === 'jpeg' && (
              <label className="block space-y-1.5">
                <span className="text-sm font-medium">
                  JPG Quality ({Math.round(quality * 100)}%)
                </span>
                <input
                  type="range"
                  min={0.4}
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
                Rendering ({progress}%)
              </>
            ) : (
              <>
                <FileImage className="w-4 h-4" />
                Convert to {label}
              </>
            )}
          </button>
        </div>
      }
    />
  );
}
