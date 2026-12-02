export const VALID_CALENDAR_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Returns today's local calendar date formatted as YYYY-MM-DD.
 * Uses local year/month/day rather than UTC toISOString() to avoid timezone drift.
 */
export function getLocalTodayIsoDate(referenceDate: Date = new Date()): string {
  const year = referenceDate.getFullYear();
  const month = String(referenceDate.getMonth() + 1).padStart(2, '0');
  const day = String(referenceDate.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function isValidCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!VALID_CALENDAR_DATE_PATTERN.test(trimmed)) return false;

  const [year, month, day] = trimmed.split('-').map(Number);
  const candidate = new Date(year, month - 1, day);
  return (
    !Number.isNaN(candidate.getTime()) &&
    candidate.getFullYear() === year &&
    candidate.getMonth() === month - 1 &&
    candidate.getDate() === day
  );
}

export function normalizeCalendarDate(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return isValidCalendarDate(trimmed) ? trimmed : undefined;
}

export function parseLocalCalendarDate(value: unknown): Date | null {
  if (!isValidCalendarDate(value)) return null;
  const [year, month, day] = value.trim().split('-').map(Number);
  return new Date(year, month - 1, day, 12, 0, 0);
}

export function addLocalDaysIsoDate(
  offsetDays: number,
  referenceDate: Date = new Date(),
): string {
  const local = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate() + offsetDays,
    12,
    0,
    0,
  );
  return getLocalTodayIsoDate(local);
}

export function getLocalDayDelta(
  dateStr: unknown,
  referenceDate: Date = new Date(),
): number | null {
  const target = parseLocalCalendarDate(dateStr);
  if (!target) return null;
  const today = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
    12,
    0,
    0,
  );
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function getMsUntilNextLocalMidnight(referenceDate: Date = new Date()): number {
  const nextMidnight = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate() + 1,
    0,
    0,
    1,
    0,
  );
  return Math.max(1000, nextMidnight.getTime() - referenceDate.getTime());
}

export function validateRequiredDueDate(
  value: string,
): {valid: true; date: string} | {valid: false; error: string} {
  const trimmed = value.trim();
  if (!trimmed) {
    return {valid: false, error: 'Please select a due date.'};
  }
  if (!isValidCalendarDate(trimmed)) {
    return {valid: false, error: 'Please enter a valid calendar date (YYYY-MM-DD).'};
  }
  return {valid: true, date: trimmed};
}

export function validateOptionalCalendarDate(
  value: string | undefined,
): {valid: true; date: string | undefined} | {valid: false; error: string} {
  if (value === undefined) {
    return {valid: true, date: undefined};
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return {valid: true, date: undefined};
  }
  if (!isValidCalendarDate(trimmed)) {
    return {valid: false, error: 'Please enter a valid calendar date (YYYY-MM-DD).'};
  }
  return {valid: true, date: trimmed};
}
