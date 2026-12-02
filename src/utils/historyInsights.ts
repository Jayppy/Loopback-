import {Commitment, CommitmentCategory} from '../types/commitment';
import {
  VALID_CALENDAR_DATE_PATTERN,
  getLocalDayDelta,
  parseLocalCalendarDate,
} from './dateValidation';

export interface MonthlyBucket {
  key: string; // YYYY-MM
  label: string; // e.g. "Dec"
  fullLabel: string; // e.g. "Dec 2026"
  createdCount: number;
  completedCount: number;
  promisedCompleted: number;
  waitingOnCompleted: number;
}

export interface DirectionComparison {
  direction: 'promised' | 'waiting_on';
  label: string;
  total: number;
  completed: number;
  open: number;
  overdue: number;
  completionRate: number | null;
}

export interface CategoryBreakdownItem {
  category: CommitmentCategory;
  total: number;
  completed: number;
  open: number;
  sharePercent: number;
}

export interface InsightsSummary {
  totalCreated: number;
  totalCompleted: number;
  currentlyOpen: number;
  overdueOpen: number;
  completionRate: number | null;
  completedThisMonth: number;
  missingCompletionDateCount: number;
  monthlySeries: MonthlyBucket[];
  directions: DirectionComparison[];
  categories: CategoryBreakdownItem[];
}

export function parseSafeDate(value?: string): Date | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (VALID_CALENDAR_DATE_PATTERN.test(trimmed)) {
    return parseLocalCalendarDate(trimmed);
  }
  const timestamp = Date.parse(trimmed);
  if (Number.isNaN(timestamp)) return null;
  return new Date(timestamp);
}

export function getCompletionSortTimestamp(item: Commitment): number {
  const completedDate = parseSafeDate(item.completedAt);
  if (completedDate) return completedDate.getTime();
  const dueFallback = parseSafeDate(item.dueDate);
  if (dueFallback) return dueFallback.getTime();
  const createdFallback = parseSafeDate(item.createdAt);
  return createdFallback ? createdFallback.getTime() : 0;
}

export function formatCalendarDate(value?: string): string {
  const parsed = parseSafeDate(value);
  if (!parsed) return 'Not recorded';
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function getLocalMonthKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function isInDateRange(
  dateValue: string | undefined,
  range: 'all' | '7d' | '30d' | 'this_month' | 'custom',
  customFrom?: string,
  customTo?: string,
  referenceDate: Date = new Date(),
): boolean {
  if (range === 'all') return true;

  const parsed = parseSafeDate(dateValue);
  if (!parsed) return false;

  const itemLocalDay = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
  const todayLocalDay = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
  );

  if (range === 'this_month') {
    return (
      parsed.getFullYear() === referenceDate.getFullYear() &&
      parsed.getMonth() === referenceDate.getMonth()
    );
  }

  if (range === '7d' || range === '30d') {
    const days = range === '7d' ? 6 : 29;
    const startDay = new Date(todayLocalDay);
    startDay.setDate(startDay.getDate() - days);
    return itemLocalDay >= startDay && itemLocalDay <= todayLocalDay;
  }

  if (range === 'custom') {
    if (customFrom) {
      const fromParsed = parseSafeDate(customFrom);
      if (fromParsed) {
        const fromDay = new Date(
          fromParsed.getFullYear(),
          fromParsed.getMonth(),
          fromParsed.getDate(),
        );
        if (itemLocalDay < fromDay) return false;
      }
    }
    if (customTo) {
      const toParsed = parseSafeDate(customTo);
      if (toParsed) {
        const toDay = new Date(
          toParsed.getFullYear(),
          toParsed.getMonth(),
          toParsed.getDate(),
        );
        if (itemLocalDay > toDay) return false;
      }
    }
    return true;
  }

  return true;
}

export function computeInsightsSummary(
  commitments: Commitment[],
  referenceDate: Date = new Date(),
): InsightsSummary {
  const currentYear = referenceDate.getFullYear();
  const currentMonth = referenceDate.getMonth();

  const completedItems = commitments.filter((c) => c.status === 'completed');
  const openItems = commitments.filter((c) => c.status === 'open');
  const overdueOpen = openItems.filter((c) => {
    const delta = getLocalDayDelta(c.dueDate, referenceDate);
    return delta !== null && delta < 0;
  }).length;

  const totalCreated = commitments.length;
  const totalCompleted = completedItems.length;
  const currentlyOpen = openItems.length;
  const completionRate =
    totalCreated > 0 ? Math.round((totalCompleted / totalCreated) * 100) : null;

  let completedThisMonth = 0;
  let missingCompletionDateCount = 0;

  // Build trailing 6 local calendar months (oldest -> newest)
  const monthlySeries: MonthlyBucket[] = [];
  const monthLookup = new Map<string, MonthlyBucket>();

  for (let offset = 5; offset >= 0; offset -= 1) {
    const monthDate = new Date(currentYear, currentMonth - offset, 1);
    const key = getLocalMonthKey(monthDate);
    const bucket: MonthlyBucket = {
      key,
      label: monthDate.toLocaleDateString('en-US', {month: 'short'}),
      fullLabel: monthDate.toLocaleDateString('en-US', {
        month: 'short',
        year: 'numeric',
      }),
      createdCount: 0,
      completedCount: 0,
      promisedCompleted: 0,
      waitingOnCompleted: 0,
    };
    monthlySeries.push(bucket);
    monthLookup.set(key, bucket);
  }

  for (const item of commitments) {
    const createdDate = parseSafeDate(item.createdAt);
    if (createdDate) {
      const bucket = monthLookup.get(getLocalMonthKey(createdDate));
      if (bucket) {
        bucket.createdCount += 1;
      }
    }

    if (item.status === 'completed') {
      const completedDate = parseSafeDate(item.completedAt);
      if (!completedDate) {
        missingCompletionDateCount += 1;
        continue;
      }

      if (
        completedDate.getFullYear() === currentYear &&
        completedDate.getMonth() === currentMonth
      ) {
        completedThisMonth += 1;
      }

      const bucket = monthLookup.get(getLocalMonthKey(completedDate));
      if (bucket) {
        bucket.completedCount += 1;
        if (item.direction === 'promised') {
          bucket.promisedCompleted += 1;
        } else {
          bucket.waitingOnCompleted += 1;
        }
      }
    }
  }

  const directions: DirectionComparison[] = (['promised', 'waiting_on'] as const).map(
    (dir) => {
      const subset = commitments.filter((c) => c.direction === dir);
      const subsetCompleted = subset.filter((c) => c.status === 'completed').length;
      const subsetOpen = subset.filter((c) => c.status === 'open');
      const subsetOverdue = subsetOpen.filter((c) => {
        const delta = getLocalDayDelta(c.dueDate, referenceDate);
        return delta !== null && delta < 0;
      }).length;

      return {
        direction: dir,
        label: dir === 'promised' ? 'I Promised' : 'Waiting On',
        total: subset.length,
        completed: subsetCompleted,
        open: subsetOpen.length,
        overdue: subsetOverdue,
        completionRate:
          subset.length > 0 ? Math.round((subsetCompleted / subset.length) * 100) : null,
      };
    },
  );

  const categoryMap = new Map<CommitmentCategory, {total: number; completed: number; open: number}>();
  for (const item of commitments) {
    const existing = categoryMap.get(item.category) ?? {total: 0, completed: 0, open: 0};
    existing.total += 1;
    if (item.status === 'completed') {
      existing.completed += 1;
    } else {
      existing.open += 1;
    }
    categoryMap.set(item.category, existing);
  }

  const categories: CategoryBreakdownItem[] = Array.from(categoryMap.entries())
    .map(([category, counts]) => ({
      category,
      total: counts.total,
      completed: counts.completed,
      open: counts.open,
      sharePercent: totalCreated > 0 ? Math.round((counts.total / totalCreated) * 100) : 0,
    }))
    .sort((a, b) => b.total - a.total || a.category.localeCompare(b.category));

  return {
    totalCreated,
    totalCompleted,
    currentlyOpen,
    overdueOpen,
    completionRate,
    completedThisMonth,
    missingCompletionDateCount,
    monthlySeries,
    directions,
    categories,
  };
}
