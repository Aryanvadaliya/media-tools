import { useEffect, useState } from 'react';
import { Eye, FileSpreadsheet, FileText, Loader2, Printer, X } from 'lucide-react';
import { ToolLayout } from '../components/ToolLayout';
import { Dropzone } from '../components/Dropzone';
import { FileList, QueuedFile } from '../components/FileList';
import {
  excelToPdf,
  excelToPrintHtml,
  getExcelSheetNames,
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
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [selectedSheets, setSelectedSheets] = useState<string[]>([]);
  const [preserveStyling, setPreserveStyling] = useState(true);
  const [autoFitColumns, setAutoFitColumns] = useState(true);
  const [autoFitRows, setAutoFitRows] = useState(true);
  const [enableOcr, setEnableOcr] = useState(true);
  const [busy, setBusy] = useState(false);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const excelOptions = {
    pageSize,
    orientation,
    selectedSheets,
    preserveStyling,
    autoFitColumns,
    autoFitRows,
  };

  const handleFileSelected = async (files: File[]) => {
    const file = files[0];
    setError(null);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }
    setItems([{ id: crypto.randomUUID(), file }]);

    if (mode === 'excel-to-pdf') {
      try {
        const names = await getExcelSheetNames(file);
        setSheetNames(names);
        setSelectedSheets(names);
      } catch {
        setSheetNames([]);
        setSelectedSheets([]);
      }
    }
  };

  const toggleSheet = (name: string) => {
    setSelectedSheets((prev) =>
      prev.includes(name) ? prev.filter((s) => s !== name) : [...prev, name]
    );
  };

  const handlePreview = async () => {
    if (items.length === 0 || mode !== 'excel-to-pdf') return;
    if (sheetNames.length > 0 && selectedSheets.length === 0) {
      setError('Please select at least one worksheet.');
      return;
    }
    setPreviewBusy(true);
    setError(null);
    try {
      const blob = await excelToPdf(items[0].file, excelOptions);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(URL.createObjectURL(blob));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Preview failed.');
    } finally {
      setPreviewBusy(false);
    }
  };

  const handlePrint = async () => {
    if (items.length === 0 || mode !== 'excel-to-pdf') return;
    if (sheetNames.length > 0 && selectedSheets.length === 0) {
      setError('Please select at least one worksheet.');
      return;
    }
    setError(null);
    try {
      const html = await excelToPrintHtml(items[0].file, excelOptions);
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      document.body.appendChild(iframe);

      const doc = iframe.contentDocument || iframe.contentWindow?.document;
      if (!doc) {
        iframe.remove();
        return;
      }
      doc.open();
      doc.write(html);
      doc.close();
      iframe.onload = () => {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        setTimeout(() => iframe.remove(), 1000);
      };
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Print failed.');
    }
  };

  const handleConvert = async () => {
    if (items.length === 0) return;
    if (mode === 'excel-to-pdf' && sheetNames.length > 0 && selectedSheets.length === 0) {
      setError('Please select at least one worksheet.');
      return;
    }
    setBusy(true);
    setProgress(0);
    setError(null);

    try {
      const file = items[0].file;
      let blob: Blob;

      if (mode === 'excel-to-pdf') {
        blob = await excelToPdf(file, excelOptions);
      } else if (mode === 'word-to-pdf') {
        blob = await wordToPdf(file, pageSize);
      } else if (mode === 'pdf-to-excel') {
        blob = await pdfToExcel(file, setProgress, enableOcr);
      } else {
        blob = await pdfToWord(file, setProgress, enableOcr);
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
            onFiles={handleFileSelected}
          />
          <FileList
            items={items}
            reorderable={false}
            onRemove={() => {
              setItems([]);
              setSheetNames([]);
              setSelectedSheets([]);
              if (previewUrl) {
                URL.revokeObjectURL(previewUrl);
                setPreviewUrl(null);
              }
            }}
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

                  <div className="space-y-2 pt-1">
                    <label className="flex items-center gap-2.5 text-sm font-medium cursor-pointer">
                      <input
                        type="checkbox"
                        checked={preserveStyling}
                        onChange={(e) => setPreserveStyling(e.target.checked)}
                        className="w-4 h-4 accent-blue-600 rounded"
                      />
                      Preserve Excel styling (colors, borders, merges)
                    </label>
                    <label className="flex items-center gap-2.5 text-sm font-medium cursor-pointer">
                      <input
                        type="checkbox"
                        checked={autoFitColumns}
                        onChange={(e) => setAutoFitColumns(e.target.checked)}
                        className="w-4 h-4 accent-blue-600 rounded"
                      />
                      Auto-fit columns to page
                    </label>
                    <label className="flex items-center gap-2.5 text-sm font-medium cursor-pointer">
                      <input
                        type="checkbox"
                        checked={autoFitRows}
                        onChange={(e) => setAutoFitRows(e.target.checked)}
                        className="w-4 h-4 accent-blue-600 rounded"
                      />
                      Auto-fit rows (wrap text)
                    </label>
                  </div>

                  {sheetNames.length > 0 && (
                    <div className="space-y-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                          Worksheets ({selectedSheets.length}/{sheetNames.length})
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedSheets(
                              selectedSheets.length === sheetNames.length ? [] : sheetNames
                            )
                          }
                          className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          {selectedSheets.length === sheetNames.length
                            ? 'Clear all'
                            : 'Select all'}
                        </button>
                      </div>
                      <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                        {sheetNames.map((name) => (
                          <label
                            key={name}
                            className="flex items-center gap-2 text-sm cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={selectedSheets.includes(name)}
                              onChange={() => toggleSheet(name)}
                              className="w-4 h-4 accent-blue-600 rounded"
                            />
                            <span className="truncate">{name}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {(mode === 'pdf-to-excel' || mode === 'pdf-to-word') && (
            <div className="space-y-3">
              <label className="flex items-center gap-2.5 text-sm font-medium cursor-pointer py-1">
                <input
                  type="checkbox"
                  checked={enableOcr}
                  onChange={(e) => setEnableOcr(e.target.checked)}
                  className="w-4 h-4 accent-blue-600 rounded"
                />
                Enable OCR for scanned PDFs
              </label>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Automatically recognizes text from scanned pages right in your
                browser when no digital text is found.
              </p>
            </div>
          )}

          {error && (
            <p className="text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 p-3 rounded-xl">
              {error}
            </p>
          )}

          {mode === 'excel-to-pdf' && (
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={items.length === 0 || previewBusy || busy}
                onClick={handlePreview}
                className="h-11 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
              >
                {previewBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
                Preview
              </button>
              <button
                type="button"
                disabled={items.length === 0 || busy}
                onClick={handlePrint}
                className="h-11 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
              >
                <Printer className="w-4 h-4" />
                Print
              </button>
            </div>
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

          {previewUrl && (
            <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
              <div className="w-full max-w-4xl h-[85vh] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden shadow-2xl">
                <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
                  <h3 className="font-semibold text-sm">PDF Preview</h3>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleConvert}
                      className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      Download PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        URL.revokeObjectURL(previewUrl);
                        setPreviewUrl(null);
                      }}
                      className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      aria-label="Close preview"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <iframe
                  src={previewUrl}
                  title="Excel to PDF Preview"
                  className="w-full flex-1 bg-slate-100"
                />
              </div>
            </div>
          )}
        </div>
      }
    />
  );
}
