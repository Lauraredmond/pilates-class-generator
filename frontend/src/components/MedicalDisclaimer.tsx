/**
 * Medical Disclaimer Component
 * CRITICAL SAFETY: Hard stop for under-16, pregnant and early postnatal users.
 * Must be accepted before ANY app usage.
 *
 * Single-screen gate: eligibility, the disclaimer, and the risk acknowledgement
 * are all shown together. "Continue" is disabled until ALL THREE boxes are
 * ticked — the eligibility box is the hard gate (a user who cannot truthfully
 * confirm 16+/not-pregnant/not-early-postnatal cannot enable Continue), so the
 * block is preserved without a separate step.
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

  return (
    <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4 overflow-y-auto">
      <Card className="max-w-2xl w-full my-8 max-h-[90vh] flex flex-col">
        <CardHeader className="border-b border-burgundy/20 flex-shrink-0">
          <div className="flex items-center gap-2 md:gap-3">
            <AlertTriangle className="w-6 h-6 md:w-8 md:h-8 text-red-600" />
            <CardTitle className="text-lg md:text-2xl">Medical Safety Disclaimer</CardTitle>
          </div>
        </CardHeader>

        <CardBody className="p-3 md:p-6 space-y-4 md:space-y-6 overflow-y-auto flex-1">
          {/* Eligibility — the hard gate (pregnancy / early postnatal / age) */}
          <div className="bg-amber-50 border-2 border-amber-500 rounded-lg p-3 md:p-5">
            <h3 className="text-base md:text-lg font-semibold text-amber-900 mb-2 flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 md:w-6 md:h-6" />
              Important: Pregnancy, Postnatal &amp; Age Guidance
            </h3>
            <p className="text-sm text-amber-900 mb-3">
              This app is for users aged 16 and over and is not suitable during pregnancy or the
              early postnatal period (first 12 weeks after giving birth) without professional
              clearance. If any of these apply, please consult your GP, obstetrician, midwife, or
              women&rsquo;s health physiotherapist before continuing.
            </p>
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={confirmsEligible}
                onChange={(e) => setConfirmsEligible(e.target.checked)}
                className="mt-0.5 w-5 h-5 text-burgundy accent-burgundy"
              />
              <span className="text-sm font-semibold text-amber-900">
                I confirm I am <strong>16 or over</strong>, <strong>not pregnant</strong> (and could
                not be), and <strong>not within 12 weeks of giving birth</strong> &mdash; or I have
                appropriate medical clearance.
              </span>
            </label>
          </div>

          {/* The disclaimer itself */}
          <div className="bg-cream/50 border border-burgundy/30 rounded-lg p-4">
            <h3 className="font-bold text-burgundy mb-3">Medical Disclaimer</h3>
            <div className="text-sm space-y-2 text-charcoal max-h-40 md:max-h-56 overflow-y-auto pr-2">
              <p><strong>IMPORTANT: READ CAREFULLY</strong></p>
              <p>
                This Pilates class planning application is designed for use by certified Pilates
                instructors and experienced practitioners ONLY. It is not a substitute for
                professional medical advice, diagnosis, or treatment.
              </p>
              <p className="font-semibold text-amber-800">This app may not be suitable if:</p>
              <ul className="list-disc list-inside space-y-1 pl-4">
                <li>You have any untreated injuries or medical conditions</li>
                <li>You have not consulted with a physician before beginning exercise</li>
                <li>You are new to Pilates and have not received professional instruction</li>
              </ul>
              <p className="font-semibold mt-3">By using this application, you acknowledge:</p>
              <ul className="list-disc list-inside space-y-1 pl-4">
                <li>You will immediately discontinue use if you become pregnant or enter the early postnatal period (&lt;12 weeks)</li>
                <li>You have consulted with a physician and have clearance for Pilates exercise</li>
                <li>You understand that improper execution of Pilates movements can cause injury</li>
                <li>You are fully responsible for your safety and the safety of any students</li>
                <li>The app developers assume NO LIABILITY for injuries or medical complications</li>
              </ul>
              <p className="mt-3 font-semibold text-amber-800">
                If you experience pain, dizziness, or discomfort during any movement, please stop
                and consult a medical professional.
              </p>
            </div>
          </div>

          {/* Acknowledgement checkboxes */}
          <div className="space-y-3">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={hasReadDisclaimer}
                onChange={(e) => setHasReadDisclaimer(e.target.checked)}
                className="mt-0.5 w-5 h-5 text-burgundy accent-burgundy"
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
                className="mt-0.5 w-5 h-5 text-burgundy accent-burgundy"
              />
              <span className="text-sm text-cream font-semibold">
                I have appropriate medical clearance where needed, and I understand and accept the
                risks associated with using this application.
              </span>
            </label>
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
