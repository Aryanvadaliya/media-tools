import { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Globe, ShieldCheck } from 'lucide-react';
import { Seo } from './Seo';

interface ToolLayoutProps {
  title: string;
  description: string;
  offline?: boolean;
  left: ReactNode;
  right: ReactNode;
}

export function ToolLayout({
  title,
  description,
  offline = true,
  left,
  right,
}: ToolLayoutProps) {
  return (
    <div className="space-y-6">
      <Seo
        title={`${title} — Privacy PDF Studio`}
        description={`${description} ${
          offline ? 'Processed 100% locally in your browser with zero uploads.' : ''
        }`.trim()}
      />
      <div className="flex flex-col gap-3">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 w-fit py-1"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Tools
        </Link>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">{title}</h1>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 mt-1">
              {description}
            </p>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium w-fit shrink-0 ${
              offline
                ? 'bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800/60'
                : 'bg-purple-50 text-purple-700 border border-purple-200 dark:bg-purple-950/50 dark:text-purple-300 dark:border-purple-800/60'
            }`}
          >
            {offline ? (
              <>
                <ShieldCheck className="w-3.5 h-3.5" />
                100% Private — Files never leave your device
              </>
            ) : (
              <>
                <Globe className="w-3.5 h-3.5" />
                Requires Internet &amp; Server
              </>
            )}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-4">{left}</div>
        <div className="lg:col-span-5 space-y-4">{right}</div>
      </div>
    </div>
  );
}
