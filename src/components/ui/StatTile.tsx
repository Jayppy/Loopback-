import React from 'react';
import {LucideIcon} from 'lucide-react';

interface StatTileProps {
  label: string;
  value: number | string;
  detail: string;
  icon: LucideIcon;
  tone?: 'neutral' | 'accent' | 'warning' | 'success';
  onClick?: () => void;
}

const TONE_ICON_STYLES: Record<NonNullable<StatTileProps['tone']>, string> = {
  neutral: 'text-slate-600 bg-slate-100 dark:text-slate-300 dark:bg-slate-800',
  accent: 'text-blue-700 bg-blue-50 dark:text-blue-300 dark:bg-blue-950/60',
  warning: 'text-amber-700 bg-amber-50 dark:text-amber-300 dark:bg-amber-950/60',
  success: 'text-emerald-700 bg-emerald-50 dark:text-emerald-300 dark:bg-emerald-950/60',
};

export const StatTile: React.FC<StatTileProps> = ({
  label,
  value,
  detail,
  icon: Icon,
  tone = 'neutral',
  onClick,
}) => {
  const interactiveClasses = onClick
    ? 'text-left w-full cursor-pointer hover:border-slate-300 dark:hover:border-slate-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600'
    : '';

  const content = (
    <>
      <div className="flex items-start justify-between gap-3">
        <span className="text-sm font-medium text-slate-600 dark:text-slate-400">{label}</span>
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${TONE_ICON_STYLES[tone]}`}
          aria-hidden="true"
        >
          <Icon className="h-4 w-4" />
        </span>
      </div>
      <div className="mt-3 text-3xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-slate-50">
        {value}
      </div>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{detail}</p>
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 ${interactiveClasses}`}
      >
        {content}
      </button>
    );
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      {content}
    </div>
  );
};
