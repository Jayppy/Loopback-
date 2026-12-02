/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {useState} from 'react';
import {CommitmentDetailSheet} from './components/commitments/CommitmentDetailSheet';
import {AppShell} from './components/layout/AppShell';
import {useCommitments} from './hooks/useCommitments';
import {useTheme} from './hooks/useTheme';
import {CreateCommitmentPage} from './pages/CreateCommitmentPage';
import {DashboardPage} from './pages/DashboardPage';
import {SectionFoundationPage} from './pages/SectionFoundationPage';
import {SettingsPage} from './pages/SettingsPage';
import {AppRoute, Commitment} from './types/commitment';

export default function App() {
  const [activeRoute, setActiveRoute] = useState<AppRoute>('dashboard');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const {theme, setTheme} = useTheme();
  const {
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
  } = useCommitments();

  const selectedCommitment: Commitment | null =
    commitments.find((c) => c.id === selectedId) ?? null;

  return (
    <AppShell
      activeRoute={activeRoute}
      onNavigate={setActiveRoute}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      counts={{
        promisedOpen: metrics.promisedOpen,
        waitingOnOpen: metrics.waitingOnOpen,
        attentionNeeded: metrics.attentionNeeded,
        unreadNotifications,
      }}
    >
      {activeRoute === 'dashboard' && (
        <DashboardPage
          commitments={commitments}
          metrics={metrics}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onToggleComplete={toggleStatus}
          onSelectCommitment={(c) => setSelectedId(c.id)}
          onNavigate={setActiveRoute}
        />
      )}

      {activeRoute === 'create' && (
        <CreateCommitmentPage onCreate={createCommitment} onNavigate={setActiveRoute} />
      )}

      {activeRoute === 'settings' && (
        <SettingsPage
          theme={theme}
          onThemeChange={setTheme}
          onResetSampleData={resetSampleData}
          onNavigate={setActiveRoute}
        />
      )}

      {(activeRoute === 'promised' ||
        activeRoute === 'waiting-on' ||
        activeRoute === 'follow-up' ||
        activeRoute === 'history' ||
        activeRoute === 'notifications') && (
        <SectionFoundationPage
          route={activeRoute}
          commitments={commitments}
          notifications={notifications}
          onToggleComplete={toggleStatus}
          onSelectCommitment={(c) => setSelectedId(c.id)}
          onMarkAllRead={markAllNotificationsRead}
          onNavigate={setActiveRoute}
        />
      )}

      <CommitmentDetailSheet
        commitment={selectedCommitment}
        onClose={() => setSelectedId(null)}
        onToggleComplete={toggleStatus}
        onFollowUp={recordFollowUp}
        onDelete={deleteCommitment}
      />
    </AppShell>
  );
}
