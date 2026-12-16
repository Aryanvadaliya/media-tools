import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Combine,
  Download,
  FileDown,
  FileImage,
  FileSpreadsheet,
  FileText,
  Layers,
  LayoutGrid,
  Minimize2,
  RefreshCw,
  Scissors,
  Search,
  ShieldCheck,
  Unlock,
  X,
} from 'lucide-react';
import { TOOLS, ToolCategory } from '../data/tools';
import { Seo } from '../components/Seo';

const ICON_MAP: Record<string, typeof FileText> = {
  'combine-pdf': Combine,
  'merge-pdf': Layers,
  'split-pdf': Scissors,
  'organize-pdf': LayoutGrid,
  'jpg-to-pdf': FileImage,
  'pdf-to-jpg': FileImage,
  'pdf-to-png': FileImage,
  'unlock-pdf': Unlock,
  'compress-pdf': FileDown,
  'compress-image': Minimize2,
  'image-converter': RefreshCw,
  'excel-to-pdf': FileSpreadsheet,
  'word-to-pdf': FileText,
  'pdf-to-excel': FileSpreadsheet,
  'pdf-to-word': FileText,
  'media-downloader': Download,
};

const FILTERS: { id: 'all' | ToolCategory; label: string }[] = [
  { id: 'all', label: 'All Tools' },
  { id: 'pdf-image', label: 'PDF & Image' },
  { id: 'office', label: 'Office ↔ PDF' },
  { id: 'media', label: 'Online Media' },
];

export function HomePage() {
  const [filter, setFilter] = useState<'all' | ToolCategory>('all');
  const [query, setQuery] = useState('');

  const normalizedQuery = query.trim().toLowerCase();
  const visibleTools = TOOLS.filter((t) => {
    const matchesCategory = filter === 'all' || t.category === filter;
    const matchesQuery =
      !normalizedQuery ||
      t.title.toLowerCase().includes(normalizedQuery) ||
      t.description.toLowerCase().includes(normalizedQuery);
    return matchesCategory && matchesQuery;
  });

  return (
    <div className="space-y-10 sm:space-y-12">
      <Seo
        title="Privacy PDF Studio — Offline PDF, Image & Office Tools (No Uploads)"
        description="Free offline-first PDF, Image, and Office tools that run 100% in your browser with zero file uploads."
      />
      <section className="text-center max-w-3xl mx-auto space-y-4 pt-2 sm:pt-4">
        <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-tight">
          PDF, Image &amp; Office Tools That Keep Your Files{' '}
          <span className="text-blue-600 dark:text-blue-400">100% Private</span>
        </h1>
        <p className="text-base sm:text-lg text-slate-600 dark:text-slate-400 leading-relaxed">
          All PDF, image, and document tools run directly inside your browser. Your
          files never leave your computer or phone and are never sent to a server.
        </p>

        <div className="max-w-md mx-auto pt-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search tools (e.g. rotate, compress, word, mp3)..."
              aria-label="Search tools"
              className="w-full h-11 pl-10 pr-9 rounded-full border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`px-4 py-2 rounded-full text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                filter === f.id
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-blue-300'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </section>

      {visibleTools.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-8 text-center space-y-2">
          <p className="font-semibold">No tools matched &ldquo;{query}&rdquo;</p>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Try searching for PDF, JPG, Word, Excel, compress, rotate, or MP3.
          </p>
        </div>
      ) : (
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
          {visibleTools.map((tool) => {
            const Icon = ICON_MAP[tool.id] || FileText;
            return (
              <Link
                key={tool.id}
                to={tool.path}
                className="group rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 sm:p-6 flex flex-col justify-between hover:border-blue-300 dark:hover:border-blue-700 hover:shadow-md hover:shadow-blue-600/5 transition-all"
              >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-4">
                    <div className="w-11 h-11 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                      <Icon className="w-5 h-5" />
                    </div>
                    {tool.badge && (
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                          tool.offline
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300'
                        }`}
                      >
                        {tool.badge}
                      </span>
                    )}
                  </div>

                  <h2 className="text-lg font-semibold tracking-tight group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                    {tool.title}
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                    {tool.description}
                  </p>
                </div>

                <div className="mt-5 inline-flex items-center gap-1.5 text-sm font-medium text-blue-600 dark:text-blue-400">
                  <span>Launch Tool</span>
                  <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                </div>
              </Link>
            );
          })}
        </section>
      )}

      <section className="rounded-2xl border border-emerald-200/80 dark:border-emerald-900/60 bg-white dark:bg-slate-900/70 p-5 sm:p-7 flex flex-col sm:flex-row items-start sm:items-center gap-4">
        <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
          <ShieldCheck className="w-6 h-6" />
        </div>
        <div className="space-y-1">
          <h3 className="text-base sm:text-lg font-semibold">
            Test Our Privacy Promise
          </h3>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Turn off your Wi-Fi or mobile data right now and run any PDF, image, or
            Office tool above. Every conversion happens locally on your device — only
            the Video &amp; MP3 Downloader uses an external server.
          </p>
        </div>
      </section>
    </div>
  );
}
