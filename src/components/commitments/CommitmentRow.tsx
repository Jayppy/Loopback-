import React, {useState} from 'react';
import {AlertCircle, Check, ChevronRight, Clock} from 'lucide-react';
import {formatRelativeDue} from '../../hooks/useCommitments';
import {Commitment} from '../../types/commitment';
import {parseLocalCalendarDate} from '../../utils/dateValidation';

interface CommitmentRowProps {
  commitment: Commitment;
  onToggleComplete: (id: string) => void;
  onSelect: (commitment: Commitment) => void;
  onQuickFollowUp?: (id: string) => void;
  highlightOverdue?: boolean;
  currentLocalDate?: string;
}

export const CommitmentRow: React.FC<CommitmentRowProps> = ({
  commitment,
  onToggleComplete,
  onSelect,
  onQuickFollowUp,
  highlightOverdue = false,
  currentLocalDate,
}) => {
  const [justLogged, setJustLogged] = useState(false);
  const isCompleted = commitment.status === 'completed';
  const referenceDate = parseLocalCalendarDate(currentLocalDate) ?? undefined;
  const {label: dueLabel, urgency} = formatRelativeDue(commitment.dueDate, referenceDate);
  const isOverdue = !isCompleted && urgency === 'overdue';

  const urgencyTextClass = isCompleted
    ? 'text-emerald-700 dark:text-emerald-400'
    : isOverdue
      ? 'text-red-600 dark:text-red-400 font-medium'
      : urgency === 'today'
        ? 'text-amber-700 dark:text-amber-400 font-medium'
        : 'text-slate-500 dark:text-slate-400';

  const directionLabel =
    commitment.direction === 'promised'
      ? `To ${commitment.personName}`
      : `From ${commitment.personName}`;

  const rowSurfaceClass =
    highlightOverdue && isOverdue
      ? 'bg-red-50/50 hover:bg-red-50/80 dark:bg-red-950/20 dark:hover:bg-red-950/30'
      : 'hover:bg-slate-50 dark:hover:bg-slate-800/50';

  const handleFollowUpClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!onQuickFollowUp || justLogged) return;
    onQuickFollowUp(commitment.id);
    setJustLogged(true);
    setTimeout(() => setJustLogged(false), 1500);
  };

  return (
    <div
      className={`group flex items-center gap-2 px-4 py-3 sm:px-5 transition-colors ${rowSurfaceClass}`}
    >
      <button
        type="button"
        onClick={() => onToggleComplete(commitment.id)}
        aria-label={
          isCompleted
            ? `Reopen commitment: ${commitment.title}`
            : `Mark completed: ${commitment.title}`
        }
        className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 cursor-pointer"
      >
        <span
          className={`flex h-6 w-6 items-center justify-center rounded-full border transition-colors ${
            isCompleted
              ? 'border-emerald-600 bg-emerald-600 text-white dark:border-emerald-500 dark:bg-emerald-500'
              : isOverdue && highlightOverdue
                ? 'border-red-400 bg-white text-transparent group-hover:border-red-600 dark:border-red-500 dark:bg-slate-900'
                : 'border-slate-300 bg-white text-transparent group-hover:border-blue-600 dark:border-slate-600 dark:bg-slate-900 dark:group-hover:border-blue-400'
          }`}
        >
          <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
        </span>
      </button>

      <button
        type="button"
        onClick={() => onSelect(commitment)}
        className="flex min-h-[44px] flex-1 items-center justify-between gap-3 text-left min-w-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-xl py-1"
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 min-w-0">
            {isOverdue && highlightOverdue && (
              <AlertCircle
                className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400"
                aria-hidden="true"
              />
            )}
            <p
              className={`text-sm font-medium leading-snug sm:text-base truncate ${
                isCompleted
                  ? 'text-slate-400 line-through dark:text-slate-500'
                  : 'text-slate-900 dark:text-slate-100'
              }`}
            >
              {commitment.title}
            </p>
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              {directionLabel}
            </span>
            <span aria-hidden="true">·</span>
            <span className={`tabular-nums ${urgencyTextClass}`}>
              {isCompleted ? 'Completed' : dueLabel}
            </span>
            <span aria-hidden="true">·</span>
            <span>{commitment.category}</span>
            {commitment.followUpCount > 0 && !isCompleted && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {commitment.followUpCount} follow-up{commitment.followUpCount > 1 ? 's' : ''}
                </span>
              </>
            )}
          </div>
        </div>

        <ChevronRight
          className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 dark:text-slate-500"
          aria-hidden="true"
        />
      </button>

      {onQuickFollowUp && !isCompleted && (
        <button
          type="button"
          onClick={handleFollowUpClick}
          className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 active:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 whitespace-nowrap cursor-pointer dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <Clock className="h-3.5 w-3.5 text-blue-700 dark:text-blue-400" />
          <span className="hidden sm:inline">{justLogged ? 'Logged' : 'Follow up'}</span>
          <span className="sm:hidden">{justLogged ? 'Logged' : 'Nudge'}</span>
        </button>
      )}
    </div>
  );
};
