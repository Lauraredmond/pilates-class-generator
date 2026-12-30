/**
 * Medical Disclaimer Component
 * CRITICAL SAFETY: Hard stop for under-16, pregnant and early postnatal users.
 * Must be accepted before ANY app usage.
 *
 * Single screen with a progressive reveal: ticking the eligibility box brightens
 * and enables the disclaimer + the two acknowledgement boxes. "Continue" needs
 * all three ticked, so a user who can't confirm eligibility can't proceed.
 */

import { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Card, CardHeader, CardBody, CardTitle } from './ui/Card';
import { Button } from './ui/Button';

interface MedicalDisclaimerProps {
  onAccept: () => void;
  onReject: () => void;
}

export function MedicalDisclaimer({ onAccept, onReject }: MedicalDisclaimerProps) {
  const [confirmsEligible, setConfirmsEligible] = useState(false);
  const [hasReadDisclaimer, setHasReadDisclaimer] = useState(false);
  const [acceptsTerms, setAcceptsTerms] = useState(false);

  const canContinue = confirmsEligible && hasReadDisclaimer && acceptsTerms;

  // Everything below eligibility is dimmed + inert until eligibility is confirmed.
  const gatedClass = confirmsEligible
    ? 'opacity-100 transition-opacity duration-300'
    : 'opacity-60 pointer-events-none transition-opacity duration-300';

  return (
    <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4 overflow-y-auto">
      <Card className="max-w-2xl w-full my-8 max-h-[90vh] flex flex-col">
        <CardHeader className="border-b border-burgundy/20 flex-shrink-0">
          <div className="flex items-center gap-2 md:gap-3">
            <AlertTriangle className="w-6 h-6 md:w-8 md:h-8 text-red-600" />
            <CardTitle className="text-lg md:text-2xl">Medical Safety Disclaimer</CardTitle>
          </div>
        </CardHeader>

        <CardBody className="p-3 md:p-6 space-y-4 md:space-y-5 overflow-y-auto flex-1">
          {/* Step 1 — eligibility (the hard gate). Always active. */}
          <div className="bg-amber-50 border-2 border-amber-500 rounded-lg p-3 md:p-5">
            <h3 className="text-base md:text-lg font-semibold text-amber-900 mb-2 flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 md:w-6 md:h-6" />
              Pregnancy, postnatal &amp; age
            </h3>
            <p className="text-sm text-amber-900 mb-3">
              Not suitable for users under 16 years of age. If pregnant, or you have given birth
              within the last 12 weeks, use only with clearance from your GP, gynaecologist, or
              health professional.
            </p>
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={confirmsEligible}
                onChange={(e) => setConfirmsEligible(e.target.checked)}
                className="mt-0.5 w-5 h-5 flex-shrink-0 rounded border-2 border-burgundy/50 bg-white accent-burgundy"
              />
              <span className="text-sm font-semibold text-amber-900">
                I&rsquo;m 16 or over, and I&rsquo;m not pregnant or within 12 weeks of giving birth
                (or I have medical clearance for this).
              </span>
            </label>
          </div>

          {/* Steps 2 & 3 — brighten/enable once eligibility is confirmed */}
          <div className={gatedClass} aria-hidden={!confirmsEligible}>
            <div className="bg-cream border border-burgundy/30 rounded-lg p-4">
              <h3 className="font-bold text-burgundy mb-3">Medical Disclaimer</h3>
              <div className="text-sm space-y-2 text-charcoal max-h-40 md:max-h-60 overflow-y-auto pr-2">
                <p>
                  <strong>IMPORTANT: READ CAREFULLY</strong>
                </p>
                <p>
                  This Pilates class planning application is designed for use by certified Pilates
                  instructors and experienced practitioners ONLY. It is not a substitute for
                  professional medical advice, diagnosis, or treatment.
                </p>
                <p className="font-semibold text-amber-800">
                  This app may not be suitable if:
                </p>
                <ul className="list-disc list-inside space-y-1 pl-4">
                  <li>You are pregnant, could be pregnant, or have given birth within the last 12 weeks</li>
                  <li>You have any untreated injuries or medical conditions</li>
                  <li>You have not consulted with a physician before beginning exercise</li>
                  <li>You are new to Pilates and have not received professional instruction</li>
                </ul>
                <p className="font-semibold mt-3">
                  By using this application, you acknowledge:
                </p>
                <ul className="list-disc list-inside space-y-1 pl-4">
                  <li>
                    You are NOT pregnant, NOT in early postnatal period (&lt;12 weeks), and will immediately discontinue use if you become pregnant or enter early postnatal period
                  </li>
                  <li>
                    You have consulted with a physician and have clearance for Pilates exercise
                  </li>
                  <li>
                    You understand that improper execution of Pilates movements can cause injury
                  </li>
                  <li>
                    You are fully responsible for your safety and the safety of any students
                  </li>
                  <li>
                    The app developers assume NO LIABILITY for injuries or medical complications
                  </li>
                </ul>
                <p className="mt-3 font-semibold text-amber-800">
                  If you experience pain, dizziness, or discomfort during any movement, please stop
                  and consult a medical professional.
                </p>
              </div>
            </div>

            <div className="space-y-3 mt-4">
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={hasReadDisclaimer}
                  onChange={(e) => setHasReadDisclaimer(e.target.checked)}
                  disabled={!confirmsEligible}
                  className="mt-0.5 w-5 h-5 flex-shrink-0 rounded border-2 border-burgundy/50 bg-white accent-burgundy"
                />
                <span className="text-sm text-cream">
                  I have read and understood the entire medical disclaimer above
                </span>
              </label>
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={acceptsTerms}
                  onChange={(e) => setAcceptsTerms(e.target.checked)}
                  disabled={!confirmsEligible}
                  className="mt-0.5 w-5 h-5 flex-shrink-0 rounded border-2 border-burgundy/50 bg-white accent-burgundy"
                />
                <span className="text-sm text-cream font-semibold">
                  I confirm that I am not pregnant or in the early postnatal period (less than 12
                  weeks postpartum), and have received appropriate medical clearance if applicable.
                  I understand and accept the risks associated with using this application.
                </span>
              </label>
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex flex-col-reverse md:flex-row gap-3 md:gap-4 pt-4 border-t border-burgundy/20">
            <Button
              onClick={onReject}
              variant="secondary"
              className="flex-1 text-sm md:text-base py-3"
            >
              Decline - Exit App
            </Button>
            <Button
              onClick={onAccept}
              disabled={!canContinue}
              className="flex-1 bg-burgundy hover:bg-burgundy/90 text-cream disabled:bg-gray-300 disabled:cursor-not-allowed text-sm md:text-base py-3"
            >
              Accept - Continue to App
            </Button>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
