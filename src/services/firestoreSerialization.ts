import {
  Commitment,
  CommitmentCategory,
  CommitmentDirection,
  CommitmentPriority,
  CommitmentStatus,
  FollowUpEntry,
  MigrationSource,
  NotificationPreferences,
  NotificationStateRecord,
  PendingSyncOperation,
  ThemeMode,
  UserPreferencesDoc,
} from '../types/commitment';
import {
  getLocalTodayIsoDate,
  normalizeCalendarDate,
} from '../utils/dateValidation';
import {DEFAULT_NOTIFICATION_PREFERENCES} from '../utils/notificationEngine';

export const LEGACY_COMMITMENTS_KEY = 'loopback_commitments_v1';
export const LEGACY_NOTIF_STATE_KEY = 'loopback_notification_state_v1';
export const LEGACY_NOTIF_PREFS_KEY = 'loopback_notification_prefs_v1';
export const LEGACY_MIGRATED_UID_KEY = 'loopback_legacy_migrated_uid';
export const THEME_STORAGE_KEY = 'loopback_theme_mode';

export const VALID_ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;
export const VALID_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const VALID_DIRECTIONS: ReadonlySet<CommitmentDirection> = new Set(['promised', 'waiting_on']);
const VALID_STATUSES: ReadonlySet<CommitmentStatus> = new Set(['open', 'completed']);
const VALID_PRIORITIES: ReadonlySet<CommitmentPriority> = new Set(['low', 'normal', 'high']);
const VALID_CATEGORIES: ReadonlySet<CommitmentCategory> = new Set([
  'Work',
  'Personal',
  'Family',
  'Home',
  'Finance',
  'Community',
]);
const VALID_THEMES: ReadonlySet<ThemeMode> = new Set(['light', 'dark', 'system']);
const VALID_LEAD_TIMES: ReadonlySet<NotificationPreferences['leadTimeDays']> = new Set([
  1, 2, 3, 5, 7,
]);
const VALID_MIGRATION_SOURCES: ReadonlySet<MigrationSource> = new Set([
  'empty',
  'local_migrated',
  'cloud_preserved',
  'merged_local_and_cloud',
]);

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function getUserScopedStorageKeys(uid: string) {
  return {
    commitmentsKey: `${LEGACY_COMMITMENTS_KEY}_${uid}`,
    notifStateKey: `${LEGACY_NOTIF_STATE_KEY}_${uid}`,
    notifPrefsKey: `${LEGACY_NOTIF_PREFS_KEY}_${uid}`,
    pendingSyncKey: `loopback_pending_sync_v1_${uid}`,
  };
}

export function toSafeDocumentId(rawId: string | undefined, fallbackPrefix: string): string {
  const candidate = typeof rawId === 'string' ? rawId.trim() : '';
  if (VALID_ID_PATTERN.test(candidate)) {
    return candidate;
  }
  const sanitized = candidate
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 100);
  if (sanitized && VALID_ID_PATTERN.test(sanitized)) {
    return sanitized;
  }
  return `${fallbackPrefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function serializeTimestampToIso(value: unknown): string | undefined {
  if (!value) return undefined;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed ? trimmed.slice(0, 64) : undefined;
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? undefined : value.toISOString();
  }
  if (typeof value === 'object') {
    const maybeTimestamp = value as {
      toDate?: () => Date;
      seconds?: number;
      nanoseconds?: number;
    };
    if (typeof maybeTimestamp.toDate === 'function') {
      try {
        const d = maybeTimestamp.toDate();
        return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
      } catch {
        return undefined;
      }
    }
    if (typeof maybeTimestamp.seconds === 'number') {
      const ms =
        maybeTimestamp.seconds * 1000 +
        (typeof maybeTimestamp.nanoseconds === 'number'
          ? Math.floor(maybeTimestamp.nanoseconds / 1_000_000)
          : 0);
      const d = new Date(ms);
      return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
    }
  }
  return undefined;
}

function clampString(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLength);
}

function normalizeIsoDate(value: unknown): string | undefined {
  return normalizeCalendarDate(value);
}

function normalizeFollowUpHistory(raw: unknown): FollowUpEntry[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const normalized: FollowUpEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const entry = item as Record<string, unknown>;
    const recordedAt = serializeTimestampToIso(entry.recordedAt);
    if (!recordedAt) continue;
    const id = toSafeDocumentId(typeof entry.id === 'string' ? entry.id : undefined, 'fu');
    const note = clampString(entry.note, 2000);
    const nextFollowUpDate = normalizeIsoDate(entry.nextFollowUpDate);
    const cleanEntry: FollowUpEntry = {
      id,
      recordedAt,
      ...(note ? {note} : {}),
      ...(nextFollowUpDate ? {nextFollowUpDate} : {}),
    };
    normalized.push(cleanEntry);
    if (normalized.length >= 20) break;
  }
  return normalized.length > 0 ? normalized : undefined;
}

export function serializeCommitmentForFirestore(
  commitment: Commitment,
  ownerUid: string,
  updatedAtValue: unknown,
): Record<string, unknown> {
  const safeId = toSafeDocumentId(commitment.id, 'cmt');
  const title = clampString(commitment.title, 300) ?? 'Untitled commitment';
  const personName = clampString(commitment.personName, 160) ?? 'Unknown';
  const personContext = clampString(commitment.personContext, 160);
  const dueDate = normalizeIsoDate(commitment.dueDate) ?? getLocalTodayIsoDate();
  const direction: CommitmentDirection = VALID_DIRECTIONS.has(commitment.direction)
    ? commitment.direction
    : 'promised';
  const category: CommitmentCategory = VALID_CATEGORIES.has(commitment.category)
    ? commitment.category
    : 'Personal';
  const priority: CommitmentPriority = VALID_PRIORITIES.has(commitment.priority)
    ? commitment.priority
    : 'normal';
  const status: CommitmentStatus = VALID_STATUSES.has(commitment.status)
    ? commitment.status
    : 'open';
  const notes = clampString(commitment.notes, 4000);
  const followUpCount =
    typeof commitment.followUpCount === 'number' && Number.isFinite(commitment.followUpCount)
      ? Math.max(0, Math.min(10000, Math.floor(commitment.followUpCount)))
      : 0;
  const lastFollowedUpAt = serializeTimestampToIso(commitment.lastFollowedUpAt);
  const followUpNote = clampString(commitment.followUpNote, 2000);
  const nextFollowUpDate = normalizeIsoDate(commitment.nextFollowUpDate);
  const followUpHistory = normalizeFollowUpHistory(commitment.followUpHistory);
  const createdAt = serializeTimestampToIso(commitment.createdAt) ?? new Date().toISOString();
  const completedAt =
    status === 'completed'
      ? serializeTimestampToIso(commitment.completedAt) ?? new Date().toISOString()
      : undefined;

  const payload: Record<string, unknown> = {
    id: safeId,
    ownerUid,
    title,
    direction,
    personName,
    dueDate,
    category,
    priority,
    status,
    followUpCount,
    createdAt,
    updatedAt: updatedAtValue,
  };

  if (personContext !== undefined) payload.personContext = personContext;
  if (notes !== undefined) payload.notes = notes;
  if (lastFollowedUpAt !== undefined) payload.lastFollowedUpAt = lastFollowedUpAt;
  if (followUpNote !== undefined) payload.followUpNote = followUpNote;
  if (nextFollowUpDate !== undefined) payload.nextFollowUpDate = nextFollowUpDate;
  if (typeof commitment.followUpResolved === 'boolean') {
    payload.followUpResolved = commitment.followUpResolved;
  }
  if (followUpHistory !== undefined) payload.followUpHistory = followUpHistory;
  if (completedAt !== undefined) payload.completedAt = completedAt;

  return payload;
}

export function deserializeCommitmentFromFirestore(
  docId: string,
  raw: unknown,
): Commitment | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Record<string, unknown>;

  const title = clampString(data.title, 300);
  const personName = clampString(data.personName, 160);
  const dueDate = normalizeIsoDate(data.dueDate);
  const direction = data.direction as CommitmentDirection;
  const category = data.category as CommitmentCategory;
  const priority = data.priority as CommitmentPriority;
  const status = data.status as CommitmentStatus;
  const createdAt = serializeTimestampToIso(data.createdAt);

  if (
    !title ||
    !personName ||
    !dueDate ||
    !VALID_DIRECTIONS.has(direction) ||
    !VALID_CATEGORIES.has(category) ||
    !VALID_PRIORITIES.has(priority) ||
    !VALID_STATUSES.has(status) ||
    !createdAt
  ) {
    return null;
  }

  const id = toSafeDocumentId(typeof data.id === 'string' ? data.id : docId, 'cmt');
  const personContext = clampString(data.personContext, 160);
  const notes = clampString(data.notes, 4000);
  const followUpCount =
    typeof data.followUpCount === 'number' && Number.isFinite(data.followUpCount)
      ? Math.max(0, Math.min(10000, Math.floor(data.followUpCount)))
      : 0;
  const lastFollowedUpAt = serializeTimestampToIso(data.lastFollowedUpAt);
  const followUpNote = clampString(data.followUpNote, 2000);
  const nextFollowUpDate = normalizeIsoDate(data.nextFollowUpDate);
  const followUpResolved =
    typeof data.followUpResolved === 'boolean' ? data.followUpResolved : undefined;
  const followUpHistory = normalizeFollowUpHistory(data.followUpHistory);
  const completedAt =
    status === 'completed' ? serializeTimestampToIso(data.completedAt) : undefined;
  const updatedAt = serializeTimestampToIso(data.updatedAt);

  return {
    id,
    title,
    direction,
    personName,
    ...(personContext !== undefined ? {personContext} : {}),
    dueDate,
    category,
    priority,
    status,
    ...(notes !== undefined ? {notes} : {}),
    followUpCount,
    ...(lastFollowedUpAt !== undefined ? {lastFollowedUpAt} : {}),
    ...(followUpNote !== undefined ? {followUpNote} : {}),
    ...(nextFollowUpDate !== undefined ? {nextFollowUpDate} : {}),
    ...(followUpResolved !== undefined ? {followUpResolved} : {}),
    ...(followUpHistory !== undefined ? {followUpHistory} : {}),
    createdAt,
    ...(completedAt !== undefined ? {completedAt} : {}),
    ...(updatedAt !== undefined ? {updatedAt} : {}),
  };
}

export function serializeNotificationPrefsForFirestore(
  prefs: NotificationPreferences,
  ownerUid: string,
  updatedAtValue: unknown,
): Record<string, unknown> {
  const leadTimeDays = VALID_LEAD_TIMES.has(prefs.leadTimeDays)
    ? prefs.leadTimeDays
    : DEFAULT_NOTIFICATION_PREFERENCES.leadTimeDays;

  return {
    ownerUid,
    inAppReminders: Boolean(prefs.inAppReminders),
    browserNotifications: Boolean(prefs.browserNotifications),
    leadTimeDays,
    categories: {
      overdueCommitments: Boolean(prefs.categories?.overdueCommitments),
      dueToday: Boolean(prefs.categories?.dueToday),
      approachingDue: Boolean(prefs.categories?.approachingDue),
      followUpsDue: Boolean(prefs.categories?.followUpsDue),
      followUpsOverdue: Boolean(prefs.categories?.followUpsOverdue),
    },
    updatedAt: updatedAtValue,
  };
}

export function deserializeNotificationPrefsFromFirestore(
  raw: unknown,
): NotificationPreferences | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Record<string, unknown>;
  const cats =
    data.categories && typeof data.categories === 'object'
      ? (data.categories as Record<string, unknown>)
      : {};

  const leadTime = data.leadTimeDays as NotificationPreferences['leadTimeDays'];

  return {
    inAppReminders:
      typeof data.inAppReminders === 'boolean'
        ? data.inAppReminders
        : DEFAULT_NOTIFICATION_PREFERENCES.inAppReminders,
    browserNotifications:
      typeof data.browserNotifications === 'boolean'
        ? data.browserNotifications
        : DEFAULT_NOTIFICATION_PREFERENCES.browserNotifications,
    leadTimeDays: VALID_LEAD_TIMES.has(leadTime)
      ? leadTime
      : DEFAULT_NOTIFICATION_PREFERENCES.leadTimeDays,
    categories: {
      overdueCommitments:
        typeof cats.overdueCommitments === 'boolean'
          ? cats.overdueCommitments
          : DEFAULT_NOTIFICATION_PREFERENCES.categories.overdueCommitments,
      dueToday:
        typeof cats.dueToday === 'boolean'
          ? cats.dueToday
          : DEFAULT_NOTIFICATION_PREFERENCES.categories.dueToday,
      approachingDue:
        typeof cats.approachingDue === 'boolean'
          ? cats.approachingDue
          : DEFAULT_NOTIFICATION_PREFERENCES.categories.approachingDue,
      followUpsDue:
        typeof cats.followUpsDue === 'boolean'
          ? cats.followUpsDue
          : DEFAULT_NOTIFICATION_PREFERENCES.categories.followUpsDue,
      followUpsOverdue:
        typeof cats.followUpsOverdue === 'boolean'
          ? cats.followUpsOverdue
          : DEFAULT_NOTIFICATION_PREFERENCES.categories.followUpsOverdue,
    },
  };
}

function sanitizeIdArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const entry of raw) {
    if (typeof entry !== 'string') continue;
    const trimmed = entry.trim().slice(0, 256);
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    unique.push(trimmed);
    if (unique.length >= 500) break;
  }
  return unique;
}

export function serializeNotificationStateForFirestore(
  state: NotificationStateRecord,
  ownerUid: string,
  updatedAtValue: unknown,
): Record<string, unknown> {
  return {
    ownerUid,
    readIds: sanitizeIdArray(state.readIds),
    dismissedIds: sanitizeIdArray(state.dismissedIds),
    browserNotifiedIds: sanitizeIdArray(state.browserNotifiedIds),
    updatedAt: updatedAtValue,
  };
}

export function deserializeNotificationStateFromFirestore(
  raw: unknown,
): NotificationStateRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Record<string, unknown>;
  return {
    readIds: sanitizeIdArray(data.readIds),
    dismissedIds: sanitizeIdArray(data.dismissedIds),
    browserNotifiedIds: sanitizeIdArray(data.browserNotifiedIds),
  };
}

export function serializeUserPreferencesForFirestore(
  prefs: UserPreferencesDoc,
  ownerUid: string,
  updatedAtValue: unknown,
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    ownerUid,
    updatedAt: updatedAtValue,
  };

  if (prefs.theme && VALID_THEMES.has(prefs.theme)) {
    payload.theme = prefs.theme;
  }
  if (typeof prefs.migrationStartedAt === 'string' && prefs.migrationStartedAt.trim()) {
    payload.migrationStartedAt = prefs.migrationStartedAt.trim().slice(0, 64);
  }
  if (typeof prefs.migrationCompletedAt === 'string' && prefs.migrationCompletedAt.trim()) {
    payload.migrationCompletedAt = prefs.migrationCompletedAt.trim().slice(0, 64);
  }
  if (typeof prefs.migrationVersion === 'number' && Number.isFinite(prefs.migrationVersion)) {
    payload.migrationVersion = Math.max(1, Math.min(100, Math.floor(prefs.migrationVersion)));
  }
  if (prefs.migrationSource && VALID_MIGRATION_SOURCES.has(prefs.migrationSource)) {
    payload.migrationSource = prefs.migrationSource;
  }
  if (typeof prefs.migratedCount === 'number' && Number.isFinite(prefs.migratedCount)) {
    payload.migratedCount = Math.max(0, Math.min(50000, Math.floor(prefs.migratedCount)));
  }

  return payload;
}

export function deserializeUserPreferencesFromFirestore(raw: unknown): UserPreferencesDoc | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Record<string, unknown>;
  const theme = VALID_THEMES.has(data.theme as ThemeMode)
    ? (data.theme as ThemeMode)
    : undefined;
  const migrationStartedAt = serializeTimestampToIso(data.migrationStartedAt);
  const migrationCompletedAt = serializeTimestampToIso(data.migrationCompletedAt);
  const migrationVersion =
    typeof data.migrationVersion === 'number' && Number.isFinite(data.migrationVersion)
      ? Math.floor(data.migrationVersion)
      : undefined;
  const migrationSource = VALID_MIGRATION_SOURCES.has(data.migrationSource as MigrationSource)
    ? (data.migrationSource as MigrationSource)
    : undefined;
  const migratedCount =
    typeof data.migratedCount === 'number' && Number.isFinite(data.migratedCount)
      ? Math.floor(data.migratedCount)
      : undefined;
  const updatedAt = serializeTimestampToIso(data.updatedAt);

  return {
    ...(theme ? {theme} : {}),
    ...(migrationStartedAt ? {migrationStartedAt} : {}),
    ...(migrationCompletedAt ? {migrationCompletedAt} : {}),
    ...(migrationVersion !== undefined ? {migrationVersion} : {}),
    ...(migrationSource ? {migrationSource} : {}),
    ...(migratedCount !== undefined ? {migratedCount} : {}),
    ...(updatedAt ? {updatedAt} : {}),
  };
}

export interface LocalMigrationExtraction {
  commitments: Commitment[];
  notificationPrefs: NotificationPreferences | null;
  notificationState: NotificationStateRecord | null;
  theme: ThemeMode | null;
  usedLegacyData: boolean;
}

function getSafeStorage(storage?: StorageLike): StorageLike | null {
  if (storage) return storage;
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

function parseCommitmentArray(raw: string | null): Commitment[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const results: Commitment[] = [];
    const seenIds = new Set<string>();
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const rawId = typeof (item as {id?: unknown}).id === 'string'
        ? (item as {id: string}).id
        : undefined;
      const normalized = deserializeCommitmentFromFirestore(
        toSafeDocumentId(rawId, 'cmt'),
        item,
      );
      if (normalized && !seenIds.has(normalized.id)) {
        seenIds.add(normalized.id);
        results.push(normalized);
      }
    }
    return results;
  } catch {
    return [];
  }
}

/**
 * Reads user-scoped localStorage first, and legacy pre-auth localStorage ONLY if unclaimed
 * or previously claimed by the same UID. Never mutates or deletes original localStorage data.
 */
export function extractLocalMigrationData(
  uid: string,
  storageOverride?: StorageLike,
): LocalMigrationExtraction {
  const storage = getSafeStorage(storageOverride);
  if (!storage) {
    return {
      commitments: [],
      notificationPrefs: null,
      notificationState: null,
      theme: null,
      usedLegacyData: false,
    };
  }

  const scoped = getUserScopedStorageKeys(uid);
  const scopedCommitmentsRaw = storage.getItem(scoped.commitmentsKey);
  const scopedPrefsRaw = storage.getItem(scoped.notifPrefsKey);
  const scopedStateRaw = storage.getItem(scoped.notifStateKey);

  let legacyClaimedBy: string | null = null;
  try {
    legacyClaimedBy = storage.getItem(LEGACY_MIGRATED_UID_KEY);
  } catch {
    legacyClaimedBy = null;
  }

  const canInspectLegacy = !legacyClaimedBy || legacyClaimedBy === uid;

  let commitments = parseCommitmentArray(scopedCommitmentsRaw);
  let usedLegacyData = false;

  if (scopedCommitmentsRaw === null && canInspectLegacy) {
    const legacyCommitmentsRaw = storage.getItem(LEGACY_COMMITMENTS_KEY);
    if (legacyCommitmentsRaw !== null) {
      commitments = parseCommitmentArray(legacyCommitmentsRaw);
      usedLegacyData = true;
    }
  }

  let notificationPrefs: NotificationPreferences | null = null;
  try {
    if (scopedPrefsRaw !== null) {
      notificationPrefs = deserializeNotificationPrefsFromFirestore(JSON.parse(scopedPrefsRaw));
    } else if (canInspectLegacy) {
      const legacyPrefsRaw = storage.getItem(LEGACY_NOTIF_PREFS_KEY);
      if (legacyPrefsRaw !== null) {
        notificationPrefs = deserializeNotificationPrefsFromFirestore(JSON.parse(legacyPrefsRaw));
        usedLegacyData = true;
      }
    }
  } catch {
    notificationPrefs = null;
  }

  let notificationState: NotificationStateRecord | null = null;
  try {
    if (scopedStateRaw !== null) {
      notificationState = deserializeNotificationStateFromFirestore(JSON.parse(scopedStateRaw));
    } else if (canInspectLegacy) {
      const legacyStateRaw = storage.getItem(LEGACY_NOTIF_STATE_KEY);
      if (legacyStateRaw !== null) {
        notificationState = deserializeNotificationStateFromFirestore(JSON.parse(legacyStateRaw));
        usedLegacyData = true;
      }
    }
  } catch {
    notificationState = null;
  }

  let theme: ThemeMode | null = null;
  try {
    const rawTheme = storage.getItem(THEME_STORAGE_KEY) as ThemeMode | null;
    if (rawTheme && VALID_THEMES.has(rawTheme)) {
      theme = rawTheme;
    }
  } catch {
    theme = null;
  }

  return {
    commitments,
    notificationPrefs,
    notificationState,
    theme,
    usedLegacyData,
  };
}

export function readPendingSyncOps(
  uid: string,
  storageOverride?: StorageLike,
): PendingSyncOperation[] {
  const storage = getSafeStorage(storageOverride);
  if (!storage || !uid) return [];
  try {
    const raw = storage.getItem(getUserScopedStorageKeys(uid).pendingSyncKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const ops: PendingSyncOperation[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const entry = item as Record<string, unknown>;
      const id = toSafeDocumentId(typeof entry.id === 'string' ? entry.id : undefined, 'cmt');
      const localUpdatedAt = serializeTimestampToIso(entry.localUpdatedAt);
      if (!localUpdatedAt) continue;

      if (entry.type === 'upsert') {
        const commitment = deserializeCommitmentFromFirestore(id, entry.commitment);
        if (!commitment) continue;
        const baseServerUpdatedAt = serializeTimestampToIso(entry.baseServerUpdatedAt);
        ops.push({
          id: commitment.id,
          type: 'upsert',
          commitment,
          localUpdatedAt,
          ...(baseServerUpdatedAt ? {baseServerUpdatedAt} : {}),
        });
      } else if (entry.type === 'delete') {
        const baseServerUpdatedAt = serializeTimestampToIso(entry.baseServerUpdatedAt);
        ops.push({
          id,
          type: 'delete',
          localUpdatedAt,
          ...(baseServerUpdatedAt ? {baseServerUpdatedAt} : {}),
        });
      } else if (entry.type === 'follow_up' && entry.followUp && typeof entry.followUp === 'object') {
        const fuRaw = entry.followUp as Record<string, unknown>;
        const entryRaw =
          fuRaw.entry && typeof fuRaw.entry === 'object'
            ? (fuRaw.entry as Record<string, unknown>)
            : null;
        if (!entryRaw) continue;
        const recordedAt = serializeTimestampToIso(entryRaw.recordedAt);
        if (!recordedAt) continue;
        const fuId = toSafeDocumentId(
          typeof entryRaw.id === 'string' ? entryRaw.id : undefined,
          'fu',
        );
        const note = clampString(fuRaw.note ?? entryRaw.note, 2000);
        const nextFollowUpDate = normalizeIsoDate(
          fuRaw.nextFollowUpDate ?? entryRaw.nextFollowUpDate,
        );
        ops.push({
          id,
          type: 'follow_up',
          localUpdatedAt,
          followUp: {
            entry: {
              id: fuId,
              recordedAt,
              ...(note ? {note} : {}),
              ...(nextFollowUpDate ? {nextFollowUpDate} : {}),
            },
            ...(note ? {note} : {}),
            ...(nextFollowUpDate ? {nextFollowUpDate} : {}),
          },
        });
      } else if (entry.type === 'schedule_follow_up') {
        const nextFollowUpDate = normalizeIsoDate(entry.nextFollowUpDate);
        ops.push({
          id,
          type: 'schedule_follow_up',
          localUpdatedAt,
          ...(nextFollowUpDate ? {nextFollowUpDate} : {}),
        });
      } else if (entry.type === 'resolve_follow_up') {
        ops.push({
          id,
          type: 'resolve_follow_up',
          localUpdatedAt,
          resolved: Boolean(entry.resolved),
        });
      }
    }
    return ops;
  } catch {
    return [];
  }
}

export function writePendingSyncOps(
  uid: string,
  ops: PendingSyncOperation[],
  storageOverride?: StorageLike,
): void {
  const storage = getSafeStorage(storageOverride);
  if (!storage || !uid) return;
  try {
    storage.setItem(getUserScopedStorageKeys(uid).pendingSyncKey, JSON.stringify(ops));
  } catch {
    // Ignore storage quota errors
  }
}

export function chunkIntoBatches<T>(items: readonly T[], maxBatchSize = 400): T[][] {
  if (maxBatchSize <= 0) {
    throw new Error('maxBatchSize must be positive');
  }
  const batches: T[][] = [];
  for (let i = 0; i < items.length; i += maxBatchSize) {
    batches.push(items.slice(i, i + maxBatchSize));
  }
  return batches;
}
