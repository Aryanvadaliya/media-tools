import { useState } from 'react';
import { FileSpreadsheet, FileText, Loader2 } from 'lucide-react';
import { ToolLayout } from '../components/ToolLayout';
import { Dropzone } from '../components/Dropzone';
import { FileList, QueuedFile } from '../components/FileList';
import {
  excelToPdf,
  pdfToExcel,
  pdfToWord,
  wordToPdf,
} from '../lib/office/converters';
import { downloadBlob, stripExtension } from '../lib/download';

export type OfficeToolMode =
  | 'excel-to-pdf'
  | 'word-to-pdf'
  | 'pdf-to-excel'
  | 'pdf-to-word';

const CONFIG: Record<
  OfficeToolMode,
  {
    title: string;
    description: string;
    accept: string;
    formatsLabel: string;
    buttonLabel: string;
    outputExt: string;
  }
> = {
  'excel-to-pdf': {
    title: 'Excel to PDF',
    description:
      'Convert .xlsx, .xls, and .csv spreadsheets into paginated PDF tables locally.',
    accept: '.xlsx,.xls,.csv',
    formatsLabel: 'XLSX, XLS, CSV',
    buttonLabel: 'Convert to PDF',
    outputExt: 'pdf',
  },
  'word-to-pdf': {
    title: 'Word to PDF',
    description: 'Convert .docx Word documents into PDF files directly in your browser.',
    accept: '.docx',
    formatsLabel: 'DOCX',
    buttonLabel: 'Convert to PDF',
    outputExt: 'pdf',
  },
  'pdf-to-excel': {
    title: 'PDF to Excel',
    description:
      'Extract tabular text from PDF documents into structured .xlsx spreadsheets.',
    accept: 'application/pdf',
    formatsLabel: 'PDF',
    buttonLabel: 'Convert to Excel (.xlsx)',
    outputExt: 'xlsx',
  },
  'pdf-to-word': {
    title: 'PDF to Word',
    description:
      'Extract text and headings from PDF documents into editable .docx Word files.',
    accept: 'application/pdf',
    formatsLabel: 'PDF',
    buttonLabel: 'Convert to Word (.docx)',
    outputExt: 'docx',
  },
};

export function OfficeConvertersPage({ mode }: { mode: OfficeToolMode }) {
  const cfg = CONFIG[mode];
  const [items, setItems] = useState<QueuedFile[]>([]);
  const [pageSize, setPageSize] = useState<'a4' | 'letter'>('a4');
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>(
    'landscape'
  );
  const [allSheets, setAllSheets] = useState(true);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const handleConvert = async () => {
    if (items.length === 0) return;
    setBusy(true);
    setProgress(0);
    setError(null);

    try {
      const file = items[0].file;
      let blob: Blob;

      if (mode === 'excel-to-pdf') {
        blob = await excelToPdf(file, { pageSize, orientation, allSheets });
      } else if (mode === 'word-to-pdf') {
        blob = await wordToPdf(file, pageSize);
      } else if (mode === 'pdf-to-excel') {
        blob = await pdfToExcel(file, setProgress);
      } else {
        blob = await pdfToWord(file, setProgress);
      }

      downloadBlob(blob, `${stripExtension(file.name)}.${cfg.outputExt}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Conversion failed.');
    } finally {
      setBusy(false);
    }
  };

  const Icon = mode.includes('excel') ? FileSpreadsheet : FileText;

  return (
    <ToolLayout
      title={cfg.title}
      description={cfg.description}
      left={
        <>
          <Dropzone
            accept={cfg.accept}
            multiple={false}
            formatsLabel={cfg.formatsLabel}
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
          <h2 className="text-lg font-semibold">Conversion Options</h2>

          {(mode === 'excel-to-pdf' || mode === 'word-to-pdf') && (
            <div className="space-y-4">
              <label className="block space-y-1.5">
                <span className="text-sm font-medium">Page Size</span>
                <select
                  value={pageSize}
                  onChange={(e) => setPageSize(e.target.value as 'a4' | 'letter')}
                  className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                >
                  <option value="a4">A4 (Standard)</option>
                  <option value="letter">US Letter</option>
                </select>
              </label>

              {mode === 'excel-to-pdf' && (
                <>
                  <label className="block space-y-1.5">
                    <span className="text-sm font-medium">Orientation</span>
                    <select
                      value={orientation}
                      onChange={(e) =>
                        setOrientation(e.target.value as 'portrait' | 'landscape')
                      }
                      className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                    >
                      <option value="landscape">Landscape (Recommended for tables)</option>
                      <option value="portrait">Portrait</option>
                    </select>
                  </label>

                  <label className="flex items-center gap-2.5 text-sm font-medium cursor-pointer py-1">
                    <input
                      type="checkbox"
                      checked={allSheets}
                      onChange={(e) => setAllSheets(e.target.checked)}
                      className="w-4 h-4 accent-blue-600 rounded"
                    />
                    Include all worksheets
                  </label>
                </>
              )}
            </div>
          )}

          {(mode === 'pdf-to-excel' || mode === 'pdf-to-word') && (
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Extracts digital text directly from your PDF offline. Best suited for
              text-based PDFs (scanned image PDFs are not OCR-parsed).
            </p>
          )}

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
                Converting{progress > 0 ? ` (${progress}%)` : '...'}
              </>
            ) : (
              <>
                <Icon className="w-4 h-4" />
                {cfg.buttonLabel}
              </>
            )}
          </button>
        </div>
      }
    />
  );
}
