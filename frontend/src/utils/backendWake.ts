/**
 * Backend Wake / Cold-Start Handling
 *
 * The backend runs on Render's free tier, which spins the service down after
 * ~15 minutes of inactivity. The next request then has to cold-boot the server,
 * which can take 30-60+ seconds. During that window an ordinary API call just
 * hangs, which reads to the user as "the app is broken" — especially from the
 * PWA / home-screen shortcut, which is typically opened after a long idle gap.
 *
 * This helper probes the unauthenticated `/health` endpoint and retries until
 * the backend answers, so the UI can show a friendly "waking up the server…"
 * screen instead of a dead spinner. It uses plain fetch (not the axios auth
 * instance) so it never carries a token and never triggers refresh logic.
 */

import { logger } from './logger';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000';

// Per-probe timeout. A warm server answers /health in well under a second; a
// cold one won't answer at all until it has booted, so we time each probe out
// and try again rather than waiting on one long-hanging request.
const PROBE_TIMEOUT_MS = 8000;

// Total time we're willing to wait for a cold start before giving up. Render
// cold starts are typically 30-60s; 75s leaves headroom.
const MAX_WAKE_MS = 75000;

// Delay between probes while we wait for the server to come up.
const PROBE_INTERVAL_MS = 3000;

async function probeHealth(): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
  try {
    const res = await fetch(`${API_BASE_URL}/health`, {
      method: 'GET',
      signal: controller.signal,
      // Never let the browser/SW cache a health probe.
      cache: 'no-store',
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * A cheap, single, fast health probe. Resolves true if the backend answered
 * quickly (i.e. it's already warm). Use this to decide whether we even need to
 * show the waking screen.
 */
export async function isBackendWarm(): Promise<boolean> {
  const controller = new AbortController();
  // Short timeout — if it doesn't answer near-instantly, treat it as cold.
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const res = await fetch(`${API_BASE_URL}/health`, {
      method: 'GET',
      signal: controller.signal,
      cache: 'no-store',
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Wait for the backend to become reachable, retrying across a cold start.
 *
 * @param onProgress optional callback invoked with elapsed ms on each attempt,
 *   so the UI can show reassuring progress.
 * @returns true if the backend came up within MAX_WAKE_MS, false if it never did.
 */
export async function waitForBackend(
  onProgress?: (elapsedMs: number) => void
): Promise<boolean> {
  const start = performance.now();

  // First attempt immediately.
  if (await probeHealth()) return true;

  // Then poll until warm or we exhaust the budget.
  while (performance.now() - start < MAX_WAKE_MS) {
    const elapsed = performance.now() - start;
    onProgress?.(elapsed);
    logger.info(`[BackendWake] Waiting for backend to wake… ${Math.round(elapsed / 1000)}s`);

    await new Promise((r) => setTimeout(r, PROBE_INTERVAL_MS));

    if (await probeHealth()) {
      logger.info(`[BackendWake] Backend awake after ${Math.round((performance.now() - start) / 1000)}s`);
      return true;
    }
  }

  logger.warn('[BackendWake] Backend did not wake within budget');
  return false;
}

export const WAKE_BUDGET_MS = MAX_WAKE_MS;
