import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { WakingUpScreen } from './WakingUpScreen';

interface ProtectedRouteProps {
  children: React.ReactNode;
}

export function ProtectedRoute({ children }: ProtectedRouteProps) {
  const {
    user,
    loading,
    backendStatus,
    backendWakeElapsedMs,
    backendWakeBudgetMs,
    retryBackend,
  } = useAuth();

  // Backend is cold-starting (free-tier sleep) or never came up — show the
  // friendly waking screen instead of a spinner that looks broken.
  if (backendStatus === 'waking' || backendStatus === 'unreachable') {
    return (
      <WakingUpScreen
        elapsedMs={backendWakeElapsedMs}
        budgetMs={backendWakeBudgetMs}
        failed={backendStatus === 'unreachable'}
        onRetry={retryBackend}
      />
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-cream flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-burgundy mx-auto mb-4"></div>
          <p className="text-charcoal">Loading...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    // Redirect to login if not authenticated
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}
