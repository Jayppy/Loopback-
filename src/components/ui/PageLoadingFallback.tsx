import React from 'react';
import {Loader2} from 'lucide-react';

interface PageLoadingFallbackProps {
  label?: string;
  fullScreen?: boolean;
}

export const PageLoadingFallback: React.FC<PageLoadingFallbackProps> = ({
  label = 'Loading section...',
  fullScreen = false,
}) => {
  if (fullScreen) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="min-h-dvh bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 flex flex-col items-center justify-center px-4"
      >
        <div className="flex items-center gap-3">
          <img src="/icon.svg" alt="Loopback" className="h-9 w-9 rounded-xl shrink-0" />
          <span className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Loopback
          </span>
        </div>
        <div className="mt-4 flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin text-blue-700 dark:text-blue-400" />
          <span>{label}</span>
        </div>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white py-16 text-center shadow-xs dark:border-slate-800 dark:bg-slate-900"
    >
      <Loader2 className="h-6 w-6 animate-spin text-blue-700 dark:text-blue-400" />
      <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-300">{label}</p>
    </div>
  );
};
