import React, {useState} from 'react';
import {Calendar, CheckCircle2, Clock, RotateCcw, Trash2, User, X} from 'lucide-react';
import {formatRelativeDue} from '../../hooks/useCommitments';
import {Commitment} from '../../types/commitment';
import {Button} from '../ui/Button';

interface CommitmentDetailSheetProps {
  commitment: Commitment | null;
  onClose: () => void;
  onToggleComplete: (id: string) => void;
  onFollowUp: (id: string) => void;
  onDelete: (id: string) => void;
}

export const CommitmentDetailSheet: React.FC<CommitmentDetailSheetProps> = ({
  commitment,
  onClose,
  onToggleComplete,
  onFollowUp,
  onDelete,
}) => {
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (!commitment) return null;

  const isCompleted = commitment.status === 'completed';
  const {label: dueLabel, urgency} = formatRelativeDue(commitment.dueDate);

  const formattedDate = new Date(commitment.dueDate + 'T12:00:00').toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  const handleDeleteConfirm = () => {
    onDelete(commitment.id);
    setConfirmDelete(false);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="commitment-detail-title"
      onClick={() => {
        setConfirmDelete(false);
        onClose();
      }}
    >
      <div
        className="w-full max-w-lg rounded-t-3xl border border-slate-200 bg-white p-6 pb-8 sm:rounded-2xl sm:pb-6 dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />

        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
              {commitment.direction === 'promised'
                ? 'Promised by you'
                : 'Waiting on someone else'}
              {' · '}
              {commitment.category}
            </p>
            <h2
              id="commitment-detail-title"
              className="mt-1 text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50"
            >
              {commitment.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              setConfirmDelete(false);
              onClose();
            }}
            aria-label="Close commitment details"
            className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <dl className="mt-5 grid grid-cols-1 gap-3 border-y border-slate-100 py-4 text-sm sm:grid-cols-2 dark:border-slate-800">
          <div className="flex items-start gap-2.5">
            <User className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">
                {commitment.direction === 'promised' ? 'Promised to' : 'Waiting on'}
              </dt>
              <dd className="font-medium text-slate-900 dark:text-slate-100">
                {commitment.personName}
                {commitment.personContext && (
                  <span className="font-normal text-slate-500 dark:text-slate-400">
                    {' · '}
                    {commitment.personContext}
                  </span>
                )}
              </dd>
            </div>
          </div>

          <div className="flex items-start gap-2.5">
            <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">Due date</dt>
              <dd className="font-medium tabular-nums text-slate-900 dark:text-slate-100">
                {formattedDate}
                {!isCompleted && (
                  <span
                    className={`ml-1.5 text-xs ${
                      urgency === 'overdue'
                        ? 'text-red-600 dark:text-red-400'
                        : urgency === 'today'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    ({dueLabel})
                  </span>
                )}
              </dd>
            </div>
          </div>
        </dl>

        {commitment.notes && (
          <div className="mt-4">
            <h3 className="text-xs font-medium text-slate-500 dark:text-slate-400">Context & Notes</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              {commitment.notes}
            </p>
          </div>
        )}

        <div className="mt-4 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>
            Status:{' '}
            <strong className="font-medium text-slate-800 dark:text-slate-200">
              {isCompleted ? 'Completed' : 'Open'}
            </strong>
            {' · '}
            Priority: {commitment.priority}
          </span>
          <span className="font-mono tabular-nums">
            {commitment.followUpCount} follow-up{commitment.followUpCount === 1 ? '' : 's'}
          </span>
        </div>

        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              onClick={() => {
                onToggleComplete(commitment.id);
                onClose();
              }}
            >
              {isCompleted ? (
                <>
                  <RotateCcw className="h-4 w-4" />
                  <span>Reopen</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Mark Completed</span>
                </>
              )}
            </Button>

            {!isCompleted && (
              <Button
                variant="secondary"
                onClick={() => {
                  onFollowUp(commitment.id);
                }}
              >
                <Clock className="h-4 w-4" />
                <span>Log Follow-Up</span>
              </Button>
            )}
          </div>

          {!confirmDelete ? (
            <Button variant="ghost" onClick={() => setConfirmDelete(true)}>
              <Trash2 className="h-4 w-4 text-red-600 dark:text-red-400" />
              <span className="text-red-600 dark:text-red-400">Delete</span>
            </Button>
          ) : (
            <div className="flex items-center gap-2">
              <Button variant="danger" size="sm" onClick={handleDeleteConfirm}>
                Confirm Delete
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(false)}>
                Cancel
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
