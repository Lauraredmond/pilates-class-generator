/**
 * CookieConsentBanner
 *
 * The app currently sets ONLY essential (auth/session) cookies — which are exempt
 * from consent — so this is an informational cookie *notice*, not a consent gate:
 * a single "Got it" dismiss, no accept/reject, because there is nothing
 * non-essential to consent to. This keeps the notice accurate (no implying
 * analytics cookies that don't exist) while still signalling cookie transparency.
 *
 * If optional analytics are added later, switch this back to an accept/reject
 * consent dialog — the consent machinery already exists in utils/cookieConsent.ts
 * (setConsent('all'|'essential') + hasAnalyticsConsent()). For now "Got it" simply
 * records that the notice was acknowledged so it doesn't reappear every visit.
 */

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { hasDecided, setConsent } from '../utils/cookieConsent';

export function CookieConsentBanner() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    setVisible(!hasDecided());
  }, []);

  if (!visible) return null;

  const acknowledge = () => {
    // Only essential cookies are in use, so acknowledging the notice records an
    // 'essential' state (no non-essential consent granted).
    setConsent('essential');
    setVisible(false);
  };

  return (
    <div
      role="dialog"
      aria-live="polite"
      aria-label="Cookie notice"
      className="fixed inset-x-0 bottom-0 z-[100] px-4 pb-[calc(env(safe-area-inset-bottom)+12px)] pt-3"
    >
      <div className="container mx-auto max-w-3xl rounded-xl border border-cream/20 bg-burgundy-dark/95 backdrop-blur-sm shadow-2xl p-5 md:p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="text-sm text-cream/85 leading-relaxed md:pr-6">
            <p>
              🍪 We use <strong className="text-cream">essential cookies</strong> to keep you
              signed in. We don&rsquo;t currently use any analytics, advertising, or tracking
              cookies.{' '}
              <Link
                to="/privacy"
                className="underline underline-offset-2 text-cream hover:text-cream/80"
              >
                Privacy&nbsp;Policy
              </Link>
            </p>
          </div>

          <div className="flex flex-shrink-0">
            <button
              type="button"
              onClick={acknowledge}
              className="flex-1 md:flex-none rounded-lg bg-cream px-5 py-2 text-sm font-semibold text-burgundy-dark hover:bg-cream/90 focus:outline-none focus-visible:ring-2 focus-visible:ring-cream"
            >
              Got it
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
