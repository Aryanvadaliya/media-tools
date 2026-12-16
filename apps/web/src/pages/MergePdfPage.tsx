import { useState } from 'react';
import { Layers, Loader2 } from 'lucide-react';
import { ToolLayout } from '../components/ToolLayout';
import { Dropzone } from '../components/Dropzone';
import { FileList, QueuedFile } from '../components/FileList';
import { mergePdfs } from '../lib/pdf/operations';
import { downloadBlob } from '../lib/download';

export function MergePdfPage() {
  const [items, setItems] = useState<QueuedFile[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const handleAddFiles = (files: File[]) => {
    setError(null);
    setItems((prev) => [
      ...prev,
      ...files.map((file) => ({ id: crypto.randomUUID(), file })),
    ]);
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

  const handleMerge = async () => {
    if (items.length < 2) return;
    setBusy(true);
    setProgress(0);
    setError(null);
    try {
      const blob = await mergePdfs(
        items.map((i) => i.file),
        setProgress
      );
      downloadBlob(blob, 'merged.pdf');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to merge PDFs.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ToolLayout
      title="Merge PDF"
      description="Combine multiple PDF documents into a single file in your desired order."
      left={
        <>
          <Dropzone
            accept="application/pdf"
            formatsLabel="PDF"
            onFiles={handleAddFiles}
          />
          <FileList
            items={items}
            onMove={handleMove}
            onRemove={(id) => setItems((prev) => prev.filter((i) => i.id !== id))}
            onClear={() => setItems([])}
          />
        </>
      }
      right={
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 sm:p-6 space-y-4">
          <h2 className="text-lg font-semibold">Merge Options</h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Add at least 2 PDF files and use the arrow buttons to set their order.
          </p>

          {error && (
            <p className="text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 p-3 rounded-xl">
              {error}
            </p>
          )}

          <button
            type="button"
            disabled={items.length < 2 || busy}
            onClick={handleMerge}
            className="w-full h-12 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 text-white font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            {busy ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Merging ({progress}%)
              </>
            ) : (
              <>
                <Layers className="w-4 h-4" />
                Merge {items.length} PDFs
              </>
            )}
          </button>
        </div>
      }
    />
  );
}
