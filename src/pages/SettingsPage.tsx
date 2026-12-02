import React, {useState} from 'react';
import {Monitor, Moon, RotateCcw, Smartphone, Sun} from 'lucide-react';
import {useOnlineStatus} from '../hooks/useOnlineStatus';
import {AppRoute, ThemeMode} from '../types/commitment';
import {PWAInstallButton} from '../components/layout/PWAInstallButton';
import {Button} from '../components/ui/Button';
import {Card} from '../components/ui/Card';
import {SectionHeader} from '../components/ui/SectionHeader';

interface SettingsPageProps {
  theme: ThemeMode;
  onThemeChange: (mode: ThemeMode) => void;
  onResetSampleData: () => void;
  onNavigate: (route: AppRoute) => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  theme,
  onThemeChange,
  onResetSampleData,
  onNavigate,
}) => {
  const isOnline = useOnlineStatus();
  const [resetDone, setResetDone] = useState(false);

  const themeOptions: {id: ThemeMode; label: string; icon: React.ComponentType<{className?: string}>}[] = [
    {id: 'light', label: 'Light', icon: Sun},
    {id: 'dark', label: 'Dark', icon: Moon},
    {id: 'system', label: 'System', icon: Monitor},
  ];

  const handleReset = () => {
    onResetSampleData();
    setResetDone(true);
    setTimeout(() => setResetDone(false), 2500);
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <SectionHeader
        title="Settings"
        subtitle="Manage appearance, Android PWA installation, and local workspace data."
      />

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
              Android &amp; Mobile App (PWA)
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Install Loopback directly onto your Android home screen for full-screen, offline-ready access.
              {' · '}
              Connectivity: {isOnline ? 'Online' : 'Offline (Local Mode)'}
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
            Add to Home screen. Loopback works even without an internet connection.
          </p>
        </div>
      </Card>

      <Card>
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Sample Data &amp; Future Cloud Sync
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Your commitments are currently stored safely on this device. Firebase Authentication and
          Firestore cloud backup will be connected in a later build step.
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button variant="secondary" onClick={handleReset}>
            <RotateCcw className="h-4 w-4" />
            <span>{resetDone ? 'Sample Data Restored' : 'Restore Sample Data'}</span>
          </Button>
          <Button variant="ghost" onClick={() => onNavigate('dashboard')}>
            Return to Dashboard
          </Button>
        </div>
      </Card>
    </div>
  );
};
