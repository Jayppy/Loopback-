import React, {Component, ErrorInfo, ReactNode} from 'react';
import {AlertTriangle, RefreshCw, ShieldAlert} from 'lucide-react';
import {Button} from './Button';
import {Card} from './Card';

interface ErrorBoundaryProps {
  children: ReactNode;
  fallbackTitle?: string;
  fallbackDescription?: string;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      error,
    };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error('Loopback ErrorBoundary caught rendering exception:', error, errorInfo);
  }

  private handleRetry = () => {
    this.setState({hasError: false, error: null});
    if (this.props.onReset) {
      this.props.onReset();
    } else {
      window.location.reload();
    }
  };

  render(): ReactNode {
    if (this.state.hasError) {
      const errorMsg = this.state.error?.message ?? '';
      const isSyncOrNetworkError =
        errorMsg.toLowerCase().includes('firestore') ||
        errorMsg.toLowerCase().includes('network') ||
        errorMsg.toLowerCase().includes('offline');

      return (
        <div className="min-h-dvh bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 flex flex-col items-center justify-center px-4 py-10">
          <div className="mx-auto w-full max-w-md space-y-6">
            <div className="flex flex-col items-center text-center">
              <div className="flex items-center gap-3">
                <img src="/icon.svg" alt="Loopback" className="h-10 w-10 rounded-xl shrink-0" />
                <span className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
                  Loopback
                </span>
              </div>
            </div>

            <Card padding="lg" className="border-red-200 bg-white shadow-xl dark:border-red-900/60 dark:bg-slate-900">
              <div className="flex items-start gap-3.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300">
                  {isSyncOrNetworkError ? <ShieldAlert className="h-5 w-5" /> : <AlertTriangle className="h-5 w-5" />}
                </div>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <h1 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {this.props.fallbackTitle ?? 'Something went wrong while rendering'}
                  </h1>
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {this.props.fallbackDescription ??
                      (isSyncOrNetworkError
                        ? 'A network or synchronization connection encountered an unexpected state. Your local changes are preserved safely on this device.'
                        : 'Loopback encountered an unexpected rendering exception. Your saved commitments and account preferences are secure.')}
                  </p>
                </div>
              </div>

              <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-end">
                <Button variant="primary" size="md" fullWidth onClick={this.handleRetry}>
                  <RefreshCw className="h-4 w-4" />
                  <span>Reload Workspace</span>
                </Button>
              </div>
            </Card>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
