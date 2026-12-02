import {Suspense, lazy, useEffect, useRef, useState} from 'react';
import {User} from 'firebase/auth';
import {AlertCircle, Check, CheckCircle2, Copy, Loader2, RefreshCw, X} from 'lucide-react';
import {AppShell} from './components/layout/AppShell';
import {Button} from './components/ui/Button';
import {PageLoadingFallback} from './components/ui/PageLoadingFallback';
import {useCommitments} from './hooks/useCommitments';
import {DashboardPage} from './pages/DashboardPage';
import {AppRoute, Commitment, CommitmentDirection, ThemeMode} from './types/commitment';
import {resolveRouteFromLocation} from './utils/appRouting';

const PromisedPage = lazy(() =>
  import('./pages/PromisedPage').then((m) => ({default: m.PromisedPage})),
);
const WaitingOnPage = lazy(() =>
  import('./pages/WaitingOnPage').then((m) => ({default: m.WaitingOnPage})),
);
const FollowUpPage = lazy(() =>
  import('./pages/FollowUpPage').then((m) => ({default: m.FollowUpPage})),
);
const HistoryPage = lazy(() =>
  import('./pages/HistoryPage').then((m) => ({default: m.HistoryPage})),
);
const CreateCommitmentPage = lazy(() =>
  import('./pages/CreateCommitmentPage').then((m) => ({default: m.CreateCommitmentPage})),
);
const NotificationsPage = lazy(() =>
  import('./pages/NotificationsPage').then((m) => ({default: m.NotificationsPage})),
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({default: m.SettingsPage})),
);
const CommitmentDetailSheet = lazy(() =>
  import('./components/commitments/CommitmentDetailSheet').then((m) => ({
    default: m.CommitmentDetailSheet,
  })),
);

export interface AuthenticatedAppProps {
  user: User;
  theme: ThemeMode;
  onThemeChange: (mode: ThemeMode) => void;
  justRegistered: boolean;
  onDismissWelcome: () => void;
  onLogout: () => Promise<void>;
}

export function AuthenticatedApp({
  user,
  theme,
  onThemeChange,
  justRegistered,
  onDismissWelcome,
  onLogout,
}: AuthenticatedAppProps) {
  const [activeRoute, setActiveRoute] = useState<AppRoute>(() =>
    typeof window !== 'undefined' ? resolveRouteFromLocation(window.location) : 'dashboard',
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [createDefaultDirection, setCreateDefaultDirection] =
    useState<CommitmentDirection>('promised');
  const [createReturnRoute, setCreateReturnRoute] = useState<AppRoute>('dashboard');
  const [rulesCopied, setRulesCopied] = useState(false);

  useEffect(() => {
    const syncFromLocation = () => {
      setActiveRoute(resolveRouteFromLocation(window.location));
    };
    window.addEventListener('popstate', syncFromLocation);
    window.addEventListener('hashchange', syncFromLocation);
    return () => {
      window.removeEventListener('popstate', syncFromLocation);
      window.removeEventListener('hashchange', syncFromLocation);
    };
  }, []);

  const handleCopyRules = async () => {
    try {
      const {default: firestoreRulesText} = await import('../firestore.rules?raw');
      await navigator.clipboard.writeText(firestoreRulesText);
      setRulesCopied(true);
      setTimeout(() => setRulesCopied(false), 2500);
    } catch {
      // Clipboard API unavailable in restricted contexts
    }
  };

  const {
    commitments,
    notifications,
    dismissedNotificationCount,
    unreadNotifications,
    notificationPreferences,
    browserPermission,
    metrics,
    currentLocalDate,
    cloudTheme,
    syncStatus,
    persistenceMode,
    saveCloudTheme,
    retrySyncAndMigration,
    resolveConflict,
    toggleStatus,
    recordFollowUp,
    scheduleFollowUp,
    resolveFollowUp,
    createCommitment,
    updateCommitment,
    deleteCommitment,
    resetSampleData,
    markNotificationRead,
    markAllNotificationsRead,
    dismissNotification,
    restoreDismissedNotifications,
    updateNotificationPreferences,
    requestBrowserNotificationPermission,
    refreshBrowserPermission,
    sendTestBrowserNotification,
  } = useCommitments(user.uid);

  const lastCloudThemeRef = useRef<ThemeMode | null>(null);
  useEffect(() => {
    if (cloudTheme && cloudTheme !== lastCloudThemeRef.current) {
      lastCloudThemeRef.current = cloudTheme;
      onThemeChange(cloudTheme);
    }
  }, [cloudTheme, onThemeChange]);

  const handleThemeChange = (nextTheme: ThemeMode) => {
    onThemeChange(nextTheme);
    saveCloudTheme(nextTheme);
  };

  const selectedCommitment: Commitment | null =
    commitments.find((c) => c.id === selectedId) ?? null;

  const handleNavigate = (route: AppRoute) => {
    if (route === 'create') {
      if (activeRoute === 'waiting-on') {
        setCreateDefaultDirection('waiting_on');
        setCreateReturnRoute('waiting-on');
      } else if (activeRoute === 'promised') {
        setCreateDefaultDirection('promised');
        setCreateReturnRoute('promised');
      } else {
        setCreateDefaultDirection('promised');
        setCreateReturnRoute('dashboard');
      }
    }
    setActiveRoute(route);
  };

  const openCreateWithDirection = (
    direction: CommitmentDirection,
    returnTo: AppRoute,
  ) => {
    setCreateDefaultDirection(direction);
    setCreateReturnRoute(returnTo);
    setActiveRoute('create');
  };

  return (
    <AppShell
      activeRoute={activeRoute}
      onNavigate={handleNavigate}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      accountEmail={user.email}
      counts={{
        promisedOpen: metrics.promisedOpen,
        waitingOnOpen: metrics.waitingOnOpen,
        attentionNeeded: metrics.attentionNeeded,
        unreadNotifications,
      }}
    >
      {justRegistered && (
        <div
          role="status"
          className="mb-6 flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span className="truncate">
              Account created. Welcome to Loopback{user.email ? `, ${user.email}` : ''}.
            </span>
          </div>
          <button
            type="button"
            onClick={onDismissWelcome}
            aria-label="Dismiss welcome message"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-emerald-700 hover:bg-emerald-100 dark:text-emerald-300 dark:hover:bg-emerald-900/50 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {syncStatus.migrationStatus === 'conflict' && syncStatus.migrationConflict && (
        <div
          role="alert"
          className="mb-6 flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950 sm:flex-row sm:items-center sm:justify-between dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200"
        >
          <div className="min-w-0">
            <p className="font-semibold">Local and cloud commitments both exist</p>
            <p className="mt-0.5 text-xs opacity-90">
              Your cloud account already has {syncStatus.migrationConflict.cloudCount} item
              {syncStatus.migrationConflict.cloudCount === 1 ? '' : 's'}, and this browser has{' '}
              {syncStatus.migrationConflict.newLocalCommitments.length} unsynced local item
              {syncStatus.migrationConflict.newLocalCommitments.length === 1 ? '' : 's'}.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              variant="primary"
              size="sm"
              onClick={() => void resolveConflict('merge_local')}
            >
              Add Local Items
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void resolveConflict('keep_cloud')}
            >
              Keep Cloud Only
            </Button>
          </div>
        </div>
      )}

      {(syncStatus.migrationError || syncStatus.syncError) &&
        (syncStatus.isOnline || syncStatus.isPermissionBlocked) && (
        <div
          role="alert"
          className={`mb-6 flex flex-col gap-3 rounded-2xl border p-4 text-sm sm:flex-row sm:items-center sm:justify-between ${
            syncStatus.isPermissionBlocked
              ? 'border-amber-200 bg-amber-50 text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200'
              : 'border-red-200 bg-red-50 text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200'
          }`}
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertCircle
              className={`mt-0.5 h-4 w-4 shrink-0 ${
                syncStatus.isPermissionBlocked
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-red-600 dark:text-red-400'
              }`}
            />
            <span className="text-xs sm:text-sm">
              {syncStatus.migrationError || syncStatus.syncError}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {syncStatus.isPermissionBlocked && (
              <Button variant="primary" size="sm" onClick={() => void handleCopyRules()}>
                {rulesCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{rulesCopied ? 'Copied Rules' : 'Copy firestore.rules'}</span>
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void retrySyncAndMigration()}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Retry Sync</span>
            </Button>
          </div>
        </div>
      )}

      {!syncStatus.migrationError &&
        !syncStatus.syncError &&
        syncStatus.isOnline &&
        syncStatus.pendingSyncCount > 0 &&
        !syncStatus.isLoading && (
          <div
            role="status"
            className="mb-6 flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950 sm:flex-row sm:items-center sm:justify-between dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span className="text-xs sm:text-sm">
                {syncStatus.pendingSyncCount} local change
                {syncStatus.pendingSyncCount === 1 ? '' : 's'} waiting to sync with the cloud.
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void retrySyncAndMigration()}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Retry Sync</span>
              </Button>
            </div>
          </div>
        )}

      {syncStatus.isLoading && commitments.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <Loader2 className="h-6 w-6 animate-spin text-blue-700 dark:text-blue-400" />
          <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-300">
            Loading your synced commitments...
          </p>
        </div>
      ) : (
        <Suspense fallback={<PageLoadingFallback />}>
          {activeRoute === 'dashboard' && (
            <DashboardPage
              commitments={commitments}
              metrics={metrics}
              searchQuery={searchQuery}
              currentLocalDate={currentLocalDate}
              onSearchChange={setSearchQuery}
              onToggleComplete={toggleStatus}
              onSelectCommitment={(c) => setSelectedId(c.id)}
              onNavigate={handleNavigate}
            />
          )}

          {activeRoute === 'promised' && (
            <PromisedPage
              commitments={commitments}
              searchQuery={searchQuery}
              currentLocalDate={currentLocalDate}
              onSearchChange={setSearchQuery}
              onToggleComplete={toggleStatus}
              onSelectCommitment={(c) => setSelectedId(c.id)}
              onCreatePromised={() => openCreateWithDirection('promised', 'promised')}
              onNavigate={handleNavigate}
            />
          )}

          {activeRoute === 'waiting-on' && (
            <WaitingOnPage
              commitments={commitments}
              searchQuery={searchQuery}
              currentLocalDate={currentLocalDate}
              onSearchChange={setSearchQuery}
              onToggleComplete={toggleStatus}
              onRecordFollowUp={recordFollowUp}
              onSelectCommitment={(c) => setSelectedId(c.id)}
              onCreateWaitingOn={() => openCreateWithDirection('waiting_on', 'waiting-on')}
              onNavigate={handleNavigate}
            />
          )}

          {activeRoute === 'follow-up' && (
            <FollowUpPage
              commitments={commitments}
              searchQuery={searchQuery}
              currentLocalDate={currentLocalDate}
              onSearchChange={setSearchQuery}
              onSelectCommitment={(c) => setSelectedId(c.id)}
              onRecordFollowUp={recordFollowUp}
              onScheduleFollowUp={scheduleFollowUp}
              onResolveFollowUp={resolveFollowUp}
              onToggleComplete={toggleStatus}
              onNavigate={handleNavigate}
            />
          )}

          {activeRoute === 'history' && (
            <HistoryPage
              commitments={commitments}
              searchQuery={searchQuery}
              currentLocalDate={currentLocalDate}
              onSearchChange={setSearchQuery}
              onSelectCommitment={(c) => setSelectedId(c.id)}
              onReopenCommitment={toggleStatus}
              onNavigate={handleNavigate}
            />
          )}

          {activeRoute === 'create' && (
            <CreateCommitmentPage
              key={`${createDefaultDirection}-${createReturnRoute}`}
              defaultDirection={createDefaultDirection}
              returnRoute={createReturnRoute}
              onCreate={createCommitment}
              onNavigate={handleNavigate}
            />
          )}

          {activeRoute === 'settings' && (
            <SettingsPage
              theme={theme}
              onThemeChange={handleThemeChange}
              onResetSampleData={resetSampleData}
              onNavigate={handleNavigate}
              userEmail={user.email}
              onLogout={onLogout}
              syncStatus={syncStatus}
              persistenceMode={persistenceMode}
              onRetrySync={retrySyncAndMigration}
              onResolveConflict={resolveConflict}
            />
          )}

          {activeRoute === 'notifications' && (
            <NotificationsPage
              commitments={commitments}
              notifications={notifications}
              dismissedCount={dismissedNotificationCount}
              unreadCount={unreadNotifications}
              preferences={notificationPreferences}
              browserPermission={browserPermission}
              onSelectCommitment={(c) => setSelectedId(c.id)}
              onMarkRead={markNotificationRead}
              onMarkAllRead={markAllNotificationsRead}
              onDismiss={dismissNotification}
              onRestoreDismissed={restoreDismissedNotifications}
              onUpdatePreferences={updateNotificationPreferences}
              onRequestBrowserPermission={requestBrowserNotificationPermission}
              onRefreshBrowserPermission={refreshBrowserPermission}
              onSendTestNotification={sendTestBrowserNotification}
              onNavigate={handleNavigate}
            />
          )}
        </Suspense>
      )}

      {selectedCommitment && (
        <Suspense fallback={null}>
          <CommitmentDetailSheet
            commitment={selectedCommitment}
            currentLocalDate={currentLocalDate}
            onClose={() => setSelectedId(null)}
            onToggleComplete={toggleStatus}
            onFollowUp={recordFollowUp}
            onUpdate={updateCommitment}
            onDelete={deleteCommitment}
          />
        </Suspense>
      )}
    </AppShell>
  );
}
