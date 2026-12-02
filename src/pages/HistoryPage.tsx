import React, {useMemo, useState} from 'react';
import {
  ArrowDownUp,
  BarChart3,
  CheckCircle2,
  History,
  Plus,
  RotateCcw,
  Search,
} from 'lucide-react';
import {
  AppRoute,
  Commitment,
  CommitmentCategory,
  CommitmentDirection,
} from '../types/commitment';
import {parseLocalCalendarDate} from '../utils/dateValidation';
import {
  formatCalendarDate,
  getCompletionSortTimestamp,
  isInDateRange,
} from '../utils/historyInsights';
import {InsightsPanel} from '../components/history/InsightsPanel';
import {Button} from '../components/ui/Button';
import {Card} from '../components/ui/Card';
import {EmptyState} from '../components/ui/EmptyState';
import {SectionHeader} from '../components/ui/SectionHeader';

interface HistoryPageProps {
  commitments: Commitment[];
  searchQuery: string;
  currentLocalDate?: string;
  onSearchChange: (q: string) => void;
  onSelectCommitment: (commitment: Commitment) => void;
  onReopenCommitment: (id: string) => void;
  onNavigate: (route: AppRoute) => void;
}

type HistoryTab = 'log' | 'insights';
type DirectionFilter = 'all' | CommitmentDirection;
type DateRangeFilter = 'all' | '7d' | '30d' | 'this_month' | 'custom';
type HistorySort = 'recent' | 'oldest';

const CATEGORIES: CommitmentCategory[] = [
  'Work',
  'Personal',
  'Family',
  'Home',
  'Finance',
  'Community',
];

export const HistoryPage: React.FC<HistoryPageProps> = ({
  commitments,
  searchQuery,
  currentLocalDate,
  onSearchChange,
  onSelectCommitment,
  onReopenCommitment,
  onNavigate,
}) => {
  const [activeTab, setActiveTab] = useState<HistoryTab>('log');
  const [directionFilter, setDirectionFilter] = useState<DirectionFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | CommitmentCategory>('all');
  const [dateRange, setDateRange] = useState<DateRangeFilter>('all');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [sortBy, setSortBy] = useState<HistorySort>('recent');

  const referenceDate = useMemo(
    () => parseLocalCalendarDate(currentLocalDate) ?? new Date(),
    [currentLocalDate],
  );

  const completedAll = useMemo(
    () => commitments.filter((c) => c.status === 'completed'),
    [commitments],
  );

  const filteredAndSorted = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    const filtered = completedAll.filter((item) => {
      if (directionFilter !== 'all' && item.direction !== directionFilter) return false;
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;

      if (!isInDateRange(item.completedAt, dateRange, customFrom, customTo, referenceDate)) {
        return false;
      }

      if (query) {
        const matches =
          item.title.toLowerCase().includes(query) ||
          item.personName.toLowerCase().includes(query) ||
          (item.personContext?.toLowerCase().includes(query) ?? false) ||
          item.category.toLowerCase().includes(query) ||
          (item.notes?.toLowerCase().includes(query) ?? false) ||
          (item.followUpNote?.toLowerCase().includes(query) ?? false);
        if (!matches) return false;
      }

      return true;
    });

    return [...filtered].sort((a, b) => {
      const tsA = getCompletionSortTimestamp(a);
      const tsB = getCompletionSortTimestamp(b);
      if (sortBy === 'recent') {
        return tsB - tsA;
      }
      return tsA - tsB;
    });
  }, [
    completedAll,
    directionFilter,
    categoryFilter,
    dateRange,
    customFrom,
    customTo,
    searchQuery,
    sortBy,
    referenceDate,
  ]);

  const hasActiveFilters =
    searchQuery.trim().length > 0 ||
    directionFilter !== 'all' ||
    categoryFilter !== 'all' ||
    dateRange !== 'all';

  const resetFilters = () => {
    onSearchChange('');
    setDirectionFilter('all');
    setCategoryFilter('all');
    setDateRange('all');
    setCustomFrom('');
    setCustomTo('');
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="History"
        subtitle="Review completed commitments, reopen items if needed, and track follow-through trends."
        action={
          <Button variant="primary" onClick={() => onNavigate('create')}>
            <Plus className="h-4 w-4" />
            <span>New Commitment</span>
          </Button>
        }
      />

      {/* Primary Section View Switcher: Completed Log vs Insights */}
      <div
        role="tablist"
        aria-label="History sections"
        className="inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800/80"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'log'}
          onClick={() => setActiveTab('log')}
          className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg px-4 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
            activeTab === 'log'
              ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-50'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
          }`}
        >
          <History className="h-3.5 w-3.5" />
          <span>Completed Log</span>
          <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {completedAll.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'insights'}
          onClick={() => setActiveTab('insights')}
          className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg px-4 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
            activeTab === 'insights'
              ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-50'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
          }`}
        >
          <BarChart3 className="h-3.5 w-3.5" />
          <span>Insights</span>
        </button>
      </div>

      {activeTab === 'insights' ? (
        <InsightsPanel
          commitments={commitments}
          currentLocalDate={currentLocalDate}
          onCreateCommitment={() => onNavigate('create')}
        />
      ) : (
        <div className="space-y-4">
          {/* Search, Filters & Sort Toolbar */}
          <div className="space-y-3">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="relative flex-1 lg:max-w-sm">
                <Search
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder="Search completed items or people..."
                  aria-label="Search completed commitments"
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white py-2 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-blue-500"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={categoryFilter}
                  onChange={(e) =>
                    setCategoryFilter(e.target.value as 'all' | CommitmentCategory)
                  }
                  aria-label="Filter by category"
                  className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none cursor-pointer dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
                >
                  <option value="all">All categories</option>
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>

                <select
                  value={dateRange}
                  onChange={(e) => setDateRange(e.target.value as DateRangeFilter)}
                  aria-label="Filter by completion date range"
                  className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none cursor-pointer dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
                >
                  <option value="all">Completed: All time</option>
                  <option value="7d">Last 7 days</option>
                  <option value="30d">Last 30 days</option>
                  <option value="this_month">This month</option>
                  <option value="custom">Custom range</option>
                </select>

                <div className="relative flex items-center">
                  <ArrowDownUp
                    className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-slate-500 dark:text-slate-400"
                    aria-hidden="true"
                  />
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as HistorySort)}
                    aria-label="Sort completed commitments"
                    className="min-h-[44px] rounded-xl border border-slate-200 bg-white pl-8 pr-8 py-2 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none cursor-pointer dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
                  >
                    <option value="recent">Most recently completed</option>
                    <option value="oldest">Oldest completed</option>
                  </select>
                </div>
              </div>
            </div>

            {dateRange === 'custom' && (
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center gap-2">
                  <label
                    htmlFor="history-from"
                    className="text-xs font-medium text-slate-600 dark:text-slate-400"
                  >
                    From
                  </label>
                  <input
                    id="history-from"
                    type="date"
                    value={customFrom}
                    onChange={(e) => setCustomFrom(e.target.value)}
                    className="min-h-[44px] rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <label
                    htmlFor="history-to"
                    className="text-xs font-medium text-slate-600 dark:text-slate-400"
                  >
                    To
                  </label>
                  <input
                    id="history-to"
                    type="date"
                    value={customTo}
                    onChange={(e) => setCustomTo(e.target.value)}
                    className="min-h-[44px] rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
              </div>
            )}

            {/* Direction Filter Tabs */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                role="tablist"
                aria-label="Filter completed commitments by direction"
                className="inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800/80"
              >
                {(
                  [
                    {id: 'all', label: 'All Directions'},
                    {id: 'promised', label: 'I Promised'},
                    {id: 'waiting_on', label: 'Waiting On'},
                  ] as {id: DirectionFilter; label: string}[]
                ).map((tab) => {
                  const active = directionFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setDirectionFilter(tab.id)}
                      className={`min-h-[44px] rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                        active
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-50'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="min-h-[44px] rounded-lg px-3 text-xs font-medium text-blue-700 hover:bg-blue-50 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-blue-400 dark:hover:bg-blue-950/50"
                >
                  Reset filters
                </button>
              )}
            </div>
          </div>

          {/* Completed Records List */}
          {filteredAndSorted.length === 0 ? (
            <EmptyState
              icon={CheckCircle2}
              title={
                completedAll.length === 0
                  ? 'No completed commitments yet'
                  : 'No completed commitments match these filters'
              }
              description={
                completedAll.length === 0
                  ? 'When you finish promises or receive deliverables you were waiting on, they will be archived here.'
                  : 'Try clearing your search or expanding the category and completion date filters.'
              }
              actionLabel={
                hasActiveFilters && completedAll.length > 0
                  ? 'Reset Filters'
                  : 'Return to Dashboard'
              }
              onAction={() => {
                if (hasActiveFilters && completedAll.length > 0) {
                  resetFilters();
                } else {
                  onNavigate('dashboard');
                }
              }}
            />
          ) : (
            <Card padding="none" className="overflow-hidden">
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredAndSorted.map((item) => {
                  const directionText =
                    item.direction === 'promised' ? 'I Promised' : 'Waiting On';
                  const personText =
                    item.direction === 'promised'
                      ? `To ${item.personName}`
                      : `From ${item.personName}`;
                  const completedText = item.completedAt
                    ? `Completed ${formatCalendarDate(item.completedAt)}`
                    : 'Completion date not recorded';
                  const dueText = `Due ${formatCalendarDate(item.dueDate)}`;

                  return (
                    <div
                      key={item.id}
                      className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-start sm:justify-between sm:px-5 transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <button
                        type="button"
                        onClick={() => onSelectCommitment(item)}
                        className="flex-1 text-left min-w-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-xl py-0.5"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <CheckCircle2
                            className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                            aria-hidden="true"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-slate-900 sm:text-base dark:text-slate-100">
                              {item.title}
                            </p>

                            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                              <span className="font-medium text-slate-700 dark:text-slate-300">
                                {directionText}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="font-medium text-slate-700 dark:text-slate-300">
                                {personText}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{item.category}</span>
                            </div>

                            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs tabular-nums text-slate-500 dark:text-slate-400">
                              <span className="font-medium text-emerald-700 dark:text-emerald-400">
                                {completedText}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{dueText}</span>
                            </div>

                            {(item.notes || item.followUpNote) && (
                              <p className="mt-2 text-xs leading-relaxed text-slate-600 line-clamp-2 dark:text-slate-300">
                                {item.notes || item.followUpNote}
                              </p>
                            )}
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => onReopenCommitment(item.id)}
                          aria-label={`Reopen commitment: ${item.title}`}
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Reopen</span>
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          )}
        </div>
      )}
    </div>
  );
};
