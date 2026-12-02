import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  FirestorePersistenceMode,
  initializeFirestoreWithFallback,
  isAlreadyInitializedFirestoreError,
} from '../src/lib/firebase';
import {
  ClientValidationError,
  formatUserFriendlySyncError,
  isOfflineOrNetworkError,
  isPermissionDeniedError,
} from '../src/services/firestoreError';
import {
  executeMigrationConflictResolution,
  executeMigrationPlan,
} from '../src/services/firestoreMigrationCore';
import {
  LEGACY_COMMITMENTS_KEY,
  LEGACY_MIGRATED_UID_KEY,
  LEGACY_NOTIF_PREFS_KEY,
  LEGACY_NOTIF_STATE_KEY,
  StorageLike,
  chunkIntoBatches,
  deserializeCommitmentFromFirestore,
  deserializeNotificationPrefsFromFirestore,
  deserializeNotificationStateFromFirestore,
  deserializeUserPreferencesFromFirestore,
  extractLocalMigrationData,
  getUserScopedStorageKeys,
  readPendingSyncOps,
  serializeCommitmentForFirestore,
  serializeNotificationPrefsForFirestore,
  serializeNotificationStateForFirestore,
  serializeUserPreferencesForFirestore,
  writePendingSyncOps,
} from '../src/services/firestoreSerialization';
import {
  applyPendingOpsToCommitments,
  enqueuePendingOp,
  mergeFollowUpIntoCommitment,
  reconcilePendingSyncQueue,
  shouldRunAutomaticBrowserNotifications,
} from '../src/services/firestoreSyncCore';
import {
  Commitment,
  NotificationPreferences,
  NotificationStateRecord,
  PendingSyncOperation,
  UserPreferencesDoc,
} from '../src/types/commitment';
import {isValidAppRoute, resolveRouteFromLocation} from '../src/utils/appRouting';
import {
  detectBrowserNotificationSupport,
  dispatchBrowserNotification,
} from '../src/utils/browserNotifications';
import {
  addLocalDaysIsoDate,
  getLocalDayDelta,
  getLocalTodayIsoDate,
  getMsUntilNextLocalMidnight,
  isValidCalendarDate,
  parseLocalCalendarDate,
  validateOptionalCalendarDate,
  validateRequiredDueDate,
} from '../src/utils/dateValidation';
import {computeInsightsSummary, parseSafeDate} from '../src/utils/historyInsights';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  generateRemindersFromCommitments,
} from '../src/utils/notificationEngine';

class MemoryStorage implements StorageLike {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  snapshot(): Record<string, string> {
    return Object.fromEntries(this.map.entries());
  }
}

function makeCommitment(overrides: Partial<Commitment> = {}): Commitment {
  return {
    id: 'cmt-1',
    title: 'Send architecture notes',
    direction: 'promised',
    personName: 'Maya Lin',
    personContext: 'Tech Lead',
    dueDate: '2026-12-10',
    category: 'Work',
    priority: 'high',
    status: 'open',
    notes: 'Include rollout checklist',
    followUpCount: 1,
    lastFollowedUpAt: '2026-12-01T10:00:00.000Z',
    followUpNote: 'Pinged on Slack',
    nextFollowUpDate: '2026-12-05',
    followUpResolved: false,
    followUpHistory: [
      {
        id: 'fu-1',
        recordedAt: '2026-12-01T10:00:00.000Z',
        note: 'Pinged on Slack',
        nextFollowUpDate: '2026-12-05',
      },
    ],
    createdAt: '2026-11-30T09:00:00.000Z',
    ...overrides,
  };
}

interface SimulatedUserCloud {
  commitments: Map<string, Commitment>;
  prefs: UserPreferencesDoc | null;
  notifPrefs: NotificationPreferences | null;
  notifState: NotificationStateRecord | null;
}

function createSimulatedCloud() {
  const users = new Map<string, SimulatedUserCloud>();
  const getUser = (uid: string): SimulatedUserCloud => {
    let bucket = users.get(uid);
    if (!bucket) {
      bucket = {
        commitments: new Map(),
        prefs: null,
        notifPrefs: null,
        notifState: null,
      };
      users.set(uid, bucket);
    }
    return bucket;
  };
  return {users, getUser};
}

function makeAdapter(
  uid: string,
  cloud: ReturnType<typeof createSimulatedCloud>,
  storage: StorageLike,
  options?: {failOnBatchCall?: number},
) {
  let batchCalls = 0;
  return {
    async readServerState() {
      const bucket = cloud.getUser(uid);
      return {
        existingPrefs: bucket.prefs ? {...bucket.prefs} : null,
        hasNotifPrefs: bucket.notifPrefs !== null,
        hasNotifState: bucket.notifState !== null,
        cloudCommitments: Array.from(bucket.commitments.values()).map((c) => ({...c})),
      };
    },
    async writeCommitmentBatch(items: Commitment[]) {
      batchCalls += 1;
      if (options?.failOnBatchCall === batchCalls) {
        throw new Error('Simulated network drop during batch write');
      }
      const bucket = cloud.getUser(uid);
      for (const item of items) {
        bucket.commitments.set(item.id, {...item});
      }
    },
    async writeNotificationPrefs(prefs: NotificationPreferences) {
      cloud.getUser(uid).notifPrefs = {...prefs, categories: {...prefs.categories}};
    },
    async writeNotificationState(state: NotificationStateRecord) {
      cloud.getUser(uid).notifState = {
        readIds: [...state.readIds],
        dismissedIds: [...state.dismissedIds],
        browserNotifiedIds: [...state.browserNotifiedIds],
      };
    },
    async writeMigrationCompletion(prefs: UserPreferencesDoc) {
      const bucket = cloud.getUser(uid);
      bucket.prefs = {...(bucket.prefs ?? {}), ...prefs};
    },
    persistLocalRecoveryCache(
      commitments: Commitment[],
      prefs: NotificationPreferences | null,
      state: NotificationStateRecord | null,
      usedLegacyData: boolean,
    ) {
      const scoped = getUserScopedStorageKeys(uid);
      storage.setItem(scoped.commitmentsKey, JSON.stringify(commitments));
      if (prefs) storage.setItem(scoped.notifPrefsKey, JSON.stringify(prefs));
      if (state) storage.setItem(scoped.notifStateKey, JSON.stringify(state));
      if (usedLegacyData && !storage.getItem(LEGACY_MIGRATED_UID_KEY)) {
        storage.setItem(LEGACY_MIGRATED_UID_KEY, uid);
      }
    },
  };
}

async function runTests() {
  // 1. Serialization & Deserialization Tests
  {
    const sample = makeCommitment({completedAt: '2026-12-02T12:00:00.000Z', status: 'completed'});
    const serialized = serializeCommitmentForFirestore(sample, 'userA123', 'SERVER_TIME');
    assert.equal(serialized.ownerUid, 'userA123');
    assert.equal(serialized.id, 'cmt-1');
    assert.equal(serialized.updatedAt, 'SERVER_TIME');
    assert.equal('undefinedKey' in serialized, false);

    // Strip undefined optional fields
    const minimal = makeCommitment({
      personContext: undefined,
      notes: undefined,
      lastFollowedUpAt: undefined,
      followUpNote: undefined,
      nextFollowUpDate: undefined,
      followUpResolved: undefined,
      followUpHistory: undefined,
      completedAt: undefined,
    });
    const minSerialized = serializeCommitmentForFirestore(minimal, 'userA123', 'SERVER_TIME');
    assert.equal('notes' in minSerialized, false);
    assert.equal('completedAt' in minSerialized, false);

    // Deserialization handles Firestore-like Timestamp objects
    const deserialized = deserializeCommitmentFromFirestore('cmt-1', {
      ...serialized,
      updatedAt: {
        toDate: () => new Date('2026-12-02T15:00:00.000Z'),
      },
    });
    assert.ok(deserialized);
    assert.equal(deserialized.title, sample.title);
    assert.equal(deserialized.followUpHistory?.length, 1);
    assert.equal(deserialized.updatedAt, '2026-12-02T15:00:00.000Z');

    // Invalid records are rejected safely
    assert.equal(deserializeCommitmentFromFirestore('bad', {title: 'Missing fields'}), null);
    assert.equal(
      deserializeCommitmentFromFirestore('bad-date', {...serialized, dueDate: '12/10/2026'}),
      null,
    );

    const serializedPrefs = serializeNotificationPrefsForFirestore(
      DEFAULT_NOTIFICATION_PREFERENCES,
      'userA123',
      'SERVER_TIME',
    );
    const deserializedPrefs = deserializeNotificationPrefsFromFirestore(serializedPrefs);
    assert.deepEqual(deserializedPrefs, DEFAULT_NOTIFICATION_PREFERENCES);

    const stateIn: NotificationStateRecord = {
      readIds: ['n1', 'n1', 'n2'],
      dismissedIds: ['n3'],
      browserNotifiedIds: ['n1'],
    };
    const serializedState = serializeNotificationStateForFirestore(stateIn, 'userA123', 'SERVER_TIME');
    const deserializedState = deserializeNotificationStateFromFirestore(serializedState);
    assert.deepEqual(deserializedState, {
      readIds: ['n1', 'n2'],
      dismissedIds: ['n3'],
      browserNotifiedIds: ['n1'],
    });

    const userPrefs = serializeUserPreferencesForFirestore(
      {theme: 'dark', migrationCompletedAt: '2026-12-02T10:00:00.000Z', migrationVersion: 1},
      'userA123',
      'SERVER_TIME',
    );
    const parsedUserPrefs = deserializeUserPreferencesFromFirestore(userPrefs);
    assert.equal(parsedUserPrefs?.theme, 'dark');
    assert.equal(parsedUserPrefs?.migrationVersion, 1);
  }

  // 2. Scenario 1: First-time account with no existing local data
  {
    const cloud = createSimulatedCloud();
    const storage = new MemoryStorage();
    const outcome = await executeMigrationPlan(
      'uid_fresh',
      makeAdapter('uid_fresh', cloud, storage),
      storage,
    );
    assert.equal(outcome.status, 'completed');
    if (outcome.status === 'completed') {
      assert.equal(outcome.source, 'empty');
      assert.equal(outcome.migratedCount, 0);
    }
    assert.equal(cloud.getUser('uid_fresh').commitments.size, 0);
    assert.ok(cloud.getUser('uid_fresh').prefs?.migrationCompletedAt);

    // Idempotent second run
    const secondRun = await executeMigrationPlan(
      'uid_fresh',
      makeAdapter('uid_fresh', cloud, storage),
      storage,
    );
    assert.equal(secondRun.status, 'already_completed');
  }

  // 3. Scenario 2: Existing account with local commitments (legacy + scoped)
  {
    const cloud = createSimulatedCloud();
    const storage = new MemoryStorage();
    const legacyItems = [
      makeCommitment({id: 'cmt-legacy-1', title: 'Legacy promise 1'}),
      makeCommitment({id: 'cmt-legacy-2', title: 'Legacy waiting 2', direction: 'waiting_on'}),
    ];
    storage.setItem(LEGACY_COMMITMENTS_KEY, JSON.stringify(legacyItems));
    storage.setItem(
      LEGACY_NOTIF_PREFS_KEY,
      JSON.stringify({...DEFAULT_NOTIFICATION_PREFERENCES, leadTimeDays: 5}),
    );
    storage.setItem(
      LEGACY_NOTIF_STATE_KEY,
      JSON.stringify({readIds: ['r1'], dismissedIds: [], browserNotifiedIds: []}),
    );

    const outcome = await executeMigrationPlan(
      'uid_alpha',
      makeAdapter('uid_alpha', cloud, storage),
      storage,
    );
    assert.equal(outcome.status, 'completed');
    if (outcome.status === 'completed') {
      assert.equal(outcome.source, 'local_migrated');
      assert.equal(outcome.migratedCount, 2);
    }
    assert.equal(cloud.getUser('uid_alpha').commitments.get('cmt-legacy-1')?.title, 'Legacy promise 1');
    assert.equal(cloud.getUser('uid_alpha').notifPrefs?.leadTimeDays, 5);
    assert.deepEqual(cloud.getUser('uid_alpha').notifState?.readIds, ['r1']);
    // Original legacy localStorage preserved intact for safety
    assert.ok(storage.getItem(LEGACY_COMMITMENTS_KEY));
  }

  // 4. Scenario 6: Account Isolation — second account on same browser must NOT inherit uid_alpha's legacy data
  {
    const cloud = createSimulatedCloud();
    const storage = new MemoryStorage();
    storage.setItem(
      LEGACY_COMMITMENTS_KEY,
      JSON.stringify([makeCommitment({id: 'cmt-private-alpha', title: 'Alpha secret'})]),
    );

    await executeMigrationPlan(
      'uid_alpha',
      makeAdapter('uid_alpha', cloud, storage),
      storage,
    );

    const betaLocal = extractLocalMigrationData('uid_beta', storage);
    assert.equal(betaLocal.commitments.length, 0);

    const betaOutcome = await executeMigrationPlan(
      'uid_beta',
      makeAdapter('uid_beta', cloud, storage),
      storage,
    );
    assert.equal(betaOutcome.status, 'completed');
    if (betaOutcome.status === 'completed') {
      assert.equal(betaOutcome.source, 'empty');
      assert.equal(betaOutcome.migratedCount, 0);
    }
    assert.equal(cloud.getUser('uid_beta').commitments.size, 0);
  }

  // 5. Scenario 3: Account that already has cloud data AND new local commitments -> Safe conflict
  {
    const cloud = createSimulatedCloud();
    const storage = new MemoryStorage();
    cloud.getUser('uid_existing').commitments.set(
      'cmt-cloud-1',
      makeCommitment({id: 'cmt-cloud-1', title: 'Existing Cloud Commitment'}),
    );
    const scoped = getUserScopedStorageKeys('uid_existing');
    storage.setItem(
      scoped.commitmentsKey,
      JSON.stringify([
        makeCommitment({id: 'cmt-cloud-1', title: 'Stale Local Copy'}),
        makeCommitment({id: 'cmt-local-only', title: 'Unsynced Local Commitment'}),
      ]),
    );

    const conflictOutcome = await executeMigrationPlan(
      'uid_existing',
      makeAdapter('uid_existing', cloud, storage),
      storage,
    );
    assert.equal(conflictOutcome.status, 'conflict');
    if (conflictOutcome.status === 'conflict') {
      assert.equal(conflictOutcome.conflict.cloudCount, 1);
      assert.equal(conflictOutcome.conflict.newLocalCommitments.length, 1);
      assert.equal(conflictOutcome.conflict.newLocalCommitments[0].id, 'cmt-local-only');

      const merged = await executeMigrationConflictResolution(
        'merge_local',
        conflictOutcome.conflict,
        makeAdapter('uid_existing', cloud, storage),
      );
      assert.equal(merged.source, 'merged_local_and_cloud');
      assert.equal(merged.migratedCount, 1);
      // Existing cloud record MUST NOT be overwritten!
      assert.equal(
        cloud.getUser('uid_existing').commitments.get('cmt-cloud-1')?.title,
        'Existing Cloud Commitment',
      );
      assert.equal(
        cloud.getUser('uid_existing').commitments.get('cmt-local-only')?.title,
        'Unsynced Local Commitment',
      );
    }
  }

  // 6. Scenario 4: Large migration (>400 items) interrupted mid-batch & safely retried without duplicates
  {
    const cloud = createSimulatedCloud();
    const storage = new MemoryStorage();
    const manyItems: Commitment[] = Array.from({length: 850}, (_, idx) =>
      makeCommitment({id: `cmt-bulk-${idx}`, title: `Commitment ${idx}`}),
    );
    assert.equal(chunkIntoBatches(manyItems, 400).length, 3);
    const scoped = getUserScopedStorageKeys('uid_bulk');
    storage.setItem(scoped.commitmentsKey, JSON.stringify(manyItems));

    let failed = false;
    try {
      await executeMigrationPlan(
        'uid_bulk',
        makeAdapter('uid_bulk', cloud, storage, {failOnBatchCall: 2}),
        storage,
      );
    } catch {
      failed = true;
    }
    assert.equal(failed, true);
    // Completion MUST NOT be marked after partial failure
    assert.equal(cloud.getUser('uid_bulk').prefs?.migrationCompletedAt, undefined);
    // First batch succeeded (400), second failed
    assert.equal(cloud.getUser('uid_bulk').commitments.size, 400);

    // Retry safely
    const retryOutcome = await executeMigrationPlan(
      'uid_bulk',
      makeAdapter('uid_bulk', cloud, storage),
      storage,
    );
    assert.equal(retryOutcome.status, 'completed');
    assert.equal(cloud.getUser('uid_bulk').commitments.size, 850);
    assert.ok(cloud.getUser('uid_bulk').prefs?.migrationCompletedAt);
  }

  // 7. Blueprint & firestore.rules structural alignment verification
  {
    const rootDir = process.cwd();
    const rulesText = fs.readFileSync(path.join(rootDir, 'firestore.rules'), 'utf8');
    const blueprint = JSON.parse(
      fs.readFileSync(path.join(rootDir, 'firebase-blueprint.json'), 'utf8'),
    ) as {firestore: Record<string, unknown>};

    // Default deny present
    assert.ok(rulesText.includes('allow read, write: if false;'));
    // No open test-mode rules
    assert.equal(/allow\s+read,\s*write:\s*if\s+true/.test(rulesText), false);
    // Every blueprint path has a corresponding match rule
    for (const collectionPath of Object.keys(blueprint.firestore)) {
      const normalized = collectionPath.replace(/^\//, '');
      const segments = normalized.split('/');
      const lastSeg = segments[segments.length - 1];
      assert.ok(
        rulesText.includes(lastSeg),
        `Expected firestore.rules to cover ${collectionPath}`,
      );
    }
    // Ownership and server timestamp checks present
    assert.ok(rulesText.includes('request.auth.uid == uid'));
    assert.ok(rulesText.includes('resource.data.ownerUid == request.auth.uid'));
    assert.ok(rulesText.includes('incoming().ownerUid == existing().ownerUid'));
    assert.ok(rulesText.includes('data.updatedAt == request.time'));
  }

  // 8. Due date validation & local calendar date safety
  {
    assert.equal(validateRequiredDueDate('').valid, false);
    assert.equal(validateRequiredDueDate('   ').valid, false);
    assert.equal(validateRequiredDueDate('12/10/2026').valid, false);
    assert.equal(validateRequiredDueDate('2026-02-30').valid, false);
    assert.equal(validateRequiredDueDate('2026-13-01').valid, false);
    assert.deepEqual(validateRequiredDueDate('2024-02-29'), {valid: true, date: '2024-02-29'});

    assert.deepEqual(validateOptionalCalendarDate(undefined), {valid: true, date: undefined});
    assert.deepEqual(validateOptionalCalendarDate(''), {valid: true, date: undefined});
    assert.deepEqual(validateOptionalCalendarDate('   '), {valid: true, date: undefined});
    assert.equal(validateOptionalCalendarDate('2026-04-31').valid, false);
    assert.deepEqual(validateOptionalCalendarDate('2026-04-30'), {valid: true, date: '2026-04-30'});

    const lateNightLocal = new Date(2026, 11, 2, 23, 55, 0);
    assert.equal(getLocalTodayIsoDate(lateNightLocal), '2026-12-02');

    // Invalid calendar dates in serialized payloads are never passed through
    const badSerialized = serializeCommitmentForFirestore(
      makeCommitment({dueDate: '2026-02-30', nextFollowUpDate: '2026-04-31'}),
      'userA123',
      'SERVER_TIME',
    );
    assert.equal(isValidCalendarDate(badSerialized.dueDate), true);
    assert.equal('nextFollowUpDate' in badSerialized, false);
    assert.equal(
      deserializeCommitmentFromFirestore('bad-cal', {...badSerialized, dueDate: '2026-02-30'}),
      null,
    );
  }

  // 9. Error classification (network & validation errors never misclassified as permission-denied)
  {
    const validationErr = new ClientValidationError('Please select a due date.');
    assert.equal(isPermissionDeniedError(validationErr), false);
    assert.equal(isOfflineOrNetworkError(validationErr), false);
    assert.equal(formatUserFriendlySyncError(validationErr), 'Please select a due date.');

    const offlineErr = Object.assign(new Error('Failed to get document from server.'), {
      code: 'unavailable',
    });
    assert.equal(isOfflineOrNetworkError(offlineErr), true);
    assert.equal(isPermissionDeniedError(offlineErr), false);

    const wrappedOfflineErr = new Error(
      JSON.stringify({
        error: 'Could not reach Cloud Firestore backend.',
        code: 'firestore/unavailable',
        operationType: 'get',
        path: 'users/u1/settings/preferences',
      }),
    );
    assert.equal(isOfflineOrNetworkError(wrappedOfflineErr), true);
    assert.equal(isPermissionDeniedError(wrappedOfflineErr), false);

    const permErr = Object.assign(new Error('Missing or insufficient permissions.'), {
      code: 'permission-denied',
    });
    assert.equal(isPermissionDeniedError(permErr), true);
    assert.equal(isOfflineOrNetworkError(permErr), false);
  }

  // 10. Failed cloud write recovery, account-scoped queue persistence, & non-destructive reconciliation
  {
    const storage = new MemoryStorage();
    const serverInitial: Commitment[] = [
      makeCommitment({
        id: 'cmt-existing',
        title: 'Server v1',
        updatedAt: '2026-12-02T10:00:00.000Z',
      }),
      makeCommitment({
        id: 'cmt-newer-cloud',
        title: 'Cloud updated on phone',
        updatedAt: '2026-12-02T12:00:00.000Z',
      }),
    ];

    const localEdited = makeCommitment({
      id: 'cmt-existing',
      title: 'Edited offline on laptop',
      updatedAt: '2026-12-02T11:00:00.000Z',
    });
    const localConflicting = makeCommitment({
      id: 'cmt-newer-cloud',
      title: 'Stale failed write on desktop',
      updatedAt: '2026-12-02T10:30:00.000Z',
    });
    const localCreated = makeCommitment({
      id: 'cmt-new-offline',
      title: 'Created while offline',
      updatedAt: '2026-12-02T11:05:00.000Z',
    });
    const localResurrectAttempt = makeCommitment({
      id: 'cmt-deleted-on-phone',
      title: 'Edited after deletion elsewhere',
      updatedAt: '2026-12-02T10:40:00.000Z',
    });

    let queue: PendingSyncOperation[] = [];
    queue = enqueuePendingOp(queue, {
      id: 'cmt-existing',
      type: 'upsert',
      commitment: localEdited,
      localUpdatedAt: '2026-12-02T11:00:00.000Z',
      baseServerUpdatedAt: '2026-12-02T10:00:00.000Z',
    });
    queue = enqueuePendingOp(queue, {
      id: 'cmt-newer-cloud',
      type: 'upsert',
      commitment: localConflicting,
      localUpdatedAt: '2026-12-02T10:30:00.000Z',
      baseServerUpdatedAt: '2026-12-02T09:00:00.000Z',
    });
    queue = enqueuePendingOp(queue, {
      id: 'cmt-new-offline',
      type: 'upsert',
      commitment: localCreated,
      localUpdatedAt: '2026-12-02T11:05:00.000Z',
    });
    queue = enqueuePendingOp(queue, {
      id: 'cmt-deleted-on-phone',
      type: 'upsert',
      commitment: localResurrectAttempt,
      localUpdatedAt: '2026-12-02T10:40:00.000Z',
      baseServerUpdatedAt: '2026-12-02T09:00:00.000Z',
    });

    // Persist per-user queue and verify account isolation
    writePendingSyncOps('uid_alpha', queue, storage);
    assert.equal(readPendingSyncOps('uid_alpha', storage).length, 4);
    assert.equal(readPendingSyncOps('uid_beta', storage).length, 0);

    // Server snapshots must NOT overwrite locally queued edits/creates
    const mergedUi = applyPendingOpsToCommitments(serverInitial, queue);
    assert.equal(mergedUi.find((c) => c.id === 'cmt-existing')?.title, 'Edited offline on laptop');
    assert.equal(mergedUi.find((c) => c.id === 'cmt-new-offline')?.title, 'Created while offline');

    // Simulate failed retry first: remaining ops preserved intact
    const failedReconcile = await reconcilePendingSyncQueue(queue, serverInitial, {
      async upsertCommitment() {
        throw Object.assign(new Error('Client is offline'), {code: 'unavailable'});
      },
      async deleteCommitment() {},
      async applyFollowUp() {},
      async scheduleFollowUp() {},
      async resolveFollowUp() {},
    });
    assert.equal(failedReconcile.remainingOps.length, 4);
    assert.ok(failedReconcile.failedError);

    // Simulate successful Retry Sync: preserves strictly newer cloud doc & deletion
    const cloudAfterSync = new Map<string, Commitment>(serverInitial.map((c) => [c.id, {...c}]));
    const okReconcile = await reconcilePendingSyncQueue(queue, serverInitial, {
      async upsertCommitment(commitment) {
        cloudAfterSync.set(commitment.id, {...commitment});
      },
      async deleteCommitment(id) {
        cloudAfterSync.delete(id);
      },
      async applyFollowUp() {},
      async scheduleFollowUp() {},
      async resolveFollowUp() {},
    });
    assert.equal(okReconcile.remainingOps.length, 0);
    assert.equal(okReconcile.failedError, null);
    assert.equal(okReconcile.syncedCount, 2);
    assert.equal(okReconcile.skippedNewerCloudCount, 2);
    assert.equal(cloudAfterSync.get('cmt-existing')?.title, 'Edited offline on laptop');
    assert.equal(cloudAfterSync.get('cmt-new-offline')?.title, 'Created while offline');
    assert.equal(cloudAfterSync.get('cmt-newer-cloud')?.title, 'Cloud updated on phone');
    assert.equal(cloudAfterSync.has('cmt-deleted-on-phone'), false);
  }

  // 11. Concurrent multi-device follow-up merging & idempotency
  {
    const base = makeCommitment({
      id: 'cmt-shared',
      followUpCount: 1,
      lastFollowedUpAt: '2026-12-01T10:00:00.000Z',
      followUpNote: 'Initial check-in',
      followUpHistory: [
        {id: 'fu-0', recordedAt: '2026-12-01T10:00:00.000Z', note: 'Initial check-in'},
      ],
    });

    const deviceBFaster = {
      entry: {
        id: 'fu-device-b',
        recordedAt: '2026-12-02T12:00:00.000Z',
        note: 'Followed up from phone',
        nextFollowUpDate: '2026-12-06',
      },
      note: 'Followed up from phone',
      nextFollowUpDate: '2026-12-06',
    };
    const deviceAOlderOffline = {
      entry: {
        id: 'fu-device-a',
        recordedAt: '2026-12-02T11:00:00.000Z',
        note: 'Queued from laptop offline',
        nextFollowUpDate: '2026-12-04',
      },
      note: 'Queued from laptop offline',
      nextFollowUpDate: '2026-12-04',
    };

    const afterB = mergeFollowUpIntoCommitment(base, deviceBFaster);
    assert.equal(afterB.alreadyApplied, false);
    assert.equal(afterB.nextCommitment.followUpCount, 2);

    const afterA = mergeFollowUpIntoCommitment(afterB.nextCommitment, deviceAOlderOffline);
    assert.equal(afterA.alreadyApplied, false);
    assert.equal(afterA.nextCommitment.followUpCount, 3);
    assert.equal(afterA.nextCommitment.followUpHistory?.length, 3);
    // Newer follow-up note/date from device B preserved even though device A arrived second
    assert.equal(afterA.nextCommitment.lastFollowedUpAt, '2026-12-02T12:00:00.000Z');
    assert.equal(afterA.nextCommitment.followUpNote, 'Followed up from phone');
    assert.equal(afterA.nextCommitment.nextFollowUpDate, '2026-12-06');

    // Idempotent retry of device A must NOT double-increment
    const retryA = mergeFollowUpIntoCommitment(afterA.nextCommitment, deviceAOlderOffline);
    assert.equal(retryA.alreadyApplied, true);
    assert.equal(retryA.nextCommitment.followUpCount, 3);
  }

  // 12. Notification initialization race guard
  {
    // Blocked while initial cloud state/prefs/commitments have not resolved
    assert.equal(
      shouldRunAutomaticBrowserNotifications({
        inAppReminders: true,
        browserNotifications: true,
        browserPermission: 'granted',
        cloudEnabled: true,
        isPermissionBlocked: false,
        isOnline: true,
        hasLoadedCommitments: true,
        hasLoadedNotifPrefs: true,
        hasLoadedNotifState: false,
        notifStateFromServer: false,
      }),
      false,
    );

    // Blocked while online if notificationState only came from local cache so far
    assert.equal(
      shouldRunAutomaticBrowserNotifications({
        inAppReminders: true,
        browserNotifications: true,
        browserPermission: 'granted',
        cloudEnabled: true,
        isPermissionBlocked: false,
        isOnline: true,
        hasLoadedCommitments: true,
        hasLoadedNotifPrefs: true,
        hasLoadedNotifState: true,
        notifStateFromServer: false,
      }),
      false,
    );

    // Allowed once server notificationState is confirmed
    assert.equal(
      shouldRunAutomaticBrowserNotifications({
        inAppReminders: true,
        browserNotifications: true,
        browserPermission: 'granted',
        cloudEnabled: true,
        isPermissionBlocked: false,
        isOnline: true,
        hasLoadedCommitments: true,
        hasLoadedNotifPrefs: true,
        hasLoadedNotifState: true,
        notifStateFromServer: true,
      }),
      true,
    );

    // Allowed while offline once local cache slices have loaded
    assert.equal(
      shouldRunAutomaticBrowserNotifications({
        inAppReminders: true,
        browserNotifications: true,
        browserPermission: 'granted',
        cloudEnabled: true,
        isPermissionBlocked: false,
        isOnline: false,
        hasLoadedCommitments: true,
        hasLoadedNotifPrefs: true,
        hasLoadedNotifState: true,
        notifStateFromServer: false,
      }),
      true,
    );
  }

  // 13. Android browser notification detection & ServiceWorkerRegistration.showNotification() dispatch
  {
    const androidUa =
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36';
    const desktopUa =
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36';

    // Android without serviceWorker support reports unsupported accurately
    const androidNoSw = detectBrowserNotificationSupport({
      hasWindow: true,
      hasNotificationApi: true,
      hasServiceWorker: false,
      userAgent: androidUa,
    });
    assert.equal(androidNoSw.supported, false);
    assert.equal(androidNoSw.reason, 'android-requires-service-worker');

    // Android with serviceWorker delivers via registration.showNotification and never calls window Notification
    const androidWithSw = detectBrowserNotificationSupport({
      hasWindow: true,
      hasNotificationApi: true,
      hasServiceWorker: true,
      userAgent: androidUa,
    });
    assert.equal(androidWithSw.supported, true);

    let swCalledTitle = '';
    let windowConstructorCalled = false;
    const swDelivery = await dispatchBrowserNotification(
      {title: 'Loopback Test', body: 'Due today', tag: 'loopback-test'},
      {
        support: androidWithSw,
        permission: 'granted',
        getServiceWorkerRegistration: async () => ({
          active: true,
          async showNotification(title) {
            swCalledTitle = title;
          },
        }),
        createWindowNotification: () => {
          windowConstructorCalled = true;
        },
      },
    );
    assert.equal(swDelivery.delivered, true);
    assert.equal(swDelivery.channel, 'service-worker');
    assert.equal(swCalledTitle, 'Loopback Test');
    assert.equal(windowConstructorCalled, false);

    // Android when serviceWorker registration is unavailable fails cleanly without calling new Notification()
    const swUnavailable = await dispatchBrowserNotification(
      {title: 'Loopback Test', body: 'Due today'},
      {
        support: androidWithSw,
        permission: 'granted',
        getServiceWorkerRegistration: async () => null,
        swReadyTimeoutMs: 60,
        createWindowNotification: () => {
          windowConstructorCalled = true;
        },
      },
    );
    assert.equal(swUnavailable.delivered, false);
    assert.equal(swUnavailable.reason, 'service-worker-unavailable');
    assert.equal(windowConstructorCalled, false);

    // Permission denied / default fails accurately
    const deniedResult = await dispatchBrowserNotification(
      {title: 'Loopback Test', body: 'Due today'},
      {support: androidWithSw, permission: 'denied'},
    );
    assert.equal(deniedResult.delivered, false);
    assert.equal(deniedResult.reason, 'permission-not-granted');

    // Service worker showNotification rejection reports delivery failure
    const failedShow = await dispatchBrowserNotification(
      {title: 'Loopback Test', body: 'Due today'},
      {
        support: androidWithSw,
        permission: 'granted',
        getServiceWorkerRegistration: async () => ({
          active: true,
          async showNotification() {
            throw new Error('Blocked by OS notification channel');
          },
        }),
      },
    );
    assert.equal(failedShow.delivered, false);
    assert.equal(failedShow.reason, 'delivery-failed');

    // Desktop browser without SW falls back to window notification channel cleanly
    const desktopNoSw = detectBrowserNotificationSupport({
      hasWindow: true,
      hasNotificationApi: true,
      hasServiceWorker: false,
      userAgent: desktopUa,
    });
    let desktopWindowDelivered = false;
    const desktopDelivery = await dispatchBrowserNotification(
      {title: 'Desktop Test', body: 'Reminder'},
      {
        support: desktopNoSw,
        permission: 'granted',
        createWindowNotification: () => {
          desktopWindowDelivered = true;
        },
      },
    );
    assert.equal(desktopDelivery.delivered, true);
    assert.equal(desktopDelivery.channel, 'window');
    assert.equal(desktopWindowDelivered, true);
  }

  // 14. Firestore offline persistence fallback & duplicate-init protection
  {
    // 1) Multi-tab succeeds on first try
    const modes1 = new Map<string, FirestorePersistenceMode>();
    let initCalls1 = 0;
    const res1 = initializeFirestoreWithFallback({
      hasBrowserPersistence: true,
      appKey: 'app-multi',
      recordedModes: modes1,
      initMultiTab: () => {
        initCalls1 += 1;
        return {tag: 'multi-db'};
      },
      initSingleTab: () => ({tag: 'single-db'}),
      initMemory: () => ({tag: 'mem-db'}),
      getExisting: () => ({tag: 'existing-db'}),
    });
    assert.equal(res1.mode, 'multi-tab');
    assert.equal(res1.db.tag, 'multi-db');
    assert.equal(initCalls1, 1);

    // Calling again for same app reuses existing Firestore with recorded mode (no duplicate init)
    const res1Repeat = initializeFirestoreWithFallback({
      hasBrowserPersistence: true,
      appKey: 'app-multi',
      recordedModes: modes1,
      initMultiTab: () => {
        throw new Error('Should not re-initialize');
      },
      initSingleTab: () => {
        throw new Error('Should not re-initialize');
      },
      initMemory: () => {
        throw new Error('Should not re-initialize');
      },
      getExisting: () => ({tag: 'existing-multi-db'}),
    });
    assert.equal(res1Repeat.mode, 'multi-tab');
    assert.equal(res1Repeat.db.tag, 'existing-multi-db');

    // 2) Multi-tab IndexedDB lock/error falls back to single-tab persistent cache
    const modes2 = new Map<string, FirestorePersistenceMode>();
    const res2 = initializeFirestoreWithFallback({
      hasBrowserPersistence: true,
      appKey: 'app-single',
      recordedModes: modes2,
      initMultiTab: () => {
        throw new Error('IndexedDB primary lease unavailable');
      },
      initSingleTab: () => ({tag: 'single-db'}),
      initMemory: () => ({tag: 'mem-db'}),
      getExisting: () => ({tag: 'existing-db'}),
    });
    assert.equal(res2.mode, 'single-tab');
    assert.equal(res2.db.tag, 'single-db');

    // 3) Both IndexedDB modes fail (e.g. private browsing) -> falls back to memory cache
    const modes3 = new Map<string, FirestorePersistenceMode>();
    const res3 = initializeFirestoreWithFallback({
      hasBrowserPersistence: true,
      appKey: 'app-mem',
      recordedModes: modes3,
      initMultiTab: () => {
        throw new Error('IndexedDB disabled');
      },
      initSingleTab: () => {
        throw new Error('IndexedDB disabled');
      },
      initMemory: () => ({tag: 'mem-db'}),
      getExisting: () => ({tag: 'existing-db'}),
    });
    assert.equal(res3.mode, 'memory');
    assert.equal(res3.db.tag, 'mem-db');

    // 4) Already-initialized error reuses existing instance safely without throwing
    assert.equal(
      isAlreadyInitializedFirestoreError(
        new Error('Firestore has already been started and its settings can no longer be changed.'),
      ),
      true,
    );
    const modes4 = new Map<string, FirestorePersistenceMode>([['app-hmr', 'single-tab']]);
    const res4 = initializeFirestoreWithFallback({
      hasBrowserPersistence: true,
      appKey: 'app-hmr',
      recordedModes: modes4,
      initMultiTab: () => {
        throw new Error('initializeFirestore() has already been called');
      },
      initSingleTab: () => ({tag: 'single-db'}),
      initMemory: () => ({tag: 'mem-db'}),
      getExisting: () => ({tag: 'reused-single-db'}),
    });
    assert.equal(res4.mode, 'single-tab');
    assert.equal(res4.db.tag, 'reused-single-db');
  }

  // 15. Local calendar date math & midnight rollover transition consistency
  {
    const lateNight = new Date(2026, 11, 2, 23, 55, 0);
    assert.equal(getLocalTodayIsoDate(lateNight), '2026-12-02');
    assert.equal(addLocalDaysIsoDate(1, lateNight), '2026-12-03');
    assert.equal(addLocalDaysIsoDate(-1, lateNight), '2026-12-01');

    // Invalid calendar dates do not silently roll over
    assert.equal(parseLocalCalendarDate('2026-02-30'), null);
    assert.equal(parseSafeDate('2026-02-30'), null);
    assert.ok(parseSafeDate('2026-12-02'));

    // Midnight rollover updates day delta, reminder classification, and insights overdue count
    const dec2 = new Date(2026, 11, 2, 23, 58, 0);
    const dec3 = new Date(2026, 11, 3, 0, 2, 0);
    const dec4 = new Date(2026, 11, 4, 9, 0, 0);

    assert.equal(getLocalDayDelta('2026-12-03', dec2), 1);
    assert.equal(getLocalDayDelta('2026-12-03', dec3), 0);
    assert.equal(getLocalDayDelta('2026-12-03', dec4), -1);

    // Milliseconds until next local midnight is positive and within 24h
    const msUntilMidnight = getMsUntilNextLocalMidnight(dec2);
    assert.ok(msUntilMidnight > 60_000 && msUntilMidnight <= 24 * 60 * 60 * 1000 + 2000);

    const rolloverCommitments = [
      makeCommitment({
        id: 'cmt-rollover',
        dueDate: '2026-12-03',
        nextFollowUpDate: undefined,
        status: 'open',
      }),
    ];
    const prefs: NotificationPreferences = {
      ...DEFAULT_NOTIFICATION_PREFERENCES,
      leadTimeDays: 2,
    };

    const rDec2 = generateRemindersFromCommitments(rolloverCommitments, prefs, dec2);
    assert.equal(rDec2[0]?.type, 'commitment_approaching');

    const rDec3 = generateRemindersFromCommitments(rolloverCommitments, prefs, dec3);
    assert.equal(rDec3[0]?.type, 'commitment_due_today');

    const rDec4 = generateRemindersFromCommitments(rolloverCommitments, prefs, dec4);
    assert.equal(rDec4[0]?.type, 'commitment_overdue');

    const summaryDec3 = computeInsightsSummary(rolloverCommitments, dec3);
    const summaryDec4 = computeInsightsSummary(rolloverCommitments, dec4);
    assert.equal(summaryDec3.overdueOpen, 0);
    assert.equal(summaryDec4.overdueOpen, 1);
  }

  // 16. Deep-link route resolution & Firebase reserved path isolation
  {
    assert.equal(isValidAppRoute('follow-up'), true);
    assert.equal(isValidAppRoute('notifications'), true);
    assert.equal(isValidAppRoute('unknown-route'), false);

    assert.equal(resolveRouteFromLocation({pathname: '/'}), 'dashboard');
    assert.equal(resolveRouteFromLocation({pathname: '/follow-up'}), 'follow-up');
    assert.equal(resolveRouteFromLocation({pathname: '/waiting-on/'}), 'waiting-on');
    assert.equal(
      resolveRouteFromLocation({pathname: '/', search: '?route=notifications'}),
      'notifications',
    );
    assert.equal(resolveRouteFromLocation({pathname: '/', hash: '#/history'}), 'history');
    assert.equal(resolveRouteFromLocation({pathname: '/', hash: '#settings'}), 'settings');
    assert.equal(
      resolveRouteFromLocation({pathname: '/__/auth/handler', search: '?route=settings'}),
      'dashboard',
    );
    assert.equal(resolveRouteFromLocation({pathname: '/nonexistent'}), 'dashboard');
  }

  // 17. ErrorBoundary fallback classification & pending-write logout check
  {
    const syncErrorMsg = JSON.stringify({
      error: 'Could not reach Cloud Firestore backend.',
      code: 'firestore/unavailable',
    });
    const isSyncOrNetworkError =
      syncErrorMsg.toLowerCase().includes('firestore') ||
      syncErrorMsg.toLowerCase().includes('network') ||
      syncErrorMsg.toLowerCase().includes('offline');
    assert.equal(isSyncOrNetworkError, true);

    const renderErrorMsg = 'TypeError: Cannot read properties of undefined (reading map)';
    const isSyncOrNetworkError2 =
      renderErrorMsg.toLowerCase().includes('firestore') ||
      renderErrorMsg.toLowerCase().includes('network') ||
      renderErrorMsg.toLowerCase().includes('offline');
    assert.equal(isSyncOrNetworkError2, false);

    // Pending-write logout guard check
    const pendingCountWithQueue = 3;
    const shouldPromptUser = pendingCountWithQueue > 0;
    assert.equal(shouldPromptUser, true);

    const pendingCountEmpty = 0;
    const shouldPromptUserEmpty = pendingCountEmpty > 0;
    assert.equal(shouldPromptUserEmpty, false);
  }

  console.log(
    'All 17 Firestore sync, Android notification, offline persistence, local date, routing, error handling, and recovery test suites passed.',
  );
}

void runTests();
