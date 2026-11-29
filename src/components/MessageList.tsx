import { useEffect, useRef, useState } from 'react';
import type { ChatTurn } from '../types/chat';
import {
  BookOpenIcon,
  CheckNoteIcon,
  SpeakerIcon,
  TranslateIcon,
  WaveformIcon,
} from './Icons';

interface MessageListProps {
  turns: ChatTurn[];
  onReplay: (text: string) => void;
  onReplayFeedback: (correctionEs?: string | null, pronunciationTip?: string | null) => void;
  canSpeak: boolean;
  disableReplay?: boolean;
}

function parseVocabItem(raw: string): { term: string; meaning: string | null } {
  const separatorIndex = raw.indexOf(':');
  if (separatorIndex === -1) {
    return { term: raw.trim(), meaning: null };
  }
  const term = raw.slice(0, separatorIndex).trim();
  const meaning = raw.slice(separatorIndex + 1).trim();
  return { term: term || raw.trim(), meaning: meaning || null };
}

export function MessageList({
  turns,
  onReplay,
  onReplayFeedback,
  canSpeak,
  disableReplay = false,
}: MessageListProps) {
  const endRef = useRef<HTMLDivElement | null>(null);
  const [expandedTranslations, setExpandedTranslations] = useState<Record<string, boolean>>({});

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [turns.length]);

  const toggleTranslation = (turnId: string) => {
    setExpandedTranslations((prev) => ({
      ...prev,
      [turnId]: !prev[turnId],
    }));
  };

  return (
    <div className="flex flex-col gap-5 pb-2">
      {turns.map((turn) => {
        const showFeedback = Boolean(turn.correction_es) || Boolean(turn.pronunciation_tip);
        const showTranslation = Boolean(expandedTranslations[turn.id]);
        const hasVocabulary = turn.key_vocabulary.length > 0;

        return (
          <article key={turn.id} className="natia-fade-in flex flex-col gap-2.5">
            {/* User utterance */}
            <div className="flex flex-col items-end gap-1">
              <span className="pr-1 text-[10px] font-medium uppercase tracking-wider text-slate-500">
                Tú
              </span>
              <p
                lang="en"
                className="max-w-[86%] rounded-2xl rounded-tr-sm border border-cyan-500/20 bg-[#0D1B2A] px-3.5 py-2.5 text-[14px] leading-relaxed text-cyan-50 shadow-[inset_0_1px_0_rgba(34,211,238,0.08)]"
              >
                {turn.user_transcript}
              </p>
            </div>

            {/* NatIA reply card */}
            <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0E1525] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
              {/* Card top bar */}
              <div className="flex items-center justify-between gap-2 border-b border-white/[0.05] px-3.5 py-2">
                <div className="flex items-center gap-2">
                  <span className="h-1.5 w-1.5 rounded-full bg-indigo-400" aria-hidden="true" />
                  <span className="text-[11px] font-semibold tracking-wide text-slate-300">
                    NatIA
                  </span>
                  <span className="rounded bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                    {turn.level}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  {turn.reply_es && (
                    <button
                      type="button"
                      onClick={() => toggleTranslation(turn.id)}
                      aria-expanded={showTranslation}
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition ${
                        showTranslation
                          ? 'border-indigo-400/35 bg-indigo-500/15 text-indigo-200'
                          : 'border-white/[0.08] bg-white/[0.02] text-slate-400 hover:border-white/15 hover:text-slate-200'
                      }`}
                    >
                      <TranslateIcon className="h-3 w-3" />
                      <span>{showTranslation ? 'Ocultar español' : 'Ver en español'}</span>
                    </button>
                  )}

                  {canSpeak && (
                    <button
                      type="button"
                      disabled={disableReplay}
                      onClick={() => onReplay(turn.reply_en)}
                      aria-label="Repetir respuesta en audio"
                      title="Escuchar respuesta"
                      className="flex h-7 w-7 items-center justify-center rounded-md border border-indigo-400/25 bg-indigo-500/10 text-indigo-300 transition hover:bg-indigo-500/20 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <SpeakerIcon className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* English response body */}
              <div className="px-3.5 py-3">
                <p lang="en" className="text-[14.5px] leading-relaxed text-slate-100">
                  {turn.reply_en}
                </p>

                {/* On-demand Spanish translation */}
                {turn.reply_es && showTranslation && (
                  <div className="natia-fade-in mt-3 rounded-lg border border-indigo-400/15 bg-[#0A101D] px-3 py-2.5">
                    <div className="mb-1 flex items-center gap-1.5">
                      <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider text-indigo-300">
                        ES
                      </span>
                      <span className="text-[10px] font-medium text-slate-500">
                        Traducción natural
                      </span>
                    </div>
                    <p className="text-[13px] leading-relaxed text-slate-300">{turn.reply_es}</p>
                  </div>
                )}

                {/* Key vocabulary chips */}
                {hasVocabulary && (
                  <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-white/[0.06] pt-2.5">
                    <span className="mr-0.5 inline-flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider text-slate-500">
                      <BookOpenIcon className="h-3 w-3 text-cyan-400/80" />
                      <span>Vocabulario</span>
                    </span>
                    {turn.key_vocabulary.map((item, idx) => {
                      const { term, meaning } = parseVocabItem(item);
                      return (
                        <span
                          key={`${turn.id}-vocab-${idx}`}
                          className="inline-flex max-w-full flex-wrap items-baseline gap-1 rounded-md border border-white/[0.07] bg-[#131C30] px-2 py-1 text-[11.5px] leading-snug"
                        >
                          <span lang="en" className="font-medium text-cyan-200">
                            {term}
                          </span>
                          {meaning && (
                            <>
                              <span className="text-slate-600">·</span>
                              <span className="text-slate-400">{meaning}</span>
                            </>
                          )}
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Structured feedback panel */}
            {showFeedback && (
              <div className="flex items-start justify-between gap-3 rounded-xl border border-amber-500/20 border-l-2 border-l-amber-400/80 bg-amber-500/[0.05] px-3.5 py-3">
                <div className="flex flex-1 flex-col gap-2.5">
                  {turn.correction_es && (
                    <div>
                      <div className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-amber-300/90">
                        <CheckNoteIcon className="h-3 w-3" />
                        <span>Corrección</span>
                      </div>
                      <p className="text-[13px] leading-relaxed text-amber-50/90">
                        {turn.correction_es}
                      </p>
                    </div>
                  )}
                  {turn.pronunciation_tip && (
                    <div className={turn.correction_es ? 'border-t border-amber-500/15 pt-2' : ''}>
                      <div className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-cyan-300/90">
                        <WaveformIcon className="h-3 w-3" />
                        <span>Pronunciación</span>
                      </div>
                      <p className="text-[13px] leading-relaxed text-slate-200">
                        {turn.pronunciation_tip}
                      </p>
                    </div>
                  )}
                </div>

                {canSpeak && (
                  <button
                    type="button"
                    disabled={disableReplay}
                    onClick={() => onReplayFeedback(turn.correction_es, turn.pronunciation_tip)}
                    aria-label="Escuchar corrección en español"
                    title="Escuchar corrección"
                    className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-amber-400/25 bg-amber-500/10 text-amber-300 transition hover:bg-amber-500/20 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <SpeakerIcon className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}
          </article>
        );
      })}
      <div ref={endRef} />
    </div>
  );
}
