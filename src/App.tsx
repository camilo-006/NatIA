import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CloseIcon, TrashIcon } from './components/Icons';
import { LevelSelector } from './components/LevelSelector';
import { MessageList } from './components/MessageList';
import { NatiaOrb } from './components/NatiaOrb';
import { ReviewDrawer } from './components/ReviewDrawer';
import { ScenarioSelector } from './components/ScenarioSelector';
import {
  MAX_RECORDING_SECONDS,
  useAudioRecorder,
  type RecordingResult,
} from './hooks/useAudioRecorder';
import { useProgress } from './hooks/useProgress';
import { useReviewNotes } from './hooks/useReviewNotes';
import { useSpeech } from './hooks/useSpeech';
import { ApiError, sendChat } from './services/api';
import {
  SCENARIOS,
  type ChatTurn,
  type HistoryTurn,
  type Level,
  type OrbState,
  type Scenario,
} from './types/chat';

const HANDS_FREE_DELAY_MS = 1500;

const STATE_LABEL: Record<OrbState, string> = {
  idle: 'Toca para hablar',
  listening: 'Escuchando',
  thinking: 'Pensando…',
  speaking: 'Hablando · Toca para detener',
};

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function createTurnId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function toHistory(turns: ChatTurn[]): HistoryTurn[] {
  return turns
    .flatMap<HistoryTurn>((turn) => [
      { role: 'user', text: turn.user_transcript },
      { role: 'model', text: turn.reply_en },
    ])
    .slice(-6);
}

export function App() {
  const [level, setLevel] = useState<Level>('B1');
  const [scenario, setScenario] = useState<Scenario>('free');
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [isReviewOpen, setIsReviewOpen] = useState(false);
  const [handsFree, setHandsFree] = useState(false);
  const [isHandsFreePending, setIsHandsFreePending] = useState(false);

  const turnsRef = useRef<ChatTurn[]>(turns);
  const levelRef = useRef<Level>(level);
  const scenarioRef = useRef<Scenario>(scenario);
  const handsFreeRef = useRef(handsFree);
  const isLoadingRef = useRef(isLoading);
  const isRecordingRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const handsFreeTimerRef = useRef<number | null>(null);
  const scheduleHandsFreeRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    turnsRef.current = turns;
  }, [turns]);

  useEffect(() => {
    levelRef.current = level;
  }, [level]);

  useEffect(() => {
    scenarioRef.current = scenario;
  }, [scenario]);

  useEffect(() => {
    handsFreeRef.current = handsFree;
  }, [handsFree]);

  useEffect(() => {
    isLoadingRef.current = isLoading;
  }, [isLoading]);

  const { notes, addNote, removeNote, clearNotes } = useReviewNotes();
  const { progress, recordTurn, removeVocabularyItem, clearVocabulary } = useProgress();

  const {
    isSupported: speechSupported,
    isSpeaking,
    pulseRef: speechPulseRef,
    unlock: unlockSpeech,
    speak,
    speakFeedback,
    speakTurn,
    stop: stopSpeech,
  } = useSpeech();

  const cancelHandsFreeTimer = useCallback(() => {
    if (handsFreeTimerRef.current !== null) {
      window.clearTimeout(handsFreeTimerRef.current);
      handsFreeTimerRef.current = null;
    }
    setIsHandsFreePending(false);
  }, []);

  const disableHandsFree = useCallback(() => {
    cancelHandsFreeTimer();
    handsFreeRef.current = false;
    setHandsFree(false);
  }, [cancelHandsFreeTimer]);

  const submitRecording = useCallback(
    async (recording: RecordingResult) => {
      cancelHandsFreeTimer();
      const activeLevel = levelRef.current;
      const activeScenario = scenarioRef.current;

      setIsLoading(true);
      setApiError(null);
      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const result = await sendChat(
          recording.blob,
          recording.mimeType,
          activeLevel,
          toHistory(turnsRef.current),
          activeScenario,
          controller.signal,
        );
        const turn: ChatTurn = {
          ...result,
          id: createTurnId(),
          scenario: activeScenario,
          level: activeLevel,
        };
        setTurns((prev) => [...prev, turn]);
        recordTurn(result.key_vocabulary);

        if (result.correction_es) {
          addNote({
            correction_es: result.correction_es,
            pronunciation_tip: result.pronunciation_tip,
            user_transcript: result.user_transcript,
            scenario: activeScenario,
            level: activeLevel,
          });
        }

        speakTurn(result.reply_en, result.correction_es, result.pronunciation_tip, () => {
          if (handsFreeRef.current) {
            scheduleHandsFreeRef.current();
          }
        });
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        disableHandsFree();
        setApiError(
          error instanceof ApiError
            ? error.message
            : 'Ocurrió un error inesperado. Inténtalo de nuevo.',
        );
      } finally {
        setIsLoading(false);
        abortRef.current = null;
      }
    },
    [addNote, cancelHandsFreeTimer, disableHandsFree, recordTurn, speakTurn],
  );

  const handleAutoStop = useCallback(
    (result: RecordingResult) => {
      void submitRecording(result);
    },
    [submitRecording],
  );

  const {
    isRecording,
    elapsed,
    error: recorderError,
    audioLevelRef,
    start: startRecording,
    stop: stopRecording,
    cancel: cancelRecording,
    clearError: clearRecorderError,
  } = useAudioRecorder({ onAutoStop: handleAutoStop });

  useEffect(() => {
    isRecordingRef.current = isRecording;
  }, [isRecording]);

  // Disable hands-free mode automatically if microphone permission is denied or recording fails.
  useEffect(() => {
    if (recorderError) {
      disableHandsFree();
    }
  }, [disableHandsFree, recorderError]);

  const scheduleHandsFreeRecording = useCallback(() => {
    cancelHandsFreeTimer();
    if (!handsFreeRef.current || isLoadingRef.current || isRecordingRef.current) {
      return;
    }
    setIsHandsFreePending(true);
    handsFreeTimerRef.current = window.setTimeout(() => {
      handsFreeTimerRef.current = null;
      setIsHandsFreePending(false);
      if (!handsFreeRef.current || isLoadingRef.current || isRecordingRef.current) {
        return;
      }
      void startRecording().then((started) => {
        if (!started) {
          disableHandsFree();
        }
      });
    }, HANDS_FREE_DELAY_MS);
  }, [cancelHandsFreeTimer, disableHandsFree, startRecording]);

  useEffect(() => {
    scheduleHandsFreeRef.current = scheduleHandsFreeRecording;
  }, [scheduleHandsFreeRecording]);

  useEffect(() => cancelHandsFreeTimer, [cancelHandsFreeTimer]);

  const orbState: OrbState = isRecording
    ? 'listening'
    : isLoading
      ? 'thinking'
      : isSpeaking
        ? 'speaking'
        : 'idle';

  const handleOrbClick = useCallback(async () => {
    unlockSpeech();
    if (isLoading) return;

    if (isSpeaking) {
      stopSpeech();
      cancelHandsFreeTimer();
      return;
    }

    if (isRecording) {
      cancelHandsFreeTimer();
      const result = await stopRecording();
      if (result) {
        await submitRecording(result);
      } else {
        disableHandsFree();
        setApiError('No se detectó audio. Inténtalo de nuevo.');
      }
      return;
    }

    cancelHandsFreeTimer();
    setApiError(null);
    const started = await startRecording();
    if (!started) {
      disableHandsFree();
    }
  }, [
    cancelHandsFreeTimer,
    disableHandsFree,
    isLoading,
    isRecording,
    isSpeaking,
    startRecording,
    stopRecording,
    stopSpeech,
    submitRecording,
    unlockSpeech,
  ]);

  const handleToggleHandsFree = useCallback(() => {
    unlockSpeech();
    setHandsFree((prev) => {
      const next = !prev;
      handsFreeRef.current = next;
      if (!next) {
        cancelHandsFreeTimer();
      }
      return next;
    });
  }, [cancelHandsFreeTimer, unlockSpeech]);

  const handleReplay = useCallback(
    (text: string) => {
      if (isRecording || isLoading) return;
      cancelHandsFreeTimer();
      unlockSpeech();
      speak(text);
    },
    [cancelHandsFreeTimer, isLoading, isRecording, speak, unlockSpeech],
  );

  const handleReplayFeedback = useCallback(
    (correctionEs?: string | null, pronunciationTip?: string | null) => {
      if (isRecording || isLoading) return;
      cancelHandsFreeTimer();
      unlockSpeech();
      speakFeedback(correctionEs, pronunciationTip);
    },
    [cancelHandsFreeTimer, isLoading, isRecording, speakFeedback, unlockSpeech],
  );

  const clearSession = useCallback(() => {
    cancelHandsFreeTimer();
    abortRef.current?.abort();
    stopSpeech();
    cancelRecording();
    setTurns([]);
    setApiError(null);
    clearRecorderError();
    setIsLoading(false);
  }, [cancelHandsFreeTimer, cancelRecording, clearRecorderError, stopSpeech]);

  const handleScenarioChange = useCallback(
    (nextScenario: Scenario) => {
      if (nextScenario === scenario) return;
      cancelHandsFreeTimer();
      abortRef.current?.abort();
      stopSpeech();
      cancelRecording();
      setScenario(nextScenario);
      setTurns([]);
      setApiError(null);
      clearRecorderError();
      setIsLoading(false);
    },
    [cancelHandsFreeTimer, cancelRecording, clearRecorderError, scenario, stopSpeech],
  );

  const dismissError = useCallback(() => {
    setApiError(null);
    clearRecorderError();
  }, [clearRecorderError]);

  const errorMessage = recorderError ?? apiError;
  const activeScenarioMeta = useMemo(
    () => SCENARIOS.find((item) => item.id === scenario) ?? SCENARIOS[0],
    [scenario],
  );

  const orbAriaLabel = useMemo(() => {
    if (orbState === 'listening') return 'Detener grabación y enviar';
    if (orbState === 'speaking') return 'Detener audio de NatIA';
    if (orbState === 'thinking') return 'NatIA está procesando tu respuesta';
    return 'Empezar a grabar';
  }, [orbState]);

  const hasConversation = turns.length > 0;
  const savedItemsCount = notes.length + progress.vocabulary.length;

  return (
    <div className="mx-auto flex h-dvh max-w-2xl flex-col overflow-hidden bg-[#0A0A0A] text-[#FAFAFA] sm:border-x sm:border-white/[0.08]">
      {/* Single-line minimal header + underlined scenario tabs */}
      <header className="shrink-0 bg-[#0A0A0A] px-5 pt-[max(env(safe-area-inset-top),1rem)]">
        <div className="flex items-center justify-between gap-3 pb-3.5">
          <h1 className="text-[16px] font-semibold tracking-[-0.02em] text-[#FAFAFA]">NatIA</h1>

          <div className="flex items-center gap-3">
            <LevelSelector
              value={level}
              onChange={setLevel}
              disabled={isRecording || isLoading}
            />

            <button
              type="button"
              onClick={() => setIsReviewOpen(true)}
              aria-label={`Abrir progreso y notas (${savedItemsCount})`}
              className="text-xs font-medium text-[#A1A1AA] transition-colors hover:text-[#FAFAFA]"
            >
              Notas{' '}
              <span className={savedItemsCount > 0 ? 'text-[#F5F5F4]' : 'text-[#71717A]'}>
                ({savedItemsCount})
              </span>
            </button>

            <button
              type="button"
              onClick={clearSession}
              disabled={turns.length === 0 && !errorMessage && !isLoading && !isRecording && !isHandsFreePending}
              aria-label="Reiniciar sesión"
              title="Reiniciar sesión"
              className="flex h-7 w-7 items-center justify-center rounded-md text-[#71717A] transition-colors hover:bg-white/[0.05] hover:text-[#FAFAFA] disabled:cursor-not-allowed disabled:opacity-30"
            >
              <TrashIcon className="h-4 w-4" />
            </button>
          </div>
        </div>

        <ScenarioSelector
          value={scenario}
          onChange={handleScenarioChange}
          disabled={isRecording || isLoading}
        />
      </header>

      {/* Main editorial conversation space */}
      <main className="natia-scroll min-h-0 flex-1 overflow-y-auto px-5 py-6">
        {!hasConversation ? (
          <div className="flex h-full flex-col justify-center">
            <div className="natia-fade-in max-w-md space-y-3">
              <p className="text-xs text-[#71717A]">
                Nivel {level}
                {progress.totalTurns > 0 && (
                  <>
                    {' '}· Racha {progress.streak}d · {progress.totalTurns}{' '}
                    {progress.totalTurns === 1 ? 'turno' : 'turnos'}
                  </>
                )}
              </p>
              <h2 className="font-editorial text-[32px] leading-[1.2] tracking-[-0.01em] text-[#FAFAFA] sm:text-[36px]">
                {activeScenarioMeta.label}
              </h2>
              <p className="text-[14px] leading-relaxed text-[#A1A1AA]">
                {activeScenarioMeta.subtitle}
              </p>
              <p className="pt-1 text-[13px] leading-relaxed text-[#71717A]">
                {activeScenarioMeta.promptHint}
              </p>
            </div>
          </div>
        ) : (
          <MessageList
            turns={turns}
            onReplay={handleReplay}
            onReplayFeedback={handleReplayFeedback}
            canSpeak={speechSupported}
            disableReplay={isRecording || isLoading}
          />
        )}
      </main>

      {/* Minimal acoustic control bar */}
      <footer className="shrink-0 border-t border-white/[0.08] bg-[#0A0A0A] px-5 pt-4 pb-[max(env(safe-area-inset-bottom),1.125rem)]">
        {errorMessage && (
          <div
            role="alert"
            className="natia-fade-in mb-4 flex items-start justify-between gap-3 border-l-2 border-[#D97706] bg-[#121212] px-3.5 py-2.5 text-xs leading-relaxed text-[#E5E5E5]"
          >
            <span className="flex-1">{errorMessage}</span>
            <button
              type="button"
              onClick={dismissError}
              aria-label="Cerrar alerta"
              title="Cerrar alerta"
              className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-[#71717A] transition-colors hover:text-[#FAFAFA]"
            >
              <CloseIcon className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <div className="flex flex-col items-center gap-2.5">
          <NatiaOrb
            state={orbState}
            audioLevelRef={audioLevelRef}
            speechPulseRef={speechPulseRef}
            onClick={() => void handleOrbClick()}
            disabled={isLoading}
            compact={hasConversation}
            ariaLabel={orbAriaLabel}
          />

          <div aria-live="polite" className="flex min-h-[18px] items-center gap-2 text-xs">
            {isHandsFreePending ? (
              <>
                <span className="text-[#A1A1AA]">Tu turno en breve...</span>
                <button
                  type="button"
                  onClick={cancelHandsFreeTimer}
                  className="text-[#FAFAFA] underline decoration-white/30 underline-offset-4 transition-colors hover:decoration-[#FAFAFA]"
                >
                  Cancelar
                </button>
              </>
            ) : (
              <p
                className={`transition-colors ${
                  orbState === 'listening' ? 'text-[#FAFAFA]' : 'text-[#71717A]'
                }`}
              >
                {STATE_LABEL[orbState]}
                {orbState === 'listening' && (
                  <span className="ml-2 tabular-nums text-[#A1A1AA]">
                    {formatTime(elapsed)} / {formatTime(MAX_RECORDING_SECONDS)}
                  </span>
                )}
              </p>
            )}
          </div>

          {/* Minimal Hands-Free toggle */}
          <button
            type="button"
            role="switch"
            aria-checked={handsFree}
            onClick={handleToggleHandsFree}
            className="mt-0.5 inline-flex items-center gap-2.5 text-xs text-[#A1A1AA] transition-colors hover:text-[#FAFAFA] outline-none focus-visible:text-[#FAFAFA]"
          >
            <span
              aria-hidden="true"
              className={`relative inline-flex h-[18px] w-8 items-center rounded-full border transition-colors duration-200 ${
                handsFree
                  ? 'border-[#046A38] bg-[#046A38]'
                  : 'border-white/[0.14] bg-[#121212]'
              }`}
            >
              <span
                className={`h-3 w-3 rounded-full bg-[#FAFAFA] transition-transform duration-200 ${
                  handsFree ? 'translate-x-[15px]' : 'translate-x-[2px]'
                }`}
              />
            </span>
            <span>Modo continuo</span>
          </button>
        </div>
      </footer>

      {/* Review notes & local progress drawer */}
      <ReviewDrawer
        open={isReviewOpen}
        notes={notes}
        progress={progress}
        onClose={() => setIsReviewOpen(false)}
        onRemove={removeNote}
        onClearAll={clearNotes}
        onRemoveVocabulary={removeVocabularyItem}
        onClearVocabulary={clearVocabulary}
        onReplay={handleReplay}
        onReplayFeedback={handleReplayFeedback}
        canSpeak={speechSupported}
        disableReplay={isRecording || isLoading}
      />
    </div>
  );
}

export default App;
