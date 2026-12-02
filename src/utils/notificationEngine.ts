import {
  Commitment,
  NotificationItem,
  NotificationPreferences,
} from '../types/commitment';
import {VALID_CALENDAR_DATE_PATTERN, getLocalDayDelta} from './dateValidation';
import {parseSafeDate} from './historyInsights';

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  inAppReminders: true,
  browserNotifications: false,
  leadTimeDays: 2,
  categories: {
    overdueCommitments: true,
    dueToday: true,
    approachingDue: true,
    followUpsDue: true,
    followUpsOverdue: true,
  },
};

function getSafeDayDelta(dateStr?: string, referenceDate: Date = new Date()): number | null {
  if (!dateStr) return null;
  const trimmed = dateStr.trim();
  if (VALID_CALENDAR_DATE_PATTERN.test(trimmed)) {
    return getLocalDayDelta(trimmed, referenceDate);
  }
  const parsed = parseSafeDate(trimmed);
  if (!parsed) return null;
  const today = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
    12,
    0,
    0,
  );
  const target = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate(), 12, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

function formatReadableDate(dateStr: string): string {
  const parsed = parseSafeDate(dateStr);
  if (!parsed) return dateStr;
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

export interface GeneratedReminder {
  id: string;
  title: string;
  message: string;
  reasonLabel: string;
  eventDate: string;
  commitmentId: string;
  targetRoute: 'promised' | 'waiting-on' | 'follow-up';
  type: NotificationItem['type'];
  sortUrgency: number; // Lower = more urgent
}

/**
 * Deterministically derives active reminders from saved open commitments.
 * Same commitment + same date + same reminder event produces the same ID,
 * preventing duplicate notifications across renders and page refreshes.
 */
export function generateRemindersFromCommitments(
  commitments: Commitment[],
  preferences: NotificationPreferences,
  referenceDate: Date = new Date(),
): GeneratedReminder[] {
  const reminders: GeneratedReminder[] = [];
  const seenIds = new Set<string>();

  for (const item of commitments) {
    if (item.status !== 'open') continue;

    const directionSection: 'promised' | 'waiting-on' =
      item.direction === 'promised' ? 'promised' : 'waiting-on';
    const personPhrase =
      item.direction === 'promised'
        ? `promised to ${item.personName}`
        : `waiting on ${item.personName}`;

    // 1. Commitment due date reminders
    const dueDelta = getSafeDayDelta(item.dueDate, referenceDate);
    if (dueDelta !== null) {
      if (dueDelta < 0 && preferences.categories.overdueCommitments) {
        const daysLate = Math.abs(dueDelta);
        const id = `${item.id}::commitment_overdue::${item.dueDate}`;
        if (!seenIds.has(id)) {
          seenIds.add(id);
          reminders.push({
            id,
            title: `${daysLate} day${daysLate === 1 ? '' : 's'} overdue`,
            message: `"${item.title}" (${personPhrase}) was due ${formatReadableDate(item.dueDate)}.`,
            reasonLabel: 'Overdue commitment',
            eventDate: item.dueDate,
            commitmentId: item.id,
            targetRoute: directionSection,
            type: 'commitment_overdue',
            sortUrgency: 100 + dueDelta, // more overdue = smaller number
          });
        }
      } else if (dueDelta === 0 && preferences.categories.dueToday) {
        const id = `${item.id}::commitment_due_today::${item.dueDate}`;
        if (!seenIds.has(id)) {
          seenIds.add(id);
          reminders.push({
            id,
            title: 'Due today',
            message: `"${item.title}" (${personPhrase}) is scheduled for today.`,
            reasonLabel: 'Due today',
            eventDate: item.dueDate,
            commitmentId: item.id,
            targetRoute: directionSection,
            type: 'commitment_due_today',
            sortUrgency: 200,
          });
        }
      } else if (
        dueDelta > 0 &&
        dueDelta <= preferences.leadTimeDays &&
        preferences.categories.approachingDue
      ) {
        const id = `${item.id}::commitment_approaching::${item.dueDate}`;
        if (!seenIds.has(id)) {
          seenIds.add(id);
          reminders.push({
            id,
            title: dueDelta === 1 ? 'Due tomorrow' : `Due in ${dueDelta} days`,
            message: `"${item.title}" (${personPhrase}) is coming up on ${formatReadableDate(item.dueDate)}.`,
            reasonLabel: 'Approaching due date',
            eventDate: item.dueDate,
            commitmentId: item.id,
            targetRoute: directionSection,
            type: 'commitment_approaching',
            sortUrgency: 300 + dueDelta,
          });
        }
      }
    }

    // 2. Scheduled follow-up date reminders (skip if follow-up is resolved)
    if (!item.followUpResolved && item.nextFollowUpDate) {
      const followUpDelta = getSafeDayDelta(item.nextFollowUpDate, referenceDate);
      if (followUpDelta !== null) {
        if (followUpDelta < 0 && preferences.categories.followUpsOverdue) {
          const daysLate = Math.abs(followUpDelta);
          const id = `${item.id}::follow_up_overdue::${item.nextFollowUpDate}`;
          if (!seenIds.has(id)) {
            seenIds.add(id);
            reminders.push({
              id,
              title: `Follow-up ${daysLate} day${daysLate === 1 ? '' : 's'} overdue`,
              message: `Scheduled follow-up for "${item.title}" (${personPhrase}) was set for ${formatReadableDate(item.nextFollowUpDate)}.`,
              reasonLabel: 'Overdue follow-up',
              eventDate: item.nextFollowUpDate,
              commitmentId: item.id,
              targetRoute: 'follow-up',
              type: 'follow_up_overdue',
              sortUrgency: 120 + followUpDelta,
            });
          }
        } else if (followUpDelta === 0 && preferences.categories.followUpsDue) {
          const id = `${item.id}::follow_up_due::${item.nextFollowUpDate}`;
          if (!seenIds.has(id)) {
            seenIds.add(id);
            reminders.push({
              id,
              title: 'Follow-up scheduled for today',
              message: `Time to check in on "${item.title}" (${personPhrase}).`,
              reasonLabel: 'Follow-up due today',
              eventDate: item.nextFollowUpDate,
              commitmentId: item.id,
              targetRoute: 'follow-up',
              type: 'follow_up_due',
              sortUrgency: 210,
            });
          }
        }
      }
    }
  }

  return reminders.sort(
    (a, b) => a.sortUrgency - b.sortUrgency || a.eventDate.localeCompare(b.eventDate),
  );
}
