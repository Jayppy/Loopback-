import {FirebaseApp, getApp, getApps, initializeApp} from 'firebase/app';
import {Auth, getAuth} from 'firebase/auth';
import {
  Firestore,
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
  persistentSingleTabManager,
} from 'firebase/firestore';

const REQUIRED_ENV_KEYS = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_APP_ID',
] as const;

type RequiredFirebaseEnvKey = (typeof REQUIRED_ENV_KEYS)[number];

const metaEnv: Record<string, string | undefined> =
  typeof import.meta !== 'undefined' && import.meta.env
    ? (import.meta.env as Record<string, string | undefined>)
    : {};

const rawRequiredEnv: Record<RequiredFirebaseEnvKey, string | undefined> = {
  VITE_FIREBASE_API_KEY: metaEnv.VITE_FIREBASE_API_KEY,
  VITE_FIREBASE_AUTH_DOMAIN: metaEnv.VITE_FIREBASE_AUTH_DOMAIN,
  VITE_FIREBASE_PROJECT_ID: metaEnv.VITE_FIREBASE_PROJECT_ID,
  VITE_FIREBASE_APP_ID: metaEnv.VITE_FIREBASE_APP_ID,
};

function isValidEnvValue(value: string | undefined): value is string {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('MY_') || trimmed.startsWith('YOUR_')) return false;
  return true;
}

export const missingFirebaseEnvVars: RequiredFirebaseEnvKey[] = REQUIRED_ENV_KEYS.filter(
  (key) => !isValidEnvValue(rawRequiredEnv[key]),
);

export const isFirebaseConfigured = missingFirebaseEnvVars.length === 0;

export type FirestorePersistenceMode = 'multi-tab' | 'single-tab' | 'memory' | 'unavailable';

let firebaseApp: FirebaseApp | null = null;
let firebaseAuth: Auth | null = null;
let firebaseDb: Firestore | null = null;
let firestorePersistenceMode: FirestorePersistenceMode = 'unavailable';

const FIRESTORE_MODE_REGISTRY_KEY = '__loopbackFirestoreModes';

function getRecordedModeRegistry(): Map<string, FirestorePersistenceMode> {
  const host = globalThis as Record<string, unknown>;
  if (!(host[FIRESTORE_MODE_REGISTRY_KEY] instanceof Map)) {
    host[FIRESTORE_MODE_REGISTRY_KEY] = new Map<string, FirestorePersistenceMode>();
  }
  return host[FIRESTORE_MODE_REGISTRY_KEY] as Map<string, FirestorePersistenceMode>;
}

export function isAlreadyInitializedFirestoreError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const msg = error.message.toLowerCase();
  return (
    msg.includes('already been called') ||
    msg.includes('already been started') ||
    msg.includes('already initialized')
  );
}

export interface FirestoreInitAdapter<TDb> {
  hasBrowserPersistence: boolean;
  appKey: string;
  recordedModes?: Map<string, FirestorePersistenceMode>;
  initMultiTab: () => TDb;
  initSingleTab: () => TDb;
  initMemory: () => TDb;
  getExisting: () => TDb;
}

export function initializeFirestoreWithFallback<TDb>(
  adapter: FirestoreInitAdapter<TDb>,
): {
  db: TDb;
  mode: FirestorePersistenceMode;
} {
  const registry = adapter.recordedModes ?? getRecordedModeRegistry();
  const cachedMode = registry.get(adapter.appKey);
  if (cachedMode) {
    return {
      db: adapter.getExisting(),
      mode: cachedMode,
    };
  }

  if (!adapter.hasBrowserPersistence) {
    try {
      const db = adapter.initMemory();
      registry.set(adapter.appKey, 'memory');
      return {db, mode: 'memory'};
    } catch (error) {
      if (isAlreadyInitializedFirestoreError(error)) {
        return {db: adapter.getExisting(), mode: registry.get(adapter.appKey) ?? 'memory'};
      }
      const db = adapter.getExisting();
      registry.set(adapter.appKey, 'memory');
      return {db, mode: 'memory'};
    }
  }

  try {
    const db = adapter.initMultiTab();
    registry.set(adapter.appKey, 'multi-tab');
    return {db, mode: 'multi-tab'};
  } catch (multiTabError) {
    if (isAlreadyInitializedFirestoreError(multiTabError)) {
      return {
        db: adapter.getExisting(),
        mode: registry.get(adapter.appKey) ?? 'memory',
      };
    }

    try {
      const db = adapter.initSingleTab();
      registry.set(adapter.appKey, 'single-tab');
      return {db, mode: 'single-tab'};
    } catch (singleTabError) {
      if (isAlreadyInitializedFirestoreError(singleTabError)) {
        return {
          db: adapter.getExisting(),
          mode: registry.get(adapter.appKey) ?? 'memory',
        };
      }

      try {
        const db = adapter.initMemory();
        registry.set(adapter.appKey, 'memory');
        return {db, mode: 'memory'};
      } catch {
        const db = adapter.getExisting();
        const fallbackMode = registry.get(adapter.appKey) ?? 'memory';
        registry.set(adapter.appKey, fallbackMode);
        return {db, mode: fallbackMode};
      }
    }
  }
}

function initFirestoreSafely(app: FirebaseApp): {
  db: Firestore;
  mode: FirestorePersistenceMode;
} {
  const hasBrowserPersistence =
    typeof window !== 'undefined' && typeof indexedDB !== 'undefined';

  return initializeFirestoreWithFallback<Firestore>({
    hasBrowserPersistence,
    appKey: app.name,
    initMultiTab: () =>
      initializeFirestore(app, {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      }),
    initSingleTab: () =>
      initializeFirestore(app, {
        localCache: persistentLocalCache({
          tabManager: persistentSingleTabManager(undefined),
        }),
      }),
    initMemory: () =>
      initializeFirestore(app, {
        localCache: memoryLocalCache(),
      }),
    getExisting: () => getFirestore(app),
  });
}

if (isFirebaseConfigured) {
  const storageBucket = metaEnv.VITE_FIREBASE_STORAGE_BUCKET?.trim();
  const messagingSenderId = metaEnv.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim();

  const firebaseConfig = {
    apiKey: rawRequiredEnv.VITE_FIREBASE_API_KEY!.trim(),
    authDomain: rawRequiredEnv.VITE_FIREBASE_AUTH_DOMAIN!.trim(),
    projectId: rawRequiredEnv.VITE_FIREBASE_PROJECT_ID!.trim(),
    appId: rawRequiredEnv.VITE_FIREBASE_APP_ID!.trim(),
    ...(storageBucket ? {storageBucket} : {}),
    ...(messagingSenderId ? {messagingSenderId} : {}),
  };

  firebaseApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  firebaseAuth = getAuth(firebaseApp);

  const firestoreResult = initFirestoreSafely(firebaseApp);
  firebaseDb = firestoreResult.db;
  firestorePersistenceMode = firestoreResult.mode;
}

export async function testFirestoreConnection(uid: string): Promise<'connected' | 'offline' | 'error'> {
  if (!firebaseDb || !uid) return 'error';
  try {
    await getDocFromServer(doc(firebaseDb, 'users', uid, 'settings', 'preferences'));
    return 'connected';
  } catch (error) {
    if (error instanceof Error && error.message.toLowerCase().includes('client is offline')) {
      return 'offline';
    }
    return 'error';
  }
}

export {firebaseApp, firebaseAuth, firebaseDb, firestorePersistenceMode};
