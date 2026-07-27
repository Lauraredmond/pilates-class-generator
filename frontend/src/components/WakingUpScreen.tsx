/**
 * WakingUpScreen
 *
 * Shown while the free-tier backend is cold-starting (Render spins the service
 * down after idle; the first request can take 30-60s to boot). Instead of a
 * bare spinner that looks broken, we tell the user what's happening and show
 * gentle progress so a long first-load feels intentional.
 */

import { useEffect, useState } from 'react';

interface WakingUpScreenProps {
  /** Elapsed wake time in ms, updated by the caller as it polls the backend. */
  elapsedMs: number;
  /** Approx. budget in ms, used to size the progress bar. */
  budgetMs: number;
  /** True once we've given up waiting; shows a retry affordance. */
  failed?: boolean;
  /** Called when the user taps "Try again" after a failure. */
  onRetry?: () => void;
}

// Rotating reassurance copy so a 40s wait doesn't feel frozen.
const MESSAGES = [
  'Waking up the server…',
  'Almost there — the server was resting.',
  'Getting your studio ready…',
  'Just a few more seconds…',
];

export function WakingUpScreen({ elapsedMs, budgetMs, failed, onRetry }: WakingUpScreenProps) {
  const [msgIndex, setMsgIndex] = useState(0);

  useEffect(() => {
    if (failed) return;
    const id = setInterval(() => {
      setMsgIndex((i) => (i + 1) % MESSAGES.length);
    }, 4000);
    return () => clearInterval(id);
  }, [failed]);

  const pct = Math.min(95, Math.round((elapsedMs / budgetMs) * 100));
  const seconds = Math.round(elapsedMs / 1000);

  return (
    <div className="min-h-screen bg-burgundy flex items-center justify-center p-4">
      <div className="bg-cream rounded-lg shadow-xl p-8 max-w-md w-full text-center">
        {!failed ? (
          <>
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-burgundy mx-auto mb-6" />
            <h1 className="text-xl font-bold text-burgundy mb-3">{MESSAGES[msgIndex]}</h1>
            <p className="text-sm text-charcoal mb-6">
              The app is on a free hosting tier, so the server takes a moment to
              start up when it hasn&apos;t been used for a while. This only happens
              on the first open.
            </p>

            {/* Progress bar */}
            <div className="w-full bg-charcoal/10 rounded-full h-2 overflow-hidden mb-2">
              <div
                className="bg-burgundy h-2 rounded-full transition-all duration-500 ease-out"
                style={{ width: `${pct}%` }}
              />
            </div>
            <p className="text-xs text-charcoal/60">{seconds}s</p>
          </>
        ) : (
          <>
            <div className="w-14 h-14 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <svg className="w-7 h-7 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <h1 className="text-xl font-bold text-burgundy mb-3">Server is taking longer than usual</h1>
            <p className="text-sm text-charcoal mb-6">
              The server didn&apos;t respond in time. It may still be starting up —
              please try again in a moment.
            </p>
            <button
              onClick={onRetry}
              className="w-full bg-burgundy text-cream py-3 rounded font-semibold hover:bg-burgundy/90 transition-smooth"
            >
              Try again
            </button>
          </>
        )}
      </div>
    </div>
  );
}
