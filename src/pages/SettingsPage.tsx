import React, {useState} from 'react';
import {
  AlertCircle,
  Bell,
  Check,
  Cloud,
  CloudOff,
  Copy,
  Loader2,
  LogOut,
  Monitor,
  Moon,
  RefreshCw,
  RotateCcw,
  Smartphone,
  Sun,
  UserCheck,
} from 'lucide-react';
import {FirestorePersistenceMode} from '../lib/firebase';
import {AppRoute, CloudSyncStatus, ThemeMode} from '../types/commitment';
import {PWAInstallButton} from '../components/layout/PWAInstallButton';
import {Button} from '../components/ui/Button';
import {Card} from '../components/ui/Card';
import {SectionHeader} from '../components/ui/SectionHeader';

interface SettingsPageProps {
  theme: ThemeMode;
  onThemeChange: (mode: ThemeMode) => void;
  onResetSampleData: () => void;
  onNavigate: (route: AppRoute) => void;
  userEmail: string | null;
  onLogout: () => Promise<void>;
  syncStatus: CloudSyncStatus;
  persistenceMode: FirestorePersistenceMode;
  onRetrySync: () => Promise<void>;
  onResolveConflict: (strategy: 'keep_cloud' | 'merge_local') => Promise<void>;
}

function formatSyncTimestamp(iso: string | null): string {
  if (!iso) return 'Waiting for server confirmation';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Recently synced';
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatPersistenceLabel(mode: FirestorePersistenceMode): string {
  switch (mode) {
    case 'multi-tab':
      return 'Multi-tab browser offline cache';
    case 'single-tab':
      return 'Single-tab browser offline cache';
    case 'memory':
      return 'In-memory session cache (persistent storage unavailable)';
    default:
      return 'Local device storage';
  }
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  theme,
  onThemeChange,
  onResetSampleData,
  onNavigate,
  userEmail,
  onLogout,
  syncStatus,
  persistenceMode,
  onRetrySync,
  onResolveConflict,
}) => {
  const [resetDone, setResetDone] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [confirmPendingLogout, setConfirmPendingLogout] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [rulesCopied, setRulesCopied] = useState(false);

  const handleCopyRules = async () => {
    try {
      const {default: firestoreRulesText} = await import('../../firestore.rules?raw');
      await navigator.clipboard.writeText(firestoreRulesText);
      setRulesCopied(true);
      setTimeout(() => setRulesCopied(false), 2500);
    } catch {
      // Clipboard API unavailable in restricted contexts
    }
  };

  const themeOptions: {id: ThemeMode; label: string; icon: React.ComponentType<{className?: string}>}[] = [
    {id: 'light', label: 'Light', icon: Sun},
    {id: 'dark', label: 'Dark', icon: Moon},
    {id: 'system', label: 'System', icon: Monitor},
  ];

  const handleConfirmReset = () => {
    onResetSampleData();
    setConfirmReset(false);
    setResetDone(true);
    setTimeout(() => setResetDone(false), 2500);
  };

  const handleConfirmLogout = async (bypassPendingCheck = false) => {
    if (signingOut) return;
    if (!bypassPendingCheck && syncStatus.pendingSyncCount > 0) {
      setConfirmPendingLogout(true);
      return;
    }
    setSigningOut(true);
    try {
      await onLogout();
    } finally {
      setSigningOut(false);
      setConfirmLogout(false);
      setConfirmPendingLogout(false);
    }
  };

  const handleRetrySync = async () => {
    if (retrying) return;
    setRetrying(true);
    try {
      await onRetrySync();
    } finally {
      setRetrying(false);
    }
  };

  const handleConflictAction = async (strategy: 'keep_cloud' | 'merge_local') => {
    if (resolving) return;
    setResolving(true);
    try {
      await onResolveConflict(strategy);
    } finally {
      setResolving(false);
    }
  };

  const activeError =
    !syncStatus.isOnline && !syncStatus.isPermissionBlocked
      ? null
      : syncStatus.migrationError || syncStatus.syncError;

  const syncSummaryLabel = !syncStatus.enabled
    ? 'Disabled'
    : !syncStatus.isOnline
      ? syncStatus.pendingSyncCount > 0
        ? `Offline (${syncStatus.pendingSyncCount} Queued)`
        : 'Offline (Local Cache)'
      : activeError
        ? 'Needs Attention'
        : syncStatus.migrationStatus === 'migrating' || syncStatus.isLoading
          ? 'Syncing...'
          : syncStatus.pendingSyncCount > 0
            ? `Pending Upload (${syncStatus.pendingSyncCount})`
            : syncStatus.hasPendingWrites
              ? 'Pending Upload'
              : 'Synced';

  const pendingStateLabel = !syncStatus.enabled
    ? 'Local only'
    : syncStatus.pendingSyncCount > 0
      ? `${syncStatus.pendingSyncCount} unsynced local change${syncStatus.pendingSyncCount === 1 ? '' : 's'} queued`
      : syncStatus.hasPendingWrites
        ? 'Local changes waiting to upload'
        : 'All changes saved to cloud';

  return (
    <div className="space-y-6 max-w-3xl">
      <SectionHeader
        title="Settings"
        subtitle="Manage your account, cloud sync, appearance, and PWA installation."
      />

      <Card>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <UserCheck className="h-4 w-4 shrink-0 text-blue-700 dark:text-blue-400" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Account &amp; Session
              </h2>
            </div>
            <p className="mt-1.5 text-sm text-slate-700 dark:text-slate-300 break-all">
              Signed in as{' '}
              <span className="font-medium text-slate-900 dark:text-slate-100">
                {userEmail ?? 'Authenticated user'}
              </span>
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              All commitments and reminder preferences are isolated to your signed-in account.
              Signing out preserves your cloud data safely.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!confirmLogout ? (
              <Button variant="secondary" onClick={() => handleConfirmLogout(false)}>
                <LogOut className="h-4 w-4" />
                <span>Sign Out</span>
              </Button>
            ) : confirmPendingLogout ? (
              <div className="flex flex-col gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
                <p className="font-semibold">Unsynced local changes exist ({syncStatus.pendingSyncCount})</p>
                <p className="opacity-90">
                  Signing out now preserves your offline changes in this browser profile, but they will not upload to the cloud until you sign back in online.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => void handleConfirmLogout(true)}
                    disabled={signingOut}
                  >
                    {signingOut ? 'Signing Out...' : 'Sign Out Anyway'}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setConfirmLogout(false);
                      setConfirmPendingLogout(false);
                    }}
                    disabled={signingOut}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <Button
                  variant="danger"
                  onClick={() => void handleConfirmLogout(false)}
                  disabled={signingOut}
                >
                  <LogOut className="h-4 w-4" />
                  <span>{signingOut ? 'Signing Out...' : 'Confirm Sign Out'}</span>
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => {
                    setConfirmLogout(false);
                    setConfirmPendingLogout(false);
                  }}
                  disabled={signingOut}
                >
                  Cancel
                </Button>
              </>
            )}
          </div>
        </div>
      </Card>

      <Card>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              {syncStatus.enabled && syncStatus.isOnline ? (
                <Cloud className="h-4 w-4 shrink-0 text-blue-700 dark:text-blue-400" />
              ) : (
                <CloudOff className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              )}
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Cloud Synchronization
              </h2>
            </div>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Real-time Firestore sync keeps commitments, follow-ups, and reminders up to date
              across your signed-in devices.
            </p>
          </div>

          <Button
            variant="secondary"
            size="sm"
            onClick={handleRetrySync}
            disabled={!syncStatus.enabled || retrying}
          >
            {retrying ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
            <span>{retrying ? 'Checking...' : 'Check Sync'}</span>
          </Button>
        </div>

        <dl className="mt-4 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 text-sm sm:grid-cols-2 dark:border-slate-800">
          <div>
            <dt className="text-xs text-slate-500 dark:text-slate-400">Cloud Sync</dt>
            <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
              {syncStatus.enabled ? 'Enabled' : 'Disabled'}
              {' · '}
              <span
                className={
                  activeError
                    ? 'text-red-600 dark:text-red-400'
                    : syncStatus.hasPendingWrites || !syncStatus.isOnline
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-emerald-700 dark:text-emerald-400'
                }
              >
                {syncSummaryLabel}
              </span>
            </dd>
          </div>

          <div>
            <dt className="text-xs text-slate-500 dark:text-slate-400">Connection State</dt>
            <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
              {syncStatus.isOnline ? 'Online' : 'Offline'}
            </dd>
          </div>

          <div>
            <dt className="text-xs text-slate-500 dark:text-slate-400">Pending Changes</dt>
            <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
              {pendingStateLabel}
            </dd>
          </div>

          <div>
            <dt className="text-xs text-slate-500 dark:text-slate-400">Last Successful Sync</dt>
            <dd className="mt-0.5 font-medium tabular-nums text-slate-900 dark:text-slate-100">
              {formatSyncTimestamp(syncStatus.lastSyncedAt)}
            </dd>
          </div>
        </dl>

        <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
          Offline cache: {formatPersistenceLabel(persistenceMode)}
        </p>

        {activeError && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/80 p-3.5 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <div className="space-y-2.5">
              <p>{activeError}</p>
              <div className="flex flex-wrap items-center gap-2">
                {syncStatus.isPermissionBlocked && (
                  <Button variant="primary" size="sm" onClick={() => void handleCopyRules()}>
                    {rulesCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{rulesCopied ? 'Copied firestore.rules' : 'Copy firestore.rules'}</span>
                  </Button>
                )}
                <Button variant="secondary" size="sm" onClick={handleRetrySync} disabled={retrying}>
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Retry Sync</span>
                </Button>
              </div>
            </div>
          </div>
        )}

        {syncStatus.migrationStatus === 'conflict' && syncStatus.migrationConflict && (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200 space-y-3">
            <div>
              <p className="font-semibold text-sm">Local &amp; cloud commitments found</p>
              <p className="mt-1">
                This account already has {syncStatus.migrationConflict.cloudCount} commitment
                {syncStatus.migrationConflict.cloudCount === 1 ? '' : 's'} in the cloud, and this
                browser has {syncStatus.migrationConflict.newLocalCommitments.length} unsynced local
                commitment
                {syncStatus.migrationConflict.newLocalCommitments.length === 1 ? '' : 's'}. Existing
                cloud items will not be overwritten.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="primary"
                size="sm"
                onClick={() => handleConflictAction('merge_local')}
                disabled={resolving}
              >
                {resolving ? 'Merging...' : 'Add Missing Local Items to Cloud'}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => handleConflictAction('keep_cloud')}
                disabled={resolving}
              >
                Keep Cloud Data Only
              </Button>
            </div>
          </div>
        )}
      </Card>

      <Card>
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Appearance</h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Choose how Loopback looks on your phone, tablet, or desktop.
        </p>

        <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
          {themeOptions.map((opt) => {
            const Icon = opt.icon;
            const active = theme === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onThemeChange(opt.id)}
                className={`flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-50'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </Card>

      <Card>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Reminders &amp; Notifications
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Configure lead times, reminder categories, and browser notification permissions.
            </p>
          </div>
          <Button variant="secondary" onClick={() => onNavigate('notifications')}>
            <Bell className="h-4 w-4" />
            <span>Open Notifications</span>
          </Button>
        </div>
      </Card>

      <Card>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Android &amp; Mobile App (PWA)
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Install Loopback directly onto your Android home screen for full-screen, offline-ready access.
              {' · '}
              Connectivity: {syncStatus.isOnline ? 'Online' : 'Offline (Local Cache)'}
            </p>
          </div>
          <div className="shrink-0">
            <PWAInstallButton compact />
          </div>
        </div>

        <div className="mt-4 flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
          <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
          <p>
            On Android Chrome, tap Install App when prompted—or open the browser menu and select
            Add to Home screen. Loopback remains usable even without an internet connection.
          </p>
        </div>
      </Card>

      <Card>
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Sample Data
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Load Loopback&apos;s realistic sample commitments into your account if you want examples
          to explore. Replacing existing data updates your synced cloud workspace.
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          {!confirmReset ? (
            <Button variant="secondary" onClick={() => setConfirmReset(true)}>
              <RotateCcw className="h-4 w-4" />
              <span>{resetDone ? 'Sample Data Loaded' : 'Load Sample Data'}</span>
            </Button>
          ) : (
            <>
              <Button variant="danger" onClick={handleConfirmReset}>
                <RotateCcw className="h-4 w-4" />
                <span>Replace With Sample Data</span>
              </Button>
              <Button variant="ghost" onClick={() => setConfirmReset(false)}>
                Cancel
              </Button>
            </>
          )}
          <Button variant="ghost" onClick={() => onNavigate('dashboard')}>
            Return to Dashboard
          </Button>
        </div>
      </Card>
    </div>
  );
};
