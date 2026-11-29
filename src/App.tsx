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

  const turnsRef = useRef<ChatTurn[]>(turns);
  const levelRef = useRef<Level>(level);
  const scenarioRef = useRef<Scenario>(scenario);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    turnsRef.current = turns;
  }, [turns]);

  useEffect(() => {
    levelRef.current = level;
  }, [level]);

  useEffect(() => {
    scenarioRef.current = scenario;
  }, [scenario]);

  const { notes, addNote, removeNote, clearNotes } = useReviewNotes();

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

  const submitRecording = useCallback(
    async (recording: RecordingResult) => {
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

        if (result.correction_es) {
          addNote({
            correction_es: result.correction_es,
            pronunciation_tip: result.pronunciation_tip,
            user_transcript: result.user_transcript,
            scenario: activeScenario,
            level: activeLevel,
          });
        }

        speakTurn(result.reply_en, result.correction_es, result.pronunciation_tip);
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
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
    [addNote, speakTurn],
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
      return;
    }

    if (isRecording) {
      const result = await stopRecording();
      if (result) {
        await submitRecording(result);
      } else {
        setApiError('No se detectó audio. Inténtalo de nuevo.');
      }
      return;
    }

    setApiError(null);
    await startRecording();
  }, [
    isLoading,
    isRecording,
    isSpeaking,
    startRecording,
    stopRecording,
    stopSpeech,
    submitRecording,
    unlockSpeech,
  ]);

  const handleReplay = useCallback(
    (text: string) => {
      if (isRecording || isLoading) return;
      unlockSpeech();
      speak(text);
    },
    [isLoading, isRecording, speak, unlockSpeech],
  );

  const handleReplayFeedback = useCallback(
    (correctionEs?: string | null, pronunciationTip?: string | null) => {
      if (isRecording || isLoading) return;
      unlockSpeech();
      speakFeedback(correctionEs, pronunciationTip);
    },
    [isLoading, isRecording, speakFeedback, unlockSpeech],
  );

  const clearSession = useCallback(() => {
    abortRef.current?.abort();
    stopSpeech();
    cancelRecording();
    setTurns([]);
    setApiError(null);
    clearRecorderError();
    setIsLoading(false);
  }, [cancelRecording, clearRecorderError, stopSpeech]);

  const handleScenarioChange = useCallback(
    (nextScenario: Scenario) => {
      if (nextScenario === scenario) return;
      abortRef.current?.abort();
      stopSpeech();
      cancelRecording();
      setScenario(nextScenario);
      setTurns([]);
      setApiError(null);
      clearRecorderError();
      setIsLoading(false);
    },
    [cancelRecording, clearRecorderError, scenario, stopSpeech],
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
              aria-label={`Abrir notas (${notes.length})`}
              className="text-xs font-medium text-[#A1A1AA] transition-colors hover:text-[#FAFAFA]"
            >
              Notas{' '}
              <span className={notes.length > 0 ? 'text-[#F5F5F4]' : 'text-[#71717A]'}>
                ({notes.length})
              </span>
            </button>

            <button
              type="button"
              onClick={clearSession}
              disabled={turns.length === 0 && !errorMessage && !isLoading && !isRecording}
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
              <p className="text-xs text-[#71717A]">Nivel {level}</p>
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
          <p
            aria-live="polite"
            className={`text-xs transition-colors ${
              orbState === 'listening' ? 'text-[#F5F5F4]' : 'text-[#71717A]'
            }`}
          >
            {STATE_LABEL[orbState]}
            {orbState === 'listening' && (
              <span className="ml-2 tabular-nums text-[#A1A1AA]">
                {formatTime(elapsed)} / {formatTime(MAX_RECORDING_SECONDS)}
              </span>
            )}
          </p>
        </div>
      </footer>

      {/* Review notes drawer */}
      <ReviewDrawer
        open={isReviewOpen}
        notes={notes}
        onClose={() => setIsReviewOpen(false)}
        onRemove={removeNote}
        onClearAll={clearNotes}
        onReplayFeedback={handleReplayFeedback}
        canSpeak={speechSupported}
        disableReplay={isRecording || isLoading}
      />
    </div>
  );
}

export default App;
