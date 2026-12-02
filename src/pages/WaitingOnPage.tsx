import React, {useMemo, useState} from 'react';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowDownUp,
  Layers,
  List,
  Plus,
  Search,
  User,
} from 'lucide-react';
import {getDayDelta} from '../hooks/useCommitments';
import {AppRoute, Commitment} from '../types/commitment';
import {parseLocalCalendarDate} from '../utils/dateValidation';
import {CommitmentRow} from '../components/commitments/CommitmentRow';
import {Button} from '../components/ui/Button';
import {Card} from '../components/ui/Card';
import {EmptyState} from '../components/ui/EmptyState';
import {SectionHeader} from '../components/ui/SectionHeader';

interface WaitingOnPageProps {
  commitments: Commitment[];
  currentLocalDate?: string;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onToggleComplete: (id: string) => void;
  onRecordFollowUp: (id: string) => void;
  onSelectCommitment: (commitment: Commitment) => void;
  onCreateWaitingOn: () => void;
  onNavigate: (route: AppRoute) => void;
}

type WaitingStatusFilter = 'all' | 'active' | 'overdue' | 'completed';
type WaitingSort = 'due_asc' | 'due_desc' | 'follow_ups';

interface PersonGroup {
  personName: string;
  personContext?: string;
  items: Commitment[];
  overdueCount: number;
  earliestDue: string;
}

export const WaitingOnPage: React.FC<WaitingOnPageProps> = ({
  commitments,
  currentLocalDate,
  searchQuery,
  onSearchChange,
  onToggleComplete,
  onRecordFollowUp,
  onSelectCommitment,
  onCreateWaitingOn,
}) => {
  const [statusFilter, setStatusFilter] = useState<WaitingStatusFilter>('active');
  const [sortBy, setSortBy] = useState<WaitingSort>('due_asc');
  const [groupByPerson, setGroupByPerson] = useState(true);

  const referenceDate = useMemo(
    () => parseLocalCalendarDate(currentLocalDate) ?? new Date(),
    [currentLocalDate],
  );

  const waitingAll = useMemo(
    () => commitments.filter((c) => c.direction === 'waiting_on'),
    [commitments],
  );

  const counts = useMemo(() => {
    const active = waitingAll.filter((c) => c.status === 'open').length;
    const overdue = waitingAll.filter(
      (c) => c.status === 'open' && getDayDelta(c.dueDate, referenceDate) < 0,
    ).length;
    const completed = waitingAll.filter((c) => c.status === 'completed').length;
    return {
      all: waitingAll.length,
      active,
      overdue,
      completed,
    };
  }, [waitingAll, referenceDate]);

  const filteredAndSorted = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    const filtered = waitingAll.filter((item) => {
      if (statusFilter === 'active' && item.status !== 'open') return false;
      if (statusFilter === 'completed' && item.status !== 'completed') return false;
      if (
        statusFilter === 'overdue' &&
        !(item.status === 'open' && getDayDelta(item.dueDate, referenceDate) < 0)
      ) {
        return false;
      }

      if (query) {
        const matches =
          item.title.toLowerCase().includes(query) ||
          item.personName.toLowerCase().includes(query) ||
          (item.personContext?.toLowerCase().includes(query) ?? false) ||
          item.category.toLowerCase().includes(query) ||
          (item.notes?.toLowerCase().includes(query) ?? false);
        if (!matches) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'due_asc') {
        if (a.status !== b.status) return a.status === 'open' ? -1 : 1;
        return a.dueDate.localeCompare(b.dueDate);
      }
      if (sortBy === 'due_desc') {
        return b.dueDate.localeCompare(a.dueDate);
      }
      if (b.followUpCount !== a.followUpCount) {
        return b.followUpCount - a.followUpCount;
      }
      return a.dueDate.localeCompare(b.dueDate);
    });
  }, [waitingAll, statusFilter, sortBy, searchQuery, referenceDate]);

  const personGroups = useMemo<PersonGroup[]>(() => {
    const map = new Map<string, PersonGroup>();
    for (const item of filteredAndSorted) {
      const key = item.personName.trim().toLowerCase();
      const existing = map.get(key);
      const isOverdue = item.status === 'open' && getDayDelta(item.dueDate, referenceDate) < 0;

      if (existing) {
        existing.items.push(item);
        if (!existing.personContext && item.personContext) {
          existing.personContext = item.personContext;
        }
        if (isOverdue) existing.overdueCount += 1;
        if (item.dueDate < existing.earliestDue) existing.earliestDue = item.dueDate;
      } else {
        map.set(key, {
          personName: item.personName,
          personContext: item.personContext,
          items: [item],
          overdueCount: isOverdue ? 1 : 0,
          earliestDue: item.dueDate,
        });
      }
    }

    return Array.from(map.values()).sort((a, b) => {
      if (sortBy === 'due_desc') return b.earliestDue.localeCompare(a.earliestDue);
      return a.earliestDue.localeCompare(b.earliestDue);
    });
  }, [filteredAndSorted, sortBy, referenceDate]);

  const filterTabs: {id: WaitingStatusFilter; label: string; count: number}[] = [
    {id: 'active', label: 'Active', count: counts.active},
    {id: 'overdue', label: 'Overdue', count: counts.overdue},
    {id: 'completed', label: 'Completed', count: counts.completed},
    {id: 'all', label: 'All', count: counts.all},
  ];

  const hasActiveFilters = searchQuery.trim().length > 0 || statusFilter !== 'all';

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Waiting On"
        subtitle="Commitments other people made to you — track deadlines and record follow-ups."
        action={
          <Button variant="primary" onClick={onCreateWaitingOn}>
            <Plus className="h-4 w-4" />
            <span>Add Waiting Item</span>
          </Button>
        }
      />

      {/* Overdue Alert Banner (non-color-only indicator, clickable filter) */}
      {counts.overdue > 0 && statusFilter !== 'overdue' && (
        <div className="flex flex-col gap-3 rounded-2xl border border-red-200 bg-red-50/70 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between dark:border-red-900/60 dark:bg-red-950/30">
          <div className="flex items-start gap-2.5 sm:items-center">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 sm:mt-0 dark:text-red-400" />
            <p className="text-sm text-red-900 dark:text-red-200">
              <strong className="font-semibold tabular-nums">
                {counts.overdue} overdue commitment{counts.overdue === 1 ? '' : 's'}
              </strong>{' '}
              past deadline and ready for a follow-up.
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setStatusFilter('overdue')}
            className="self-start sm:self-auto"
          >
            View Overdue
          </Button>
        </div>
      )}

      {/* Toolbar: Search, Sort, Grouping & Status Filters */}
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
              placeholder="Search waiting items or people..."
              aria-label="Search waiting commitments"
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
                onChange={(e) => setSortBy(e.target.value as WaitingSort)}
                aria-label="Sort waiting commitments"
                className="min-h-[44px] rounded-xl border border-slate-200 bg-white pl-8 pr-8 py-2 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none cursor-pointer dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
              >
                <option value="due_asc">Deadline: Soonest</option>
                <option value="due_desc">Deadline: Latest</option>
                <option value="follow_ups">Most follow-ups</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => setGroupByPerson((prev) => !prev)}
              aria-pressed={groupByPerson}
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                groupByPerson
                  ? 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-300'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              {groupByPerson ? <Layers className="h-4 w-4" /> : <List className="h-4 w-4" />}
              <span>{groupByPerson ? 'Grouped by person' : 'Flat list'}</span>
            </button>
          </div>
        </div>

        {/* Status Filter Tabs */}
        <div
          role="tablist"
          aria-label="Filter waiting commitments by status"
          className="inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800/80"
        >
          {filterTabs.map((tab) => {
            const active = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setStatusFilter(tab.id)}
                className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 cursor-pointer ${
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

      {/* Results Area */}
      {filteredAndSorted.length === 0 ? (
        <EmptyState
          icon={ArrowDownLeft}
          title={
            waitingAll.length === 0
              ? 'Nothing you are waiting on'
              : 'No waiting items match your filters'
          }
          description={
            waitingAll.length === 0
              ? 'Log deliverables, replies, or repayments other people committed to you.'
              : 'Try switching to All or clearing your search query to see other commitments.'
          }
          actionLabel={
            hasActiveFilters && waitingAll.length > 0 ? 'Reset Filters' : 'Add Waiting Item'
          }
          onAction={() => {
            if (hasActiveFilters && waitingAll.length > 0) {
              onSearchChange('');
              setStatusFilter('all');
            } else {
              onCreateWaitingOn();
            }
          }}
        />
      ) : groupByPerson ? (
        <div className="space-y-4">
          {personGroups.map((group) => (
            <Card key={group.personName.trim().toLowerCase()} padding="none" className="overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-3 sm:px-5 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white border border-slate-200 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    <User className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold text-slate-900 truncate dark:text-slate-100">
                      {group.personName}
                      {group.personContext && (
                        <span className="font-normal text-slate-500 dark:text-slate-400">
                          {' · '}
                          {group.personContext}
                        </span>
                      )}
                    </h2>
                  </div>
                </div>

                <div className="flex items-center gap-2 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                  <span>
                    {group.items.length} item{group.items.length === 1 ? '' : 's'}
                  </span>
                  {group.overdueCount > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-red-600 dark:text-red-400">
                        {group.overdueCount} overdue
                      </span>
                    </>
                  )}
                </div>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {group.items.map((item) => (
                  <CommitmentRow
                    key={item.id}
                    commitment={item}
                    currentLocalDate={currentLocalDate}
                    onToggleComplete={onToggleComplete}
                    onSelect={onSelectCommitment}
                    onQuickFollowUp={onRecordFollowUp}
                    highlightOverdue
                  />
                ))}
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <Card padding="none" className="overflow-hidden">
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredAndSorted.map((item) => (
              <CommitmentRow
                key={item.id}
                commitment={item}
                currentLocalDate={currentLocalDate}
                onToggleComplete={onToggleComplete}
                onSelect={onSelectCommitment}
                onQuickFollowUp={onRecordFollowUp}
                highlightOverdue
              />
            ))}
          </div>
        </Card>
      )}
    </div>
  );
};
