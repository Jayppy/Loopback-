import React, {useMemo, useState} from 'react';
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Plus,
  Search,
} from 'lucide-react';
import {getDayDelta} from '../hooks/useCommitments';
import {AppRoute, Commitment, DashboardMetrics} from '../types/commitment';
import {parseLocalCalendarDate} from '../utils/dateValidation';
import {CommitmentRow} from '../components/commitments/CommitmentRow';
import {Button} from '../components/ui/Button';
import {Card} from '../components/ui/Card';
import {EmptyState} from '../components/ui/EmptyState';
import {SectionHeader} from '../components/ui/SectionHeader';
import {StatTile} from '../components/ui/StatTile';

interface DashboardPageProps {
  commitments: Commitment[];
  metrics: DashboardMetrics;
  currentLocalDate?: string;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onToggleComplete: (id: string) => void;
  onSelectCommitment: (commitment: Commitment) => void;
  onNavigate: (route: AppRoute) => void;
}

type DashboardFilter = 'all' | 'promised' | 'waiting_on' | 'attention';

export const DashboardPage: React.FC<DashboardPageProps> = ({
  commitments,
  metrics,
  currentLocalDate,
  searchQuery,
  onSearchChange,
  onToggleComplete,
  onSelectCommitment,
  onNavigate,
}) => {
  const [filter, setFilter] = useState<DashboardFilter>('all');

  const referenceDate = useMemo(
    () => parseLocalCalendarDate(currentLocalDate) ?? new Date(),
    [currentLocalDate],
  );

  const todayFormatted = referenceDate.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });

  const openCommitments = useMemo(() => {
    return commitments
      .filter((c) => c.status === 'open')
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }, [commitments]);

  const filteredOpen = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return openCommitments.filter((item) => {
      if (filter === 'promised' && item.direction !== 'promised') return false;
      if (filter === 'waiting_on' && item.direction !== 'waiting_on') return false;
      if (filter === 'attention' && getDayDelta(item.dueDate, referenceDate) > 0) return false;
      if (query) {
        const match =
          item.title.toLowerCase().includes(query) ||
          item.personName.toLowerCase().includes(query) ||
          item.category.toLowerCase().includes(query);
        if (!match) return false;
      }
      return true;
    });
  }, [openCommitments, filter, searchQuery, referenceDate]);

  const attentionItems = useMemo(
    () => openCommitments.filter((c) => getDayDelta(c.dueDate, referenceDate) <= 0),
    [openCommitments, referenceDate],
  );

  const recentCompleted = useMemo(
    () => commitments.filter((c) => c.status === 'completed').slice(0, 3),
    [commitments],
  );

  const filterTabs: {id: DashboardFilter; label: string}[] = [
    {id: 'all', label: 'All Open'},
    {id: 'promised', label: 'Promised'},
    {id: 'waiting_on', label: 'Waiting On'},
    {id: 'attention', label: 'Due & Overdue'},
  ];

  return (
    <div className="space-y-6 sm:space-y-8">
      <SectionHeader
        title="Dashboard"
        subtitle={`${todayFormatted} — Keep every promise clear and every follow-up timely.`}
        action={
          <Button variant="primary" onClick={() => onNavigate('create')}>
            <Plus className="h-4 w-4" />
            <span>New Commitment</span>
          </Button>
        }
      />

      {/* 4-Column KPI Summary Grid */}
      <section aria-label="Commitment overview" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatTile
          label="Promised"
          value={metrics.promisedOpen}
          detail="Commitments you made"
          icon={ArrowUpRight}
          tone="accent"
          onClick={() => onNavigate('promised')}
        />
        <StatTile
          label="Waiting On"
          value={metrics.waitingOnOpen}
          detail="Owed back to you"
          icon={ArrowDownLeft}
          tone="neutral"
          onClick={() => onNavigate('waiting-on')}
        />
        <StatTile
          label="Needs Attention"
          value={metrics.attentionNeeded}
          detail="Due today or overdue"
          icon={Clock}
          tone="warning"
          onClick={() => onNavigate('follow-up')}
        />
        <StatTile
          label="Kept & Closed"
          value={metrics.completedTotal}
          detail={`${metrics.onTimeRate}% on-time track`}
          icon={CheckCircle2}
          tone="success"
          onClick={() => onNavigate('history')}
        />
      </section>

      {/* Mobile Search Input (< lg) */}
      <div className="relative lg:hidden">
        <Search
          className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
          aria-hidden="true"
        />
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search commitments or people..."
          aria-label="Search commitments or people"
          className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-blue-500"
        />
      </div>

      {/* Main 2-Column Responsive Workspace */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Primary Active Commitments Ledger */}
        <section className="lg:col-span-7 space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Active Commitments
            </h2>

            <div
              role="tablist"
              aria-label="Filter active commitments"
              className="flex items-center gap-1 overflow-x-auto rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800/80"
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
                    className={`min-h-[44px] rounded-lg px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 cursor-pointer ${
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
          </div>

          {filteredOpen.length > 0 ? (
            <Card padding="none" className="overflow-hidden">
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredOpen.map((commitment) => (
                  <CommitmentRow
                    key={commitment.id}
                    commitment={commitment}
                    currentLocalDate={currentLocalDate}
                    onToggleComplete={onToggleComplete}
                    onSelect={onSelectCommitment}
                  />
                ))}
              </div>
            </Card>
          ) : (
            <EmptyState
              icon={CheckCircle2}
              title={searchQuery ? 'No matching commitments' : 'All clear in this view'}
              description={
                searchQuery
                  ? `No open commitments matched "${searchQuery}". Try clearing your search or switching tabs.`
                  : 'You have no open commitments under this filter right now.'
              }
              actionLabel={searchQuery ? 'Clear Search' : 'Add Commitment'}
              onAction={() => {
                if (searchQuery) {
                  onSearchChange('');
                  setFilter('all');
                } else {
                  onNavigate('create');
                }
              }}
            />
          )}
        </section>

        {/* Secondary Focus & Recent History Column */}
        <aside className="lg:col-span-5 space-y-6">
          {/* Needs Attention Spotlight */}
          <Card padding="none" className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Due Today &amp; Overdue
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Prioritize these loops first
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('follow-up')}
                className="inline-flex min-h-[44px] items-center gap-1 rounded-lg px-3 text-xs font-medium text-blue-700 hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-blue-400 dark:hover:bg-blue-950/50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Follow Up</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {attentionItems.length > 0 ? (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {attentionItems.slice(0, 4).map((item) => (
                  <CommitmentRow
                    key={item.id}
                    commitment={item}
                    currentLocalDate={currentLocalDate}
                    onToggleComplete={onToggleComplete}
                    onSelect={onSelectCommitment}
                  />
                ))}
              </div>
            ) : (
              <div className="px-5 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                Nothing overdue or due today. You are right on schedule.
              </div>
            )}
          </Card>

          {/* Recently Closed */}
          <Card padding="none" className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Recently Completed
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Closed loops kept in record
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('history')}
                className="inline-flex min-h-[44px] items-center gap-1 rounded-lg px-3 text-xs font-medium text-blue-700 hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:text-blue-400 dark:hover:bg-blue-950/50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>History</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {recentCompleted.length > 0 ? (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {recentCompleted.map((item) => (
                  <CommitmentRow
                    key={item.id}
                    commitment={item}
                    currentLocalDate={currentLocalDate}
                    onToggleComplete={onToggleComplete}
                    onSelect={onSelectCommitment}
                  />
                ))}
              </div>
            ) : (
              <div className="px-5 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                Completed commitments will appear here.
              </div>
            )}
          </Card>
        </aside>
      </div>
    </div>
  );
};
