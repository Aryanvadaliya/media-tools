import { useRef, useState } from 'react';
import { UploadCloud, ShieldCheck } from 'lucide-react';

interface DropzoneProps {
  accept: string;
  multiple?: boolean;
  formatsLabel: string;
  onFiles: (files: File[]) => void;
}

export function Dropzone({
  accept,
  multiple = true,
  formatsLabel,
  onFiles,
}: DropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const handleFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const arr = Array.from(fileList);
    onFiles(multiple ? arr : [arr[0]]);
    if (inputRef.current) inputRef.current.value = '';
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => inputRef.current?.click()}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          inputRef.current?.click();
        }
      }}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        handleFiles(e.dataTransfer.files);
      }}
      className={`rounded-2xl border-2 border-dashed p-6 sm:p-10 text-center transition-all cursor-pointer select-none ${
        dragging
          ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/30'
          : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900/60 hover:border-blue-400 dark:hover:border-blue-500'
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        className="hidden"
        onChange={(e) => handleFiles(e.target.files)}
      />

      <div className="mx-auto w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center mb-4">
        <UploadCloud className="w-6 h-6" />
      </div>

      <p className="text-base sm:text-lg font-semibold">
        Drag &amp; Drop Files Here
      </p>
      <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
        or tap to select from your device
      </p>

      <p className="text-xs text-slate-400 dark:text-slate-500 mt-3">
        Formats: {formatsLabel}
      </p>

      <div className="mt-4 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300">
        <ShieldCheck className="w-3.5 h-3.5" />
        Processed locally — zero uploads
      </div>
    </div>
  );
}
