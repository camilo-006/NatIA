import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertIcon,
  BookmarkIcon,
  CloseIcon,
  TrashIcon,
} from './components/Icons';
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
  idle: 'Toca el orbe para hablar',
  listening: 'Escuchando',
  thinking: 'Procesando respuesta…',
  speaking: 'Reproduciendo · Toca para detener',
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

  const statusDotClass =
    orbState === 'listening'
      ? 'bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.8)]'
      : orbState === 'thinking'
        ? 'bg-indigo-400 animate-pulse'
        : orbState === 'speaking'
          ? 'bg-teal-400'
          : 'bg-slate-600';

  const hasConversation = turns.length > 0;

  return (
    <div className="relative mx-auto flex h-dvh max-w-2xl flex-col overflow-hidden bg-[#090D16] text-slate-100 sm:border-x sm:border-white/[0.06]">
      {/* Subtle architectural top light */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-44 bg-[radial-gradient(ellipse_at_top,rgba(99,102,241,0.12),transparent_70%)]"
      />

      {/* Top Chrome: Brand + Review Notes + Clear */}
      <header className="relative z-10 border-b border-white/[0.06] bg-[#090D16]/90 px-4 pb-3 pt-[max(env(safe-area-inset-top),0.875rem)] backdrop-blur-md">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className={`h-2 w-2 rounded-full transition-colors ${statusDotClass}`} aria-hidden="true" />
            <h1 className="text-[17px] font-semibold tracking-tight text-slate-50">NatIA</h1>
            <span className="hidden rounded-md border border-white/[0.07] bg-white/[0.03] px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-400 sm:inline-block">
              Voice Tutor
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsReviewOpen(true)}
              aria-label={`Abrir notas de repaso (${notes.length})`}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#101728] px-2.5 text-xs font-medium text-slate-200 transition hover:border-amber-400/30 hover:bg-[#151F35] active:scale-[0.98]"
            >
              <BookmarkIcon className="h-3.5 w-3.5 text-amber-300" />
              <span>Notas</span>
              <span
                className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none ${
                  notes.length > 0
                    ? 'bg-amber-500/20 text-amber-200'
                    : 'bg-white/[0.05] text-slate-400'
                }`}
              >
                {notes.length}
              </span>
            </button>

            <button
              type="button"
              onClick={clearSession}
              disabled={turns.length === 0 && !errorMessage && !isLoading && !isRecording}
              aria-label="Reiniciar conversación"
              title="Reiniciar conversación"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.08] bg-[#101728] text-slate-400 transition hover:border-white/15 hover:text-slate-100 active:scale-95 disabled:cursor-not-allowed disabled:opacity-35"
            >
              <TrashIcon className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Scenario Pills */}
        <div className="mt-3">
          <ScenarioSelector
            value={scenario}
            onChange={handleScenarioChange}
            disabled={isRecording || isLoading}
          />
        </div>

        {/* CEFR Level Strip */}
        <div className="mt-2.5 flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-slate-400">Nivel MCER</span>
          <LevelSelector value={level} onChange={setLevel} disabled={isRecording || isLoading} />
        </div>
      </header>

      {/* Main Conversation Workspace */}
      <main className="natia-scroll relative z-10 min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {!hasConversation ? (
          <div className="flex h-full flex-col items-center justify-center py-4">
            <div className="natia-fade-in w-full max-w-md rounded-2xl border border-white/[0.07] bg-[#0D1320]/90 p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-cyan-300/90">
                  {activeScenarioMeta.label}
                </span>
                <span className="rounded-md border border-indigo-400/25 bg-indigo-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-indigo-200">
                  MCER {level}
                </span>
              </div>
              <p className="mt-2 text-sm font-medium text-slate-100">
                {activeScenarioMeta.subtitle}
              </p>
              <p className="mt-2 text-xs leading-relaxed text-slate-400">
                {activeScenarioMeta.promptHint}
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-3 text-[11px] text-slate-400">
                <span className="rounded-md bg-white/[0.03] px-2 py-1">Traducción bajo demanda</span>
                <span className="rounded-md bg-white/[0.03] px-2 py-1">Vocabulario clave</span>
                <span className="rounded-md bg-white/[0.03] px-2 py-1">Repaso automático</span>
              </div>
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

      {/* Docked Voice Stage (Thumb-friendly bottom control) */}
      <footer className="relative z-10 shrink-0 border-t border-white/[0.06] bg-[#090D16]/95 px-4 pt-2 pb-[max(env(safe-area-inset-bottom),0.875rem)] backdrop-blur-md">
        {errorMessage && (
          <div
            role="alert"
            className="natia-fade-in mb-2.5 flex items-start gap-2.5 rounded-xl border border-amber-500/25 bg-amber-500/[0.08] px-3 py-2 text-xs text-amber-100"
          >
            <AlertIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
            <span className="flex-1 leading-relaxed">{errorMessage}</span>
            <button
              type="button"
              onClick={dismissError}
              aria-label="Cerrar alerta"
              title="Cerrar alerta"
              className="-mr-1 -mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-amber-200/70 transition hover:bg-amber-400/20 hover:text-amber-50"
            >
              <CloseIcon className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <div className="flex flex-col items-center">
          <NatiaOrb
            state={orbState}
            audioLevelRef={audioLevelRef}
            speechPulseRef={speechPulseRef}
            onClick={() => void handleOrbClick()}
            disabled={isLoading}
            compact={hasConversation}
            ariaLabel={orbAriaLabel}
          />
          <div className="-mt-2 flex items-center gap-2">
            <p
              aria-live="polite"
              className={`text-xs font-medium tracking-wide transition-colors ${
                orbState === 'listening'
                  ? 'text-cyan-300'
                  : orbState === 'thinking'
                    ? 'text-indigo-300'
                    : 'text-slate-400'
              }`}
            >
              {STATE_LABEL[orbState]}
            </p>
            {orbState === 'listening' && (
              <span className="rounded-md border border-cyan-400/25 bg-cyan-500/10 px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-cyan-200">
                {formatTime(elapsed)} / {formatTime(MAX_RECORDING_SECONDS)}
              </span>
            )}
          </div>
        </div>
      </footer>

      {/* Persistent Review Notes Drawer */}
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
