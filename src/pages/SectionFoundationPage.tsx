import React from 'react';
import {Bell, CheckCheck, Plus} from 'lucide-react';
import {getDayDelta} from '../hooks/useCommitments';
import {AppRoute, Commitment, NotificationItem} from '../types/commitment';
import {CommitmentRow} from '../components/commitments/CommitmentRow';
import {Button} from '../components/ui/Button';
import {Card} from '../components/ui/Card';
import {EmptyState} from '../components/ui/EmptyState';
import {SectionHeader} from '../components/ui/SectionHeader';

interface SectionFoundationPageProps {
  route: 'promised' | 'waiting-on' | 'follow-up' | 'history' | 'notifications';
  commitments: Commitment[];
  notifications: NotificationItem[];
  onToggleComplete: (id: string) => void;
  onSelectCommitment: (commitment: Commitment) => void;
  onMarkAllRead: () => void;
  onNavigate: (route: AppRoute) => void;
}

const SECTION_META: Record<
  SectionFoundationPageProps['route'],
  {title: string; subtitle: string; roadmapNote: string}
> = {
  promised: {
    title: 'Promised',
    subtitle: 'Everything you committed to deliver for other people.',
    roadmapNote:
      'Foundation view active. Dedicated sorting, person grouping, and deadline templates will be expanded in the next step.',
  },
  'waiting-on': {
    title: 'Waiting On',
    subtitle: 'Commitments other people promised to deliver to you.',
    roadmapNote:
      'Foundation view active. Nudge templates and response tracking will be expanded in the next step.',
  },
  'follow-up': {
    title: 'Follow Up',
    subtitle: 'Items due today or overdue that need a check-in or status update.',
    roadmapNote:
      'Foundation view active. Snooze scheduling and follow-up cadence controls will be added in the next step.',
  },
  history: {
    title: 'History',
    subtitle: 'Completed commitments and your track record over time.',
    roadmapNote:
      'Foundation view active. Monthly reliability insights and search archiving will be added in the next step.',
  },
  notifications: {
    title: 'Notifications',
    subtitle: 'Reminders for upcoming deadlines and overdue follow-ups.',
    roadmapNote:
      'Foundation view active. Local Android push reminders and custom quiet hours will be added in the next step.',
  },
};

export const SectionFoundationPage: React.FC<SectionFoundationPageProps> = ({
  route,
  commitments,
  notifications,
  onToggleComplete,
  onSelectCommitment,
  onMarkAllRead,
  onNavigate,
}) => {
  const meta = SECTION_META[route];

  if (route === 'notifications') {
    const unreadCount = notifications.filter((n) => !n.read).length;
    return (
      <div className="space-y-6">
        <SectionHeader
          title={meta.title}
          subtitle={meta.subtitle}
          action={
            unreadCount > 0 ? (
              <Button variant="secondary" onClick={onMarkAllRead}>
                <CheckCheck className="h-4 w-4" />
                <span>Mark all read</span>
              </Button>
            ) : (
              <Button variant="secondary" onClick={() => onNavigate('dashboard')}>
                Back to Dashboard
              </Button>
            )
          }
        />

        <Card padding="none" className="overflow-hidden">
          {notifications.length > 0 ? (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {notifications.map((notif) => {
                const linked = commitments.find((c) => c.id === notif.commitmentId);
                return (
                  <button
                    key={notif.id}
                    type="button"
                    onClick={() => {
                      if (linked) onSelectCommitment(linked);
                    }}
                    className={`flex w-full items-start gap-3 px-5 py-4 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer ${
                      notif.read ? 'opacity-75' : ''
                    }`}
                  >
                    <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                      <Bell className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {notif.title}
                        {!notif.read && (
                          <span className="ml-2 text-xs font-medium text-blue-700 dark:text-blue-400">
                            · Unread
                          </span>
                        )}
                      </p>
                      <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
                        {notif.message}
                      </p>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-500">
                        {notif.timestamp}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="p-8 text-center text-sm text-slate-500">No notifications yet.</div>
          )}
        </Card>

        <p className="text-xs text-slate-500 dark:text-slate-400">{meta.roadmapNote}</p>
      </div>
    );
  }

  const filteredItems = commitments.filter((item) => {
    if (route === 'promised') return item.status === 'open' && item.direction === 'promised';
    if (route === 'waiting-on') return item.status === 'open' && item.direction === 'waiting_on';
    if (route === 'follow-up') return item.status === 'open' && getDayDelta(item.dueDate) <= 0;
    if (route === 'history') return item.status === 'completed';
    return false;
  });

  return (
    <div className="space-y-6">
      <SectionHeader
        title={meta.title}
        subtitle={meta.subtitle}
        action={
          <Button variant="primary" onClick={() => onNavigate('create')}>
            <Plus className="h-4 w-4" />
            <span>New Commitment</span>
          </Button>
        }
      />

      {filteredItems.length > 0 ? (
        <Card padding="none" className="overflow-hidden">
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredItems.map((item) => (
              <CommitmentRow
                key={item.id}
                commitment={item}
                onToggleComplete={onToggleComplete}
                onSelect={onSelectCommitment}
              />
            ))}
          </div>
        </Card>
      ) : (
        <EmptyState
          icon={Bell}
          title={`No items in ${meta.title}`}
          description="When matching commitments are created or updated, they will appear right here."
          actionLabel="Return to Dashboard"
          onAction={() => onNavigate('dashboard')}
        />
      )}

      <p className="text-xs text-slate-500 dark:text-slate-400">{meta.roadmapNote}</p>
    </div>
  );
};
