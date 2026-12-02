export type AppRoute =
  | 'dashboard'
  | 'promised'
  | 'waiting-on'
  | 'follow-up'
  | 'create'
  | 'history'
  | 'notifications'
  | 'settings';

export type CommitmentDirection = 'promised' | 'waiting_on';

export type CommitmentStatus = 'open' | 'completed';

export type CommitmentPriority = 'low' | 'normal' | 'high';

export type CommitmentCategory = 'Work' | 'Personal' | 'Family' | 'Home' | 'Finance' | 'Community';

export interface FollowUpEntry {
  id: string;
  recordedAt: string;
  note?: string;
  nextFollowUpDate?: string;
}

export interface Commitment {
  id: string;
  title: string;
  direction: CommitmentDirection;
  personName: string;
  personContext?: string;
  dueDate: string; // YYYY-MM-DD
  category: CommitmentCategory;
  priority: CommitmentPriority;
  status: CommitmentStatus;
  notes?: string;
  followUpCount: number;
  lastFollowedUpAt?: string;
  followUpNote?: string;
  nextFollowUpDate?: string; // YYYY-MM-DD
  followUpResolved?: boolean;
  followUpHistory?: FollowUpEntry[];
  createdAt: string;
  completedAt?: string;
  updatedAt?: string;
}

export type ReminderEventType =
  | 'commitment_overdue'
  | 'commitment_due_today'
  | 'commitment_approaching'
  | 'follow_up_due'
  | 'follow_up_overdue';

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  reasonLabel: string;
  eventDate: string; // YYYY-MM-DD
  read: boolean;
  commitmentId: string;
  targetRoute: 'promised' | 'waiting-on' | 'follow-up';
  type: ReminderEventType;
}

export interface NotificationPreferences {
  inAppReminders: boolean;
  browserNotifications: boolean;
  leadTimeDays: 1 | 2 | 3 | 5 | 7;
  categories: {
    overdueCommitments: boolean;
    dueToday: boolean;
    approachingDue: boolean;
    followUpsDue: boolean;
    followUpsOverdue: boolean;
  };
}

export interface NotificationStateRecord {
  readIds: string[];
  dismissedIds: string[];
  browserNotifiedIds: string[];
}

export type ThemeMode = 'light' | 'dark' | 'system';

export type MigrationSource =
  | 'empty'
  | 'local_migrated'
  | 'cloud_preserved'
  | 'merged_local_and_cloud';

export interface UserPreferencesDoc {
  theme?: ThemeMode;
  migrationStartedAt?: string;
  migrationCompletedAt?: string;
  migrationVersion?: number;
  migrationSource?: MigrationSource;
  migratedCount?: number;
  updatedAt?: string;
}

export interface MigrationConflict {
  cloudCount: number;
  localCount: number;
  newLocalCommitments: Commitment[];
  localNotificationPrefs: NotificationPreferences | null;
  localNotificationState: NotificationStateRecord | null;
  localTheme: ThemeMode | null;
}

export interface PendingFollowUpPayload {
  entry: FollowUpEntry;
  note?: string;
  nextFollowUpDate?: string;
}

export type PendingSyncOperation =
  | {
      id: string;
      type: 'upsert';
      commitment: Commitment;
      localUpdatedAt: string;
      baseServerUpdatedAt?: string;
    }
  | {
      id: string;
      type: 'delete';
      localUpdatedAt: string;
      baseServerUpdatedAt?: string;
    }
  | {
      id: string;
      type: 'follow_up';
      localUpdatedAt: string;
      followUp: PendingFollowUpPayload;
    }
  | {
      id: string;
      type: 'schedule_follow_up';
      localUpdatedAt: string;
      nextFollowUpDate?: string;
    }
  | {
      id: string;
      type: 'resolve_follow_up';
      localUpdatedAt: string;
      resolved: boolean;
    };

export interface CloudSyncStatus {
  enabled: boolean;
  isOnline: boolean;
  isLoading: boolean;
  hasPendingWrites: boolean;
  pendingSyncCount: number;
  fromCache: boolean;
  lastSyncedAt: string | null;
  syncError: string | null;
  isPermissionBlocked: boolean;
  migrationStatus: 'idle' | 'migrating' | 'completed' | 'conflict' | 'error';
  migrationError: string | null;
  migrationConflict: MigrationConflict | null;
}

export interface DashboardMetrics {
  promisedOpen: number;
  waitingOnOpen: number;
  attentionNeeded: number;
  completedTotal: number;
  onTimeRate: number;
}
