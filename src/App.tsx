/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {Suspense, lazy} from 'react';
import {ErrorBoundary} from './components/ui/ErrorBoundary';
import {PageLoadingFallback} from './components/ui/PageLoadingFallback';
import {useAuth} from './context/AuthContext';
import {useTheme} from './hooks/useTheme';

const AuthPage = lazy(() =>
  import('./pages/AuthPage').then((m) => ({default: m.AuthPage})),
);

const AuthenticatedApp = lazy(() =>
  import('./AuthenticatedApp').then((m) => ({default: m.AuthenticatedApp})),
);

export default function App() {
  const {theme, setTheme} = useTheme();
  const {user, loading, justRegistered, clearJustRegistered, logout} = useAuth();

  if (loading) {
    return <PageLoadingFallback fullScreen label="Checking your session..." />;
  }

  if (!user) {
    return (
      <ErrorBoundary fallbackTitle="Sign In Error" fallbackDescription="Loopback encountered an issue loading the sign-in screen. Please reload to try again.">
        <Suspense fallback={<PageLoadingFallback fullScreen label="Loading sign in..." />}>
          <AuthPage />
        </Suspense>
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary fallbackTitle="Workspace Error" fallbackDescription="Loopback encountered an unexpected rendering error. Your saved commitments and preferences are securely preserved on this device.">
      <Suspense fallback={<PageLoadingFallback fullScreen label="Loading workspace..." />}>
        <AuthenticatedApp
          key={user.uid}
          user={user}
          theme={theme}
          onThemeChange={setTheme}
          justRegistered={justRegistered}
          onDismissWelcome={clearJustRegistered}
          onLogout={logout}
        />
      </Suspense>
    </ErrorBoundary>
  );
}
