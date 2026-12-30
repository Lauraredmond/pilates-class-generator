/**
 * CookieConsentBanner
 *
 * GDPR / ePrivacy consent banner. Shown until the user makes a choice for the
 * current policy version. "Accept all" and "Essential only" are given equal
 * prominence (reject must be as easy as accept). Non-essential cookies must not
 * load until the user chooses "Accept all" — gate them with hasAnalyticsConsent().
 */

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { hasDecided, setConsent } from '../utils/cookieConsent';

export function CookieConsentBanner() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    // Show only if no decision has been recorded for the current policy version.
    setVisible(!hasDecided());
  }, []);

  if (!visible) return null;

  const choose = (choice: 'all' | 'essential') => {
    setConsent(choice);
    setVisible(false);
  };

  return (
    <div
      role="dialog"
      aria-live="polite"
      aria-label="Cookie consent"
      className="fixed inset-x-0 bottom-0 z-[100] px-4 pb-[calc(env(safe-area-inset-bottom)+12px)] pt-3"
    >
      <div className="container mx-auto max-w-3xl rounded-xl border border-cream/20 bg-burgundy-dark/95 backdrop-blur-sm shadow-2xl p-5 md:p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="text-sm text-cream/85 leading-relaxed md:pr-6">
            <p>
              We use <strong className="text-cream">essential cookies</strong> to keep you
              signed in. With your consent we also use{' '}
              <strong className="text-cream">analytics cookies</strong> to understand how the
              app is used. We never use advertising or third-party tracking cookies.{' '}
              <Link
                to="/privacy"
                className="underline underline-offset-2 text-cream hover:text-cream/80"
              >
                Privacy&nbsp;Policy
              </Link>
            </p>
          </div>

          <div className="flex flex-shrink-0 gap-3">
            <button
              type="button"
              onClick={() => choose('essential')}
              className="flex-1 md:flex-none rounded-lg border border-cream/40 px-4 py-2 text-sm font-semibold text-cream hover:bg-cream/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-cream/60"
            >
              Essential only
            </button>
            <button
              type="button"
              onClick={() => choose('all')}
              className="flex-1 md:flex-none rounded-lg bg-cream px-4 py-2 text-sm font-semibold text-burgundy-dark hover:bg-cream/90 focus:outline-none focus-visible:ring-2 focus-visible:ring-cream"
            >
              Accept all
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
