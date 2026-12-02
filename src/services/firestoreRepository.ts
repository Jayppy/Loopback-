import {
  DocumentSnapshot,
  QuerySnapshot,
  Unsubscribe,
  collection,
  deleteField,
  doc,
  getDocFromServer,
  getDocsFromServer,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {INITIAL_COMMITMENTS} from '../data/sampleCommitments';
import {firebaseAuth, firebaseDb} from '../lib/firebase';
import {
  Commitment,
  CommitmentCategory,
  CommitmentDirection,
  CommitmentPriority,
  MigrationConflict,
  MigrationSource,
  NotificationPreferences,
  NotificationStateRecord,
  PendingFollowUpPayload,
  ThemeMode,
  UserPreferencesDoc,
} from '../types/commitment';
import {
  validateOptionalCalendarDate,
  validateRequiredDueDate,
} from '../utils/dateValidation';
import {ClientValidationError, OperationType, handleFirestoreError} from './firestoreError';
import {
  LEGACY_MIGRATED_UID_KEY,
  chunkIntoBatches,
  deserializeCommitmentFromFirestore,
  deserializeNotificationPrefsFromFirestore,
  deserializeNotificationStateFromFirestore,
  deserializeUserPreferencesFromFirestore,
  getUserScopedStorageKeys,
  serializeCommitmentForFirestore,
  serializeNotificationPrefsForFirestore,
  serializeNotificationStateForFirestore,
  serializeUserPreferencesForFirestore,
  toSafeDocumentId,
} from './firestoreSerialization';
import {
  MigrationAdapter,
  MigrationOutcome,
  executeMigrationConflictResolution,
  executeMigrationPlan,
} from './firestoreMigrationCore';
import {mergeFollowUpIntoCommitment} from './firestoreSyncCore';

export type {MigrationOutcome};

export interface CreateCommitmentPayload {
  id?: string;
  title: string;
  direction: CommitmentDirection;
  personName: string;
  personContext?: string;
  dueDate: string;
  category: CommitmentCategory;
  priority: CommitmentPriority;
  notes?: string;
}

export interface SnapshotMetadataInfo {
  hasPendingWrites: boolean;
  fromCache: boolean;
}

function assertDbAndOwner(uid: string) {
  if (!firebaseDb) {
    throw new Error('Cloud database is not configured.');
  }
  const activeUid = firebaseAuth?.currentUser?.uid;
  if (!activeUid || activeUid !== uid) {
    throw new Error('User is signed out or session does not match requested account.');
  }
  return firebaseDb;
}

function commitmentsCollectionPath(uid: string) {
  return `users/${uid}/commitments`;
}

function commitmentDocPath(uid: string, commitmentId: string) {
  return `users/${uid}/commitments/${commitmentId}`;
}

function settingsDocPath(
  uid: string,
  docId: 'preferences' | 'notificationPreferences' | 'notificationState',
) {
  return `users/${uid}/settings/${docId}`;
}

export function subscribeToCommitments(
  uid: string,
  onData: (commitments: Commitment[], meta: SnapshotMetadataInfo) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const db = assertDbAndOwner(uid);
  const path = commitmentsCollectionPath(uid);
  const q = query(collection(db, 'users', uid, 'commitments'), where('ownerUid', '==', uid));

  return onSnapshot(
    q,
    {includeMetadataChanges: true},
    (snapshot: QuerySnapshot) => {
      const items: Commitment[] = [];
      for (const docSnap of snapshot.docs) {
        const parsed = deserializeCommitmentFromFirestore(docSnap.id, docSnap.data());
        if (parsed) {
          items.push(parsed);
        }
      }
      // Deterministic sort: newest created first (matching local behavior)
      items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(items, {
        hasPendingWrites: snapshot.metadata.hasPendingWrites,
        fromCache: snapshot.metadata.fromCache,
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export function subscribeToUserPreferences(
  uid: string,
  onData: (prefs: UserPreferencesDoc | null, meta: SnapshotMetadataInfo) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const db = assertDbAndOwner(uid);
  const path = settingsDocPath(uid, 'preferences');

  return onSnapshot(
    doc(db, 'users', uid, 'settings', 'preferences'),
    {includeMetadataChanges: true},
    (snapshot: DocumentSnapshot) => {
      const parsed = snapshot.exists()
        ? deserializeUserPreferencesFromFirestore(snapshot.data())
        : null;
      onData(parsed, {
        hasPendingWrites: snapshot.metadata.hasPendingWrites,
        fromCache: snapshot.metadata.fromCache,
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export function subscribeToNotificationPreferences(
  uid: string,
  onData: (prefs: NotificationPreferences | null, meta: SnapshotMetadataInfo) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const db = assertDbAndOwner(uid);
  const path = settingsDocPath(uid, 'notificationPreferences');

  return onSnapshot(
    doc(db, 'users', uid, 'settings', 'notificationPreferences'),
    {includeMetadataChanges: true},
    (snapshot: DocumentSnapshot) => {
      const parsed = snapshot.exists()
        ? deserializeNotificationPrefsFromFirestore(snapshot.data())
        : null;
      onData(parsed, {
        hasPendingWrites: snapshot.metadata.hasPendingWrites,
        fromCache: snapshot.metadata.fromCache,
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export function subscribeToNotificationState(
  uid: string,
  onData: (state: NotificationStateRecord | null, meta: SnapshotMetadataInfo) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const db = assertDbAndOwner(uid);
  const path = settingsDocPath(uid, 'notificationState');

  return onSnapshot(
    doc(db, 'users', uid, 'settings', 'notificationState'),
    {includeMetadataChanges: true},
    (snapshot: DocumentSnapshot) => {
      const parsed = snapshot.exists()
        ? deserializeNotificationStateFromFirestore(snapshot.data())
        : null;
      onData(parsed, {
        hasPendingWrites: snapshot.metadata.hasPendingWrites,
        fromCache: snapshot.metadata.fromCache,
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export async function createCommitmentDoc(
  uid: string,
  input: CreateCommitmentPayload,
): Promise<Commitment> {
  const db = assertDbAndOwner(uid);
  const trimmedTitle = input.title.trim().slice(0, 300);
  const trimmedPerson = input.personName.trim().slice(0, 160);
  if (!trimmedTitle || !trimmedPerson) {
    throw new ClientValidationError(
      'Please enter both the commitment title and the person involved.',
    );
  }

  const dueCheck = validateRequiredDueDate(input.dueDate);
  if (!dueCheck.valid) {
    throw new ClientValidationError(dueCheck.error);
  }

  const id = input.id
    ? toSafeDocumentId(input.id, 'cmt')
    : `cmt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const newCommitment: Commitment = {
    id,
    title: trimmedTitle,
    direction: input.direction,
    personName: trimmedPerson,
    ...(input.personContext?.trim() ? {personContext: input.personContext.trim().slice(0, 160)} : {}),
    dueDate: dueCheck.date,
    category: input.category,
    priority: input.priority,
    status: 'open',
    ...(input.notes?.trim() ? {notes: input.notes.trim().slice(0, 4000)} : {}),
    followUpCount: 0,
    createdAt: new Date().toISOString(),
  };

  const path = commitmentDocPath(uid, id);
  try {
    await setDoc(
      doc(db, 'users', uid, 'commitments', id),
      serializeCommitmentForFirestore(newCommitment, uid, serverTimestamp()),
    );
    return newCommitment;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCommitmentDoc(
  uid: string,
  id: string,
  updates: Partial<CreateCommitmentPayload>,
): Promise<void> {
  const db = assertDbAndOwner(uid);
  const safeId = toSafeDocumentId(id, 'cmt');
  const path = commitmentDocPath(uid, safeId);

  const patch: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (updates.title !== undefined) {
    const trimmed = updates.title.trim().slice(0, 300);
    if (!trimmed) {
      throw new ClientValidationError('Please enter a commitment title.');
    }
    patch.title = trimmed;
  }
  if (updates.direction !== undefined) {
    patch.direction = updates.direction;
  }
  if (updates.personName !== undefined) {
    const trimmed = updates.personName.trim().slice(0, 160);
    if (!trimmed) {
      throw new ClientValidationError('Please enter the person involved.');
    }
    patch.personName = trimmed;
  }
  if (updates.personContext !== undefined) {
    const trimmed = updates.personContext.trim().slice(0, 160);
    patch.personContext = trimmed ? trimmed : deleteField();
  }
  if (updates.dueDate !== undefined) {
    const dueCheck = validateRequiredDueDate(updates.dueDate);
    if (!dueCheck.valid) {
      throw new ClientValidationError(dueCheck.error);
    }
    patch.dueDate = dueCheck.date;
  }
  if (updates.category !== undefined) {
    patch.category = updates.category;
  }
  if (updates.priority !== undefined) {
    patch.priority = updates.priority;
  }
  if (updates.notes !== undefined) {
    const trimmed = updates.notes.trim().slice(0, 4000);
    patch.notes = trimmed ? trimmed : deleteField();
  }

  try {
    await updateDoc(doc(db, 'users', uid, 'commitments', safeId), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleCommitmentStatusDoc(
  uid: string,
  current: Commitment,
  completedAtOverride?: string,
): Promise<void> {
  const db = assertDbAndOwner(uid);
  const safeId = toSafeDocumentId(current.id, 'cmt');
  const path = commitmentDocPath(uid, safeId);
  const nextStatus = current.status === 'open' ? 'completed' : 'open';

  try {
    await updateDoc(doc(db, 'users', uid, 'commitments', safeId), {
      status: nextStatus,
      completedAt:
        nextStatus === 'completed'
          ? completedAtOverride ?? new Date().toISOString()
          : deleteField(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function recordFollowUpDoc(
  uid: string,
  current: Commitment,
  options?: {id?: string; recordedAt?: string; note?: string; nextFollowUpDate?: string},
): Promise<void> {
  const db = assertDbAndOwner(uid);
  const safeId = toSafeDocumentId(current.id, 'cmt');
  const path = commitmentDocPath(uid, safeId);

  const dateCheck = validateOptionalCalendarDate(options?.nextFollowUpDate);
  if (!dateCheck.valid) {
    throw new ClientValidationError(dateCheck.error);
  }

  const nowIso = options?.recordedAt?.trim() || new Date().toISOString();
  const trimmedNote = options?.note?.trim().slice(0, 2000) || undefined;
  const nextDate = dateCheck.date;
  const entryId = toSafeDocumentId(
    options?.id ?? `fu-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    'fu',
  );

  const followUpPayload: PendingFollowUpPayload = {
    entry: {
      id: entryId,
      recordedAt: nowIso,
      ...(trimmedNote ? {note: trimmedNote} : {}),
      ...(nextDate ? {nextFollowUpDate: nextDate} : {}),
    },
    ...(trimmedNote ? {note: trimmedNote} : {}),
    ...(nextDate ? {nextFollowUpDate: nextDate} : {}),
  };

  try {
    const docRef = doc(db, 'users', uid, 'commitments', safeId);
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(docRef);
      if (!snap.exists()) {
        throw new Error('Commitment no longer exists in the cloud.');
      }
      const serverState = deserializeCommitmentFromFirestore(snap.id, snap.data()) ?? current;
      const {nextCommitment, alreadyApplied} = mergeFollowUpIntoCommitment(
        serverState,
        followUpPayload,
      );
      if (alreadyApplied) {
        return;
      }

      const patch: Record<string, unknown> = {
        followUpCount: nextCommitment.followUpCount,
        lastFollowedUpAt: nextCommitment.lastFollowedUpAt ?? nowIso,
        followUpNote: nextCommitment.followUpNote
          ? nextCommitment.followUpNote
          : deleteField(),
        nextFollowUpDate: nextCommitment.nextFollowUpDate
          ? nextCommitment.nextFollowUpDate
          : deleteField(),
        followUpResolved: nextCommitment.followUpResolved ?? false,
        followUpHistory: nextCommitment.followUpHistory ?? [],
        updatedAt: serverTimestamp(),
      };

      tx.update(docRef, patch);
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function scheduleFollowUpDoc(
  uid: string,
  id: string,
  nextFollowUpDate?: string,
): Promise<void> {
  const db = assertDbAndOwner(uid);
  const safeId = toSafeDocumentId(id, 'cmt');
  const path = commitmentDocPath(uid, safeId);
  const dateCheck = validateOptionalCalendarDate(nextFollowUpDate);
  if (!dateCheck.valid) {
    throw new ClientValidationError(dateCheck.error);
  }

  try {
    await updateDoc(doc(db, 'users', uid, 'commitments', safeId), {
      nextFollowUpDate: dateCheck.date ? dateCheck.date : deleteField(),
      followUpResolved: false,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function resolveFollowUpDoc(
  uid: string,
  id: string,
  resolved = true,
): Promise<void> {
  const db = assertDbAndOwner(uid);
  const safeId = toSafeDocumentId(id, 'cmt');
  const path = commitmentDocPath(uid, safeId);

  const patch: Record<string, unknown> = {
    followUpResolved: resolved,
    updatedAt: serverTimestamp(),
  };
  if (resolved) {
    patch.nextFollowUpDate = deleteField();
  }

  try {
    await updateDoc(doc(db, 'users', uid, 'commitments', safeId), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCommitmentDoc(uid: string, id: string): Promise<void> {
  const db = assertDbAndOwner(uid);
  const safeId = toSafeDocumentId(id, 'cmt');
  const path = commitmentDocPath(uid, safeId);

  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'users', uid, 'commitments', safeId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveThemePreferenceDoc(uid: string, theme: ThemeMode): Promise<void> {
  const db = assertDbAndOwner(uid);
  const path = settingsDocPath(uid, 'preferences');

  try {
    await setDoc(
      doc(db, 'users', uid, 'settings', 'preferences'),
      serializeUserPreferencesForFirestore({theme}, uid, serverTimestamp()),
      {merge: true},
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveNotificationPreferencesDoc(
  uid: string,
  prefs: NotificationPreferences,
): Promise<void> {
  const db = assertDbAndOwner(uid);
  const path = settingsDocPath(uid, 'notificationPreferences');

  try {
    await setDoc(
      doc(db, 'users', uid, 'settings', 'notificationPreferences'),
      serializeNotificationPrefsForFirestore(prefs, uid, serverTimestamp()),
      {merge: true},
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveNotificationStateDoc(
  uid: string,
  state: NotificationStateRecord,
): Promise<void> {
  const db = assertDbAndOwner(uid);
  const path = settingsDocPath(uid, 'notificationState');

  try {
    await setDoc(
      doc(db, 'users', uid, 'settings', 'notificationState'),
      serializeNotificationStateForFirestore(state, uid, serverTimestamp()),
      {merge: true},
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function replaceCommitmentsWithSampleData(
  uid: string,
  existingIds: string[],
): Promise<void> {
  const db = assertDbAndOwner(uid);

  try {
    // Delete existing commitments first in safe chunks so sample IDs can be freshly created cleanly.
    const uniqueDeleteIds = Array.from(new Set(existingIds));
    for (const chunk of chunkIntoBatches(uniqueDeleteIds, 400)) {
      const batch = writeBatch(db);
      for (const id of chunk) {
        batch.delete(doc(db, 'users', uid, 'commitments', toSafeDocumentId(id, 'cmt')));
      }
      await batch.commit();
    }

    for (const chunk of chunkIntoBatches(INITIAL_COMMITMENTS, 400)) {
      const batch = writeBatch(db);
      for (const item of chunk) {
        const safeId = toSafeDocumentId(item.id, 'cmt');
        batch.set(
          doc(db, 'users', uid, 'commitments', safeId),
          serializeCommitmentForFirestore({...item, id: safeId}, uid, serverTimestamp()),
        );
      }
      await batch.commit();
    }

    await saveNotificationStateDoc(uid, {
      readIds: [],
      dismissedIds: [],
      browserNotifiedIds: [],
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, commitmentsCollectionPath(uid));
  }
}

function persistLocalRecoveryCache(
  uid: string,
  commitments: Commitment[],
  notificationPrefs: NotificationPreferences | null,
  notificationState: NotificationStateRecord | null,
  usedLegacyData: boolean,
) {
  try {
    const scoped = getUserScopedStorageKeys(uid);
    localStorage.setItem(scoped.commitmentsKey, JSON.stringify(commitments));
    if (notificationPrefs) {
      localStorage.setItem(scoped.notifPrefsKey, JSON.stringify(notificationPrefs));
    }
    if (notificationState) {
      localStorage.setItem(scoped.notifStateKey, JSON.stringify(notificationState));
    }
    if (usedLegacyData && !localStorage.getItem(LEGACY_MIGRATED_UID_KEY)) {
      localStorage.setItem(LEGACY_MIGRATED_UID_KEY, uid);
    }
  } catch {
    // Ignore storage quota errors
  }
}

function createFirestoreMigrationAdapter(uid: string): MigrationAdapter {
  const db = assertDbAndOwner(uid);
  const prefRef = doc(db, 'users', uid, 'settings', 'preferences');
  const notifPrefsRef = doc(db, 'users', uid, 'settings', 'notificationPreferences');
  const notifStateRef = doc(db, 'users', uid, 'settings', 'notificationState');
  const commitmentsQuery = query(
    collection(db, 'users', uid, 'commitments'),
    where('ownerUid', '==', uid),
  );

  return {
    async readServerState() {
      try {
        const [prefSnap, notifPrefsSnap, notifStateSnap, cloudCommitmentsSnap] = await Promise.all([
          getDocFromServer(prefRef),
          getDocFromServer(notifPrefsRef),
          getDocFromServer(notifStateRef),
          getDocsFromServer(commitmentsQuery),
        ]);

        const existingPrefs = prefSnap.exists()
          ? deserializeUserPreferencesFromFirestore(prefSnap.data())
          : null;

        const cloudCommitments: Commitment[] = [];
        for (const docSnap of cloudCommitmentsSnap.docs) {
          const parsed = deserializeCommitmentFromFirestore(docSnap.id, docSnap.data());
          if (parsed) {
            cloudCommitments.push(parsed);
          }
        }

        return {
          existingPrefs,
          hasNotifPrefs: notifPrefsSnap.exists(),
          hasNotifState: notifStateSnap.exists(),
          cloudCommitments,
        };
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, settingsDocPath(uid, 'preferences'));
      }
    },
    async writeCommitmentBatch(items: Commitment[]) {
      try {
        const batch = writeBatch(db);
        for (const item of items) {
          const safeId = toSafeDocumentId(item.id, 'cmt');
          batch.set(
            doc(db, 'users', uid, 'commitments', safeId),
            serializeCommitmentForFirestore({...item, id: safeId}, uid, serverTimestamp()),
          );
        }
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, commitmentsCollectionPath(uid));
      }
    },
    async writeNotificationPrefs(prefs: NotificationPreferences) {
      await saveNotificationPreferencesDoc(uid, prefs);
    },
    async writeNotificationState(state: NotificationStateRecord) {
      await saveNotificationStateDoc(uid, state);
    },
    async writeMigrationCompletion(prefs: UserPreferencesDoc) {
      try {
        await setDoc(
          prefRef,
          serializeUserPreferencesForFirestore(prefs, uid, serverTimestamp()),
          {merge: true},
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, settingsDocPath(uid, 'preferences'));
      }
    },
    persistLocalRecoveryCache(
      commitments: Commitment[],
      notificationPrefs: NotificationPreferences | null,
      notificationState: NotificationStateRecord | null,
      usedLegacyData: boolean,
    ) {
      persistLocalRecoveryCache(
        uid,
        commitments,
        notificationPrefs,
        notificationState,
        usedLegacyData,
      );
    },
  };
}

export async function fetchServerCommitmentsForReconcile(uid: string): Promise<Commitment[]> {
  const db = assertDbAndOwner(uid);
  const path = commitmentsCollectionPath(uid);
  const q = query(collection(db, 'users', uid, 'commitments'), where('ownerUid', '==', uid));
  try {
    const snap = await getDocsFromServer(q);
    const items: Commitment[] = [];
    for (const docSnap of snap.docs) {
      const parsed = deserializeCommitmentFromFirestore(docSnap.id, docSnap.data());
      if (parsed) items.push(parsed);
    }
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertReconciledCommitmentDoc(
  uid: string,
  commitment: Commitment,
  existingServerDoc: Commitment | null,
): Promise<void> {
  const db = assertDbAndOwner(uid);
  const safeId = toSafeDocumentId(commitment.id, 'cmt');
  const path = commitmentDocPath(uid, safeId);

  if (!existingServerDoc) {
    const dueCheck = validateRequiredDueDate(commitment.dueDate);
    if (!dueCheck.valid) {
      throw new ClientValidationError(dueCheck.error);
    }
    try {
      await setDoc(
        doc(db, 'users', uid, 'commitments', safeId),
        serializeCommitmentForFirestore(
          {...commitment, id: safeId, dueDate: dueCheck.date},
          uid,
          serverTimestamp(),
        ),
      );
      return;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }

  const detailPatch: Record<string, unknown> = {};
  if (commitment.title.trim() !== existingServerDoc.title) {
    const trimmed = commitment.title.trim().slice(0, 300);
    if (!trimmed) {
      throw new ClientValidationError('Please enter a commitment title.');
    }
    detailPatch.title = trimmed;
  }
  if (commitment.direction !== existingServerDoc.direction) {
    detailPatch.direction = commitment.direction;
  }
  if (commitment.personName.trim() !== existingServerDoc.personName) {
    const trimmed = commitment.personName.trim().slice(0, 160);
    if (!trimmed) {
      throw new ClientValidationError('Please enter the person involved.');
    }
    detailPatch.personName = trimmed;
  }
  if ((commitment.personContext?.trim() || undefined) !== existingServerDoc.personContext) {
    const trimmed = commitment.personContext?.trim().slice(0, 160);
    detailPatch.personContext = trimmed ? trimmed : deleteField();
  }
  if (commitment.dueDate !== existingServerDoc.dueDate) {
    const dueCheck = validateRequiredDueDate(commitment.dueDate);
    if (!dueCheck.valid) {
      throw new ClientValidationError(dueCheck.error);
    }
    detailPatch.dueDate = dueCheck.date;
  }
  if (commitment.category !== existingServerDoc.category) {
    detailPatch.category = commitment.category;
  }
  if (commitment.priority !== existingServerDoc.priority) {
    detailPatch.priority = commitment.priority;
  }
  if ((commitment.notes?.trim() || undefined) !== existingServerDoc.notes) {
    const trimmed = commitment.notes?.trim().slice(0, 4000);
    detailPatch.notes = trimmed ? trimmed : deleteField();
  }

  if (Object.keys(detailPatch).length > 0) {
    detailPatch.updatedAt = serverTimestamp();
    try {
      await updateDoc(doc(db, 'users', uid, 'commitments', safeId), detailPatch);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  if (
    commitment.status !== existingServerDoc.status ||
    (commitment.completedAt ?? undefined) !== existingServerDoc.completedAt
  ) {
    try {
      await updateDoc(doc(db, 'users', uid, 'commitments', safeId), {
        status: commitment.status,
        completedAt:
          commitment.status === 'completed'
            ? commitment.completedAt ?? new Date().toISOString()
            : deleteField(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }
}

export async function runSafeMigrationForUser(uid: string): Promise<MigrationOutcome> {
  const adapter = createFirestoreMigrationAdapter(uid);
  return executeMigrationPlan(uid, adapter);
}

export async function resolveMigrationConflict(
  uid: string,
  strategy: 'keep_cloud' | 'merge_local',
  conflict: MigrationConflict,
): Promise<{source: MigrationSource; migratedCount: number}> {
  const adapter = createFirestoreMigrationAdapter(uid);
  return executeMigrationConflictResolution(strategy, conflict, adapter);
}

