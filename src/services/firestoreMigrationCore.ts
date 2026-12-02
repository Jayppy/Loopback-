import {
  Commitment,
  MigrationConflict,
  MigrationSource,
  NotificationPreferences,
  NotificationStateRecord,
  UserPreferencesDoc,
} from '../types/commitment';
import {DEFAULT_NOTIFICATION_PREFERENCES} from '../utils/notificationEngine';
import {
  StorageLike,
  chunkIntoBatches,
  extractLocalMigrationData,
} from './firestoreSerialization';

export const CURRENT_MIGRATION_VERSION = 1;
export const FIRESTORE_SAFE_BATCH_LIMIT = 400;

export type MigrationOutcome =
  | {status: 'already_completed'; preferences: UserPreferencesDoc}
  | {status: 'completed'; source: MigrationSource; migratedCount: number}
  | {status: 'conflict'; conflict: MigrationConflict};

export interface MigrationServerSnapshot {
  existingPrefs: UserPreferencesDoc | null;
  hasNotifPrefs: boolean;
  hasNotifState: boolean;
  cloudCommitments: Commitment[];
}

export interface MigrationAdapter {
  readServerState: () => Promise<MigrationServerSnapshot>;
  writeCommitmentBatch: (commitments: Commitment[]) => Promise<void>;
  writeNotificationPrefs: (prefs: NotificationPreferences) => Promise<void>;
  writeNotificationState: (state: NotificationStateRecord) => Promise<void>;
  writeMigrationCompletion: (prefs: UserPreferencesDoc) => Promise<void>;
  persistLocalRecoveryCache: (
    commitments: Commitment[],
    notificationPrefs: NotificationPreferences | null,
    notificationState: NotificationStateRecord | null,
    usedLegacyData: boolean,
  ) => void;
}

export async function executeMigrationPlan(
  uid: string,
  adapter: MigrationAdapter,
  storageOverride?: StorageLike,
): Promise<MigrationOutcome> {
  const serverState = await adapter.readServerState();

  if (serverState.existingPrefs?.migrationCompletedAt) {
    return {
      status: 'already_completed',
      preferences: serverState.existingPrefs,
    };
  }

  const localData = extractLocalMigrationData(uid, storageOverride);
  const cloudIds = new Set(serverState.cloudCommitments.map((c) => c.id));
  const newLocalCommitments = localData.commitments.filter((c) => !cloudIds.has(c.id));
  const isResumingInterruptedMigration = Boolean(serverState.existingPrefs?.migrationStartedAt);

  if (
    serverState.cloudCommitments.length > 0 &&
    newLocalCommitments.length > 0 &&
    !isResumingInterruptedMigration
  ) {
    return {
      status: 'conflict',
      conflict: {
        cloudCount: serverState.cloudCommitments.length,
        localCount: localData.commitments.length,
        newLocalCommitments,
        localNotificationPrefs: localData.notificationPrefs,
        localNotificationState: localData.notificationState,
        localTheme: localData.theme,
      },
    };
  }

  if (serverState.cloudCommitments.length > 0 && newLocalCommitments.length === 0) {
    if (!serverState.hasNotifPrefs && localData.notificationPrefs) {
      await adapter.writeNotificationPrefs(localData.notificationPrefs);
    }
    if (!serverState.hasNotifState && localData.notificationState) {
      await adapter.writeNotificationState(localData.notificationState);
    }

    await adapter.writeMigrationCompletion({
      ...(serverState.existingPrefs?.theme
        ? {theme: serverState.existingPrefs.theme}
        : localData.theme
          ? {theme: localData.theme}
          : {}),
      migrationCompletedAt: new Date().toISOString(),
      migrationVersion: CURRENT_MIGRATION_VERSION,
      migrationSource: 'cloud_preserved',
      migratedCount: 0,
    });

    return {
      status: 'completed',
      source: 'cloud_preserved',
      migratedCount: 0,
    };
  }

  const toMigrate = isResumingInterruptedMigration ? newLocalCommitments : localData.commitments;
  if (toMigrate.length > 0) {
    if (!isResumingInterruptedMigration) {
      await adapter.writeMigrationCompletion({
        ...(localData.theme ? {theme: localData.theme} : {}),
        migrationStartedAt: new Date().toISOString(),
        migrationVersion: CURRENT_MIGRATION_VERSION,
      });
    }
    for (const batch of chunkIntoBatches(toMigrate, FIRESTORE_SAFE_BATCH_LIMIT)) {
      await adapter.writeCommitmentBatch(batch);
    }
  }

  if (!serverState.hasNotifPrefs) {
    await adapter.writeNotificationPrefs(
      localData.notificationPrefs ?? DEFAULT_NOTIFICATION_PREFERENCES,
    );
  }

  if (!serverState.hasNotifState) {
    await adapter.writeNotificationState(
      localData.notificationState ?? {
        readIds: [],
        dismissedIds: [],
        browserNotifiedIds: [],
      },
    );
  }

  const totalMigratedCount = isResumingInterruptedMigration
    ? localData.commitments.length
    : toMigrate.length;
  const source: MigrationSource = totalMigratedCount > 0 ? 'local_migrated' : 'empty';
  await adapter.writeMigrationCompletion({
    ...(localData.theme ? {theme: localData.theme} : {}),
    migrationCompletedAt: new Date().toISOString(),
    migrationVersion: CURRENT_MIGRATION_VERSION,
    migrationSource: source,
    migratedCount: totalMigratedCount,
  });

  if (localData.commitments.length > 0) {
    adapter.persistLocalRecoveryCache(
      localData.commitments,
      localData.notificationPrefs,
      localData.notificationState,
      localData.usedLegacyData,
    );
  }

  return {
    status: 'completed',
    source,
    migratedCount: totalMigratedCount,
  };
}

export async function executeMigrationConflictResolution(
  strategy: 'keep_cloud' | 'merge_local',
  conflict: MigrationConflict,
  adapter: MigrationAdapter,
): Promise<{source: MigrationSource; migratedCount: number}> {
  let migratedCount = 0;
  let source: MigrationSource = 'cloud_preserved';

  if (strategy === 'merge_local' && conflict.newLocalCommitments.length > 0) {
    for (const batch of chunkIntoBatches(
      conflict.newLocalCommitments,
      FIRESTORE_SAFE_BATCH_LIMIT,
    )) {
      await adapter.writeCommitmentBatch(batch);
    }
    migratedCount = conflict.newLocalCommitments.length;
    source = 'merged_local_and_cloud';
  }

  const serverState = await adapter.readServerState();
  if (!serverState.hasNotifPrefs && conflict.localNotificationPrefs) {
    await adapter.writeNotificationPrefs(conflict.localNotificationPrefs);
  }
  if (!serverState.hasNotifState && conflict.localNotificationState) {
    await adapter.writeNotificationState(conflict.localNotificationState);
  }

  await adapter.writeMigrationCompletion({
    ...(conflict.localTheme ? {theme: conflict.localTheme} : {}),
    migrationCompletedAt: new Date().toISOString(),
    migrationVersion: CURRENT_MIGRATION_VERSION,
    migrationSource: source,
    migratedCount,
  });

  return {source, migratedCount};
}
