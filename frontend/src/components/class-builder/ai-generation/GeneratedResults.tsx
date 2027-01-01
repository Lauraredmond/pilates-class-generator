/**
 * GeneratedResults Component
 * Modal to display the auto-generated class sequence.
 * (Music and Meditation tabs retired; only the sequence is shown.)
 */

import { useState } from 'react';
import { Button } from '../../ui/Button';
import { SequenceResultsTab } from './SequenceResultsTab';
import { CompleteClass } from '../../../services/classAssembly';

export interface SequenceResult {
  movements: Array<{
    id?: string;
    name: string;
    duration_seconds: number;
    primary_muscles?: string[];
    difficulty_level?: string;
    type?: 'movement' | 'transition';
    from_position?: string;
    to_position?: string;
    narrative?: string;
    watch_out_points?: string;
  }>;
  movement_count: number;
  transition_count: number;
  total_duration: number;
  muscle_balance: Record<string, number>; // Dynamic muscle groups from database
}

export interface MusicResult {
  playlist: Array<{
    title: string;
    artist: string;
    bpm: number;
    duration_seconds: number;
    url?: string;
  }>;
  total_duration: number;
  average_bpm: number;
}

export interface MeditationResult {
  script: string;
  duration_minutes: number;
  theme: string;
  breathing_pattern?: string;
}

export interface GeneratedClassResults {
  sequence: SequenceResult;
  music: MusicResult;
  meditation: MeditationResult;
  // SESSION 11: Optional complete class with all 6 sections
  completeClass?: CompleteClass;
}

interface GeneratedResultsProps {
  results: GeneratedClassResults;
  onAccept: () => void;
  onRegenerate: () => void;
  onCancel: () => void;
  isRegenerating?: boolean;
}


export function GeneratedResults({
  results,
  onAccept,
  onRegenerate,
  onCancel,
  isRegenerating = false,
}: GeneratedResultsProps) {
  const [isAccepting, setIsAccepting] = useState(false);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm px-4 pb-24 md:pb-4">
      <div className="bg-card-texture border border-cream/30 rounded-lg shadow-card w-full max-w-4xl max-h-[75vh] md:max-h-[90vh] flex flex-col">
        {/* Modal Header */}
        <div className="p-6 border-b border-cream/30">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-2xl font-bold text-cream">
                Your Auto-Generated Class
              </h2>
            </div>
            <button
              onClick={onCancel}
              className="p-2 hover:bg-cream/10 rounded-lg transition-smooth"
            >
              <svg
                className="w-6 h-6 text-cream"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M6 18L18 6M6 6l12 12"
                />
              </svg>
            </button>
          </div>
        </div>

        {/* Content — only the sequence is shown (music/meditation tabs retired) */}
        <div className="flex-1 overflow-y-auto p-6">
          <SequenceResultsTab data={results.sequence} />
        </div>

        {/* Modal Footer */}
        <div className="p-6 border-t border-cream/30 bg-burgundy-dark">
          <div className="flex flex-col sm:flex-row gap-3">
            <Button
              variant="secondary"
              size="md"
              onClick={onCancel}
              className="flex-1"
            >
              Cancel
            </Button>
            <Button
              variant="secondary"
              size="md"
              onClick={onRegenerate}
              isLoading={isRegenerating}
              className="flex-1 flex items-center justify-center gap-2"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                />
              </svg>
              <span>Regenerate</span>
            </Button>
            <Button
              variant="primary"
              size="md"
              onClick={async () => {
                if (isAccepting) return; // Prevent double-click
                setIsAccepting(true);
                await onAccept();
                // Keep disabled - modal will close anyway
              }}
              disabled={isAccepting || isRegenerating}
              isLoading={isAccepting}
              className="flex-1 flex items-center justify-center gap-2"
            >
              <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
                <path d="M8 5v14l11-7z" />
              </svg>
              <span>{isAccepting ? 'Starting...' : 'Play Class'}</span>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
