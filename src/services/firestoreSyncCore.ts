import {
  Commitment,
  FollowUpEntry,
  PendingFollowUpPayload,
  PendingSyncOperation,
} from '../types/commitment';

export interface FollowUpMergeResult {
  nextCommitment: Commitment;
  alreadyApplied: boolean;
}

export function mergeFollowUpIntoCommitment(
  base: Commitment,
  followUp: PendingFollowUpPayload,
): FollowUpMergeResult {
  const existingHistory = Array.isArray(base.followUpHistory) ? base.followUpHistory : [];
  if (existingHistory.some((item) => item.id === followUp.entry.id)) {
    return {nextCommitment: base, alreadyApplied: true};
  }

  const combinedHistoryMap = new Map<string, FollowUpEntry>();
  combinedHistoryMap.set(followUp.entry.id, followUp.entry);
  for (const item of existingHistory) {
    if (!combinedHistoryMap.has(item.id)) {
      combinedHistoryMap.set(item.id, item);
    }
  }

  const nextHistory = Array.from(combinedHistoryMap.values())
    .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))
    .slice(0, 20);

  const isLatestEvent =
    !base.lastFollowedUpAt || followUp.entry.recordedAt >= base.lastFollowedUpAt;

  const nextCommitment: Commitment = {
    ...base,
    followUpCount: Math.min(10000, Math.max(0, Math.floor(base.followUpCount ?? 0)) + 1),
    followUpHistory: nextHistory,
    lastFollowedUpAt: isLatestEvent ? followUp.entry.recordedAt : base.lastFollowedUpAt,
    followUpNote: isLatestEvent
      ? followUp.note ?? base.followUpNote
      : base.followUpNote,
    nextFollowUpDate: isLatestEvent ? followUp.nextFollowUpDate : base.nextFollowUpDate,
    followUpResolved: isLatestEvent ? false : base.followUpResolved,
  };

  return {nextCommitment, alreadyApplied: false};
}

export function enqueuePendingOp(
  queue: readonly PendingSyncOperation[],
  nextOp: PendingSyncOperation,
): PendingSyncOperation[] {
  if (nextOp.type === 'delete') {
    const filtered = queue.filter((op) => op.id !== nextOp.id);
    return [...filtered, nextOp];
  }

  if (nextOp.type === 'upsert') {
    let preservedBaseServerUpdatedAt = nextOp.baseServerUpdatedAt;
    const filtered: PendingSyncOperation[] = [];
    for (const op of queue) {
      if (op.id === nextOp.id && op.type === 'upsert') {
        if (!preservedBaseServerUpdatedAt && op.baseServerUpdatedAt) {
          preservedBaseServerUpdatedAt = op.baseServerUpdatedAt;
        }
        continue;
      }
      if (op.id === nextOp.id && op.type === 'delete') {
        continue;
      }
      filtered.push(op);
    }
    return [
      ...filtered,
      {
        ...nextOp,
        ...(preservedBaseServerUpdatedAt
          ? {baseServerUpdatedAt: preservedBaseServerUpdatedAt}
          : {}),
      },
    ];
  }

  if (nextOp.type === 'schedule_follow_up' || nextOp.type === 'resolve_follow_up') {
    const filtered = queue.filter((op) => !(op.id === nextOp.id && op.type === nextOp.type));
    return [...filtered, nextOp];
  }

  // follow_up: preserve distinct entries in chronological order (deduped by entry id)
  if (
    queue.some(
      (op) =>
        op.id === nextOp.id &&
        op.type === 'follow_up' &&
        op.followUp.entry.id === nextOp.followUp.entry.id,
    )
  ) {
    return [...queue];
  }
  return [...queue, nextOp];
}

export function removeMatchingPendingOp(
  queue: readonly PendingSyncOperation[],
  target: PendingSyncOperation,
): PendingSyncOperation[] {
  return queue.filter((op) => {
    if (op.id !== target.id || op.type !== target.type) return true;
    if (op.type === 'follow_up' && target.type === 'follow_up') {
      return op.followUp.entry.id !== target.followUp.entry.id;
    }
    return op.localUpdatedAt !== target.localUpdatedAt;
  });
}

export function applyPendingOpsToCommitments(
  serverCommitments: readonly Commitment[],
  pendingOps: readonly PendingSyncOperation[],
): Commitment[] {
  if (pendingOps.length === 0) {
    return [...serverCommitments].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  const map = new Map<string, Commitment>();
  for (const item of serverCommitments) {
    map.set(item.id, item);
  }

  for (const op of pendingOps) {
    if (op.type === 'delete') {
      map.delete(op.id);
      continue;
    }
    if (op.type === 'upsert') {
      const existing = map.get(op.id);
      if (existing) {
        // Overlay detail + status fields while preserving any follow-up updates already on existing
        map.set(op.id, {
          ...existing,
          title: op.commitment.title,
          direction: op.commitment.direction,
          personName: op.commitment.personName,
          personContext: op.commitment.personContext,
          dueDate: op.commitment.dueDate,
          category: op.commitment.category,
          priority: op.commitment.priority,
          notes: op.commitment.notes,
          status: op.commitment.status,
          completedAt: op.commitment.completedAt,
          updatedAt: op.localUpdatedAt,
        });
      } else {
        map.set(op.id, op.commitment);
      }
      continue;
    }
    const existing = map.get(op.id);
    if (!existing) continue;
    if (op.type === 'follow_up') {
      map.set(op.id, mergeFollowUpIntoCommitment(existing, op.followUp).nextCommitment);
    } else if (op.type === 'schedule_follow_up') {
      map.set(op.id, {
        ...existing,
        nextFollowUpDate: op.nextFollowUpDate,
        followUpResolved: false,
      });
    } else if (op.type === 'resolve_follow_up') {
      map.set(op.id, {
        ...existing,
        followUpResolved: op.resolved,
        nextFollowUpDate: op.resolved ? undefined : existing.nextFollowUpDate,
      });
    }
  }

  return Array.from(map.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export interface PendingSyncExecutor {
  upsertCommitment: (
    commitment: Commitment,
    existingServerDoc: Commitment | null,
  ) => Promise<void>;
  deleteCommitment: (id: string) => Promise<void>;
  applyFollowUp: (id: string, followUp: PendingFollowUpPayload) => Promise<void>;
  scheduleFollowUp: (id: string, nextFollowUpDate?: string) => Promise<void>;
  resolveFollowUp: (id: string, resolved: boolean) => Promise<void>;
}

export interface ReconcileResult {
  remainingOps: PendingSyncOperation[];
  syncedCount: number;
  skippedNewerCloudCount: number;
  failedError: unknown | null;
}

function isServerStrictlyNewer(serverUpdatedAt: string | undefined, localUpdatedAt: string): boolean {
  if (!serverUpdatedAt) return false;
  const serverMs = Date.parse(serverUpdatedAt);
  const localMs = Date.parse(localUpdatedAt);
  if (Number.isNaN(serverMs) || Number.isNaN(localMs)) return false;
  return serverMs > localMs;
}

export async function reconcilePendingSyncQueue(
  pendingOps: readonly PendingSyncOperation[],
  serverCommitments: readonly Commitment[],
  executor: PendingSyncExecutor,
): Promise<ReconcileResult> {
  if (pendingOps.length === 0) {
    return {
      remainingOps: [],
      syncedCount: 0,
      skippedNewerCloudCount: 0,
      failedError: null,
    };
  }

  const serverMap = new Map<string, Commitment>();
  for (const doc of serverCommitments) {
    serverMap.set(doc.id, doc);
  }

  let syncedCount = 0;
  let skippedNewerCloudCount = 0;

  for (let i = 0; i < pendingOps.length; i += 1) {
    const op = pendingOps[i];
    const serverDoc = serverMap.get(op.id) ?? null;

    try {
      if (op.type === 'upsert') {
        if (serverDoc) {
          if (isServerStrictlyNewer(serverDoc.updatedAt, op.localUpdatedAt)) {
            skippedNewerCloudCount += 1;
            continue;
          }
          await executor.upsertCommitment(op.commitment, serverDoc);
          serverMap.set(op.id, {
            ...serverDoc,
            title: op.commitment.title,
            direction: op.commitment.direction,
            personName: op.commitment.personName,
            personContext: op.commitment.personContext,
            dueDate: op.commitment.dueDate,
            category: op.commitment.category,
            priority: op.commitment.priority,
            notes: op.commitment.notes,
            status: op.commitment.status,
            completedAt: op.commitment.completedAt,
          });
          syncedCount += 1;
        } else if (op.baseServerUpdatedAt) {
          // Document existed on server previously and was deleted on another device.
          skippedNewerCloudCount += 1;
        } else {
          await executor.upsertCommitment(op.commitment, null);
          serverMap.set(op.id, op.commitment);
          syncedCount += 1;
        }
      } else if (op.type === 'delete') {
        if (!serverDoc) {
          syncedCount += 1;
          continue;
        }
        if (isServerStrictlyNewer(serverDoc.updatedAt, op.localUpdatedAt)) {
          skippedNewerCloudCount += 1;
          continue;
        }
        await executor.deleteCommitment(op.id);
        serverMap.delete(op.id);
        syncedCount += 1;
      } else if (op.type === 'follow_up') {
        if (!serverDoc) {
          skippedNewerCloudCount += 1;
          continue;
        }
        await executor.applyFollowUp(op.id, op.followUp);
        serverMap.set(op.id, mergeFollowUpIntoCommitment(serverDoc, op.followUp).nextCommitment);
        syncedCount += 1;
      } else if (op.type === 'schedule_follow_up') {
        if (!serverDoc) {
          skippedNewerCloudCount += 1;
          continue;
        }
        if (isServerStrictlyNewer(serverDoc.updatedAt, op.localUpdatedAt)) {
          skippedNewerCloudCount += 1;
          continue;
        }
        await executor.scheduleFollowUp(op.id, op.nextFollowUpDate);
        serverMap.set(op.id, {
          ...serverDoc,
          nextFollowUpDate: op.nextFollowUpDate,
          followUpResolved: false,
        });
        syncedCount += 1;
      } else if (op.type === 'resolve_follow_up') {
        if (!serverDoc) {
          skippedNewerCloudCount += 1;
          continue;
        }
        if (isServerStrictlyNewer(serverDoc.updatedAt, op.localUpdatedAt)) {
          skippedNewerCloudCount += 1;
          continue;
        }
        await executor.resolveFollowUp(op.id, op.resolved);
        serverMap.set(op.id, {
          ...serverDoc,
          followUpResolved: op.resolved,
          nextFollowUpDate: op.resolved ? undefined : serverDoc.nextFollowUpDate,
        });
        syncedCount += 1;
      }
    } catch (error) {
      return {
        remainingOps: pendingOps.slice(i),
        syncedCount,
        skippedNewerCloudCount,
        failedError: error,
      };
    }
  }

  return {
    remainingOps: [],
    syncedCount,
    skippedNewerCloudCount,
    failedError: null,
  };
}

export interface BrowserNotificationGateInput {
  inAppReminders: boolean;
  browserNotifications: boolean;
  browserPermission: NotificationPermission | 'unsupported';
  cloudEnabled: boolean;
  isPermissionBlocked: boolean;
  isOnline: boolean;
  hasLoadedCommitments: boolean;
  hasLoadedNotifPrefs: boolean;
  hasLoadedNotifState: boolean;
  notifStateFromServer: boolean;
}

export function shouldRunAutomaticBrowserNotifications(
  input: BrowserNotificationGateInput,
): boolean {
  if (
    !input.inAppReminders ||
    !input.browserNotifications ||
    input.browserPermission !== 'granted'
  ) {
    return false;
  }

  if (!input.cloudEnabled || input.isPermissionBlocked) {
    return true;
  }

  if (
    !input.hasLoadedCommitments ||
    !input.hasLoadedNotifPrefs ||
    !input.hasLoadedNotifState
  ) {
    return false;
  }

  if (input.isOnline && !input.notifStateFromServer) {
    return false;
  }

  return true;
}
