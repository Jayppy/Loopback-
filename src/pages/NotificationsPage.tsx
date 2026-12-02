import React, {useMemo, useState} from 'react';
import {
  AlertCircle,
  ArrowRight,
  Bell,
  BellOff,
  Calendar,
  Check,
  CheckCheck,
  Clock,
  RefreshCw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {BrowserNotificationPermission} from '../hooks/useCommitments';
import {
  AppRoute,
  Commitment,
  NotificationItem,
  NotificationPreferences,
} from '../types/commitment';
import {formatCalendarDate} from '../utils/historyInsights';
import {Button} from '../components/ui/Button';
import {Card} from '../components/ui/Card';
import {EmptyState} from '../components/ui/EmptyState';
import {SectionHeader} from '../components/ui/SectionHeader';

interface NotificationsPageProps {
  commitments: Commitment[];
  notifications: NotificationItem[];
  dismissedCount: number;
  unreadCount: number;
  preferences: NotificationPreferences;
  browserPermission: BrowserNotificationPermission;
  onSelectCommitment: (commitment: Commitment) => void;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onDismiss: (id: string) => void;
  onRestoreDismissed: () => void;
  onUpdatePreferences: (
    updater: (prev: NotificationPreferences) => NotificationPreferences,
  ) => void;
  onRequestBrowserPermission: () => Promise<BrowserNotificationPermission>;
  onRefreshBrowserPermission: () => BrowserNotificationPermission;
  onSendTestNotification: () => Promise<{ok: boolean; message: string}>;
  onNavigate: (route: AppRoute) => void;
}

type NotificationsTab = 'reminders' | 'preferences';
type ReminderFilter = 'all' | 'unread' | 'overdue' | 'follow_up';

const LEAD_TIME_OPTIONS: {value: NotificationPreferences['leadTimeDays']; label: string}[] = [
  {value: 1, label: '1 day before'},
  {value: 2, label: '2 days before'},
  {value: 3, label: '3 days before'},
  {value: 5, label: '5 days before'},
  {value: 7, label: '7 days before'},
];

export const NotificationsPage: React.FC<NotificationsPageProps> = ({
  commitments,
  notifications,
  dismissedCount,
  unreadCount,
  preferences,
  browserPermission,
  onSelectCommitment,
  onMarkRead,
  onMarkAllRead,
  onDismiss,
  onRestoreDismissed,
  onUpdatePreferences,
  onRequestBrowserPermission,
  onRefreshBrowserPermission,
  onSendTestNotification,
  onNavigate,
}) => {
  const [activeTab, setActiveTab] = useState<NotificationsTab>('reminders');
  const [filter, setFilter] = useState<ReminderFilter>('all');
  const [sendingTest, setSendingTest] = useState(false);
  const [testFeedback, setTestFeedback] = useState<{ok: boolean; message: string} | null>(null);
  const [retryFeedback, setRetryFeedback] = useState('');

  const counts = useMemo(() => {
    const unread = notifications.filter((n) => !n.read).length;
    const overdue = notifications.filter(
      (n) => n.type === 'commitment_overdue' || n.type === 'follow_up_overdue',
    ).length;
    const followUp = notifications.filter(
      (n) => n.type === 'follow_up_due' || n.type === 'follow_up_overdue',
    ).length;
    return {
      all: notifications.length,
      unread,
      overdue,
      follow_up: followUp,
    };
  }, [notifications]);

  const filteredNotifications = useMemo(() => {
    return notifications.filter((item) => {
      if (filter === 'unread') return !item.read;
      if (filter === 'overdue') {
        return item.type === 'commitment_overdue' || item.type === 'follow_up_overdue';
      }
      if (filter === 'follow_up') {
        return item.type === 'follow_up_due' || item.type === 'follow_up_overdue';
      }
      return true;
    });
  }, [notifications, filter]);

  const getSectionLabel = (route: NotificationItem['targetRoute']) => {
    if (route === 'promised') return 'Go to Promised';
    if (route === 'waiting-on') return 'Go to Waiting On';
    return 'Go to Follow Up';
  };

  const renderReminderIcon = (type: NotificationItem['type']) => {
    if (type === 'commitment_overdue' || type === 'follow_up_overdue') {
      return (
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600 dark:bg-red-950/50 dark:text-red-400">
          <AlertCircle className="h-4 w-4" />
        </span>
      );
    }
    if (type === 'follow_up_due' || type === 'commitment_due_today') {
      return (
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-400">
          <Clock className="h-4 w-4" />
        </span>
      );
    }
    return (
      <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
        <Calendar className="h-4 w-4" />
      </span>
    );
  };

  const handleEnableBrowserClick = async () => {
    setRetryFeedback('');
    const result = await onRequestBrowserPermission();
    if (result === 'denied') {
      setRetryFeedback(
        'Permission is currently blocked by your browser. Update site settings for Loopback and check again.',
      );
    }
  };

  const handleCheckOrRetry = async () => {
    setRetryFeedback('');
    const current = onRefreshBrowserPermission();
    if (current === 'default') {
      await onRequestBrowserPermission();
      return;
    }
    if (current === 'denied') {
      setRetryFeedback(
        'Notifications are still blocked in browser site settings. Change permission to Allow, then tap Check Permission again.',
      );
    } else if (current === 'granted') {
      onUpdatePreferences((prev) => ({...prev, browserNotifications: true}));
      setRetryFeedback('Permission granted! Browser reminders are now active.');
    }
  };

  const handleTestNotification = async () => {
    if (sendingTest) return;
    setSendingTest(true);
    setTestFeedback(null);
    try {
      const result = await onSendTestNotification();
      setTestFeedback(result);
    } finally {
      setSendingTest(false);
    }
    setTimeout(() => setTestFeedback(null), 4500);
  };

  const permissionStatusText: Record<BrowserNotificationPermission, string> = {
    granted: 'Granted',
    default: 'Not requested yet',
    denied: 'Denied / Blocked',
    unsupported: 'Not supported in this browser',
  };

  const toggleCategory = (key: keyof NotificationPreferences['categories']) => {
    onUpdatePreferences((prev) => ({
      ...prev,
      categories: {
        ...prev.categories,
        [key]: !prev.categories[key],
      },
    }));
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Notifications"
        subtitle="Reminders generated automatically from your commitment due dates and scheduled follow-ups."
        action={
          activeTab === 'reminders' && unreadCount > 0 ? (
            <Button variant="secondary" onClick={onMarkAllRead}>
              <CheckCheck className="h-4 w-4" />
              <span>Mark all read</span>
            </Button>
          ) : undefined
        }
      />

      {/* Primary View Tabs: Reminders vs Preferences */}
      <div
        role="tablist"
        aria-label="Notifications sections"
        className="inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800/80"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'reminders'}
          onClick={() => setActiveTab('reminders')}
          className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg px-4 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 cursor-pointer ${
            activeTab === 'reminders'
              ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-50'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
          }`}
        >
          <Bell className="h-3.5 w-3.5" />
          <span>Reminders</span>
          <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {unreadCount}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'preferences'}
          onClick={() => setActiveTab('preferences')}
          className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg px-4 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 cursor-pointer ${
            activeTab === 'preferences'
              ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-50'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
          }`}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <span>Preferences</span>
        </button>
      </div>

      {activeTab === 'reminders' ? (
        <div className="space-y-4">
          {!preferences.inAppReminders ? (
            <Card>
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    <BellOff className="h-5 w-5" />
                  </span>
                  <div>
                    <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      In-app reminders are paused
                    </h2>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                      Turn in-app reminders back on to see alerts for upcoming, due, and overdue
                      commitments.
                    </p>
                  </div>
                </div>
                <Button
                  variant="primary"
                  onClick={() =>
                    onUpdatePreferences((prev) => ({...prev, inAppReminders: true}))
                  }
                >
                  Enable In-App Reminders
                </Button>
              </div>
            </Card>
          ) : (
            <>
              {/* Filter Bar + Dismissed Restore */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div
                  role="tablist"
                  aria-label="Filter notifications"
                  className="inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800/80"
                >
                  {(
                    [
                      {id: 'all', label: 'All Active', count: counts.all},
                      {id: 'unread', label: 'Unread', count: counts.unread},
                      {id: 'overdue', label: 'Overdue', count: counts.overdue},
                      {id: 'follow_up', label: 'Follow-Ups', count: counts.follow_up},
                    ] as {id: ReminderFilter; label: string; count: number}[]
                  ).map((tab) => {
                    const active = filter === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setFilter(tab.id)}
                        className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 cursor-pointer ${
                          active
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-50'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                        }`}
                      >
                        <span>{tab.label}</span>
                        <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {tab.count}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {dismissedCount > 0 && (
                  <button
                    type="button"
                    onClick={onRestoreDismissed}
                    className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 whitespace-nowrap cursor-pointer dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Restore dismissed ({dismissedCount})
                  </button>
                )}
              </div>

              {filteredNotifications.length === 0 ? (
                <EmptyState
                  icon={Bell}
                  title={
                    notifications.length === 0
                      ? 'No active reminders'
                      : 'No reminders match this filter'
                  }
                  description={
                    notifications.length === 0
                      ? 'You have no overdue, due today, or upcoming reminders within your selected lead time.'
                      : 'Try switching back to All Active or adjust your reminder categories in Preferences.'
                  }
                  actionLabel={
                    notifications.length === 0 ? 'Go to Dashboard' : 'Show All Active'
                  }
                  onAction={() => {
                    if (notifications.length === 0) {
                      onNavigate('dashboard');
                    } else {
                      setFilter('all');
                    }
                  }}
                />
              ) : (
                <Card padding="none" className="overflow-hidden">
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredNotifications.map((notif) => {
                      const linked = commitments.find((c) => c.id === notif.commitmentId);

                      return (
                        <div
                          key={notif.id}
                          className={`px-4 py-4 sm:px-5 transition-colors ${
                            notif.read
                              ? 'bg-white dark:bg-slate-900'
                              : 'bg-blue-50/35 dark:bg-blue-950/15'
                          }`}
                        >
                          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                            <div className="flex items-start gap-3 min-w-0 flex-1">
                              {renderReminderIcon(notif.type)}

                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                  {!notif.read && (
                                    <span className="text-xs font-semibold text-blue-700 dark:text-blue-400">
                                      Unread
                                    </span>
                                  )}
                                  {!notif.read && (
                                    <span
                                      aria-hidden="true"
                                      className="text-xs text-slate-400"
                                    >
                                      ·
                                    </span>
                                  )}
                                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                                    {notif.reasonLabel}
                                  </span>
                                  <span
                                    aria-hidden="true"
                                    className="text-xs text-slate-400"
                                  >
                                    ·
                                  </span>
                                  <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400">
                                    {formatCalendarDate(notif.eventDate)}
                                  </span>
                                </div>

                                <h3 className="mt-1 text-sm font-semibold text-slate-900 sm:text-base dark:text-slate-100">
                                  {notif.title}
                                  {linked ? ` — ${linked.title}` : ''}
                                </h3>
                                <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
                                  {notif.message}
                                </p>
                              </div>
                            </div>

                            {/* Notification Actions */}
                            <div className="flex flex-wrap items-center gap-2 shrink-0 pl-0 sm:pl-12 lg:pl-0">
                              {linked && (
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => onSelectCommitment(linked)}
                                >
                                  <span>Open Commitment</span>
                                </Button>
                              )}

                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => onNavigate(notif.targetRoute)}
                              >
                                <span>{getSectionLabel(notif.targetRoute)}</span>
                                <ArrowRight className="h-3.5 w-3.5" />
                              </Button>

                              {!notif.read && (
                                <button
                                  type="button"
                                  onClick={() => onMarkRead(notif.id)}
                                  aria-label={`Mark notification read: ${notif.title}`}
                                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-blue-700 hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 whitespace-nowrap cursor-pointer dark:text-blue-400 dark:hover:bg-blue-950/50"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                  <span>Mark read</span>
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => onDismiss(notif.id)}
                                aria-label={`Dismiss notification: ${notif.title}`}
                                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 cursor-pointer dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                                title="Dismiss reminder"
                              >
                                <X className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </Card>
              )}
            </>
          )}
        </div>
      ) : (
        /* Preferences Tab */
        <div className="space-y-6 max-w-3xl">
          {/* In-App Reminders & Lead Time */}
          <Card>
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  In-App Reminders
                </h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  Show reminder alerts inside Loopback based on your commitment deadlines and
                  follow-up schedule.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={preferences.inAppReminders}
                aria-label="Toggle in-app reminders"
                onClick={() =>
                  onUpdatePreferences((prev) => ({
                    ...prev,
                    inAppReminders: !prev.inAppReminders,
                  }))
                }
                className="inline-flex min-h-[44px] min-w-[48px] shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 cursor-pointer"
              >
                <span
                  className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors ${
                    preferences.inAppReminders
                      ? 'bg-blue-700 dark:bg-blue-600'
                      : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
                      preferences.inAppReminders ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </span>
              </button>
            </div>

            <div className="mt-5 border-t border-slate-100 pt-4 dark:border-slate-800">
              <label
                htmlFor="lead-time-select"
                className="block text-sm font-medium text-slate-800 dark:text-slate-200"
              >
                Reminder lead time for approaching deadlines
              </label>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Choose how early Loopback reminds you before a commitment is due.
              </p>
              <select
                id="lead-time-select"
                value={preferences.leadTimeDays}
                onChange={(e) =>
                  onUpdatePreferences((prev) => ({
                    ...prev,
                    leadTimeDays: Number(
                      e.target.value,
                    ) as NotificationPreferences['leadTimeDays'],
                  }))
                }
                className="mt-2 min-h-[44px] w-full max-w-xs rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none cursor-pointer dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {LEAD_TIME_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </Card>

          {/* Reminder Categories */}
          <Card>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Reminder Categories
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Choose which types of deadline and follow-up alerts appear in your Notifications
              Center.
            </p>

            <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
              {(
                [
                  {
                    key: 'overdueCommitments',
                    label: 'Overdue commitments',
                    description: 'Alert when a promise or waiting item passes its due date.',
                  },
                  {
                    key: 'dueToday',
                    label: 'Commitments due today',
                    description: 'Morning reminder for commitments scheduled for today.',
                  },
                  {
                    key: 'approachingDue',
                    label: 'Approaching due dates',
                    description: 'Early heads-up within your configured reminder lead time.',
                  },
                  {
                    key: 'followUpsDue',
                    label: 'Scheduled follow-ups due today',
                    description: 'Remind when a commitment reaches its next follow-up date.',
                  },
                  {
                    key: 'followUpsOverdue',
                    label: 'Overdue follow-ups',
                    description: 'Alert when a scheduled follow-up date has passed.',
                  },
                ] as {
                  key: keyof NotificationPreferences['categories'];
                  label: string;
                  description: string;
                }[]
              ).map((cat) => {
                const enabled = preferences.categories[cat.key];
                return (
                  <div
                    key={cat.key}
                    className="flex items-center justify-between gap-4 py-3.5 first:pt-1 last:pb-1"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {cat.label}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {cat.description}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={enabled}
                      aria-label={cat.label}
                      onClick={() => toggleCategory(cat.key)}
                      className="inline-flex min-h-[44px] min-w-[48px] shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 cursor-pointer"
                    >
                      <span
                        className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors ${
                          enabled
                            ? 'bg-blue-700 dark:bg-blue-600'
                            : 'bg-slate-300 dark:bg-slate-700'
                        }`}
                      >
                        <span
                          className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
                            enabled ? 'translate-x-6' : 'translate-x-1'
                          }`}
                        />
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>
          </Card>

          {/* Browser Notifications & Permission Management */}
          <Card>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Browser Notifications
                </h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  Permission status:{' '}
                  <strong className="font-medium text-slate-900 dark:text-slate-100">
                    {permissionStatusText[browserPermission]}
                  </strong>
                </p>
              </div>

              {browserPermission === 'granted' && (
                <button
                  type="button"
                  role="switch"
                  aria-checked={preferences.browserNotifications}
                  aria-label="Enable browser notifications"
                  onClick={() =>
                    onUpdatePreferences((prev) => ({
                      ...prev,
                      browserNotifications: !prev.browserNotifications,
                    }))
                  }
                  className="inline-flex min-h-[44px] min-w-[48px] shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 cursor-pointer"
                >
                  <span
                    className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors ${
                      preferences.browserNotifications
                        ? 'bg-blue-700 dark:bg-blue-600'
                        : 'bg-slate-300 dark:bg-slate-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
                        preferences.browserNotifications ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </span>
                </button>
              )}
            </div>

            <div className="mt-4 space-y-3">
              {browserPermission === 'default' && (
                <div className="flex flex-wrap items-center gap-3">
                  <Button variant="primary" onClick={handleEnableBrowserClick}>
                    <Bell className="h-4 w-4" />
                    <span>Enable Notifications</span>
                  </Button>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Loopback only asks your browser when you tap this button.
                  </span>
                </div>
              )}

              {browserPermission === 'denied' && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-xs leading-relaxed text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
                  <p className="font-semibold">Browser notifications are currently blocked</p>
                  <p className="mt-1">
                    Browsers do not allow apps to show the permission prompt again once blocked.
                    To enable them, open your browser or Android Chrome site settings for Loopback,
                    set Notifications to <strong>Allow</strong>, then tap Check Permission below.
                  </p>
                  <div className="mt-3">
                    <Button variant="secondary" size="sm" onClick={handleCheckOrRetry}>
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Check Permission</span>
                    </Button>
                  </div>
                </div>
              )}

              {browserPermission === 'granted' && (
                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void handleTestNotification()}
                    disabled={!preferences.browserNotifications || sendingTest}
                  >
                    <Bell className="h-3.5 w-3.5" />
                    <span>{sendingTest ? 'Sending...' : 'Send Test Notification'}</span>
                  </Button>
                  {testFeedback && (
                    <span
                      role="status"
                      className={`text-xs font-medium ${
                        testFeedback.ok
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {testFeedback.message}
                    </span>
                  )}
                </div>
              )}

              {browserPermission === 'unsupported' && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Your current browser, WebView, or embedded view does not support Web or Service
                  Worker notifications. In-app reminders continue to work normally.
                </p>
              )}

              {retryFeedback && (
                <p className="text-xs text-slate-600 dark:text-slate-300">{retryFeedback}</p>
              )}

              <p className="border-t border-slate-100 pt-3 text-xs leading-relaxed text-slate-500 dark:border-slate-800 dark:text-slate-400">
                Note: Local browser notifications can only be shown while Loopback is open in your
                browser. Delivery when the app or browser is completely closed requires a backend
                push service (planned for a future Firebase integration).
              </p>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
};
