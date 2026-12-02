import {useCallback, useEffect, useMemo, useState} from 'react';
import {INITIAL_COMMITMENTS, INITIAL_NOTIFICATIONS} from '../data/sampleCommitments';
import {
  Commitment,
  CommitmentCategory,
  CommitmentDirection,
  CommitmentPriority,
  DashboardMetrics,
  NotificationItem,
} from '../types/commitment';

const STORAGE_KEY = 'loopback_commitments_v1';
const NOTIF_STORAGE_KEY = 'loopback_notifications_v1';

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

export function getTodayIsoDate(): string {
  const now = new Date();
  now.setHours(12, 0, 0, 0);
  return now.toISOString().slice(0, 10);
}

export function getDayDelta(dueDate: string): number {
  const today = new Date(getTodayIsoDate() + 'T12:00:00');
  const target = new Date(dueDate + 'T12:00:00');
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function formatRelativeDue(dueDate: string): {
  label: string;
  urgency: 'overdue' | 'today' | 'soon' | 'upcoming';
} {
  const delta = getDayDelta(dueDate);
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
  const formatted = new Date(dueDate + 'T12:00:00').toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
  return {label: formatted, urgency: 'upcoming'};
}

export function useCommitments() {
  const [commitments, setCommitments] = useState<Commitment[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch {
      // Fallback to initial realistic sample data
    }
    return INITIAL_COMMITMENTS;
  });

  const [notifications, setNotifications] = useState<NotificationItem[]>(() => {
    try {
      const saved = localStorage.getItem(NOTIF_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed;
        }
      }
    } catch {
      // Fallback to sample notifications
    }
    return INITIAL_NOTIFICATIONS;
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(commitments));
    } catch {
      // Ignore storage quota errors
    }
  }, [commitments]);

  useEffect(() => {
    try {
      localStorage.setItem(NOTIF_STORAGE_KEY, JSON.stringify(notifications));
    } catch {
      // Ignore storage quota errors
    }
  }, [notifications]);

  const toggleStatus = useCallback((id: string) => {
    setCommitments((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const nextStatus = item.status === 'open' ? 'completed' : 'open';
        return {
          ...item,
          status: nextStatus,
          completedAt: nextStatus === 'completed' ? new Date().toISOString() : undefined,
        };
      }),
    );
  }, []);

  const recordFollowUp = useCallback((id: string) => {
    setCommitments((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              followUpCount: item.followUpCount + 1,
              lastFollowedUpAt: new Date().toISOString(),
            }
          : item,
      ),
    );
  }, []);

  const createCommitment = useCallback((input: CreateCommitmentInput) => {
    const newItem: Commitment = {
      id: `cmt-${Date.now()}`,
      title: input.title.trim(),
      direction: input.direction,
      personName: input.personName.trim(),
      personContext: input.personContext?.trim() || undefined,
      dueDate: input.dueDate,
      category: input.category,
      priority: input.priority,
      status: 'open',
      notes: input.notes?.trim() || undefined,
      followUpCount: 0,
      createdAt: new Date().toISOString(),
    };
    setCommitments((prev) => [newItem, ...prev]);
    return newItem;
  }, []);

  const deleteCommitment = useCallback((id: string) => {
    setCommitments((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const resetSampleData = useCallback(() => {
    setCommitments(INITIAL_COMMITMENTS);
    setNotifications(INITIAL_NOTIFICATIONS);
  }, []);

  const markAllNotificationsRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({...n, read: true})));
  }, []);

  const metrics: DashboardMetrics = useMemo(() => {
    const openItems = commitments.filter((c) => c.status === 'open');
    const completedItems = commitments.filter((c) => c.status === 'completed');
    const promisedOpen = openItems.filter((c) => c.direction === 'promised').length;
    const waitingOnOpen = openItems.filter((c) => c.direction === 'waiting_on').length;
    const attentionNeeded = openItems.filter((c) => getDayDelta(c.dueDate) <= 0).length;
    const total = commitments.length;
    const onTimeRate = total > 0 ? Math.round(((total - openItems.filter((c) => getDayDelta(c.dueDate) < 0).length) / total) * 100) : 100;

    return {
      promisedOpen,
      waitingOnOpen,
      attentionNeeded,
      completedTotal: completedItems.length,
      onTimeRate,
    };
  }, [commitments]);

  const unreadNotifications = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications],
  );

  return {
    commitments,
    notifications,
    unreadNotifications,
    metrics,
    toggleStatus,
    recordFollowUp,
    createCommitment,
    deleteCommitment,
    resetSampleData,
    markAllNotificationsRead,
  };
}
