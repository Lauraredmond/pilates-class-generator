import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import axios from 'axios';
import { logger } from '../utils/logger';
import { isBackendWarm, waitForBackend, WAKE_BUDGET_MS } from '../utils/backendWake';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000';

// Timeout for auth requests. The backend runs on Render free tier which can
// cold-start (30-60s), but without ANY timeout a stalled socket leaves the
// `loading` gate stuck forever and the app hangs on the spinner (especially in
// the PWA / home-screen shell where the service worker can stall the fetch).
const AUTH_TIMEOUT_MS = 30000;

interface User {
  id: string;
  email: string;
  full_name?: string;
  created_at: string;
  last_login?: string;
  // Profile fields
  age_range?: string;
  gender_identity?: string;
  country?: string;
  pilates_experience?: string;
  goals?: string[];
  // User type: standard (practitioner), coach, or admin
  user_type?: 'standard' | 'coach' | 'admin';
  // Legal acceptance timestamps (Session: Legal policy integration)
  accepted_safety_at?: string;
}

interface RegistrationData {
  email: string;
  password: string;
  fullName?: string;
  roles?: string[];  // Multi-role support
  userType?: 'standard' | 'coach';  // Legacy support
  ageRange?: string;
  genderIdentity?: string;
  country?: string;
  pilatesExperience?: string;
  goals?: string[];
  accepted_privacy_at?: string;
  accepted_beta_terms_at?: string;
}

// Backend cold-start lifecycle. On the free Render tier the server sleeps after
// idle and takes 30-60s to boot; the UI uses this to show a "waking up" screen
// instead of a dead spinner.
type BackendStatus = 'checking' | 'waking' | 'ready' | 'unreachable';

interface AuthContextType {
  user: User | null;
  loading: boolean;
  backendStatus: BackendStatus;
  backendWakeElapsedMs: number;
  backendWakeBudgetMs: number;
  retryBackend: () => void;
  login: (email: string, password: string) => Promise<void>;
  register: (data: RegistrationData) => Promise<void>;
  logout: () => void;
  refreshToken: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  confirmPasswordReset: (token: string, newPassword: string) => Promise<void>;
  acceptSafety: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [backendStatus, setBackendStatus] = useState<BackendStatus>('checking');
  const [backendWakeElapsedMs, setBackendWakeElapsedMs] = useState(0);
  // Bumped to re-trigger the mount-time backend check after a failure.
  const [retryNonce, setRetryNonce] = useState(0);
  const retryBackend = () => {
    setLoading(true);
    setRetryNonce((n) => n + 1);
  };

  // Get stored tokens
  const getAccessToken = () => localStorage.getItem('access_token');
  const getRefreshToken = () => localStorage.getItem('refresh_token');

  // Set tokens
  const setTokens = (accessToken: string, refreshToken: string) => {
    localStorage.setItem('access_token', accessToken);
    localStorage.setItem('refresh_token', refreshToken);
  };

  // Clear tokens
  const clearTokens = () => {
    localStorage.removeItem('access_token');
    localStorage.removeItem('refresh_token');
  };

  // Configure axios interceptors for auth
  useEffect(() => {
    // REQUEST INTERCEPTOR: Add access token to all requests
    const requestInterceptor = axios.interceptors.request.use(
      (config) => {
        const token = getAccessToken();
        if (token) {
          config.headers.Authorization = `Bearer ${token}`;
        }
        return config;
      },
      (error) => Promise.reject(error)
    );

    // RESPONSE INTERCEPTOR: Auto-refresh token on 401 errors
    const responseInterceptor = axios.interceptors.response.use(
      (response) => response, // Success - pass through
      async (error) => {
        const originalRequest = error.config;

        // Check if error is 401 Unauthorized and we haven't already retried
        if (error.response?.status === 401 && !originalRequest._retry) {
          originalRequest._retry = true; // Mark as retried to avoid infinite loop

          logger.info('[Auth] Access token expired (401), attempting refresh...');

          try {
            // Attempt to refresh the token
            const refresh = getRefreshToken();
            if (!refresh) {
              logger.warn('[Auth] No refresh token available, logging out');
              clearTokens();
              setUser(null);
              return Promise.reject(error);
            }

            const response = await axios.post(`${API_BASE_URL}/api/auth/refresh`, {
              refresh_token: refresh
            }, { timeout: AUTH_TIMEOUT_MS });

            const { access_token, refresh_token } = response.data;
            setTokens(access_token, refresh_token);

            logger.info('[Auth] Token refreshed successfully, retrying original request');

            // Update the original request with new token
            originalRequest.headers.Authorization = `Bearer ${access_token}`;

            // Retry the original request with new token
            return axios(originalRequest);
          } catch (refreshError) {
            // Token refresh failed - log out user
            logger.error('[Auth] Token refresh failed, logging out user', refreshError);
            clearTokens();
            setUser(null);

            // Show user-friendly error message
            return Promise.reject({
              ...error,
              message: 'Your session has expired. Please log in again.',
              userFriendly: true
            });
          }
        }

        // Not a 401 or already retried - pass through the error
        return Promise.reject(error);
      }
    );

    return () => {
      axios.interceptors.request.eject(requestInterceptor);
      axios.interceptors.response.eject(responseInterceptor);
    };
  }, []);

  // Fetch current user
  const fetchCurrentUser = async () => {
    try {
      const token = getAccessToken();
      if (!token) {
        setLoading(false);
        return;
      }

      const response = await axios.get(`${API_BASE_URL}/api/auth/me`, {
        headers: {
          Authorization: `Bearer ${token}`
        },
        timeout: AUTH_TIMEOUT_MS
      });

      setUser(response.data);
    } catch (error: any) {
      // If token is invalid, try to refresh
      if (error.response?.status === 401) {
        try {
          await refreshToken();
        } catch {
          // Refresh failed, clear auth (silently - this is expected behavior)
          clearTokens();
          setUser(null);
        }
      } else {
        // Timeout / network / server errors: don't wedge the app. Log true
        // server errors (5xx) and timeouts; leave any existing user in place.
        if (error.code === 'ECONNABORTED' || error.response?.status >= 500) {
          logger.error('Error fetching user (timeout or server error):', error);
        }
      }
    } finally {
      // ALWAYS release the loading gate. Previously a stalled request left
      // `loading` true forever, hanging the ProtectedRoute spinner.
      setLoading(false);
    }
  };

  // Check authentication on mount. Before hitting authenticated endpoints, make
  // sure the backend is actually awake — on the free Render tier it sleeps and
  // takes 30-60s to cold-start. Probing the unauthenticated /health endpoint
  // first lets us show a "waking up" screen instead of hanging the auth call.
  useEffect(() => {
    let cancelled = false;

    const boot = async () => {
      setBackendStatus('checking');
      setBackendWakeElapsedMs(0);

      // Fast path: already warm.
      const warm = await isBackendWarm();
      if (cancelled) return;

      if (!warm) {
        // Cold start — show the waking screen and poll until it comes up.
        setBackendStatus('waking');
        const woke = await waitForBackend((elapsed) => {
          if (!cancelled) setBackendWakeElapsedMs(elapsed);
        });
        if (cancelled) return;

        if (!woke) {
          // Never came up within budget. Surface an unreachable state; the user
          // can retry. Don't leave the app stuck on a spinner.
          setBackendStatus('unreachable');
          setLoading(false);
          return;
        }
      }

      setBackendStatus('ready');
      await fetchCurrentUser();
    };

    boot();
    return () => {
      cancelled = true;
    };
    // Re-run when the user asks to retry after an unreachable backend.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retryNonce]);

  // Login
  const login = async (email: string, password: string) => {
    try {
      // If the backend is asleep (free-tier cold start), wake it first and show
      // the waking screen, so the login POST doesn't just time out on a cold
      // server. A warm backend makes this a fast no-op.
      if (!(await isBackendWarm())) {
        setBackendStatus('waking');
        setBackendWakeElapsedMs(0);
        const woke = await waitForBackend((elapsed) => setBackendWakeElapsedMs(elapsed));
        setBackendStatus(woke ? 'ready' : 'unreachable');
        if (!woke) {
          throw new Error('The server is taking too long to respond. Please try again in a moment.');
        }
      }

      const response = await axios.post(`${API_BASE_URL}/api/auth/login`, {
        email,
        password
      }, { timeout: AUTH_TIMEOUT_MS });

      const { access_token, refresh_token } = response.data;
      setTokens(access_token, refresh_token);

      // Fetch user data
      await fetchCurrentUser();
    } catch (error: any) {
      throw new Error(error.response?.data?.detail || 'Login failed');
    }
  };

  // Register
  const register = async (data: RegistrationData) => {
    try {
      await axios.post(`${API_BASE_URL}/api/auth/register`, {
        email: data.email,
        password: data.password,
        full_name: data.fullName,
        roles: data.roles,  // Send array of roles
        user_type: data.userType || 'standard',  // Legacy support
        age_range: data.ageRange,
        gender_identity: data.genderIdentity,
        country: data.country,
        pilates_experience: data.pilatesExperience,
        goals: data.goals || [],
        accepted_privacy_at: data.accepted_privacy_at,
        accepted_beta_terms_at: data.accepted_beta_terms_at
      });

      // Registration successful - user must now confirm email
      // No JWT tokens returned - email confirmation required before login
    } catch (error: any) {
      throw new Error(error.response?.data?.detail || 'Registration failed');
    }
  };

  // Logout
  const logout = async () => {
    try {
      // Call logout endpoint (for analytics)
      const token = getAccessToken();
      if (token) {
        await axios.post(
          `${API_BASE_URL}/api/auth/logout`,
          {},
          {
            headers: {
              Authorization: `Bearer ${token}`
            }
          }
        );
      }
    } catch (error) {
      logger.error('Logout API call failed:', error);
    } finally {
      // Always clear local state
      clearTokens();
      setUser(null);
    }
  };

  // Refresh token
  const refreshToken = async () => {
    const refresh = getRefreshToken();
    if (!refresh) {
      // Silently fail if no refresh token (expected when not logged in)
      clearTokens();
      setUser(null);
      return;
    }

    try {
      const response = await axios.post(`${API_BASE_URL}/api/auth/refresh`, {
        refresh_token: refresh
      }, { timeout: AUTH_TIMEOUT_MS });

      const { access_token, refresh_token } = response.data;
      setTokens(access_token, refresh_token);

      // Fetch user data with new token
      await fetchCurrentUser();
    } catch (error: any) {
      // Silently clear auth when refresh fails (expected when token expired)
      clearTokens();
      setUser(null);
    }
  };

  // Request password reset
  const requestPasswordReset = async (email: string) => {
    try {
      await axios.post(`${API_BASE_URL}/api/auth/password-reset/request`, {
        email
      });
    } catch (error: any) {
      throw new Error(error.response?.data?.detail || 'Password reset request failed');
    }
  };

  // Confirm password reset
  const confirmPasswordReset = async (token: string, newPassword: string) => {
    try {
      await axios.post(`${API_BASE_URL}/api/auth/password-reset/confirm`, {
        token,
        new_password: newPassword
      });
    } catch (error: any) {
      throw new Error(error.response?.data?.detail || 'Password reset failed');
    }
  };

  // Accept Health & Safety disclaimer
  const acceptSafety = async () => {
    try {
      await axios.post(`${API_BASE_URL}/api/auth/accept-safety`);
      // Refresh user data to get updated accepted_safety_at timestamp
      await fetchCurrentUser();
    } catch (error: any) {
      throw new Error(error.response?.data?.detail || 'Failed to record safety acceptance');
    }
  };

  const value = {
    user,
    loading,
    backendStatus,
    backendWakeElapsedMs,
    backendWakeBudgetMs: WAKE_BUDGET_MS,
    retryBackend,
    login,
    register,
    logout,
    refreshToken,
    requestPasswordReset,
    confirmPasswordReset,
    acceptSafety
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

// Export types for use in components
export type { RegistrationData };
