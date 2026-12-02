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
  createdAt: string;
  completedAt?: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
  commitmentId?: string;
  type: 'overdue' | 'due_today' | 'follow_up';
}

export type ThemeMode = 'light' | 'dark' | 'system';

export interface DashboardMetrics {
  promisedOpen: number;
  waitingOnOpen: number;
  attentionNeeded: number;
  completedTotal: number;
  onTimeRate: number;
}
