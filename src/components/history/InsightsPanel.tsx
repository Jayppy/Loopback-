import React, {useMemo} from 'react';
import {
  AlertCircle,
  BarChart3,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  Layers,
  Percent,
  PlusCircle,
} from 'lucide-react';
import {Commitment} from '../../types/commitment';
import {parseLocalCalendarDate} from '../../utils/dateValidation';
import {computeInsightsSummary} from '../../utils/historyInsights';
import {Card} from '../ui/Card';
import {EmptyState} from '../ui/EmptyState';
import {StatTile} from '../ui/StatTile';

interface InsightsPanelProps {
  commitments: Commitment[];
  currentLocalDate?: string;
  onCreateCommitment: () => void;
}

export const InsightsPanel: React.FC<InsightsPanelProps> = ({
  commitments,
  currentLocalDate,
  onCreateCommitment,
}) => {
  const referenceDate = useMemo(
    () => parseLocalCalendarDate(currentLocalDate) ?? new Date(),
    [currentLocalDate],
  );
  const summary = useMemo(
    () => computeInsightsSummary(commitments, referenceDate),
    [commitments, referenceDate],
  );

  if (summary.totalCreated === 0) {
    return (
      <EmptyState
        icon={BarChart3}
        title="No insights to show yet"
        description="Once you record and complete commitments, your completion rate, monthly trends, and category breakdowns will appear here."
        actionLabel="Create First Commitment"
        onAction={onCreateCommitment}
      />
    );
  }

  const maxMonthlyCompleted = Math.max(
    1,
    ...summary.monthlySeries.map((m) => m.completedCount),
  );

  const maxTrendValue = Math.max(
    1,
    ...summary.monthlySeries.flatMap((m) => [m.createdCount, m.completedCount]),
  );

  // SVG coordinates for 6-month trend line chart
  const svgWidth = 360;
  const svgHeight = 132;
  const padX = 24;
  const padTop = 16;
  const padBottom = 22;
  const plotW = svgWidth - padX * 2;
  const plotH = svgHeight - padTop - padBottom;

  const getPoint = (index: number, value: number) => {
    const x =
      summary.monthlySeries.length > 1
        ? padX + (index / (summary.monthlySeries.length - 1)) * plotW
        : svgWidth / 2;
    const y = padTop + plotH - (value / maxTrendValue) * plotH;
    return {x, y};
  };

  const createdPoints = summary.monthlySeries.map((m, idx) =>
    getPoint(idx, m.createdCount),
  );
  const completedPoints = summary.monthlySeries.map((m, idx) =>
    getPoint(idx, m.completedCount),
  );

  const createdPolyline = createdPoints.map((p) => `${p.x},${p.y}`).join(' ');
  const completedPolyline = completedPoints.map((p) => `${p.x},${p.y}`).join(' ');

  return (
    <div className="space-y-6">
      {/* 6 Summary Metric Cards */}
      <section
        aria-label="Commitment summary metrics"
        className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-6"
      >
        <StatTile
          label="Total Created"
          value={summary.totalCreated}
          detail="All recorded loops"
          icon={PlusCircle}
          tone="neutral"
        />
        <StatTile
          label="Total Completed"
          value={summary.totalCompleted}
          detail="Closed commitments"
          icon={CheckCircle2}
          tone="success"
        />
        <StatTile
          label="Currently Open"
          value={summary.currentlyOpen}
          detail="Active in progress"
          icon={Clock}
          tone="accent"
        />
        <StatTile
          label="Overdue Open"
          value={summary.overdueOpen}
          detail="Past original due date"
          icon={AlertCircle}
          tone={summary.overdueOpen > 0 ? 'warning' : 'neutral'}
        />
        <StatTile
          label="Completion Rate"
          value={summary.completionRate !== null ? `${summary.completionRate}%` : '—'}
          detail="Completed of total"
          icon={Percent}
          tone="accent"
        />
        <StatTile
          label="This Month"
          value={summary.completedThisMonth}
          detail="Completed this month"
          icon={CalendarCheck2}
          tone="success"
        />
      </section>

      {/* Visual Summaries Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* 1. Completed Commitments by Month */}
        <Card>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Completed by Month
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Trailing 6 calendar months by commitment direction
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-blue-700 dark:bg-blue-500" />
                <span>I Promised</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-slate-400 dark:bg-slate-500" />
                <span>Waiting On</span>
              </span>
            </div>
          </div>

          {summary.totalCompleted === 0 ? (
            <div className="mt-6 rounded-xl border border-dashed border-slate-200 px-4 py-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:text-slate-400">
              Complete a commitment to start charting monthly completions.
            </div>
          ) : (
            <div className="mt-6">
              <div className="grid grid-cols-6 items-end gap-2 sm:gap-4 h-40">
                {summary.monthlySeries.map((month) => {
                  const totalH = Math.round((month.completedCount / maxMonthlyCompleted) * 100);
                  const promisedPct =
                    month.completedCount > 0
                      ? (month.promisedCompleted / month.completedCount) * 100
                      : 0;
                  const waitingPct =
                    month.completedCount > 0
                      ? (month.waitingOnCompleted / month.completedCount) * 100
                      : 0;

                  return (
                    <div
                      key={month.key}
                      className="flex h-full flex-col items-center justify-end gap-1.5"
                    >
                      <span className="font-mono text-xs font-medium tabular-nums text-slate-700 dark:text-slate-300">
                        {month.completedCount}
                      </span>
                      <div className="flex w-full max-w-[36px] flex-1 items-end">
                        <div
                          className="flex w-full flex-col justify-end overflow-hidden rounded-t-lg bg-slate-100 dark:bg-slate-800"
                          style={{
                            height: month.completedCount > 0 ? `${Math.max(12, totalH)}%` : '4px',
                          }}
                          title={`${month.fullLabel}: ${month.promisedCompleted} promised, ${month.waitingOnCompleted} waiting on`}
                        >
                          {month.waitingOnCompleted > 0 && (
                            <div
                              className="w-full bg-slate-400 dark:bg-slate-500"
                              style={{height: `${waitingPct}%`}}
                            />
                          )}
                          {month.promisedCompleted > 0 && (
                            <div
                              className="w-full bg-blue-700 dark:bg-blue-500"
                              style={{height: `${promisedPct}%`}}
                            />
                          )}
                        </div>
                      </div>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {month.label}
                      </span>
                    </div>
                  );
                })}
              </div>

              {summary.missingCompletionDateCount > 0 && (
                <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
                  {summary.missingCompletionDateCount} older completed record
                  {summary.missingCompletionDateCount === 1 ? ' is' : 's are'} missing a
                  completion timestamp and excluded from monthly counts.
                </p>
              )}
            </div>
          )}
        </Card>

        {/* 2. Completion Trends Over Time */}
        <Card>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Completion Trend Over Time
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Created vs. completed commitments across the last 6 months
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-0.5 w-4 bg-emerald-600 dark:bg-emerald-400" />
                <span>Completed</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-0.5 w-4 border-t-2 border-dashed border-slate-400 dark:border-slate-500" />
                <span>Created</span>
              </span>
            </div>
          </div>

          <div className="mt-4">
            <svg
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              className="w-full h-36 overflow-visible"
              role="img"
              aria-label="Six-month trend of created versus completed commitments"
            >
              {/* Subtle horizontal baseline grid */}
              {[0, 0.5, 1].map((ratio) => {
                const y = padTop + plotH * ratio;
                return (
                  <line
                    key={ratio}
                    x1={padX}
                    x2={svgWidth - padX}
                    y1={y}
                    y2={y}
                    className="stroke-slate-200 dark:stroke-slate-800"
                    strokeWidth="1"
                  />
                );
              })}

              {/* Created series (dashed slate) */}
              <polyline
                fill="none"
                strokeWidth="2"
                strokeDasharray="4 4"
                points={createdPolyline}
                className="stroke-slate-400 dark:stroke-slate-500"
              />
              {createdPoints.map((pt, idx) => (
                <circle
                  key={`c-${summary.monthlySeries[idx].key}`}
                  cx={pt.x}
                  cy={pt.y}
                  r="3.5"
                  className="fill-slate-400 dark:fill-slate-500"
                />
              ))}

              {/* Completed series (solid emerald) */}
              <polyline
                fill="none"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={completedPolyline}
                className="stroke-emerald-600 dark:stroke-emerald-400"
              />
              {completedPoints.map((pt, idx) => (
                <circle
                  key={`d-${summary.monthlySeries[idx].key}`}
                  cx={pt.x}
                  cy={pt.y}
                  r="4"
                  className="fill-emerald-600 stroke-white stroke-2 dark:fill-emerald-400 dark:stroke-slate-900"
                />
              ))}

              {/* X-axis month labels */}
              {summary.monthlySeries.map((m, idx) => {
                const pt = completedPoints[idx];
                return (
                  <text
                    key={`lbl-${m.key}`}
                    x={pt.x}
                    y={svgHeight - 4}
                    textAnchor="middle"
                    className="fill-slate-500 text-[10px] dark:fill-slate-400"
                  >
                    {m.label}
                  </text>
                );
              })}
            </svg>

            <div className="mt-2 grid grid-cols-6 gap-1 border-t border-slate-100 pt-2.5 text-center text-[11px] font-mono tabular-nums text-slate-500 dark:border-slate-800 dark:text-slate-400">
              {summary.monthlySeries.map((m) => (
                <div key={`num-${m.key}`}>
                  <span className="text-emerald-700 dark:text-emerald-400">{m.completedCount}</span>
                  <span>/</span>
                  <span>{m.createdCount}</span>
                </div>
              ))}
            </div>
          </div>
        </Card>

        {/* 3. Promised vs Waiting On Comparison */}
        <Card>
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Promised vs. Waiting On
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Completion balance between outgoing promises and incoming deliverables
              </p>
            </div>
          </div>

          <div className="mt-5 space-y-5">
            {summary.directions.map((dir) => {
              const rate = dir.completionRate ?? 0;
              const barColor =
                dir.direction === 'promised'
                  ? 'bg-blue-700 dark:bg-blue-500'
                  : 'bg-slate-700 dark:bg-slate-400';

              return (
                <div key={dir.direction} className="space-y-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {dir.label}
                    </span>
                    <span className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                      {dir.completionRate !== null ? `${dir.completionRate}% completed` : 'No items'}
                    </span>
                  </div>

                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                      style={{width: `${dir.total > 0 ? rate : 0}%`}}
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                    <span>{dir.total} total</span>
                    <span aria-hidden="true">·</span>
                    <span>{dir.completed} completed</span>
                    <span aria-hidden="true">·</span>
                    <span>{dir.open} open</span>
                    {dir.overdue > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-red-600 dark:text-red-400">
                          {dir.overdue} overdue
                        </span>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>

        {/* 4. Category Breakdown */}
        <Card>
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Category Breakdown
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Distribution and completion across your commitment areas
              </p>
            </div>
            <Layers className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
          </div>

          <div className="mt-5 space-y-4">
            {summary.categories.map((cat) => (
              <div key={cat.category} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    {cat.category}
                  </span>
                  <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                    {cat.completed}/{cat.total} completed ({cat.sharePercent}%)
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-emerald-600 dark:bg-emerald-500"
                    style={{
                      width: `${cat.total > 0 ? Math.round((cat.completed / cat.total) * 100) : 0}%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
};
