import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AlertTriangle, Lock, ServerCrash, SearchX } from 'lucide-react';
import { Button, Panel } from '../../components/ui/Primitives';

export const UnauthorizedPage: React.FC<{ requiredLabel?: string }> = ({ requiredLabel }) => {
  const location = useLocation();
  return (
    <div className="max-w-lg mx-auto py-16 px-4">
      <Panel className="p-8 text-center">
        <div className="w-12 h-12 rounded-md bg-red-50 text-red-700 flex items-center justify-center mx-auto mb-4">
          <Lock className="w-6 h-6" />
        </div>
        <div className="font-mono text-xs font-medium text-red-700 mb-1">403 · UNAUTHORIZED ACCESS</div>
        <h1 className="font-display text-2xl font-semibold text-slate-900">Access Restricted</h1>
        <p className="text-sm text-slate-600 mt-2 leading-relaxed">
          Your authenticated account does not have permission to view{' '}
          <span className="font-mono text-xs text-slate-800">{location.pathname}</span>
          {requiredLabel ? ` (${requiredLabel})` : ''}. Contact your company administrator if your responsibilities have changed.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link to="/app/overview">
            <Button>Return to Workspace</Button>
          </Link>
          <Link to="/login">
            <Button variant="outline">Sign In with Another Account</Button>
          </Link>
        </div>
      </Panel>
    </div>
  );
};

export const NotFoundPage: React.FC = () => (
  <div className="min-h-[70vh] flex items-center justify-center px-4 py-16 bg-slate-50">
    <Panel className="max-w-md w-full p-8 text-center">
      <div className="w-12 h-12 rounded-md bg-slate-100 text-slate-600 flex items-center justify-center mx-auto mb-4">
        <SearchX className="w-6 h-6" />
      </div>
      <div className="font-mono text-xs font-medium text-slate-500 mb-1">404 · PAGE NOT FOUND</div>
      <h1 className="font-display text-2xl font-semibold text-slate-900">Page Not Found</h1>
      <p className="text-sm text-slate-600 mt-2 leading-relaxed">
        The requested route does not exist or has been moved. Check the URL or navigate back to CONSTRUXA.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Link to="/">
          <Button>Go to Home</Button>
        </Link>
        <Link to="/login">
          <Button variant="outline">Sign In</Button>
        </Link>
      </div>
    </Panel>
  </div>
);

export const ServiceUnavailablePage: React.FC<{ message?: string; onRetry?: () => void }> = ({ message, onRetry }) => (
  <div className="min-h-[70vh] flex items-center justify-center px-4 py-16 bg-slate-50">
    <Panel className="max-w-md w-full p-8 text-center">
      <div className="w-12 h-12 rounded-md bg-amber-50 text-amber-700 flex items-center justify-center mx-auto mb-4">
        <ServerCrash className="w-6 h-6" />
      </div>
      <div className="font-mono text-xs font-medium text-amber-700 mb-1">503 · SERVICE UNAVAILABLE</div>
      <h1 className="font-display text-2xl font-semibold text-slate-900">Service Temporarily Unavailable</h1>
      <p className="text-sm text-slate-600 mt-2 leading-relaxed">
        {message || 'The CONSTRUXA backend service is currently unreachable or undergoing maintenance. No data has been altered.'}
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        {onRetry && <Button onClick={onRetry}>Retry Connection</Button>}
        <Link to="/">
          <Button variant="outline">Return Home</Button>
        </Link>
      </div>
    </Panel>
  </div>
);

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class AppErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || 'An unexpected interface error occurred.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center px-4 bg-slate-50">
          <Panel className="max-w-md w-full p-8 text-center">
            <div className="w-12 h-12 rounded-md bg-red-50 text-red-700 flex items-center justify-center mx-auto mb-4">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h1 className="font-display text-xl font-semibold text-slate-900">Something went wrong</h1>
            <p className="text-sm text-slate-600 mt-2">{this.state.message}</p>
            <div className="mt-6 flex justify-center gap-3">
              <Button onClick={() => this.setState({ hasError: false, message: '' })}>Try Again</Button>
              <Link to="/">
                <Button variant="outline">Home</Button>
              </Link>
            </div>
          </Panel>
        </div>
      );
    }
    return this.props.children;
  }
}
