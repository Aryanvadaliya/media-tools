import { useState } from 'react';
import { Loader2, Scissors } from 'lucide-react';
import { ToolLayout } from '../components/ToolLayout';
import { Dropzone } from '../components/Dropzone';
import { FileList, QueuedFile } from '../components/FileList';
import { splitPdf, SplitMode } from '../lib/pdf/operations';
import { downloadBlob } from '../lib/download';

export function SplitPdfPage() {
  const [items, setItems] = useState<QueuedFile[]>([]);
  const [mode, setMode] = useState<SplitMode>('ranges');
  const [rangeText, setRangeText] = useState('1-3');
  const [everyN, setEveryN] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleAddFiles = (files: File[]) => {
    setError(null);
    setItems([{ id: crypto.randomUUID(), file: files[0] }]);
  };

  const handleSplit = async () => {
    if (items.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const { blob, filename } = await splitPdf(
        items[0].file,
        mode,
        rangeText,
        everyN
      );
      downloadBlob(blob, filename);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to split PDF.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ToolLayout
      title="Split PDF"
      description="Extract specific page ranges or split every page into separate PDF files."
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
            onRemove={(id) => setItems((prev) => prev.filter((i) => i.id !== id))}
          />
        </>
      }
      right={
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 sm:p-6 space-y-5">
          <h2 className="text-lg font-semibold">Split Options</h2>

          <div className="space-y-3">
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">Split Mode</span>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as SplitMode)}
                className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              >
                <option value="ranges">Extract Page Ranges (Single PDF)</option>
                <option value="every-n">Split Every N Pages (ZIP)</option>
                <option value="all-pages">Extract All Pages Separately (ZIP)</option>
              </select>
            </label>

            {mode === 'ranges' && (
              <label className="block space-y-1.5">
                <span className="text-sm font-medium">Page Ranges (e.g. 1-3, 5, 7-9)</span>
                <input
                  type="text"
                  value={rangeText}
                  onChange={(e) => setRangeText(e.target.value)}
                  placeholder="1-3, 5"
                  className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </label>
            )}

            {mode === 'every-n' && (
              <label className="block space-y-1.5">
                <span className="text-sm font-medium">Pages per PDF</span>
                <input
                  type="number"
                  min={1}
                  value={everyN}
                  onChange={(e) => setEveryN(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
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
            onClick={handleSplit}
            className="w-full h-12 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 text-white font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            {busy ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Splitting PDF...
              </>
            ) : (
              <>
                <Scissors className="w-4 h-4" />
                Split PDF
              </>
            )}
          </button>
        </div>
      }
    />
  );
}
