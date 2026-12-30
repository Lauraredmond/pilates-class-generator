/**
 * Cookie / tracking consent (GDPR + ePrivacy).
 *
 * Single source of truth for whether the user has consented to NON-ESSENTIAL
 * (analytics) cookies. Essential cookies — auth/session — are exempt from
 * consent and are never gated by this module.
 *
 * The consent choice is stored in localStorage (not a cookie): it is strictly
 * necessary to remember the user's decision, so it does not itself require
 * consent. Any future analytics must call hasAnalyticsConsent() before loading.
 */

const STORAGE_KEY = 'bassline_cookie_consent';
const CONSENT_VERSION = 1; // bump to re-prompt everyone if the cookie policy changes

export type ConsentChoice = 'all' | 'essential';

interface ConsentRecord {
  choice: ConsentChoice;
  version: number;
  timestamp: string; // ISO — evidence of when consent was given/declined
}

function read(): ConsentRecord | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ConsentRecord;
    // Re-prompt if the stored decision predates the current policy version.
    if (parsed.version !== CONSENT_VERSION) return null;
    return parsed;
  } catch {
    return null;
  }
}

/** True once the user has made any choice for the current policy version. */
export function hasDecided(): boolean {
  return read() !== null;
}

/** True only if the user actively accepted non-essential (analytics) cookies. */
export function hasAnalyticsConsent(): boolean {
  return read()?.choice === 'all';
}

/** Persist the user's choice. Dispatches an event so listeners can react live. */
export function setConsent(choice: ConsentChoice): void {
  const record: ConsentRecord = {
    choice,
    version: CONSENT_VERSION,
    timestamp: new Date().toISOString(),
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(record));
  } catch {
    // localStorage unavailable (private mode / blocked) — treated as "not decided",
    // so the banner shows again next visit and nothing non-essential loads.
  }
  window.dispatchEvent(new CustomEvent('cookie-consent-change', { detail: record }));
}

/** Clear the stored choice so the banner reappears (e.g. "change preferences"). */
export function resetConsent(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new CustomEvent('cookie-consent-change', { detail: null }));
}
