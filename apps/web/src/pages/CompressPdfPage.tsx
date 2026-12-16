import { useState } from 'react';
import { FileDown, Loader2 } from 'lucide-react';
import { ToolLayout } from '../components/ToolLayout';
import { Dropzone } from '../components/Dropzone';
import { FileList, QueuedFile } from '../components/FileList';
import { compressPdf, CompressionPreset } from '../lib/pdf/operations';
import { downloadBlob, formatBytes, stripExtension } from '../lib/download';

export function CompressPdfPage() {
  const [items, setItems] = useState<QueuedFile[]>([]);
  const [preset, setPreset] = useState<CompressionPreset>('medium');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [summary, setSummary] = useState<{ before: number; after: number } | null>(
    null
  );
  const [error, setError] = useState<string | null>(null);

  const handleCompress = async () => {
    if (items.length === 0) return;
    setBusy(true);
    setProgress(0);
    setError(null);
    setSummary(null);
    try {
      const file = items[0].file;
      const blob = await compressPdf(file, preset, setProgress);
      setSummary({ before: file.size, after: blob.size });
      downloadBlob(blob, `${stripExtension(file.name)}-compressed.pdf`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to compress PDF.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ToolLayout
      title="Compress PDF"
      description="Reduce PDF file size locally in your browser with selectable quality presets."
      left={
        <>
          <Dropzone
            accept="application/pdf"
            multiple={false}
            formatsLabel="PDF (Single File)"
            onFiles={(files) => {
              setError(null);
              setSummary(null);
              setItems([{ id: crypto.randomUUID(), file: files[0] }]);
            }}
          />
          <FileList
            items={items}
            reorderable={false}
            onRemove={() => {
              setItems([]);
              setSummary(null);
            }}
          />

          {summary && (
            <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 text-sm flex flex-wrap items-center justify-between gap-2">
              <span>
                Original: <strong>{formatBytes(summary.before)}</strong> → Compressed:{' '}
                <strong>{formatBytes(summary.after)}</strong>
              </span>
              <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                {summary.after < summary.before
                  ? `${Math.round((1 - summary.after / summary.before) * 100)}% smaller`
                  : 'Already optimized'}
              </span>
            </div>
          )}
        </>
      }
      right={
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 sm:p-6 space-y-5">
          <h2 className="text-lg font-semibold">Compression Level</h2>

          <label className="block space-y-1.5">
            <span className="text-sm font-medium">Quality Preset</span>
            <select
              value={preset}
              onChange={(e) => setPreset(e.target.value as CompressionPreset)}
              className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            >
              <option value="low">Low Compression (Best Visual Quality)</option>
              <option value="medium">Medium Compression (Balanced)</option>
              <option value="high">High Compression (Smallest File Size)</option>
            </select>
          </label>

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
                <FileDown className="w-4 h-4" />
                Compress PDF
              </>
            )}
          </button>
        </div>
      }
    />
  );
}
