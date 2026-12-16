import { useState } from 'react';
import { Eye, EyeOff, Loader2, Unlock } from 'lucide-react';
import { ToolLayout } from '../components/ToolLayout';
import { Dropzone } from '../components/Dropzone';
import { FileList, QueuedFile } from '../components/FileList';
import { unlockPdf } from '../lib/pdf/operations';
import { downloadBlob, stripExtension } from '../lib/download';

export function UnlockPdfPage() {
  const [items, setItems] = useState<QueuedFile[]>([]);
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const handleUnlock = async () => {
    if (items.length === 0) return;
    setBusy(true);
    setProgress(0);
    setError(null);
    try {
      const blob = await unlockPdf(items[0].file, password, setProgress);
      downloadBlob(blob, `${stripExtension(items[0].file.name)}-unlocked.pdf`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to unlock PDF.';
      setError(
        msg.toLowerCase().includes('password')
          ? 'Incorrect password or password required to open this PDF.'
          : msg
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <ToolLayout
      title="Unlock PDF"
      description="Decrypt and remove password protection or owner restrictions from your PDF locally."
      left={
        <>
          <Dropzone
            accept="application/pdf"
            multiple={false}
            formatsLabel="PDF (Single File)"
            onFiles={(files) => {
              setError(null);
              setItems([{ id: crypto.randomUUID(), file: files[0] }]);
            }}
          />
          <FileList
            items={items}
            reorderable={false}
            onRemove={() => setItems([])}
          />
        </>
      }
      right={
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 sm:p-6 space-y-5">
          <h2 className="text-lg font-semibold">Decryption Options</h2>

          <label className="block space-y-1.5">
            <span className="text-sm font-medium">
              PDF Password (leave blank if only restricted)
            </span>
            <div className="relative">
              <input
                type={showPass ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter PDF password"
                className="w-full h-11 pl-3 pr-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
              <button
                type="button"
                onClick={() => setShowPass((s) => !s)}
                aria-label={showPass ? 'Hide password' : 'Show password'}
                className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </label>

          {error && (
            <p className="text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 p-3 rounded-xl">
              {error}
            </p>
          )}

          <button
            type="button"
            disabled={items.length === 0 || busy}
            onClick={handleUnlock}
            className="w-full h-12 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 text-white font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            {busy ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Unlocking ({progress}%)
              </>
            ) : (
              <>
                <Unlock className="w-4 h-4" />
                Unlock PDF
              </>
            )}
          </button>
        </div>
      }
    />
  );
}
