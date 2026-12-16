import { ArrowDown, ArrowUp, FileText, Image as ImageIcon, RotateCw, Trash2 } from 'lucide-react';
import { formatBytes } from '../lib/download';

export interface QueuedFile {
  id: string;
  file: File;
  meta?: string;
  rotation?: number;
}

interface FileListProps {
  items: QueuedFile[];
  reorderable?: boolean;
  onMove?: (index: number, direction: -1 | 1) => void;
  onRotate?: (id: string) => void;
  onRemove: (id: string) => void;
  onClear?: () => void;
}

export function FileList({
  items,
  reorderable = true,
  onMove,
  onRotate,
  onRemove,
  onClear,
}: FileListProps) {
  if (items.length === 0) return null;

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
        <span className="text-sm font-semibold">
          Selected Files ({items.length})
        </span>
        {onClear && items.length > 1 && (
          <button
            type="button"
            onClick={onClear}
            className="text-xs font-medium text-red-600 dark:text-red-400 hover:underline cursor-pointer py-1 px-2"
          >
            Clear all
          </button>
        )}
      </div>

      <ul className="divide-y divide-slate-100 dark:divide-slate-800 max-h-96 overflow-y-auto">
        {items.map((item, idx) => {
          const isImage = item.file.type.startsWith('image/');
          return (
            <li
              key={item.id}
              className="px-3 sm:px-4 py-3 flex items-center justify-between gap-2 sm:gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                  {isImage ? (
                    <ImageIcon className="w-4 h-4" />
                  ) : (
                    <FileText className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">{item.file.name}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {formatBytes(item.file.size)}
                    {item.meta ? ` • ${item.meta}` : ''}
                    {item.rotation ? ` • ${item.rotation}°` : ''}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {onRotate && (
                  <button
                    type="button"
                    onClick={() => onRotate(item.id)}
                    aria-label="Rotate 90 degrees"
                    title="Rotate 90°"
                    className="w-9 h-9 rounded-lg flex items-center justify-center text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 cursor-pointer"
                  >
                    <RotateCw className="w-4 h-4" />
                  </button>
                )}

                {reorderable && onMove && items.length > 1 && (
                  <>
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => onMove(idx, -1)}
                      aria-label="Move up"
                      className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ArrowUp className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === items.length - 1}
                      onClick={() => onMove(idx, 1)}
                      aria-label="Move down"
                      className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ArrowDown className="w-4 h-4" />
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => onRemove(item.id)}
                  aria-label="Remove file"
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
