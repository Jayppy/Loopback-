import {firebaseAuth} from '../lib/firebase';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export class ClientValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ClientValidationError';
  }
}

export interface FirestoreErrorInfo {
  error: string;
  code?: string | null;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

function extractDiagnosticParts(error: unknown): {code: string; message: string} {
  let directCode =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as {code?: unknown}).code ?? '')
      : '';

  const rawMessage =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : 'Unable to sync with the cloud right now.';

  if (rawMessage.startsWith('{')) {
    try {
      const parsed = JSON.parse(rawMessage) as Partial<FirestoreErrorInfo>;
      return {
        code: (parsed.code ?? directCode).toLowerCase(),
        message: parsed.error ?? rawMessage,
      };
    } catch {
      // Keep rawMessage
    }
  }

  return {code: directCode.toLowerCase(), message: rawMessage};
}

export function isOfflineOrNetworkError(error: unknown): boolean {
  if (error instanceof ClientValidationError) return false;
  const {code, message} = extractDiagnosticParts(error);
  const lowerMsg = message.toLowerCase();

  if (
    code === 'unavailable' ||
    code === 'firestore/unavailable' ||
    code === 'deadline-exceeded' ||
    code === 'firestore/deadline-exceeded' ||
    code === 'network-request-failed' ||
    code.endsWith('/network-request-failed')
  ) {
    return true;
  }

  return (
    lowerMsg.includes('client is offline') ||
    lowerMsg.includes('failed to get document from server') ||
    lowerMsg.includes('network error') ||
    lowerMsg.includes('network request failed') ||
    lowerMsg.includes('failed to fetch') ||
    lowerMsg.includes('could not reach cloud firestore backend') ||
    lowerMsg.includes('transport errored') ||
    lowerMsg.includes('unavailable')
  );
}

export function isPermissionDeniedError(error: unknown): boolean {
  if (error instanceof ClientValidationError) return false;
  if (isOfflineOrNetworkError(error)) return false;

  const {code, message} = extractDiagnosticParts(error);
  if (code === 'permission-denied' || code === 'firestore/permission-denied') {
    return true;
  }

  const lowerMsg = message.toLowerCase();
  return (
    lowerMsg.includes('missing or insufficient permissions') ||
    lowerMsg.includes('permission-denied') ||
    lowerMsg.includes('permission denied')
  );
}

export function formatUserFriendlySyncError(error: unknown): string {
  if (error instanceof ClientValidationError) {
    return error.message;
  }

  const {code, message} = extractDiagnosticParts(error);
  const lower = message.toLowerCase();

  if (isPermissionDeniedError(error)) {
    return 'Firestore security rules are not published for your project yet. Publish firestore.rules in Firebase Console -> Firestore Database -> Rules, then tap Retry Sync. Your changes are still saved locally.';
  }
  if (isOfflineOrNetworkError(error)) {
    return 'You appear to be offline. Changes are saved on this device and will sync automatically when you reconnect.';
  }
  if (code.includes('resource-exhausted') || lower.includes('quota')) {
    return 'Cloud database daily usage limit reached. Your changes remain safe locally on this device.';
  }
  if (code.includes('unauthenticated') || lower.includes('unauthenticated') || lower.includes('signed out')) {
    return 'Your session expired. Sign in again to continue syncing your commitments.';
  }
  return 'Could not complete cloud synchronization right now. Your changes remain saved on this device and can be retried.';
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  if (error instanceof ClientValidationError) {
    throw error;
  }

  const currentUser = firebaseAuth?.currentUser;
  const rawCode =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as {code?: unknown}).code ?? '')
      : null;

  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    code: rawCode,
    authInfo: {
      userId: currentUser?.uid ?? null,
      email: currentUser?.email ?? null,
      emailVerified: currentUser?.emailVerified ?? null,
      isAnonymous: currentUser?.isAnonymous ?? null,
      tenantId: currentUser?.tenantId ?? null,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) ?? [],
    },
    operationType,
    path,
  };

  if (isPermissionDeniedError(error) || isOfflineOrNetworkError(error)) {
    console.warn('Firestore sync notice:', JSON.stringify(errInfo));
  } else {
    console.error('Firestore Error:', JSON.stringify(errInfo));
  }
  throw new Error(JSON.stringify(errInfo));
}
