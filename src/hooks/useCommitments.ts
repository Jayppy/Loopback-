import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {INITIAL_COMMITMENTS} from '../data/sampleCommitments';
import {
  firebaseDb,
  firestorePersistenceMode,
  testFirestoreConnection,
} from '../lib/firebase';
import {
  ClientValidationError,
  formatUserFriendlySyncError,
  isOfflineOrNetworkError,
  isPermissionDeniedError,
} from '../services/firestoreError';
import {
  SnapshotMetadataInfo,
  createCommitmentDoc,
  deleteCommitmentDoc,
  fetchServerCommitmentsForReconcile,
  recordFollowUpDoc,
  replaceCommitmentsWithSampleData,
  resolveFollowUpDoc,
  resolveMigrationConflict,
  runSafeMigrationForUser,
  saveNotificationPreferencesDoc,
  saveNotificationStateDoc,
  saveThemePreferenceDoc,
  scheduleFollowUpDoc,
  subscribeToCommitments,
  subscribeToNotificationPreferences,
  subscribeToNotificationState,
  subscribeToUserPreferences,
  toggleCommitmentStatusDoc,
  updateCommitmentDoc,
  upsertReconciledCommitmentDoc,
} from '../services/firestoreRepository';
import {
  extractLocalMigrationData,
  getUserScopedStorageKeys,
  readPendingSyncOps,
  writePendingSyncOps,
} from '../services/firestoreSerialization';
import {
  applyPendingOpsToCommitments,
  enqueuePendingOp,
  mergeFollowUpIntoCommitment,
  reconcilePendingSyncQueue,
  removeMatchingPendingOp,
  shouldRunAutomaticBrowserNotifications,
} from '../services/firestoreSyncCore';
import {
  CloudSyncStatus,
  Commitment,
  CommitmentCategory,
  CommitmentDirection,
  CommitmentPriority,
  DashboardMetrics,
  NotificationItem,
  NotificationPreferences,
  NotificationStateRecord,
  PendingFollowUpPayload,
  PendingSyncOperation,
  ThemeMode,
  UserPreferencesDoc,
} from '../types/commitment';
import {
  BrowserNotificationPermission,
  detectBrowserNotificationSupport,
  dispatchBrowserNotification,
  readBrowserPermissionSafe,
} from '../utils/browserNotifications';
import {
  getLocalDayDelta,
  getLocalTodayIsoDate,
  getMsUntilNextLocalMidnight,
  parseLocalCalendarDate,
  validateOptionalCalendarDate,
  validateRequiredDueDate,
} from '../utils/dateValidation';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  generateRemindersFromCommitments,
} from '../utils/notificationEngine';
import {useOnlineStatus} from './useOnlineStatus';

export type {BrowserNotificationPermission};

const EMPTY_NOTIFICATION_STATE: NotificationStateRecord = {
  readIds: [],
  dismissedIds: [],
  browserNotifiedIds: [],
};

export interface CreateCommitmentInput {
  title: string;
  direction: CommitmentDirection;
  personName: string;
  personContext?: string;
  dueDate: string;
  category: CommitmentCategory;
  priority: CommitmentPriority;
  notes?: string;
}

export interface RecordFollowUpOptions {
  note?: string;
  nextFollowUpDate?: string;
}

export function getTodayIsoDate(): string {
  return getLocalTodayIsoDate();
}

export function getDayDelta(dueDate: string, referenceDate: Date = new Date()): number {
  return getLocalDayDelta(dueDate, referenceDate) ?? Number.POSITIVE_INFINITY;
}

export function formatRelativeDue(
  dueDate: string,
  referenceDate: Date = new Date(),
): {
  label: string;
  urgency: 'overdue' | 'today' | 'soon' | 'upcoming';
} {
  const delta = getDayDelta(dueDate, referenceDate);
  if (!Number.isFinite(delta)) {
    return {label: 'No due date', urgency: 'upcoming'};
  }
  if (delta < -1) {
    return {label: `${Math.abs(delta)}d overdue`, urgency: 'overdue'};
  }
  if (delta === -1) {
    return {label: 'Yesterday · Overdue', urgency: 'overdue'};
  }
  if (delta === 0) {
    return {label: 'Due Today', urgency: 'today'};
  }
  if (delta === 1) {
    return {label: 'Tomorrow', urgency: 'soon'};
  }
  if (delta <= 5) {
    return {label: `In ${delta} days`, urgency: 'soon'};
  }
  const parsed = parseLocalCalendarDate(dueDate);
  if (!parsed) {
    return {label: 'No due date', urgency: 'upcoming'};
  }
  const formatted = parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
  return {label: formatted, urgency: 'upcoming'};
}

function readBrowserPermission(): BrowserNotificationPermission {
  return readBrowserPermissionSafe();
}

export function useCommitments(userId: string) {
  const isOnline = useOnlineStatus();
  const keys = useMemo(() => getUserScopedStorageKeys(userId), [userId]);

  const initialLocal = useMemo(() => extractLocalMigrationData(userId), [userId]);

  const [cloudCommitments, setCloudCommitments] = useState<Commitment[]>(
    () => initialLocal.commitments,
  );
  const [pendingOps, setPendingOps] = useState<PendingSyncOperation[]>(() =>
    readPendingSyncOps(userId),
  );
  const commitments = useMemo(
    () => applyPendingOpsToCommitments(cloudCommitments, pendingOps),
    [cloudCommitments, pendingOps],
  );

  const [notificationPrefs, setNotificationPrefs] = useState<NotificationPreferences>(
    () => initialLocal.notificationPrefs ?? DEFAULT_NOTIFICATION_PREFERENCES,
  );
  const [notificationState, setNotificationState] = useState<NotificationStateRecord>(
    () => initialLocal.notificationState ?? EMPTY_NOTIFICATION_STATE,
  );
  const [userPrefsDoc, setUserPrefsDoc] = useState<UserPreferencesDoc | null>(null);
  const [browserPermission, setBrowserPermission] = useState<BrowserNotificationPermission>(
    readBrowserPermission,
  );

  // Real-time sync & migration tracking
  const cloudEnabled = Boolean(firebaseDb);
  const [isLoadingCloud, setIsLoadingCloud] = useState<boolean>(cloudEnabled);
  const [hasLoadedCommitments, setHasLoadedCommitments] = useState<boolean>(!cloudEnabled);
  const [hasLoadedNotifPrefs, setHasLoadedNotifPrefs] = useState<boolean>(!cloudEnabled);
  const [hasLoadedNotifState, setHasLoadedNotifState] = useState<boolean>(!cloudEnabled);
  const [notifStateFromServer, setNotifStateFromServer] = useState<boolean>(!cloudEnabled);

  const [pendingMeta, setPendingMeta] = useState<{
    commitments: SnapshotMetadataInfo;
    preferences: SnapshotMetadataInfo;
    notifPrefs: SnapshotMetadataInfo;
    notifState: SnapshotMetadataInfo;
  }>({
    commitments: {hasPendingWrites: false, fromCache: true},
    preferences: {hasPendingWrites: false, fromCache: true},
    notifPrefs: {hasPendingWrites: false, fromCache: true},
    notifState: {hasPendingWrites: false, fromCache: true},
  });
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [isPermissionBlocked, setIsPermissionBlocked] = useState<boolean>(false);
  const [syncGeneration, setSyncGeneration] = useState<number>(0);

  const [migrationStatus, setMigrationStatus] = useState<CloudSyncStatus['migrationStatus']>(
    cloudEnabled ? 'idle' : 'completed',
  );
  const [migrationError, setMigrationError] = useState<string | null>(null);
  const [migrationConflict, setMigrationConflict] =
    useState<CloudSyncStatus['migrationConflict']>(null);

  const [localDateKey, setLocalDateKey] = useState<string>(() => getLocalTodayIsoDate());

  const migrationInFlightRef = useRef(false);
  const reconcileInFlightRef = useRef(false);
  const inFlightDirectWritesRef = useRef(0);
  const autoNotifyInFlightRef = useRef(false);
  const inFlightNotifyIdsRef = useRef<Set<string>>(new Set());
  const failedNotifyIdsRef = useRef<Set<string>>(new Set());
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Refresh local calendar date & browser permission on foreground resume and local midnight
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const syncDateAndPermission = () => {
      const todayKey = getLocalTodayIsoDate();
      setLocalDateKey((prev) => (prev === todayKey ? prev : todayKey));
      setBrowserPermission(readBrowserPermissionSafe());
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        syncDateAndPermission();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', syncDateAndPermission);
    const midnightTimer = window.setTimeout(
      syncDateAndPermission,
      getMsUntilNextLocalMidnight(),
    );

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', syncDateAndPermission);
      window.clearTimeout(midnightTimer);
    };
  }, [localDateKey]);

  const isOnlineRef = useRef(isOnline);
  isOnlineRef.current = isOnline;

  const isPermissionBlockedRef = useRef(isPermissionBlocked);
  isPermissionBlockedRef.current = isPermissionBlocked;

  const cloudCommitmentsRef = useRef(cloudCommitments);
  cloudCommitmentsRef.current = cloudCommitments;

  const pendingOpsRef = useRef(pendingOps);
  pendingOpsRef.current = pendingOps;

  const commitmentsRef = useRef(commitments);
  commitmentsRef.current = commitments;

  const notificationPrefsRef = useRef(notificationPrefs);
  notificationPrefsRef.current = notificationPrefs;

  const notificationStateRef = useRef(notificationState);
  notificationStateRef.current = notificationState;

  const updatePendingOps = useCallback(
    (updater: (prev: PendingSyncOperation[]) => PendingSyncOperation[]) => {
      setPendingOps((prev) => {
        const next = updater(prev);
        pendingOpsRef.current = next;
        writePendingSyncOps(userId, next);
        return next;
      });
    },
    [userId],
  );

  // Passive local recovery backup per userId (never triggers Firestore writes)
  useEffect(() => {
    try {
      localStorage.setItem(keys.commitmentsKey, JSON.stringify(commitments));
    } catch {
      // Ignore storage quota errors
    }
  }, [commitments, keys.commitmentsKey]);

  useEffect(() => {
    try {
      localStorage.setItem(keys.notifPrefsKey, JSON.stringify(notificationPrefs));
    } catch {
      // Ignore storage quota errors
    }
  }, [notificationPrefs, keys.notifPrefsKey]);

  useEffect(() => {
    try {
      localStorage.setItem(keys.notifStateKey, JSON.stringify(notificationState));
    } catch {
      // Ignore storage quota errors
    }
  }, [notificationState, keys.notifStateKey]);

  const handleCloudMutationError = useCallback((error: unknown) => {
    if (error instanceof ClientValidationError) {
      setSyncError(error.message);
      return;
    }
    if (isOfflineOrNetworkError(error) || !isOnlineRef.current) {
      setSyncError(null);
      return;
    }
    if (isPermissionDeniedError(error)) {
      setIsPermissionBlocked(true);
    }
    setSyncError(formatUserFriendlySyncError(error));
  }, []);

  const executeMigration = useCallback(async () => {
    if (!cloudEnabled || migrationInFlightRef.current) return;
    const browserOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (!isOnlineRef.current || browserOffline) {
      setMigrationStatus('idle');
      setMigrationError(null);
      return;
    }

    migrationInFlightRef.current = true;
    setMigrationStatus('migrating');
    setMigrationError(null);

    try {
      const outcome = await runSafeMigrationForUser(userId);
      if (outcome.status === 'already_completed' || outcome.status === 'completed') {
        setMigrationStatus('completed');
        setMigrationConflict(null);
        setSyncError(null);
        setIsPermissionBlocked(false);
      } else if (outcome.status === 'conflict') {
        setMigrationStatus('conflict');
        setMigrationConflict(outcome.conflict);
        setIsPermissionBlocked(false);
      }
    } catch (error) {
      if (isOfflineOrNetworkError(error) || !isOnlineRef.current) {
        setMigrationStatus('idle');
        setMigrationError(null);
      } else {
        if (isPermissionDeniedError(error)) {
          setIsPermissionBlocked(true);
        }
        setMigrationStatus('error');
        setMigrationError(formatUserFriendlySyncError(error));
      }
    } finally {
      migrationInFlightRef.current = false;
    }
  }, [cloudEnabled, userId]);

  const reconcilePendingOps = useCallback(async () => {
    const browserOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (
      !cloudEnabled ||
      !isOnlineRef.current ||
      browserOffline ||
      isPermissionBlockedRef.current ||
      reconcileInFlightRef.current ||
      pendingOpsRef.current.length === 0
    ) {
      return;
    }

    reconcileInFlightRef.current = true;
    try {
      const serverDocs = await fetchServerCommitmentsForReconcile(userId);
      const snapshotOps = pendingOpsRef.current;
      const result = await reconcilePendingSyncQueue(snapshotOps, serverDocs, {
        upsertCommitment: (commitment, existingServerDoc) =>
          upsertReconciledCommitmentDoc(userId, commitment, existingServerDoc),
        deleteCommitment: (id) => deleteCommitmentDoc(userId, id),
        applyFollowUp: (id, followUp) => {
          const base =
            serverDocs.find((d) => d.id === id) ??
            commitmentsRef.current.find((d) => d.id === id);
          if (!base) return Promise.resolve();
          return recordFollowUpDoc(userId, base, {
            id: followUp.entry.id,
            recordedAt: followUp.entry.recordedAt,
            note: followUp.note,
            nextFollowUpDate: followUp.nextFollowUpDate,
          });
        },
        scheduleFollowUp: (id, nextFollowUpDate) =>
          scheduleFollowUpDoc(userId, id, nextFollowUpDate),
        resolveFollowUp: (id, resolved) => resolveFollowUpDoc(userId, id, resolved),
      });

      const processedSet = new Set(snapshotOps);
      updatePendingOps((current) => {
        const newlyQueued = current.filter((op) => !processedSet.has(op));
        return [...result.remainingOps, ...newlyQueued];
      });

      if (result.failedError) {
        handleCloudMutationError(result.failedError);
      } else {
        setSyncError(null);
        setLastSyncedAt(new Date().toISOString());
      }
    } catch (error) {
      handleCloudMutationError(error);
    } finally {
      reconcileInFlightRef.current = false;
    }
  }, [cloudEnabled, handleCloudMutationError, updatePendingOps, userId]);

  // Attach real-time Firestore listeners & run initial idempotent migration when online
  useEffect(() => {
    if (!cloudEnabled) {
      setIsLoadingCloud(false);
      setHasLoadedCommitments(true);
      setHasLoadedNotifPrefs(true);
      setHasLoadedNotifState(true);
      setNotifStateFromServer(true);
      return;
    }

    let cancelled = false;
    setIsLoadingCloud(true);
    setHasLoadedCommitments(false);
    setHasLoadedNotifPrefs(false);
    setHasLoadedNotifState(false);
    setNotifStateFromServer(false);
    setSyncError(null);
    setIsPermissionBlocked(false);

    const recordMeta = (
      slice: 'commitments' | 'preferences' | 'notifPrefs' | 'notifState',
      meta: SnapshotMetadataInfo,
    ) => {
      if (cancelled) return;
      setPendingMeta((prev) => ({...prev, [slice]: meta}));
      if (!meta.hasPendingWrites && !meta.fromCache) {
        setLastSyncedAt(new Date().toISOString());
        setSyncError(null);
        setIsPermissionBlocked(false);
      }
    };

    const handleSnapshotError = (error: Error) => {
      if (cancelled) return;
      setIsLoadingCloud(false);
      if (isOfflineOrNetworkError(error) || !isOnlineRef.current) {
        setSyncError(null);
        return;
      }
      if (isPermissionDeniedError(error)) {
        setIsPermissionBlocked(true);
      }
      setSyncError(formatUserFriendlySyncError(error));
    };

    const unsubCommitments = subscribeToCommitments(
      userId,
      (items, meta) => {
        if (cancelled) return;
        setCloudCommitments(items);
        setIsLoadingCloud(false);
        setHasLoadedCommitments(true);
        recordMeta('commitments', meta);
      },
      handleSnapshotError,
    );

    const unsubUserPrefs = subscribeToUserPreferences(
      userId,
      (prefs, meta) => {
        if (cancelled) return;
        setUserPrefsDoc(prefs);
        if (prefs?.migrationCompletedAt) {
          setMigrationStatus('completed');
          setMigrationConflict(null);
          setMigrationError(null);
        }
        recordMeta('preferences', meta);
      },
      handleSnapshotError,
    );

    const unsubNotifPrefs = subscribeToNotificationPreferences(
      userId,
      (prefs, meta) => {
        if (cancelled) return;
        if (prefs) {
          setNotificationPrefs(prefs);
        }
        setHasLoadedNotifPrefs(true);
        recordMeta('notifPrefs', meta);
      },
      handleSnapshotError,
    );

    const unsubNotifState = subscribeToNotificationState(
      userId,
      (state, meta) => {
        if (cancelled) return;
        if (state) {
          setNotificationState(state);
        }
        setHasLoadedNotifState(true);
        if (!meta.fromCache) {
          setNotifStateFromServer(true);
        }
        recordMeta('notifState', meta);
      },
      handleSnapshotError,
    );

    const browserOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (isOnlineRef.current && !browserOffline) {
      void executeMigration();
    }

    return () => {
      cancelled = true;
      unsubCommitments();
      unsubUserPrefs();
      unsubNotifPrefs();
      unsubNotifState();
    };
  }, [cloudEnabled, userId, executeMigration, syncGeneration]);

  // Automatically defer/resume migration and reconcile pending queue when returning online
  useEffect(() => {
    if (!cloudEnabled || !isOnline || isPermissionBlocked) return;
    if (migrationStatus === 'idle' || migrationStatus === 'error') {
      void executeMigration();
      return;
    }

    if (
      migrationStatus === 'completed' &&
      pendingOpsRef.current.length > 0 &&
      inFlightDirectWritesRef.current === 0
    ) {
      void reconcilePendingOps();
    } else {
      void testFirestoreConnection(userId).then((status) => {
        if (status === 'connected') {
          setSyncError(null);
        }
      });
    }
  }, [
    cloudEnabled,
    isOnline,
    isPermissionBlocked,
    migrationStatus,
    syncGeneration,
    executeMigration,
    reconcilePendingOps,
    userId,
  ]);

  const retrySyncAndMigration = useCallback(async () => {
    if (!cloudEnabled) return;
    setSyncError(null);
    setMigrationError(null);
    setIsPermissionBlocked(false);
    isPermissionBlockedRef.current = false;
    setSyncGeneration((prev) => prev + 1);

    if (isOnlineRef.current) {
      if (migrationStatus !== 'completed') {
        await executeMigration();
      }
      if (pendingOpsRef.current.length > 0) {
        await reconcilePendingOps();
      }
    }
  }, [cloudEnabled, executeMigration, migrationStatus, reconcilePendingOps]);

  const resolveConflict = useCallback(
    async (strategy: 'keep_cloud' | 'merge_local') => {
      if (!cloudEnabled || !migrationConflict) return;
      setMigrationStatus('migrating');
      setMigrationError(null);
      try {
        await resolveMigrationConflict(userId, strategy, migrationConflict);
        setMigrationStatus('completed');
        setMigrationConflict(null);
      } catch (error) {
        if (isOfflineOrNetworkError(error) || !isOnlineRef.current) {
          setMigrationStatus('idle');
          setMigrationError(null);
        } else {
          if (isPermissionDeniedError(error)) {
            setIsPermissionBlocked(true);
          }
          setMigrationStatus('error');
          setMigrationError(formatUserFriendlySyncError(error));
        }
      }
    },
    [cloudEnabled, migrationConflict, userId],
  );

  const referenceDate = useMemo(
    () => parseLocalCalendarDate(localDateKey) ?? new Date(),
    [localDateKey],
  );

  // Deterministically compute active reminders from live commitments + preferences
  const generatedReminders = useMemo(
    () => generateRemindersFromCommitments(commitments, notificationPrefs, referenceDate),
    [commitments, notificationPrefs, referenceDate],
  );

  const notifications: NotificationItem[] = useMemo(() => {
    if (!notificationPrefs.inAppReminders) return [];

    const readSet = new Set(notificationState.readIds);
    const dismissedSet = new Set(notificationState.dismissedIds);

    return generatedReminders
      .filter((r) => !dismissedSet.has(r.id))
      .map((r) => ({
        id: r.id,
        title: r.title,
        message: r.message,
        reasonLabel: r.reasonLabel,
        eventDate: r.eventDate,
        read: readSet.has(r.id),
        commitmentId: r.commitmentId,
        targetRoute: r.targetRoute,
        type: r.type,
      }));
  }, [generatedReminders, notificationPrefs.inAppReminders, notificationState]);

  const dismissedCount = useMemo(() => {
    if (!notificationPrefs.inAppReminders) return 0;
    const activeIds = new Set(generatedReminders.map((r) => r.id));
    return notificationState.dismissedIds.filter((id) => activeIds.has(id)).length;
  }, [generatedReminders, notificationPrefs.inAppReminders, notificationState.dismissedIds]);

  // Trigger Service Worker / Browser notifications only after cloud notification state has loaded
  useEffect(() => {
    const allowed = shouldRunAutomaticBrowserNotifications({
      inAppReminders: notificationPrefs.inAppReminders,
      browserNotifications: notificationPrefs.browserNotifications,
      browserPermission,
      cloudEnabled,
      isPermissionBlocked,
      isOnline,
      hasLoadedCommitments,
      hasLoadedNotifPrefs,
      hasLoadedNotifState,
      notifStateFromServer,
    });
    if (!allowed || autoNotifyInFlightRef.current) {
      return;
    }

    const notifiedSet = new Set(notificationState.browserNotifiedIds);
    const pendingUnread = notifications.filter(
      (n) =>
        !n.read &&
        !notifiedSet.has(n.id) &&
        !inFlightNotifyIdsRef.current.has(n.id) &&
        !failedNotifyIdsRef.current.has(n.id),
    );
    if (pendingUnread.length === 0) return;

    const pendingIds = pendingUnread.map((n) => n.id);
    for (const id of pendingIds) {
      inFlightNotifyIdsRef.current.add(id);
    }
    autoNotifyInFlightRef.current = true;

    const payload =
      pendingUnread.length === 1
        ? {
            title: `Loopback: ${pendingUnread[0].title}`,
            body: pendingUnread[0].message,
            icon: '/pwa-192x192.png',
            badge: '/pwa-192x192.png',
            tag: pendingUnread[0].id,
            data: {route: pendingUnread[0].targetRoute},
          }
        : {
            title: `Loopback: ${pendingUnread.length} reminders need attention`,
            body: pendingUnread
              .slice(0, 2)
              .map((n) => n.message)
              .join(' '),
            icon: '/pwa-192x192.png',
            badge: '/pwa-192x192.png',
            tag: 'loopback-reminder-batch',
            data: {route: 'notifications'},
          };

    void dispatchBrowserNotification(payload)
      .then((result) => {
        if (!isMountedRef.current) return;
        if (!result.delivered) {
          for (const id of pendingIds) {
            failedNotifyIdsRef.current.add(id);
          }
          return;
        }

        const latestState = notificationStateRef.current;
        const activeIds = new Set(generatedReminders.map((r) => r.id));
        const mergedNotified = Array.from(
          new Set([
            ...latestState.browserNotifiedIds.filter((id) => activeIds.has(id)),
            ...pendingIds,
          ]),
        );
        const nextState: NotificationStateRecord = {
          ...latestState,
          browserNotifiedIds: mergedNotified,
        };

        setNotificationState(nextState);
        if (cloudEnabled && !isPermissionBlocked) {
          void saveNotificationStateDoc(userId, nextState).catch(handleCloudMutationError);
        }
      })
      .finally(() => {
        for (const id of pendingIds) {
          inFlightNotifyIdsRef.current.delete(id);
        }
        autoNotifyInFlightRef.current = false;
      });
  }, [
    notifications,
    generatedReminders,
    notificationPrefs.inAppReminders,
    notificationPrefs.browserNotifications,
    browserPermission,
    notificationState,
    cloudEnabled,
    isPermissionBlocked,
    isOnline,
    hasLoadedCommitments,
    hasLoadedNotifPrefs,
    hasLoadedNotifState,
    notifStateFromServer,
    handleCloudMutationError,
    userId,
  ]);

  const toggleStatus = useCallback(
    (id: string) => {
      const target = commitmentsRef.current.find((item) => item.id === id);
      if (!target) return;

      const nowIso = new Date().toISOString();
      const nextStatus = target.status === 'open' ? 'completed' : 'open';
      const completedAt = nextStatus === 'completed' ? nowIso : undefined;
      const updatedItem: Commitment = {
        ...target,
        status: nextStatus,
        completedAt,
      };

      if (!cloudEnabled) {
        setCloudCommitments((prev) => prev.map((item) => (item.id === id ? updatedItem : item)));
        return;
      }

      const baseServerUpdatedAt = cloudCommitmentsRef.current.find(
        (c) => c.id === id,
      )?.updatedAt;
      const op: PendingSyncOperation = {
        id,
        type: 'upsert',
        commitment: updatedItem,
        localUpdatedAt: nowIso,
        ...(baseServerUpdatedAt ? {baseServerUpdatedAt} : {}),
      };
      updatePendingOps((prev) => enqueuePendingOp(prev, op));

      if (isPermissionBlocked || !isOnlineRef.current) {
        return;
      }

      inFlightDirectWritesRef.current += 1;
      void toggleCommitmentStatusDoc(userId, target, completedAt)
        .then(() => {
          updatePendingOps((prev) => removeMatchingPendingOp(prev, op));
          setSyncError(null);
        })
        .catch(handleCloudMutationError)
        .finally(() => {
          inFlightDirectWritesRef.current = Math.max(0, inFlightDirectWritesRef.current - 1);
        });
    },
    [cloudEnabled, handleCloudMutationError, isPermissionBlocked, updatePendingOps, userId],
  );

  const recordFollowUp = useCallback(
    (id: string, options?: RecordFollowUpOptions) => {
      const target = commitmentsRef.current.find((item) => item.id === id);
      if (!target) return;

      const dateCheck = validateOptionalCalendarDate(options?.nextFollowUpDate);
      if (!dateCheck.valid) {
        setSyncError(dateCheck.error);
        return;
      }

      const nowIso = new Date().toISOString();
      const trimmedNote = options?.note?.trim().slice(0, 2000) || undefined;
      const nextDate = dateCheck.date;
      const entryId = `fu-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const followUp: PendingFollowUpPayload = {
        entry: {
          id: entryId,
          recordedAt: nowIso,
          ...(trimmedNote ? {note: trimmedNote} : {}),
          ...(nextDate ? {nextFollowUpDate: nextDate} : {}),
        },
        ...(trimmedNote ? {note: trimmedNote} : {}),
        ...(nextDate ? {nextFollowUpDate: nextDate} : {}),
      };

      if (!cloudEnabled) {
        setCloudCommitments((prev) =>
          prev.map((item) =>
            item.id === id ? mergeFollowUpIntoCommitment(item, followUp).nextCommitment : item,
          ),
        );
        return;
      }

      const op: PendingSyncOperation = {
        id,
        type: 'follow_up',
        followUp,
        localUpdatedAt: nowIso,
      };
      updatePendingOps((prev) => enqueuePendingOp(prev, op));

      if (isPermissionBlocked || !isOnlineRef.current) {
        return;
      }

      inFlightDirectWritesRef.current += 1;
      void recordFollowUpDoc(userId, target, {
        id: entryId,
        recordedAt: nowIso,
        note: trimmedNote,
        nextFollowUpDate: nextDate,
      })
        .then(() => {
          updatePendingOps((prev) => removeMatchingPendingOp(prev, op));
          setSyncError(null);
        })
        .catch(handleCloudMutationError)
        .finally(() => {
          inFlightDirectWritesRef.current = Math.max(0, inFlightDirectWritesRef.current - 1);
        });
    },
    [cloudEnabled, handleCloudMutationError, isPermissionBlocked, updatePendingOps, userId],
  );

  const scheduleFollowUp = useCallback(
    (id: string, nextFollowUpDate?: string) => {
      const dateCheck = validateOptionalCalendarDate(nextFollowUpDate);
      if (!dateCheck.valid) {
        setSyncError(dateCheck.error);
        return;
      }

      const cleanDate = dateCheck.date;
      if (!cloudEnabled) {
        setCloudCommitments((prev) =>
          prev.map((item) =>
            item.id === id
              ? {
                  ...item,
                  nextFollowUpDate: cleanDate,
                  followUpResolved: false,
                }
              : item,
          ),
        );
        return;
      }

      const nowIso = new Date().toISOString();
      const op: PendingSyncOperation = {
        id,
        type: 'schedule_follow_up',
        ...(cleanDate ? {nextFollowUpDate: cleanDate} : {}),
        localUpdatedAt: nowIso,
      };
      updatePendingOps((prev) => enqueuePendingOp(prev, op));

      if (isPermissionBlocked || !isOnlineRef.current) {
        return;
      }

      inFlightDirectWritesRef.current += 1;
      void scheduleFollowUpDoc(userId, id, cleanDate)
        .then(() => {
          updatePendingOps((prev) => removeMatchingPendingOp(prev, op));
          setSyncError(null);
        })
        .catch(handleCloudMutationError)
        .finally(() => {
          inFlightDirectWritesRef.current = Math.max(0, inFlightDirectWritesRef.current - 1);
        });
    },
    [cloudEnabled, handleCloudMutationError, isPermissionBlocked, updatePendingOps, userId],
  );

  const resolveFollowUp = useCallback(
    (id: string, resolved = true) => {
      if (!cloudEnabled) {
        setCloudCommitments((prev) =>
          prev.map((item) =>
            item.id === id
              ? {
                  ...item,
                  followUpResolved: resolved,
                  nextFollowUpDate: resolved ? undefined : item.nextFollowUpDate,
                }
              : item,
          ),
        );
        return;
      }

      const nowIso = new Date().toISOString();
      const op: PendingSyncOperation = {
        id,
        type: 'resolve_follow_up',
        resolved,
        localUpdatedAt: nowIso,
      };
      updatePendingOps((prev) => enqueuePendingOp(prev, op));

      if (isPermissionBlocked || !isOnlineRef.current) {
        return;
      }

      inFlightDirectWritesRef.current += 1;
      void resolveFollowUpDoc(userId, id, resolved)
        .then(() => {
          updatePendingOps((prev) => removeMatchingPendingOp(prev, op));
          setSyncError(null);
        })
        .catch(handleCloudMutationError)
        .finally(() => {
          inFlightDirectWritesRef.current = Math.max(0, inFlightDirectWritesRef.current - 1);
        });
    },
    [cloudEnabled, handleCloudMutationError, isPermissionBlocked, updatePendingOps, userId],
  );

  const createCommitment = useCallback(
    (input: CreateCommitmentInput): Commitment => {
      const trimmedTitle = input.title.trim().slice(0, 300);
      const trimmedPerson = input.personName.trim().slice(0, 160);
      if (!trimmedTitle || !trimmedPerson) {
        const msg = 'Please enter both the commitment title and the person involved.';
        setSyncError(msg);
        throw new ClientValidationError(msg);
      }

      const dueCheck = validateRequiredDueDate(input.dueDate);
      if (!dueCheck.valid) {
        setSyncError(dueCheck.error);
        throw new ClientValidationError(dueCheck.error);
      }

      const nowIso = new Date().toISOString();
      const id = `cmt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const newItem: Commitment = {
        id,
        title: trimmedTitle,
        direction: input.direction,
        personName: trimmedPerson,
        personContext: input.personContext?.trim().slice(0, 160) || undefined,
        dueDate: dueCheck.date,
        category: input.category,
        priority: input.priority,
        status: 'open',
        notes: input.notes?.trim().slice(0, 4000) || undefined,
        followUpCount: 0,
        createdAt: nowIso,
      };

      if (!cloudEnabled) {
        setCloudCommitments((prev) => [newItem, ...prev]);
        return newItem;
      }

      const op: PendingSyncOperation = {
        id,
        type: 'upsert',
        commitment: newItem,
        localUpdatedAt: nowIso,
      };
      updatePendingOps((prev) => enqueuePendingOp(prev, op));

      if (isPermissionBlocked || !isOnlineRef.current) {
        return newItem;
      }

      inFlightDirectWritesRef.current += 1;
      void createCommitmentDoc(userId, {...input, id, dueDate: dueCheck.date})
        .then(() => {
          updatePendingOps((prev) => removeMatchingPendingOp(prev, op));
          setSyncError(null);
        })
        .catch(handleCloudMutationError)
        .finally(() => {
          inFlightDirectWritesRef.current = Math.max(0, inFlightDirectWritesRef.current - 1);
        });
      return newItem;
    },
    [cloudEnabled, handleCloudMutationError, isPermissionBlocked, updatePendingOps, userId],
  );

  const updateCommitment = useCallback(
    (id: string, updates: Partial<CreateCommitmentInput>) => {
      const target = commitmentsRef.current.find((item) => item.id === id);
      if (!target) return;

      if (updates.title !== undefined && !updates.title.trim()) {
        setSyncError('Please enter a commitment title.');
        return;
      }
      if (updates.personName !== undefined && !updates.personName.trim()) {
        setSyncError('Please enter the person involved.');
        return;
      }

      let validatedDueDate = target.dueDate;
      if (updates.dueDate !== undefined) {
        const dueCheck = validateRequiredDueDate(updates.dueDate);
        if (!dueCheck.valid) {
          setSyncError(dueCheck.error);
          return;
        }
        validatedDueDate = dueCheck.date;
      }

      const nowIso = new Date().toISOString();
      const updatedItem: Commitment = {
        ...target,
        title:
          updates.title !== undefined ? updates.title.trim().slice(0, 300) : target.title,
        direction: updates.direction ?? target.direction,
        personName:
          updates.personName !== undefined
            ? updates.personName.trim().slice(0, 160)
            : target.personName,
        personContext:
          updates.personContext !== undefined
            ? updates.personContext.trim().slice(0, 160) || undefined
            : target.personContext,
        dueDate: validatedDueDate,
        category: updates.category ?? target.category,
        priority: updates.priority ?? target.priority,
        notes:
          updates.notes !== undefined
            ? updates.notes.trim().slice(0, 4000) || undefined
            : target.notes,
      };

      if (!cloudEnabled) {
        setCloudCommitments((prev) => prev.map((item) => (item.id === id ? updatedItem : item)));
        return;
      }

      const baseServerUpdatedAt = cloudCommitmentsRef.current.find(
        (c) => c.id === id,
      )?.updatedAt;
      const op: PendingSyncOperation = {
        id,
        type: 'upsert',
        commitment: updatedItem,
        localUpdatedAt: nowIso,
        ...(baseServerUpdatedAt ? {baseServerUpdatedAt} : {}),
      };
      updatePendingOps((prev) => enqueuePendingOp(prev, op));

      if (isPermissionBlocked || !isOnlineRef.current) {
        return;
      }

      const sanitizedUpdates: Partial<CreateCommitmentInput> = {
        ...updates,
        ...(updates.dueDate !== undefined ? {dueDate: validatedDueDate} : {}),
      };

      inFlightDirectWritesRef.current += 1;
      void updateCommitmentDoc(userId, id, sanitizedUpdates)
        .then(() => {
          updatePendingOps((prev) => removeMatchingPendingOp(prev, op));
          setSyncError(null);
        })
        .catch(handleCloudMutationError)
        .finally(() => {
          inFlightDirectWritesRef.current = Math.max(0, inFlightDirectWritesRef.current - 1);
        });
    },
    [cloudEnabled, handleCloudMutationError, isPermissionBlocked, updatePendingOps, userId],
  );

  const deleteCommitment = useCallback(
    (id: string) => {
      if (!cloudEnabled) {
        setCloudCommitments((prev) => prev.filter((item) => item.id !== id));
        return;
      }

      const nowIso = new Date().toISOString();
      const baseServerUpdatedAt = cloudCommitmentsRef.current.find(
        (c) => c.id === id,
      )?.updatedAt;
      const op: PendingSyncOperation = {
        id,
        type: 'delete',
        localUpdatedAt: nowIso,
        ...(baseServerUpdatedAt ? {baseServerUpdatedAt} : {}),
      };
      updatePendingOps((prev) => enqueuePendingOp(prev, op));

      if (isPermissionBlocked || !isOnlineRef.current) {
        return;
      }

      inFlightDirectWritesRef.current += 1;
      void deleteCommitmentDoc(userId, id)
        .then(() => {
          updatePendingOps((prev) => removeMatchingPendingOp(prev, op));
          setSyncError(null);
        })
        .catch(handleCloudMutationError)
        .finally(() => {
          inFlightDirectWritesRef.current = Math.max(0, inFlightDirectWritesRef.current - 1);
        });
    },
    [cloudEnabled, handleCloudMutationError, isPermissionBlocked, updatePendingOps, userId],
  );

  const resetSampleData = useCallback(() => {
    updatePendingOps(() => []);
    if (!cloudEnabled || isPermissionBlocked || !isOnlineRef.current) {
      setCloudCommitments(INITIAL_COMMITMENTS);
      setNotificationState(EMPTY_NOTIFICATION_STATE);
      return;
    }
    const currentIds = commitmentsRef.current.map((c) => c.id);
    void replaceCommitmentsWithSampleData(userId, currentIds)
      .then(() => setSyncError(null))
      .catch(handleCloudMutationError);
  }, [cloudEnabled, handleCloudMutationError, isPermissionBlocked, updatePendingOps, userId]);

  const persistNotificationState = useCallback(
    (nextState: NotificationStateRecord) => {
      setNotificationState(nextState);
      if (cloudEnabled && !isPermissionBlocked) {
        void saveNotificationStateDoc(userId, nextState).catch(handleCloudMutationError);
      }
    },
    [cloudEnabled, handleCloudMutationError, isPermissionBlocked, userId],
  );

  const markNotificationRead = useCallback(
    (id: string) => {
      const current = notificationStateRef.current;
      if (current.readIds.includes(id)) return;
      const activeIds = new Set(generatedReminders.map((r) => r.id));
      persistNotificationState({
        readIds: [...current.readIds.filter((x) => activeIds.has(x)), id],
        dismissedIds: current.dismissedIds.filter((x) => activeIds.has(x)),
        browserNotifiedIds: current.browserNotifiedIds.filter((x) => activeIds.has(x)),
      });
    },
    [generatedReminders, persistNotificationState],
  );

  const markAllNotificationsRead = useCallback(() => {
    const current = notificationStateRef.current;
    const activeIds = new Set(generatedReminders.map((r) => r.id));
    const merged = new Set(current.readIds.filter((x) => activeIds.has(x)));
    for (const r of generatedReminders) merged.add(r.id);
    persistNotificationState({
      readIds: Array.from(merged),
      dismissedIds: current.dismissedIds.filter((x) => activeIds.has(x)),
      browserNotifiedIds: current.browserNotifiedIds.filter((x) => activeIds.has(x)),
    });
  }, [generatedReminders, persistNotificationState]);

  const dismissNotification = useCallback(
    (id: string) => {
      const current = notificationStateRef.current;
      if (current.dismissedIds.includes(id)) return;
      const activeIds = new Set(generatedReminders.map((r) => r.id));
      persistNotificationState({
        readIds: current.readIds.filter((x) => activeIds.has(x)),
        dismissedIds: [...current.dismissedIds.filter((x) => activeIds.has(x)), id],
        browserNotifiedIds: current.browserNotifiedIds.filter((x) => activeIds.has(x)),
      });
    },
    [generatedReminders, persistNotificationState],
  );

  const restoreDismissedNotifications = useCallback(() => {
    const current = notificationStateRef.current;
    persistNotificationState({
      ...current,
      dismissedIds: [],
    });
  }, [persistNotificationState]);

  const updateNotificationPreferences = useCallback(
    (updater: (prev: NotificationPreferences) => NotificationPreferences) => {
      const next = updater(notificationPrefsRef.current);
      setNotificationPrefs(next);
      if (cloudEnabled && !isPermissionBlocked) {
        void saveNotificationPreferencesDoc(userId, next).catch(handleCloudMutationError);
      }
    },
    [cloudEnabled, handleCloudMutationError, isPermissionBlocked, userId],
  );

  const saveCloudTheme = useCallback(
    (mode: ThemeMode) => {
      if (!cloudEnabled || isPermissionBlocked) return;
      void saveThemePreferenceDoc(userId, mode).catch(handleCloudMutationError);
    },
    [cloudEnabled, handleCloudMutationError, isPermissionBlocked, userId],
  );

  const requestBrowserNotificationPermission =
    useCallback(async (): Promise<BrowserNotificationPermission> => {
      const support = detectBrowserNotificationSupport();
      if (!support.supported) {
        setBrowserPermission('unsupported');
        return 'unsupported';
      }

      const current = readBrowserPermissionSafe();
      if (current === 'granted') {
        setBrowserPermission('granted');
        failedNotifyIdsRef.current.clear();
        updateNotificationPreferences((prev) => ({...prev, browserNotifications: true}));
        return 'granted';
      }

      if (current === 'denied') {
        setBrowserPermission('denied');
        updateNotificationPreferences((prev) => ({...prev, browserNotifications: false}));
        return 'denied';
      }

      if (current === 'unsupported') {
        setBrowserPermission('unsupported');
        return 'unsupported';
      }

      try {
        const result = await Notification.requestPermission();
        setBrowserPermission(result);
        if (result === 'granted') {
          failedNotifyIdsRef.current.clear();
        }
        updateNotificationPreferences((prev) => ({
          ...prev,
          browserNotifications: result === 'granted',
        }));
        return result;
      } catch {
        const updated = readBrowserPermissionSafe();
        setBrowserPermission(updated);
        return updated;
      }
    }, [updateNotificationPreferences]);

  const refreshBrowserPermission = useCallback(() => {
    const current = readBrowserPermissionSafe();
    setBrowserPermission(current);
    if (current === 'granted') {
      failedNotifyIdsRef.current.clear();
    } else if (current === 'denied') {
      updateNotificationPreferences((prev) => ({...prev, browserNotifications: false}));
    }
    return current;
  }, [updateNotificationPreferences]);

  const sendTestBrowserNotification = useCallback(async (): Promise<{
    ok: boolean;
    message: string;
  }> => {
    const result = await dispatchBrowserNotification({
      title: 'Loopback test reminder',
      body: 'Browser reminders are active while Loopback is open.',
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: 'loopback-test-notification',
      data: {route: 'notifications'},
    });

    if (result.delivered) {
      failedNotifyIdsRef.current.clear();
      return {
        ok: true,
        message:
          result.channel === 'service-worker'
            ? 'Test notification sent via app service worker.'
            : 'Test notification sent.',
      };
    }

    return {
      ok: false,
      message:
        result.errorMessage ??
        'Could not display notification—check browser permission and service worker status.',
    };
  }, []);

  const metrics: DashboardMetrics = useMemo(() => {
    const openItems = commitments.filter((c) => c.status === 'open');
    const completedItems = commitments.filter((c) => c.status === 'completed');
    const promisedOpen = openItems.filter((c) => c.direction === 'promised').length;
    const waitingOnOpen = openItems.filter((c) => c.direction === 'waiting_on').length;
    const attentionNeeded = openItems.filter(
      (c) => getDayDelta(c.dueDate, referenceDate) <= 0,
    ).length;
    const total = commitments.length;
    const onTimeRate =
      total > 0
        ? Math.round(
            ((total - openItems.filter((c) => getDayDelta(c.dueDate, referenceDate) < 0).length) /
              total) *
              100,
          )
        : 100;

    return {
      promisedOpen,
      waitingOnOpen,
      attentionNeeded,
      completedTotal: completedItems.length,
      onTimeRate,
    };
  }, [commitments, referenceDate]);

  const unreadNotifications = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications],
  );

  const hasPendingWrites =
    pendingOps.length > 0 ||
    pendingMeta.commitments.hasPendingWrites ||
    pendingMeta.preferences.hasPendingWrites ||
    pendingMeta.notifPrefs.hasPendingWrites ||
    pendingMeta.notifState.hasPendingWrites;

  const fromCache =
    pendingMeta.commitments.fromCache &&
    pendingMeta.preferences.fromCache &&
    pendingMeta.notifPrefs.fromCache &&
    pendingMeta.notifState.fromCache;

  const syncStatus: CloudSyncStatus = useMemo(
    () => ({
      enabled: cloudEnabled,
      isOnline,
      isLoading: isLoadingCloud,
      hasPendingWrites,
      pendingSyncCount: pendingOps.length,
      fromCache,
      lastSyncedAt,
      syncError,
      isPermissionBlocked,
      migrationStatus,
      migrationError,
      migrationConflict,
    }),
    [
      cloudEnabled,
      isOnline,
      isLoadingCloud,
      hasPendingWrites,
      pendingOps.length,
      fromCache,
      lastSyncedAt,
      syncError,
      isPermissionBlocked,
      migrationStatus,
      migrationError,
      migrationConflict,
    ],
  );

  return {
    commitments,
    notifications,
    dismissedNotificationCount: dismissedCount,
    unreadNotifications,
    notificationPreferences: notificationPrefs,
    browserPermission,
    metrics,
    cloudTheme: userPrefsDoc?.theme ?? null,
    syncStatus,
    persistenceMode: firestorePersistenceMode,
    currentLocalDate: localDateKey,
    saveCloudTheme,
    retrySyncAndMigration,
    resolveConflict,
    toggleStatus,
    recordFollowUp,
    scheduleFollowUp,
    resolveFollowUp,
    createCommitment,
    updateCommitment,
    deleteCommitment,
    resetSampleData,
    markNotificationRead,
    markAllNotificationsRead,
    dismissNotification,
    restoreDismissedNotifications,
    updateNotificationPreferences,
    requestBrowserNotificationPermission,
    refreshBrowserPermission,
    sendTestBrowserNotification,
  };
}
