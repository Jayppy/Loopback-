import React, {useCallback, useEffect, useState} from 'react';
import {Calendar, Check, CheckCircle2, Clock, Pencil, RotateCcw, Trash2, User, X} from 'lucide-react';
import {CreateCommitmentInput, formatRelativeDue} from '../../hooks/useCommitments';
import {
  isValidCalendarDate,
  parseLocalCalendarDate,
  validateRequiredDueDate,
} from '../../utils/dateValidation';
import {
  Commitment,
  CommitmentCategory,
  CommitmentDirection,
  CommitmentPriority,
} from '../../types/commitment';
import {Button} from '../ui/Button';

interface CommitmentDetailSheetProps {
  commitment: Commitment | null;
  currentLocalDate?: string;
  onClose: () => void;
  onToggleComplete: (id: string) => void;
  onFollowUp: (id: string) => void;
  onUpdate: (id: string, updates: Partial<CreateCommitmentInput>) => void;
  onDelete: (id: string) => void;
}

const CATEGORIES: CommitmentCategory[] = [
  'Work',
  'Personal',
  'Family',
  'Home',
  'Finance',
  'Community',
];

const PRIORITIES: {id: CommitmentPriority; label: string}[] = [
  {id: 'low', label: 'Low'},
  {id: 'normal', label: 'Normal'},
  {id: 'high', label: 'High'},
];

export const CommitmentDetailSheet: React.FC<CommitmentDetailSheetProps> = ({
  commitment,
  currentLocalDate,
  onClose,
  onToggleComplete,
  onFollowUp,
  onUpdate,
  onDelete,
}) => {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [followUpLogged, setFollowUpLogged] = useState(false);

  const [direction, setDirection] = useState<CommitmentDirection>('promised');
  const [title, setTitle] = useState('');
  const [personName, setPersonName] = useState('');
  const [personContext, setPersonContext] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [category, setCategory] = useState<CommitmentCategory>('Work');
  const [priority, setPriority] = useState<CommitmentPriority>('normal');
  const [notes, setNotes] = useState('');
  const [editError, setEditError] = useState('');

  const handleClose = useCallback(() => {
    setConfirmDelete(false);
    setIsEditing(false);
    setEditError('');
    onClose();
  }, [onClose]);

  useEffect(() => {
    setConfirmDelete(false);
    setIsEditing(false);
    setFollowUpLogged(false);
    setEditError('');
    if (commitment) {
      setDirection(commitment.direction);
      setTitle(commitment.title);
      setPersonName(commitment.personName);
      setPersonContext(commitment.personContext ?? '');
      setDueDate(commitment.dueDate);
      setCategory(commitment.category);
      setPriority(commitment.priority);
      setNotes(commitment.notes ?? '');
    }
  }, [commitment]);

  useEffect(() => {
    if (!commitment) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        handleClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [commitment, handleClose]);

  if (!commitment) return null;

  const isCompleted = commitment.status === 'completed';
  const referenceDate = parseLocalCalendarDate(currentLocalDate) ?? undefined;
  const {label: dueLabel, urgency} = formatRelativeDue(commitment.dueDate, referenceDate);

  const formattedDate = isValidCalendarDate(commitment.dueDate)
    ? (() => {
        const parsed = parseLocalCalendarDate(commitment.dueDate);
        return parsed
          ? parsed.toLocaleDateString('en-US', {
              weekday: 'short',
              month: 'short',
              day: 'numeric',
              year: 'numeric',
            })
          : 'No due date';
      })()
    : 'No due date';

  const handleDeleteConfirm = () => {
    onDelete(commitment.id);
    setConfirmDelete(false);
    onClose();
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !personName.trim()) {
      setEditError('Please enter both the commitment title and the person involved.');
      return;
    }

    const dueCheck = validateRequiredDueDate(dueDate);
    if (!dueCheck.valid) {
      setEditError(dueCheck.error);
      return;
    }

    onUpdate(commitment.id, {
      direction,
      title,
      personName,
      personContext,
      dueDate: dueCheck.date,
      category,
      priority,
      notes,
    });
    setIsEditing(false);
    setEditError('');
  };

  const handleLogFollowUp = () => {
    if (followUpLogged) return;
    onFollowUp(commitment.id);
    setFollowUpLogged(true);
    setTimeout(() => setFollowUpLogged(false), 1500);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="commitment-detail-title"
      onClick={handleClose}
    >
      <div
        className="max-h-[90dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-3xl border border-slate-200 bg-white p-5 pb-safe-modal sm:rounded-2xl sm:p-6 sm:pb-6 dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />

        {isEditing ? (
          <form onSubmit={handleSaveEdit} className="space-y-4">
            <div className="flex items-center justify-between gap-4">
              <h2
                id="commitment-detail-title"
                className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50"
              >
                Edit Commitment
              </h2>
              <button
                type="button"
                onClick={handleClose}
                aria-label="Close editor"
                className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setDirection('promised')}
                className={`min-h-[44px] rounded-lg px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 cursor-pointer ${
                  direction === 'promised'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-50'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                I Promised
              </button>
              <button
                type="button"
                onClick={() => setDirection('waiting_on')}
                className={`min-h-[44px] rounded-lg px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 cursor-pointer ${
                  direction === 'waiting_on'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-50'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Waiting On
              </button>
            </div>

            <div>
              <label
                htmlFor="edit-title"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                Commitment
              </label>
              <input
                id="edit-title"
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (editError) setEditError('');
                }}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="edit-person"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  {direction === 'promised' ? 'Promised to' : 'Waiting on'}
                </label>
                <input
                  id="edit-person"
                  type="text"
                  value={personName}
                  onChange={(e) => {
                    setPersonName(e.target.value);
                    if (editError) setEditError('');
                  }}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
              <div>
                <label
                  htmlFor="edit-context"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Role or context
                </label>
                <input
                  id="edit-context"
                  type="text"
                  value={personContext}
                  onChange={(e) => setPersonContext(e.target.value)}
                  placeholder="Optional"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="edit-date"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Due date
                </label>
                <input
                  id="edit-date"
                  type="date"
                  value={dueDate}
                  onChange={(e) => {
                    setDueDate(e.target.value);
                    if (editError) setEditError('');
                  }}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
              <div>
                <label
                  htmlFor="edit-category"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Category
                </label>
                <select
                  id="edit-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as CommitmentCategory)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="edit-priority"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Priority
                </label>
                <select
                  id="edit-priority"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as CommitmentPriority)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {PRIORITIES.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="edit-notes"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                Notes
              </label>
              <textarea
                id="edit-notes"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            {editError && (
              <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                {editError}
              </p>
            )}

            <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
              <Button variant="secondary" onClick={() => setIsEditing(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary">
                <Check className="h-4 w-4" />
                <span>Save Changes</span>
              </Button>
            </div>
          </form>
        ) : (
          <>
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
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsEditing(true)}
                  aria-label="Edit commitment"
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 cursor-pointer"
                >
                  <Pencil className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={handleClose}
                  aria-label="Close commitment details"
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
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
                <h3 className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Context &amp; Notes
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                  {commitment.notes}
                </p>
              </div>
            )}

            {(commitment.followUpNote || commitment.nextFollowUpDate) && (
              <div className="mt-4 rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
                {commitment.nextFollowUpDate && isValidCalendarDate(commitment.nextFollowUpDate) && (
                  <p className="font-medium text-slate-800 tabular-nums dark:text-slate-200">
                    Next follow-up scheduled:{' '}
                    {(() => {
                      const [y, m, d] = commitment.nextFollowUpDate.split('-').map(Number);
                      return new Date(y, m - 1, d, 12, 0, 0).toLocaleDateString('en-US', {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      });
                    })()}
                  </p>
                )}
                {commitment.followUpNote && (
                  <p className={commitment.nextFollowUpDate ? 'mt-1' : ''}>
                    Latest follow-up note: {commitment.followUpNote}
                  </p>
                )}
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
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
                {commitment.lastFollowedUpAt &&
                  ` · Last ${new Date(commitment.lastFollowedUpAt).toLocaleDateString('en-US', {
                    month: 'short',
                    day: 'numeric',
                  })}`}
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
                  <Button variant="secondary" onClick={handleLogFollowUp}>
                    <Clock className="h-4 w-4" />
                    <span>{followUpLogged ? 'Follow-Up Logged' : 'Log Follow-Up'}</span>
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
          </>
        )}
      </div>
    </div>
  );
};
