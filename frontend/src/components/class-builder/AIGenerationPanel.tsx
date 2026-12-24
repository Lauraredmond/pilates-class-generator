/**
 * AIGenerationPanel Component
 * Panel with AI-powered generation options
 * Includes comprehensive form and results display
 */

import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardHeader, CardBody, CardTitle } from '../ui/Card';
import { useStore } from '../../store/useStore';
import { useAuth } from '../../context/AuthContext';
import { agentsApi, classPlansApi } from '../../services/api';
import { GenerationForm, GenerationFormData } from './ai-generation/GenerationForm';
import { GeneratedResults, GeneratedClassResults } from './ai-generation/GeneratedResults';
import { ClassPlayback, PlaybackItem } from '../class-playback/ClassPlayback';
import { logger } from '../../utils/logger';
import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000';

/**
 * Validates duration from database, using 60-second minimal default if NULL/missing
 * Logs warning when fallback is used
 */
function validateDuration(duration: number | null | undefined, sectionName: string): number {
  if (duration === null || duration === undefined || duration <= 0) {
    logger.warn(`[AIGenerationPanel] Missing duration for ${sectionName}, using 60-second minimal default`);
    return 60;
  }
  return duration;
}

export function AIGenerationPanel() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [isGenerating, setIsGenerating] = useState(false);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [results, setResults] = useState<GeneratedClassResults | null>(null);
  const [showResultsModal, setShowResultsModal] = useState(false);
  const [lastFormData, setLastFormData] = useState<GenerationFormData | null>(null);
  const [isPlayingClass, setIsPlayingClass] = useState(false);
  const [showSessionCompleteModal, setShowSessionCompleteModal] = useState(false);
  const [savedClassId, setSavedClassId] = useState<string | null>(null);  // NEW: Store class_plan_id for analytics
  const setCurrentClass = useStore((state) => state.setCurrentClass);
  const showToast = useStore((state) => state.showToast);

  // User preferences state
  const [userPreferences, setUserPreferences] = useState<any>(null);
  const [preferencesLoading, setPreferencesLoading] = useState(true);

  // Function to fetch preferences
  const fetchPreferences = async () => {
    if (!user) {
      setPreferencesLoading(false);
      return;
    }

    try {
      setPreferencesLoading(true);
      const token = localStorage.getItem('access_token');
      const response = await axios.get(`${API_BASE_URL}/api/auth/preferences`, {
        headers: {
          Authorization: `Bearer ${token}`
        }
      });
      setUserPreferences(response.data);
      logger.debug('[AIGenerationPanel] Preferences loaded:', response.data);
    } catch (error: any) {
      logger.error('[AIGenerationPanel] Failed to fetch preferences:', error);
      // If preferences fail to load, we'll use defaults
    } finally {
      setPreferencesLoading(false);
    }
  };

  // Fetch user preferences on mount
  useEffect(() => {
    fetchPreferences();
  }, [user]);

  // Refetch preferences when the page becomes visible (e.g., returning from settings)
  useEffect(() => {
    const handleFocus = () => {
      logger.debug('[AIGenerationPanel] Window focused, refetching preferences');
      fetchPreferences();
    };

    // Listen for when the window/tab regains focus
    window.addEventListener('focus', handleFocus);

    // Also listen for visibility change (e.g., switching tabs)
    const handleVisibilityChange = () => {
      if (!document.hidden) {
        logger.debug('[AIGenerationPanel] Page became visible, refetching preferences');
        fetchPreferences();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [user]);

  // Map user's pilates_experience to difficulty level
  const getDefaultDifficulty = (): 'Beginner' | 'Intermediate' | 'Advanced' | 'Mixed' => {
    // First check if user has set a preference
    if (userPreferences?.preferred_movement_level && userPreferences.preferred_movement_level !== '') {
      // Convert lowercase from backend to capitalized for GenerationForm
      const level = userPreferences.preferred_movement_level.toLowerCase();
      switch (level) {
        case 'beginner':
          return 'Beginner';
        case 'intermediate':
          return 'Intermediate';
        case 'advanced':
          return 'Advanced';
        case 'mixed':
          return 'Mixed';
        default:
          return 'Intermediate';
      }
    }

    // Otherwise, use their Pilates experience level
    if (!user?.pilates_experience) return 'Intermediate';

    switch (user.pilates_experience) {
      case 'Beginner':
        return 'Beginner';
      case 'Intermediate':
        return 'Intermediate';
      case 'Advanced':
        return 'Advanced';
      case 'Instructor':
        return 'Advanced'; // Instructors get advanced classes
      default:
        return 'Intermediate';
    }
  };

  const handleGenerateCompleteClass = async (formData: GenerationFormData) => {
    setIsGenerating(true);
    setResults(null); // Clear previous results when starting new generation
    setLastFormData(formData);

    try {
      // Use authenticated user ID
      if (!user) {
        logger.error('[AIGenerationPanel] User not authenticated - cannot generate class');
        throw new Error('You must be logged in to generate a class');
      }
      logger.info('[AIGenerationPanel] Class generation started', {
        userId: user.id,
        formData: {
          duration: formData.duration,
          difficulty: formData.difficulty,
          focusAreas: formData.focusAreas,
        },
      });

      // SESSION 11.5: Use StandardAgent orchestration for ALL 6 sections
      // JENTIC STANDARDAGENT: Single orchestrated call for complete class
      const completeClassResponse = await agentsApi.generateCompleteClass({
        class_plan: {
          target_duration_minutes: formData.duration,
          difficulty_level: formData.difficulty,
          strictness_level: 'guided',
          include_mcp_research: formData.enableMcpResearch,
          focus_areas: formData.focusAreas,
        },
        include_music: true,
        include_meditation: true,
        include_research: formData.enableMcpResearch,
        preferred_music_style: formData.movementMusicStyle,  // Analytics: Track MOVEMENT music genre (sections 1-3)
        cooldown_music_style: formData.coolDownMusicStyle,  // Analytics: Track COOLDOWN music genre (sections 4-6)
      });

      // Validate StandardAgent response
      if (!completeClassResponse.data.success) {
        throw new Error(completeClassResponse.data.error || 'Failed to generate complete class');
      }

      // Extract ALL sections from backend response (AI-generated OR database)
      const backendData = completeClassResponse.data.data;
      const sequenceResponse = backendData.sequence;
      const musicResponse = backendData.music_recommendation;

      // These sections may be AI-generated (if use_ai_agent=true) or from database (if false)
      const preparationData = backendData.preparation;
      const warmupData = backendData.warmup;
      const cooldownData = backendData.cooldown;
      const meditationData = backendData.meditation;
      const homecareData = backendData.homecare;

      // DEBUG: Check what backend is actually returning for duration_seconds
      logger.debug('[AIGenerationPanel] Backend section data received:', {
        preparation: {
          has_duration: 'duration_seconds' in (preparationData || {}),
          duration_seconds: preparationData?.duration_seconds,
          script_name: preparationData?.script_name,
        },
        warmup: {
          has_duration: 'duration_seconds' in (warmupData || {}),
          duration_seconds: warmupData?.duration_seconds,
          routine_name: warmupData?.routine_name,
        },
        cooldown: {
          has_duration: 'duration_seconds' in (cooldownData || {}),
          duration_seconds: cooldownData?.duration_seconds,
          sequence_name: cooldownData?.sequence_name,
        },
        meditation: {
          has_duration: 'duration_seconds' in (meditationData || {}),
          duration_seconds: meditationData?.duration_seconds,
          script_name: meditationData?.script_name,
        },
        homecare: {
          has_duration: 'duration_seconds' in (homecareData || {}),
          duration_seconds: homecareData?.duration_seconds,
          advice_name: homecareData?.advice_name,
        },
      });

      logger.debug('[AIGenerationPanel] Class generation complete', {
        mode: backendData.ai_reasoning ? 'AI AGENT' : 'DEFAULT',
        movementCount: sequenceResponse.data.movement_count,
        transitionCount: sequenceResponse.data.transition_count,
      });

      // Calculate ACTUAL total duration from all 6 sections from Supabase (NO hardcoded fallbacks)
      // WARNING: If any section is missing duration_seconds, it will log an error
      const sectionDurations = {
        preparation: preparationData?.duration_seconds || 0,
        warmup: warmupData?.duration_seconds || 0,
        movementsAndTransitions: sequenceResponse.data.sequence.reduce(
          (sum: number, item: any) => sum + (item.duration_seconds || 0),
          0
        ),
        cooldown: cooldownData?.duration_seconds || 0,
        meditation: meditationData?.duration_seconds || 0, // 0 is correct for <30min classes
        homecare: homecareData?.duration_seconds || 0,
      };

      // Log warnings if any required section is missing duration_seconds
      if (!preparationData?.duration_seconds) {
        logger.warn('[AIGenerationPanel] ⚠️ Preparation missing duration_seconds from Supabase!');
      }
      if (!warmupData?.duration_seconds) {
        logger.warn('[AIGenerationPanel] ⚠️ Warmup missing duration_seconds from Supabase!');
      }
      if (!cooldownData?.duration_seconds) {
        logger.warn('[AIGenerationPanel] ⚠️ Cooldown missing duration_seconds from Supabase!');
      }
      if (!homecareData?.duration_seconds) {
        logger.warn('[AIGenerationPanel] ⚠️ HomeCare missing duration_seconds from Supabase!');
      }
      // Check if any movement/transition is missing duration_seconds
      const missingDurations = sequenceResponse.data.sequence.filter((item: any) => !item.duration_seconds);
      if (missingDurations.length > 0) {
        logger.warn(`[AIGenerationPanel] ⚠️ ${missingDurations.length} movements/transitions missing duration_seconds from backend!`);
      }

      const actualDuration = Object.values(sectionDurations).reduce((sum, val) => sum + val, 0);

      logger.info('[AIGenerationPanel] Calculated actual duration from Supabase', {
        ...sectionDurations,
        totalSeconds: actualDuration,
        totalMinutes: Math.round(actualDuration / 60),
        allSectionsPresent: actualDuration > 0,
      });

      // COMBINED RESULTS: AI sequence for modal, 6-section structure for playback
      const completeResults: GeneratedClassResults = {
        sequence: {
          // Use AI-generated movements + transitions for modal display
          movements: sequenceResponse.data.sequence.map((m: any) => ({
            id: m.id,
            name: m.name,
            duration_seconds: m.duration_seconds || 60,
            primary_muscles: m.primary_muscles || [],
            difficulty_level: m.difficulty_level || 'Beginner',
            type: m.type || 'movement',
            from_position: m.from_position,
            to_position: m.to_position,
            narrative: m.narrative,
            watch_out_points: m.watch_out_points,
            // Voiceover audio fields (Session 13.5) - PRESERVE from backend!
            voiceover_url: m.voiceover_url,
            voiceover_duration_seconds: m.voiceover_duration_seconds,
            voiceover_enabled: m.voiceover_enabled,
            // Video demonstration (AWS Phase 1) - PRESERVE from backend!
            video_url: m.video_url,
          })),
          movement_count: sequenceResponse.data.movement_count || 0,
          transition_count: sequenceResponse.data.transition_count || 0,
          total_duration: actualDuration, // Use CALCULATED duration from all 6 sections
          muscle_balance: sequenceResponse.data.muscle_balance || {},
        },
        music: {
          // Handle case where music selection wasn't included in AI plan
          playlist: musicResponse?.data?.playlist?.map((track: any) => ({
            title: track.title || 'Unknown Track',
            artist: track.artist || 'Unknown Artist',
            bpm: track.bpm || 120,
            duration_seconds: track.duration_seconds || 180,
            url: track.url,
          })) || [],
          total_duration: musicResponse?.data?.total_duration || formData.duration * 60,
          average_bpm: musicResponse?.data?.average_bpm || 120,
        },
        meditation: {
          // Meditation is database object, not tool result - access fields directly
          script: meditationData?.script_text || '',
          duration_minutes: meditationData ? Math.floor(meditationData.duration_seconds / 60) : 5,
          theme: meditationData?.meditation_theme || formData.meditationTheme,
          breathing_pattern: meditationData?.breathing_guidance || '',
        },
        // SESSION 11: Store complete 6-section class for playback
        // FIX: Use backend sections (AI-generated when toggle ON, database when OFF)
        completeClass: {
          preparation: preparationData,  // AI-generated "Core Harmony" OR database default
          warmup: warmupData,            // Web-researched OR database default
          movements: sequenceResponse.data.sequence.filter((item: any) => item.type === 'movement'),
          transitions: sequenceResponse.data.sequence.filter((item: any) => item.type === 'transition'),
          cooldown: cooldownData,        // Web-researched OR database default
          meditation: meditationData,    // Database selection (same for both modes)
          homecare: homecareData,        // AI-generated "Hydration" advice OR database default
          difficulty: formData.difficulty,
          total_duration_minutes: formData.duration,
          music_playlist: musicResponse?.data || null,
        },
      };

      setResults(completeResults);
      setShowResultsModal(true); // Show the modal

      logger.info('[AIGenerationPanel] Setting modal state', {
        resultsSet: !!completeResults,
        showResultsModal: true,
        movementCount: completeResults.sequence.movement_count,
      });

      showToast('Complete 6-section class generated successfully!', 'success');
    } catch (error: any) {
      logger.error('Failed to generate complete class:', error);

      // Check if this is a token expiration error (from auth interceptor)
      if (error.userFriendly) {
        // User-friendly message from auth interceptor
        showToast(error.message, 'error');
        // Redirect to login after 2 seconds
        setTimeout(() => {
          window.location.href = '/login';
        }, 2000);
      } else if (error.response?.status === 401) {
        // 401 but not caught by interceptor (shouldn't happen, but safety net)
        showToast('Your session has expired. Please log in again.', 'error');
        setTimeout(() => {
          window.location.href = '/login';
        }, 2000);
      } else {
        // Other errors
        const errorMessage =
          error.response?.data?.detail || error.message || 'Failed to generate complete class';
        showToast(errorMessage, 'error');
      }
    } finally {
      setIsGenerating(false);
    }
  };

  const handleRegenerate = async () => {
    if (!lastFormData) return;

    setIsRegenerating(true);
    await handleGenerateCompleteClass(lastFormData);
    setIsRegenerating(false);
  };

  const handleAcceptResults = async () => {
    if (!results || !lastFormData || !user) return;

    try {
      // SESSION 13: Save completed class to database for analytics tracking
      const saveResponse = await classPlansApi.saveCompleted({
        user_id: user.id,
        difficulty: lastFormData.difficulty,
        duration_minutes: lastFormData.duration,
        movements_snapshot: results.sequence.movements,  // Full sequence (movements + transitions)
        muscle_balance: results.sequence.muscle_balance,
        class_name: 'Automatically Generated Class',
        music_genre: lastFormData.movementMusicStyle,  // Add music genre for analytics
        cooldown_music_genre: lastFormData.coolDownMusicStyle,  // Add cooldown music for analytics
      });

      logger.debug('[AIGenerationPanel] Class saved to database', {
        class_plan_id: saveResponse.data.class_plan_id,
        class_history_id: saveResponse.data.class_history_id
      });

      // Store class_plan_id for analytics tracking
      setSavedClassId(saveResponse.data.class_plan_id);

      // Add generated sequence to current class (frontend state)
      setCurrentClass({
        name: 'Automatically Generated Class',
        description: `${lastFormData.difficulty} level - ${lastFormData.duration} minutes`,
        target_duration_minutes: lastFormData.duration,
        difficulty_level: lastFormData.difficulty,
        movements: results.sequence.movements.map((movement, index) => ({
          ...movement,
          id: movement.id || `movement-${index}`,
          movement_number: index + 1,
          code: movement.id || `code-${index}`,
          category: 'AI Generated',
          sequenceIndex: index,
          difficulty_level: movement.difficulty_level || 'Intermediate',
        })),
      });

      // Show success message with updated class count
      const message = saveResponse.data.message || 'Class added successfully!';
      showToast(message, 'success');
      // Close the results modal and go straight into playback (single "Play Class" action).
      // `results` is kept so the separate "Play Class" button in the form still works later.
      setShowResultsModal(false);
      setIsPlayingClass(true);
    } catch (error: any) {
      logger.error('Failed to save class:', error);
      const errorMessage =
        error.response?.data?.detail || error.message || 'Failed to save class to database';
      showToast(errorMessage, 'error');
    }
  };

  const handleCancel = () => {
    setResults(null);
    setShowResultsModal(false);
  };

  const handlePlayClass = () => {
    if (!results) return;
    setIsPlayingClass(true);
  };

  const handleExitPlayback = () => {
    setIsPlayingClass(false);
    setShowSessionCompleteModal(true);
  };

  const handleCompletePlayback = () => {
    setIsPlayingClass(false);
    setShowSessionCompleteModal(true);
  };

  const handleSessionCompleteClose = () => {
    setShowSessionCompleteModal(false);
  };

  const handleVisitStats = () => {
    setShowSessionCompleteModal(false);
    navigate('/analytics');
  };

  // SESSION 11: Transform complete class to playback format with all 6 sections
  // Uses AI-generated movements (9 movements + 8 transitions) with framing sections
  // FILTER: Exclude meditation for <30 min classes (backend returns null)
  // FILTER: Exclude ALL framing sections for 12-min quick practice (backend returns null)
  const playbackItems: PlaybackItem[] = results && (results as any).completeClass
    ? [
        // Section 1: Preparation (SKIP for quick practice - only for full classes)
        ...((results as any).completeClass.preparation ? [(() => {
          const preparation = (results as any).completeClass.preparation;
          logger.debug('[AIGenerationPanel] Preparation playback item:', {
            hasPreparation: !!preparation,
            script_name: preparation?.script_name,
            video_url: preparation?.video_url,
            video_url_exists: !!preparation?.video_url,
            voiceover_url: preparation?.voiceover_url,
            voiceover_enabled: preparation?.voiceover_enabled,
          });
          return {
            type: 'preparation' as const,
            script_name: preparation.script_name || 'Pilates Principles',
            narrative: preparation.narrative || 'No preparation narrative available.',
            key_principles: preparation.key_principles || [],
            duration_seconds: validateDuration(preparation.duration_seconds, 'Preparation'),
            breathing_pattern: preparation.breathing_pattern || 'Inhale/Exhale',
            breathing_focus: preparation.breathing_focus || 'Lateral breathing',
            // Voiceover audio fields
            voiceover_url: preparation.voiceover_url,
            voiceover_duration: preparation.voiceover_duration,
            voiceover_enabled: preparation.voiceover_enabled || false,
            // Video demonstration (AWS Phase 1)
            video_url: preparation.video_url,
          };
        })()] : []),
        // Section 2: Warm-up (SKIP for quick practice - only for full classes)
        ...((results as any).completeClass.warmup ? [(() => {
          const warmup = (results as any).completeClass.warmup;
          logger.debug('[AIGenerationPanel] Warmup playback item:', {
            hasWarmup: !!warmup,
            routine_name: warmup?.routine_name,
            video_url: warmup?.video_url,
            video_url_exists: !!warmup?.video_url,
            voiceover_url: warmup?.voiceover_url,
            voiceover_enabled: warmup?.voiceover_enabled,
            voiceover_duration: warmup?.voiceover_duration,
          });
          return {
            type: 'warmup' as const,
            routine_name: warmup.routine_name || 'Full Body Warm-up',
            narrative: warmup.narrative || 'No warmup narrative available.',
            movements: warmup.movements || [],
            duration_seconds: validateDuration(warmup.duration_seconds, 'Warmup'),
            focus_area: warmup.focus_area || 'full_body',
            // Voiceover audio fields
            voiceover_url: warmup.voiceover_url,
            voiceover_duration: warmup.voiceover_duration,
            voiceover_enabled: warmup.voiceover_enabled || false,
            // Video demonstration (AWS Phase 1)
            video_url: warmup.video_url,
          };
        })()] : []),
        // Section 3: Main movements (AI-generated, includes movements + transitions)
        // Use results.sequence.movements which contains BOTH movements and transitions from AI
        ...results.sequence.movements.map((m, index) => {
          if (m.type === 'transition') {
            return {
              type: 'transition' as const,
              from_position: (m as any).from_position || 'Unknown',
              to_position: (m as any).to_position || 'Unknown',
              narrative: (m as any).narrative || '',
              duration_seconds: m.duration_seconds || 60,
              name: m.name || 'Transition',
              // Voiceover audio fields (Session: Transitions voiceover support)
              voiceover_url: (m as any).voiceover_url,
              voiceover_duration: (m as any).voiceover_duration,
              voiceover_enabled: (m as any).voiceover_enabled || false,
            };
          }

          // DEBUG: Log movement voiceover data (especially for first movement)
          if (index === 0 || m.name === 'The Hundred') {
            logger.debug(`[AIGenerationPanel] Movement "${m.name}" playback item:`, {
              hasMovement: !!m,
              voiceover_url: (m as any).voiceover_url,
              voiceover_enabled: (m as any).voiceover_enabled,
              voiceover_duration_seconds: (m as any).voiceover_duration_seconds,
            });
          }

          return {
            type: 'movement' as const,
            id: m.id || 'unknown',
            name: m.name,
            duration_seconds: m.duration_seconds,
            narrative: (m as any).narrative,
            setup_position: (m as any).setup_position,
            watch_out_points: (m as any).watch_out_points,
            teaching_cues: (m as any).teaching_cues || [],
            muscle_groups: (m as any).muscle_groups || [],
            difficulty_level: m.difficulty_level,
            primary_muscles: m.primary_muscles,
            // Voiceover audio fields (Session 13.5)
            voiceover_url: (m as any).voiceover_url,
            voiceover_duration_seconds: (m as any).voiceover_duration_seconds,
            voiceover_enabled: (m as any).voiceover_enabled || false,
            // Video demonstration (AWS Phase 1)
            video_url: (m as any).video_url,
          };
        }),
        // Section 4: Cool-down (SKIP for quick practice - only for full classes)
        ...((results as any).completeClass.cooldown ? [{
          type: 'cooldown' as const,
          sequence_name: (results as any).completeClass.cooldown.sequence_name || 'Full Body Cooldown',
          narrative: (results as any).completeClass.cooldown.narrative || 'No cooldown narrative available.',
          stretches: (results as any).completeClass.cooldown.stretches || [],
          duration_seconds: validateDuration((results as any).completeClass.cooldown.duration_seconds, 'Cooldown'),
          target_muscles: (results as any).completeClass.cooldown.target_muscles || [],
          recovery_focus: (results as any).completeClass.cooldown.recovery_focus || 'full_body',
          // Voiceover audio fields
          voiceover_url: (results as any).completeClass.cooldown.voiceover_url,
          voiceover_duration: (results as any).completeClass.cooldown.voiceover_duration,
          voiceover_enabled: (results as any).completeClass.cooldown.voiceover_enabled || false,
          // Video demonstration (AWS Phase 1)
          video_url: (results as any).completeClass.cooldown.video_url,
        }] : []),
        // Section 5: Closing Meditation (CONDITIONALLY INCLUDED - only for >30 min classes)
        // Backend returns null for <=30 min classes - filter it out instead of showing "No meditation script available"
        ...((results as any).completeClass.meditation ? [{
          type: 'meditation' as const,
          script_name: (results as any).completeClass.meditation.script_name || 'Body Scan & Gratitude',
          script_text: (results as any).completeClass.meditation.script_text || 'No meditation script available.',
          duration_seconds: validateDuration((results as any).completeClass.meditation.duration_seconds, 'Meditation'),
          breathing_guidance: (results as any).completeClass.meditation.breathing_guidance || '',
          meditation_theme: (results as any).completeClass.meditation.meditation_theme || 'body_scan',
          // Voiceover audio fields
          voiceover_url: (results as any).completeClass.meditation.voiceover_url,
          voiceover_duration: (results as any).completeClass.meditation.voiceover_duration,
          voiceover_enabled: (results as any).completeClass.meditation.voiceover_enabled || false,
          // Video demonstration (AWS Phase 1)
          video_url: (results as any).completeClass.meditation.video_url,
        }] : []),
        // Section 6: HomeCare Advice (SKIP for quick practice - only for full classes)
        ...((results as any).completeClass.homecare ? [{
          type: 'homecare' as const,
          advice_name: (results as any).completeClass.homecare.advice_name || 'Post-Class Care',
          advice_text: (results as any).completeClass.homecare.advice_text || 'No homecare advice available.',
          actionable_tips: (results as any).completeClass.homecare.actionable_tips || [],
          duration_seconds: validateDuration((results as any).completeClass.homecare.duration_seconds, 'HomeCare'),
          focus_area: (results as any).completeClass.homecare.focus_area || 'general',
          // Voiceover audio fields
          voiceover_url: (results as any).completeClass.homecare.voiceover_url,
          voiceover_duration: (results as any).completeClass.homecare.voiceover_duration,
          voiceover_enabled: (results as any).completeClass.homecare.voiceover_enabled || false,
          // Video demonstration (AWS Phase 1)
          video_url: (results as any).completeClass.homecare.video_url,
        }] : []),
      ]
    : [];

  // PWA DEBUG: Log modal rendering conditions
  useEffect(() => {
    logger.debug('[AIGenerationPanel] Modal rendering check', {
      showResultsModal,
      hasResults: !!results,
      isPlayingClass,
      willRenderModal: showResultsModal && results && !isPlayingClass,
    });
  }, [showResultsModal, results, isPlayingClass]);

  return (
    <>
      {/* Hide generation form when playback is active */}
      {!isPlayingClass && (
        <Card className="h-full flex flex-col">
          <CardHeader>
            <CardTitle>Class Generator</CardTitle>
          </CardHeader>
          <CardBody className="flex-1 overflow-y-auto">
            <GenerationForm
              onSubmit={handleGenerateCompleteClass}
              isLoading={isGenerating || preferencesLoading}
              onPlayClass={handlePlayClass}
              hasGeneratedClass={results !== null}
              defaultDifficulty={getDefaultDifficulty()}
              defaultDuration={userPreferences?.default_class_duration || 60}
              defaultMovementMusic={userPreferences?.music_preferences?.default_movement_style || 'CLASSICAL'}
              defaultCooldownMusic={userPreferences?.music_preferences?.default_cooldown_style || 'BAROQUE'}
            />
          </CardBody>
        </Card>
      )}

      {/* Results Modal */}
      {showResultsModal && results && !isPlayingClass && (
        <GeneratedResults
          results={results}
          onAccept={handleAcceptResults}
          onRegenerate={handleRegenerate}
          onCancel={handleCancel}
          isRegenerating={isRegenerating}
        />
      )}

      {/* Playback Mode */}
      {isPlayingClass && results && lastFormData && (
        <ClassPlayback
          items={playbackItems}
          movementMusicStyle={lastFormData.movementMusicStyle}
          coolDownMusicStyle={lastFormData.coolDownMusicStyle}
          classId={savedClassId || undefined}
          onComplete={handleCompletePlayback}
          onExit={handleExitPlayback}
        />
      )}

      {/* Session Complete Modal */}
      {showSessionCompleteModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[110] px-4">
          <div className="bg-burgundy-dark border-2 border-cream/40 rounded-lg p-8 max-w-md w-full shadow-2xl">
            <div className="text-center space-y-6">
              {/* Bassline Logo */}
              <div className="flex justify-center">
                <img
                  src="/assets/bassline-logo-yellow-transparent.png"
                  alt="Bassline Logo"
                  className="h-20 w-auto"
                />
              </div>

              {/* Pearson's Law Quote */}
              <div className="border-l-4 border-cream/40 pl-4 py-2">
                <p className="text-cream/90 text-sm italic leading-relaxed">
                  "When performance is measured, performance improves. When performance is measured and reported back, the rate of improvement accelerates."
                </p>
                <p className="text-cream/60 text-xs mt-2">— Pearson's Law</p>
              </div>

              {/* Title */}
              <h3 className="text-2xl font-bold text-cream">
                Session Complete
              </h3>

              {/* Message */}
              <p className="text-cream/80 text-base leading-relaxed">
                Visit your Stats to see today's progress.
              </p>

              {/* Action Buttons */}
              <div className="flex flex-col gap-3 pt-2">
                <button
                  onClick={handleVisitStats}
                  className="w-full px-6 py-3 bg-cream text-burgundy rounded-lg hover:bg-cream/90 transition-smooth font-semibold shadow-lg"
                >
                  View My Stats
                </button>
                <button
                  onClick={handleSessionCompleteClose}
                  className="w-full px-6 py-3 bg-transparent border border-cream/30 text-cream rounded-lg hover:border-cream/60 hover:bg-cream/5 transition-smooth"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
