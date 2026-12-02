import React, {useMemo, useState} from 'react';
import {
  ArrowDownUp,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  MessageSquareText,
  Search,
} from 'lucide-react';
import {
  getDayDelta,
  getTodayIsoDate,
  RecordFollowUpOptions,
} from '../hooks/useCommitments';
import {AppRoute, Commitment} from '../types/commitment';
import {parseLocalCalendarDate} from '../utils/dateValidation';
import {FollowUpRow} from '../components/commitments/FollowUpRow';
import {Button} from '../components/ui/Button';
import {Card} from '../components/ui/Card';
import {EmptyState} from '../components/ui/EmptyState';
import {SectionHeader} from '../components/ui/SectionHeader';

interface FollowUpPageProps {
  commitments: Commitment[];
  searchQuery: string;
  currentLocalDate?: string;
  onSearchChange: (q: string) => void;
  onSelectCommitment: (commitment: Commitment) => void;
  onRecordFollowUp: (id: string, options?: RecordFollowUpOptions) => void;
  onScheduleFollowUp: (id: string, nextFollowUpDate?: string) => void;
  onResolveFollowUp: (id: string, resolved?: boolean) => void;
  onToggleComplete: (id: string) => void;
  onNavigate: (route: AppRoute) => void;
}

type FollowUpFilter = 'all' | 'overdue' | 'due_soon';
type FollowUpSort = 'due_asc' | 'due_desc' | 'last_fu_oldest' | 'last_fu_recent';
type FollowUpBucket = 'needs_attention' | 'follow_up_due' | 'recently_followed_up';
type TemplateKey = 'friendly' | 'professional' | 'gentle';

const GENERIC_TEMPLATES: Record<TemplateKey, {label: string; body: string}> = {
  friendly: {
    label: 'Friendly reminder',
    body: 'Hi [Name]! Hope your week is going well. Just checking in on [Commitment] whenever you have a moment—let me know if you need anything from my side.',
  },
  professional: {
    label: 'Professional reminder',
    body: 'Hello [Name], following up regarding [Commitment]. Could you please share a brief update on status or expected timing? Thank you.',
  },
  gentle: {
    label: 'Gentle check-in',
    body: 'Hi [Name], sending a gentle check-in on [Commitment] in case it slipped down the list. No rush if plans shifted—just let me know what works best.',
  },
};

function getHoursSince(isoDate?: string): number {
  if (!isoDate) return Number.POSITIVE_INFINITY;
  const time = new Date(isoDate).getTime();
  if (Number.isNaN(time)) return Number.POSITIVE_INFINITY;
  return (Date.now() - time) / (1000 * 60 * 60);
}

function classifyCommitment(
  item: Commitment,
  todayIso: string,
  referenceDate: Date,
): FollowUpBucket | null {
  if (item.status !== 'open' || item.followUpResolved) return null;

  const delta = getDayDelta(item.dueDate, referenceDate);
  const hoursSinceFollowUp = getHoursSince(item.lastFollowedUpAt);
  const scheduledDue = Boolean(item.nextFollowUpDate && item.nextFollowUpDate <= todayIso);

  // Recently followed up within 48h (unless scheduled follow-up is due today or earlier)
  if (hoursSinceFollowUp < 48 && !scheduledDue) {
    return 'recently_followed_up';
  }

  // Overdue or due today
  if (delta <= 0) {
    return 'needs_attention';
  }

  // Scheduled follow-up due, waiting on items not followed up recently / approaching, or promised approaching
  if (
    scheduledDue ||
    (item.direction === 'waiting_on' && (delta <= 3 || hoursSinceFollowUp >= 48)) ||
    (item.direction === 'promised' && delta <= 2)
  ) {
    return 'follow_up_due';
  }

  return null;
}

export const FollowUpPage: React.FC<FollowUpPageProps> = ({
  commitments,
  searchQuery,
  currentLocalDate,
  onSearchChange,
  onSelectCommitment,
  onRecordFollowUp,
  onScheduleFollowUp,
  onResolveFollowUp,
  onToggleComplete,
  onNavigate,
}) => {
  const [filter, setFilter] = useState<FollowUpFilter>('all');
  const [sortBy, setSortBy] = useState<FollowUpSort>('due_asc');
  const [showTemplates, setShowTemplates] = useState(false);
  const [showResolved, setShowResolved] = useState(false);

  const [selectedTemplateKey, setSelectedTemplateKey] = useState<TemplateKey>('friendly');
  const [templateDraft, setTemplateDraft] = useState(GENERIC_TEMPLATES.friendly.body);
  const [copiedTemplate, setCopiedTemplate] = useState(false);

  const todayIso = currentLocalDate ?? getTodayIsoDate();
  const referenceDate = useMemo(
    () => parseLocalCalendarDate(todayIso) ?? new Date(),
    [todayIso],
  );

  const openItems = useMemo(
    () => commitments.filter((c) => c.status === 'open'),
    [commitments],
  );

  const resolvedFollowUpItems = useMemo(
    () => openItems.filter((c) => Boolean(c.followUpResolved)),
    [openItems],
  );

  const eligibleItems = useMemo(() => {
    const list: {item: Commitment; bucket: FollowUpBucket}[] = [];
    for (const item of openItems) {
      const bucket = classifyCommitment(item, todayIso, referenceDate);
      if (bucket) {
        list.push({item, bucket});
      }
    }
    return list;
  }, [openItems, todayIso, referenceDate]);

  const filterCounts = useMemo(() => {
    const overdue = eligibleItems.filter(
      ({item}) => getDayDelta(item.dueDate, referenceDate) < 0,
    ).length;
    const dueSoon = eligibleItems.filter(({item}) => {
      const delta = getDayDelta(item.dueDate, referenceDate);
      const nextDelta = item.nextFollowUpDate
        ? getDayDelta(item.nextFollowUpDate, referenceDate)
        : 999;
      return (delta >= 0 && delta <= 3) || (nextDelta >= 0 && nextDelta <= 3);
    }).length;
    return {
      all: eligibleItems.length,
      overdue,
      due_soon: dueSoon,
    };
  }, [eligibleItems, referenceDate]);

  const filteredAndSorted = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    const filtered = eligibleItems.filter(({item}) => {
      if (filter === 'overdue' && getDayDelta(item.dueDate, referenceDate) >= 0) return false;
      if (filter === 'due_soon') {
        const delta = getDayDelta(item.dueDate, referenceDate);
        const nextDelta = item.nextFollowUpDate
          ? getDayDelta(item.nextFollowUpDate, referenceDate)
          : 999;
        const isSoon = (delta >= 0 && delta <= 3) || (nextDelta >= 0 && nextDelta <= 3);
        if (!isSoon) return false;
      }

      if (query) {
        const matches =
          item.title.toLowerCase().includes(query) ||
          item.personName.toLowerCase().includes(query) ||
          (item.personContext?.toLowerCase().includes(query) ?? false) ||
          item.category.toLowerCase().includes(query);
        if (!matches) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'due_asc') {
        return a.item.dueDate.localeCompare(b.item.dueDate);
      }
      if (sortBy === 'due_desc') {
        return b.item.dueDate.localeCompare(a.item.dueDate);
      }
      const timeA = a.item.lastFollowedUpAt ? new Date(a.item.lastFollowedUpAt).getTime() : 0;
      const timeB = b.item.lastFollowedUpAt ? new Date(b.item.lastFollowedUpAt).getTime() : 0;
      if (sortBy === 'last_fu_oldest') {
        if (timeA !== timeB) return timeA - timeB;
        return a.item.dueDate.localeCompare(b.item.dueDate);
      }
      if (timeA !== timeB) return timeB - timeA;
      return a.item.dueDate.localeCompare(b.item.dueDate);
    });
  }, [eligibleItems, filter, sortBy, searchQuery, referenceDate]);

  const groups = useMemo(() => {
    return {
      needs_attention: filteredAndSorted
        .filter((g) => g.bucket === 'needs_attention')
        .map((g) => g.item),
      follow_up_due: filteredAndSorted
        .filter((g) => g.bucket === 'follow_up_due')
        .map((g) => g.item),
      recently_followed_up: filteredAndSorted
        .filter((g) => g.bucket === 'recently_followed_up')
        .map((g) => g.item),
    };
  }, [filteredAndSorted]);

  const handleSelectTemplate = (key: TemplateKey) => {
    setSelectedTemplateKey(key);
    setTemplateDraft(GENERIC_TEMPLATES[key].body);
  };

  const handleCopyTemplate = async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(templateDraft);
      } else {
        const temp = document.createElement('textarea');
        temp.value = templateDraft;
        temp.setAttribute('readonly', '');
        temp.style.position = 'absolute';
        temp.style.left = '-9999px';
        document.body.appendChild(temp);
        temp.select();
        document.execCommand('copy');
        document.body.removeChild(temp);
      }
      setCopiedTemplate(true);
      setTimeout(() => setCopiedTemplate(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const filterTabs: {id: FollowUpFilter; label: string; count: number}[] = [
    {id: 'all', label: 'All Open', count: filterCounts.all},
    {id: 'overdue', label: 'Overdue', count: filterCounts.overdue},
    {id: 'due_soon', label: 'Due Soon', count: filterCounts.due_soon},
  ];

  const hasActiveFilters = searchQuery.trim().length > 0 || filter !== 'all';

  const groupMeta: {
    key: FollowUpBucket;
    title: string;
    description: string;
  }[] = [
    {
      key: 'needs_attention',
      title: 'Needs attention',
      description: 'Overdue or due today and ready for action.',
    },
    {
      key: 'follow_up_due',
      title: 'Follow-up due',
      description: 'Approaching deadlines or awaiting a check-in.',
    },
    {
      key: 'recently_followed_up',
      title: 'Recently followed up',
      description: 'Check-ins logged within the last 48 hours.',
    },
  ];

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Follow Up"
        subtitle="Stay on top of overdue commitments, upcoming promises, and polite check-ins."
        action={
          <Button
            variant={showTemplates ? 'primary' : 'secondary'}
            onClick={() => setShowTemplates((prev) => !prev)}
            aria-expanded={showTemplates}
          >
            <MessageSquareText className="h-4 w-4" />
            <span>Message Templates</span>
          </Button>
        }
      />

      {/* Optional Editable Template Library Drawer */}
      {showTemplates && (
        <Card>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Follow-Up Message Templates
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Customize a template below or open Note &amp; Message on any commitment for a
                pre-filled draft.
              </p>
            </div>

            <div className="inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
              {(Object.keys(GENERIC_TEMPLATES) as TemplateKey[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleSelectTemplate(key)}
                  className={`min-h-[44px] rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                    selectedTemplateKey === key
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-50'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {GENERIC_TEMPLATES[key].label}
                </button>
              ))}
            </div>
          </div>

          <textarea
            rows={3}
            value={templateDraft}
            onChange={(e) => setTemplateDraft(e.target.value)}
            aria-label="Editable reminder template"
            className="mt-4 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Copy and paste into your preferred email or messaging app.
            </span>
            <Button variant="secondary" size="sm" onClick={handleCopyTemplate}>
              {copiedTemplate ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy Template</span>
                </>
              )}
            </Button>
          </div>
        </Card>
      )}

      {/* Search, Sort & Filter Toolbar */}
      <div className="space-y-3">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="relative flex-1 md:max-w-sm">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search follow-ups or people..."
              aria-label="Search follow-ups"
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white py-2 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-blue-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex items-center">
              <ArrowDownUp
                className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-slate-500 dark:text-slate-400"
                aria-hidden="true"
              />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as FollowUpSort)}
                aria-label="Sort follow-ups"
                className="min-h-[44px] rounded-xl border border-slate-200 bg-white pl-8 pr-8 py-2 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none cursor-pointer dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
              >
                <option value="due_asc">Due date: Soonest</option>
                <option value="due_desc">Due date: Latest</option>
                <option value="last_fu_oldest">Last follow-up: Oldest first</option>
                <option value="last_fu_recent">Last follow-up: Most recent</option>
              </select>
            </div>

            {resolvedFollowUpItems.length > 0 && (
              <button
                type="button"
                onClick={() => setShowResolved((prev) => !prev)}
                className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {showResolved
                  ? 'Hide dismissed'
                  : `Show dismissed (${resolvedFollowUpItems.length})`}
              </button>
            )}
          </div>
        </div>

        {/* Filter Tabs */}
        <div
          role="tablist"
          aria-label="Filter follow-ups"
          className="inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800/80"
        >
          {filterTabs.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(tab.id)}
                className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-50'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                <span>{tab.label}</span>
                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Grouped Follow-Up Lists */}
      {filteredAndSorted.length === 0 ? (
        <EmptyState
          icon={eligibleItems.length === 0 ? CheckCircle2 : Clock}
          title={
            eligibleItems.length === 0
              ? 'All caught up on follow-ups'
              : 'No follow-ups match your filter'
          }
          description={
            eligibleItems.length === 0
              ? 'None of your open commitments need a check-in right now. Completed items stay archived in History.'
              : 'Try switching back to All Open or clearing your search text.'
          }
          actionLabel={hasActiveFilters && eligibleItems.length > 0 ? 'Reset Filters' : 'View Dashboard'}
          onAction={() => {
            if (hasActiveFilters && eligibleItems.length > 0) {
              onSearchChange('');
              setFilter('all');
            } else {
              onNavigate('dashboard');
            }
          }}
        />
      ) : (
        <div className="space-y-8">
          {groupMeta.map(({key, title, description}) => {
            const items = groups[key];
            if (items.length === 0) return null;

            return (
              <section key={key} className="space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      {title}
                      <span className="ml-2 font-mono text-xs font-normal tabular-nums text-slate-500 dark:text-slate-400">
                        {items.length}
                      </span>
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{description}</p>
                  </div>
                </div>

                <Card padding="none" className="overflow-hidden">
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {items.map((item) => (
                      <FollowUpRow
                        key={item.id}
                        commitment={item}
                        currentLocalDate={todayIso}
                        onSelect={onSelectCommitment}
                        onRecordFollowUp={onRecordFollowUp}
                        onScheduleFollowUp={onScheduleFollowUp}
                        onResolveFollowUp={onResolveFollowUp}
                        onToggleComplete={onToggleComplete}
                      />
                    ))}
                  </div>
                </Card>
              </section>
            );
          })}
        </div>
      )}

      {/* Optional Dismissed / Resolved Follow-Ups Drawer */}
      {showResolved && resolvedFollowUpItems.length > 0 && (
        <section className="space-y-3 pt-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Dismissed Follow-Ups
              <span className="ml-2 font-mono text-xs font-normal tabular-nums text-slate-500 dark:text-slate-400">
                {resolvedFollowUpItems.length}
              </span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Follow-ups marked as no longer needed while the commitment remains open.
            </p>
          </div>
          <Card padding="none" className="overflow-hidden">
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {resolvedFollowUpItems.map((item) => (
                <FollowUpRow
                  key={item.id}
                  commitment={item}
                  currentLocalDate={todayIso}
                  onSelect={onSelectCommitment}
                  onRecordFollowUp={onRecordFollowUp}
                  onScheduleFollowUp={onScheduleFollowUp}
                  onResolveFollowUp={onResolveFollowUp}
                  onToggleComplete={onToggleComplete}
                />
              ))}
            </div>
          </Card>
        </section>
      )}
    </div>
  );
};
