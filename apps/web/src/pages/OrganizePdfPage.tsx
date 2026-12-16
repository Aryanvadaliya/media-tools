import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Loader2,
  RotateCw,
  Trash2,
} from 'lucide-react';
import { ToolLayout } from '../components/ToolLayout';
import { Dropzone } from '../components/Dropzone';
import {
  OrganizedPageItem,
  renderPdfThumbnails,
  saveOrganizedPdf,
} from '../lib/pdf/organize';
import { downloadBlob, stripExtension } from '../lib/download';

export function OrganizePdfPage() {
  const [file, setFile] = useState<File | null>(null);
  const [pages, setPages] = useState<OrganizedPageItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      pages.forEach((p) => URL.revokeObjectURL(p.previewUrl));
    };
  }, [pages]);

  const handleSelectFile = async (files: File[]) => {
    const selected = files[0];
    setFile(selected);
    setError(null);
    setLoading(true);
    setProgress(0);
    setPages([]);

    try {
      const thumbs = await renderPdfThumbnails(selected, setProgress);
      setPages(thumbs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load PDF pages.');
    } finally {
      setLoading(false);
    }
  };

  const rotatePage = (id: string, delta: number) => {
    setPages((prev) =>
      prev.map((p) =>
        p.id === id ? { ...p, rotation: (p.rotation + delta + 360) % 360 } : p
      )
    );
  };

  const rotateAll = (delta: number) => {
    setPages((prev) =>
      prev.map((p) => ({ ...p, rotation: (p.rotation + delta + 360) % 360 }))
    );
  };

  const movePage = (index: number, delta: -1 | 1) => {
    setPages((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      [copy[index], copy[target]] = [copy[target], copy[index]];
      return copy;
    });
  };

  const deletePage = (id: string) => {
    setPages((prev) => prev.filter((p) => p.id !== id));
  };

  const handleSave = async () => {
    if (!file || pages.length === 0) return;
    setSaving(true);
    setError(null);
    try {
      const blob = await saveOrganizedPdf(file, pages);
      downloadBlob(blob, `${stripExtension(file.name)}-organized.pdf`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save organized PDF.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ToolLayout
      title="Organize PDF Pages"
      description="Rotate, reorder, or delete individual pages of a PDF with live page previews."
      left={
        <div className="space-y-4">
          <Dropzone
            accept="application/pdf"
            multiple={false}
            formatsLabel="PDF (Single File)"
            onFiles={handleSelectFile}
          />

          {loading && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-6 flex items-center justify-center gap-2 text-sm text-slate-600 dark:text-slate-300">
              <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
              Loading page previews ({progress}%)...
            </div>
          )}

          {pages.length > 0 && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-semibold">
                  Pages ({pages.length})
                </span>
                <button
                  type="button"
                  onClick={() => rotateAll(90)}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  Rotate All 90°
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {pages.map((p, idx) => (
                  <div
                    key={p.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 overflow-hidden flex flex-col"
                  >
                    <div className="h-40 bg-white flex items-center justify-center overflow-hidden p-2">
                      <img
                        src={p.previewUrl}
                        alt={`Page ${p.pageNumber}`}
                        style={{ transform: `rotate(${p.rotation}deg)` }}
                        className="max-h-full max-w-full object-contain transition-transform duration-200"
                      />
                    </div>

                    <div className="p-2 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-1">
                      <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                        #{p.pageNumber}
                        {p.rotation > 0 ? ` (${p.rotation}°)` : ''}
                      </span>

                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => movePage(idx, -1)}
                          aria-label="Move left"
                          className="w-7 h-7 rounded-md flex items-center justify-center hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === pages.length - 1}
                          onClick={() => movePage(idx, 1)}
                          aria-label="Move right"
                          className="w-7 h-7 rounded-md flex items-center justify-center hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => rotatePage(p.id, 90)}
                          aria-label="Rotate 90 degrees"
                          className="w-7 h-7 rounded-md flex items-center justify-center text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 cursor-pointer"
                        >
                          <RotateCw className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={pages.length <= 1}
                          onClick={() => deletePage(p.id)}
                          aria-label="Delete page"
                          className="w-7 h-7 rounded-md flex items-center justify-center text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      }
      right={
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 sm:p-6 space-y-5">
          <h2 className="text-lg font-semibold">Export PDF</h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Use the rotate, arrow, and trash buttons on any page thumbnail, then
            save your updated PDF.
          </p>

          {error && (
            <p className="text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 p-3 rounded-xl">
              {error}
            </p>
          )}

          <button
            type="button"
            disabled={!file || pages.length === 0 || saving}
            onClick={handleSave}
            className="w-full h-12 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 text-white font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Saving PDF...
              </>
            ) : (
              <>
                <Check className="w-4 h-4" />
                Save Organized PDF
              </>
            )}
          </button>
        </div>
      }
    />
  );
}
