import React, {useState} from 'react';
import {
  AlertCircle,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  MessageSquare,
  XCircle,
} from 'lucide-react';
import {formatRelativeDue, RecordFollowUpOptions} from '../../hooks/useCommitments';
import {Commitment} from '../../types/commitment';
import {
  addLocalDaysIsoDate,
  isValidCalendarDate,
  parseLocalCalendarDate,
  validateOptionalCalendarDate,
} from '../../utils/dateValidation';
import {Button} from '../ui/Button';

interface FollowUpRowProps {
  commitment: Commitment;
  currentLocalDate?: string;
  onSelect: (commitment: Commitment) => void;
  onRecordFollowUp: (id: string, options?: RecordFollowUpOptions) => void;
  onScheduleFollowUp: (id: string, nextFollowUpDate?: string) => void;
  onResolveFollowUp: (id: string, resolved?: boolean) => void;
  onToggleComplete: (id: string) => void;
}

type TemplateTone = 'friendly' | 'professional' | 'gentle';

function addDaysIso(days: number, referenceDate?: Date): string {
  return addLocalDaysIsoDate(days, referenceDate);
}

function buildTemplateText(tone: TemplateTone, commitment: Commitment): string {
  const firstName = commitment.personName.split(' ')[0] || commitment.personName;
  const itemTitle = commitment.title;

  if (commitment.direction === 'waiting_on') {
    if (tone === 'friendly') {
      return `Hi ${firstName}! Hope your week is going well. Just checking in on "${itemTitle}" whenever you have a moment—let me know if you need anything from my side.`;
    }
    if (tone === 'professional') {
      return `Hello ${firstName}, following up regarding "${itemTitle}". Could you please share a quick update on where things stand or when we might expect it? Thank you.`;
    }
    return `Hi ${firstName}, just sending a gentle nudge on "${itemTitle}" in case it slipped down the inbox. No rush if plans shifted—just let me know what works best.`;
  }

  // Promised commitments (status update / coordination message)
  if (tone === 'friendly') {
    return `Hi ${firstName}! Wanted to give you a quick update on "${itemTitle}". I'm wrapping this up and will have it over to you shortly.`;
  }
  if (tone === 'professional') {
    return `Hello ${firstName}, I'm checking in regarding "${itemTitle}". Here is a brief update on my progress and expected timing—please let me know if any details have changed.`;
  }
  return `Hi ${firstName}, just touching base on "${itemTitle}" so you know it's on my radar. Let me know if you need it earlier or have any questions.`;
}

function formatShortDate(dateOrIso: string): string {
  if (isValidCalendarDate(dateOrIso)) {
    const parsed = parseLocalCalendarDate(dateOrIso);
    if (!parsed) return dateOrIso;
    return parsed.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
    });
  }
  const parsed = new Date(dateOrIso);
  if (Number.isNaN(parsed.getTime())) return dateOrIso;
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

export const FollowUpRow: React.FC<FollowUpRowProps> = ({
  commitment,
  currentLocalDate,
  onSelect,
  onRecordFollowUp,
  onScheduleFollowUp,
  onResolveFollowUp,
  onToggleComplete,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [justLogged, setJustLogged] = useState(false);
  const [justCopied, setJustCopied] = useState(false);

  const [noteInput, setNoteInput] = useState('');
  const [nextDateInput, setNextDateInput] = useState(commitment.nextFollowUpDate ?? '');
  const [dateError, setDateError] = useState('');
  const [templateTone, setTemplateTone] = useState<TemplateTone>('friendly');
  const [messageDraft, setMessageDraft] = useState(() =>
    buildTemplateText('friendly', commitment),
  );

  const referenceDate = parseLocalCalendarDate(currentLocalDate) ?? undefined;
  const {label: dueLabel, urgency} = formatRelativeDue(commitment.dueDate, referenceDate);
  const isOverdue = urgency === 'overdue';
  const isToday = urgency === 'today';

  const handleOpenComposer = () => {
    setExpanded((prev) => {
      const next = !prev;
      if (next) {
        setNextDateInput(commitment.nextFollowUpDate ?? '');
        setDateError('');
        setMessageDraft(buildTemplateText(templateTone, commitment));
      }
      return next;
    });
  };

  const handleQuickFollowUp = () => {
    if (justLogged) return;
    onRecordFollowUp(commitment.id);
    setJustLogged(true);
    setTimeout(() => setJustLogged(false), 1500);
  };

  const handleSaveFollowUp = (e: React.FormEvent) => {
    e.preventDefault();
    if (justLogged) return;
    const dateCheck = validateOptionalCalendarDate(nextDateInput);
    if (!dateCheck.valid) {
      setDateError(dateCheck.error);
      return;
    }
    setDateError('');
    onRecordFollowUp(commitment.id, {
      note: noteInput,
      nextFollowUpDate: dateCheck.date,
    });
    setNoteInput('');
    setExpanded(false);
    setJustLogged(true);
    setTimeout(() => setJustLogged(false), 1500);
  };

  const handleScheduleOnly = () => {
    const dateCheck = validateOptionalCalendarDate(nextDateInput);
    if (!dateCheck.valid) {
      setDateError(dateCheck.error);
      return;
    }
    setDateError('');
    onScheduleFollowUp(commitment.id, dateCheck.date);
    setExpanded(false);
  };

  const handleToneSelect = (tone: TemplateTone) => {
    setTemplateTone(tone);
    setMessageDraft(buildTemplateText(tone, commitment));
  };

  const handleCopyMessage = async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(messageDraft);
      } else {
        const temp = document.createElement('textarea');
        temp.value = messageDraft;
        temp.setAttribute('readonly', '');
        temp.style.position = 'absolute';
        temp.style.left = '-9999px';
        document.body.appendChild(temp);
        temp.select();
        document.execCommand('copy');
        document.body.removeChild(temp);
      }
      setJustCopied(true);
      setTimeout(() => setJustCopied(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const directionLabel =
    commitment.direction === 'waiting_on'
      ? `Waiting on ${commitment.personName}`
      : `Promised to ${commitment.personName}`;

  const lastFollowUpLabel = commitment.lastFollowedUpAt
    ? `Last follow-up: ${formatShortDate(commitment.lastFollowedUpAt)}`
    : 'Not followed up yet';

  return (
    <div
      className={`transition-colors ${
        isOverdue
          ? 'bg-red-50/40 dark:bg-red-950/15'
          : 'bg-white dark:bg-slate-900'
      }`}
    >
      <div className="flex flex-col gap-3 px-4 py-4 sm:px-5 lg:flex-row lg:items-center lg:justify-between">
        {/* Main clickable commitment summary */}
        <button
          type="button"
          onClick={() => onSelect(commitment)}
          className="flex-1 text-left min-w-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-xl py-0.5"
        >
          <div className="flex items-center gap-2 min-w-0">
            {isOverdue && (
              <AlertCircle
                className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400"
                aria-hidden="true"
              />
            )}
            <p className="text-sm font-semibold text-slate-900 sm:text-base truncate dark:text-slate-100">
              {commitment.title}
            </p>
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              {directionLabel}
            </span>
            <span aria-hidden="true">·</span>
            <span
              className={`tabular-nums ${
                isOverdue
                  ? 'font-medium text-red-600 dark:text-red-400'
                  : isToday
                    ? 'font-medium text-amber-700 dark:text-amber-400'
                    : ''
              }`}
            >
              {dueLabel}
            </span>
            <span aria-hidden="true">·</span>
            <span>{commitment.category}</span>
          </div>

          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
            <span>{lastFollowUpLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">
              {commitment.followUpCount} follow-up{commitment.followUpCount === 1 ? '' : 's'}
            </span>
            {commitment.nextFollowUpDate && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-medium text-blue-700 dark:text-blue-400">
                  Next: {formatShortDate(commitment.nextFollowUpDate)}
                </span>
              </>
            )}
          </div>

          {commitment.followUpNote && (
            <p className="mt-1.5 text-xs text-slate-600 line-clamp-2 dark:text-slate-300">
              Note: {commitment.followUpNote}
            </p>
          )}
        </button>

        {/* Action Controls (44px+ comfortable mobile touch targets) */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            variant="primary"
            size="sm"
            onClick={handleQuickFollowUp}
            disabled={justLogged}
          >
            <Clock className="h-3.5 w-3.5" />
            <span>{justLogged ? 'Logged' : 'Follow Up'}</span>
          </Button>

          <Button
            variant="secondary"
            size="sm"
            onClick={handleOpenComposer}
            aria-expanded={expanded}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            <span>Note &amp; Message</span>
            {expanded ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </Button>

          {commitment.followUpResolved ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onResolveFollowUp(commitment.id, false)}
            >
              <span>Restore</span>
            </Button>
          ) : (
            <button
              type="button"
              onClick={() => onResolveFollowUp(commitment.id, true)}
              title="Mark follow-up resolved (no longer needed)"
              aria-label={`Mark follow-up resolved for ${commitment.title}`}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 whitespace-nowrap cursor-pointer dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              <XCircle className="h-3.5 w-3.5" />
              <span>Dismiss</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onToggleComplete(commitment.id)}
            title="Mark commitment completed"
            aria-label={`Mark commitment completed: ${commitment.title}`}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-emerald-700 hover:bg-emerald-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 whitespace-nowrap cursor-pointer dark:text-emerald-400 dark:hover:bg-emerald-950/40"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>Done</span>
          </button>
        </div>
      </div>

      {/* Inline Expandable Note, Next Date & Message Templates Panel */}
      {expanded && (
        <div className="border-t border-slate-100 bg-slate-50/70 px-4 py-4 sm:px-5 dark:border-slate-800 dark:bg-slate-950/60">
          <form onSubmit={handleSaveFollowUp} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {/* Left Column: Note & Schedule Next Date */}
              <div className="space-y-3">
                <div>
                  <label
                    htmlFor={`fu-note-${commitment.id}`}
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Follow-up note (optional)
                  </label>
                  <input
                    id={`fu-note-${commitment.id}`}
                    type="text"
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    placeholder="e.g., Sent polite email reminder; awaiting reply"
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor={`fu-next-${commitment.id}`}
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Schedule next follow-up date (optional)
                  </label>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <div className="relative min-w-0 w-full sm:min-w-[160px] sm:flex-1">
                      <Calendar
                        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                        aria-hidden="true"
                      />
                      <input
                        id={`fu-next-${commitment.id}`}
                        type="date"
                        value={nextDateInput}
                        onChange={(e) => {
                          setNextDateInput(e.target.value);
                          if (dateError) setDateError('');
                        }}
                        className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-2 text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setNextDateInput(addDaysIso(2, referenceDate));
                        if (dateError) setDateError('');
                      }}
                      className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 whitespace-nowrap cursor-pointer dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      +2 days
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setNextDateInput(addDaysIso(5, referenceDate));
                        if (dateError) setDateError('');
                      }}
                      className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 whitespace-nowrap cursor-pointer dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      +5 days
                    </button>
                    {nextDateInput && (
                      <button
                        type="button"
                        onClick={() => {
                          setNextDateInput('');
                          if (dateError) setDateError('');
                        }}
                        className="min-h-[44px] rounded-xl px-3 py-2 text-xs font-medium text-slate-500 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 whitespace-nowrap cursor-pointer dark:text-slate-400 dark:hover:text-slate-200"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  {dateError && (
                    <p role="alert" className="mt-1.5 text-xs font-medium text-red-600 dark:text-red-400">
                      {dateError}
                    </p>
                  )}
                </div>
              </div>

              {/* Right Column: Editable Polite Reminder Templates */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Reminder template (editable)
                  </span>
                  <div className="inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-xl bg-slate-200/70 p-0.5 dark:bg-slate-800">
                    {(
                      [
                        {id: 'friendly', label: 'Friendly'},
                        {id: 'professional', label: 'Professional'},
                        {id: 'gentle', label: 'Gentle'},
                      ] as {id: TemplateTone; label: string}[]
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => handleToneSelect(t.id)}
                        className={`min-h-[44px] rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                          templateTone === t.id
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-50'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>

                <textarea
                  rows={3}
                  value={messageDraft}
                  onChange={(e) => setMessageDraft(e.target.value)}
                  aria-label="Editable follow-up message template"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs leading-relaxed text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />

                <div className="flex justify-end">
                  <Button variant="secondary" size="sm" onClick={handleCopyMessage}>
                    {justCopied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span>Copied Message</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>Copy Message</span>
                      </>
                    )}
                  </Button>
                </div>
              </div>
            </div>

            <div className="flex flex-col-reverse gap-2 border-t border-slate-200/70 pt-3 sm:flex-row sm:items-center sm:justify-end dark:border-slate-800">
              <Button variant="ghost" size="sm" onClick={() => setExpanded(false)}>
                Close
              </Button>
              <Button variant="secondary" size="sm" onClick={handleScheduleOnly}>
                <Calendar className="h-3.5 w-3.5" />
                <span>Save Next Date Only</span>
              </Button>
              <Button type="submit" variant="primary" size="sm" disabled={justLogged}>
                <Check className="h-3.5 w-3.5" />
                <span>Save Follow-Up</span>
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
