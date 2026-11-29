import { Fragment, useEffect, useRef, useState } from 'react';
import type { ChatTurn } from '../types/chat';
import { SpeakerIcon } from './Icons';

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
    <div className="flex flex-col divide-y divide-white/[0.06]">
      {turns.map((turn, index) => {
        const showFeedback = Boolean(turn.correction_es) || Boolean(turn.pronunciation_tip);
        const showTranslation = Boolean(expandedTranslations[turn.id]);
        const hasVocabulary = turn.key_vocabulary.length > 0;

        return (
          <article
            key={turn.id}
            className={`natia-fade-in flex flex-col gap-5 ${index === 0 ? 'pb-7' : 'py-7'}`}
          >
            {/* User utterance — clean right-aligned text, no bubble */}
            {turn.user_transcript && (
              <div className="flex justify-end">
                <p
                  lang="en"
                  className="max-w-[82%] text-right text-[14px] leading-relaxed text-[#A1A1AA]"
                >
                  {turn.user_transcript}
                </p>
              </div>
            )}

            {/* NatIA editorial response */}
            <div className="flex flex-col gap-3">
              <p
                lang="en"
                className="font-editorial text-[25px] leading-[1.35] tracking-[-0.01em] text-[#FAFAFA] sm:text-[27px]"
              >
                {turn.reply_en}
              </p>

              {/* Minimal text action bar */}
              {(turn.reply_es || canSpeak) && (
                <div className="flex items-center gap-2.5 text-xs text-[#71717A]">
                  {turn.reply_es && (
                    <button
                      type="button"
                      onClick={() => toggleTranslation(turn.id)}
                      aria-expanded={showTranslation}
                      className={`transition-colors ${
                        showTranslation ? 'text-[#F5F5F4]' : 'hover:text-[#A1A1AA]'
                      }`}
                    >
                      {showTranslation ? 'Ocultar' : 'Traducir'}
                    </button>
                  )}

                  {turn.reply_es && canSpeak && <span aria-hidden="true">·</span>}

                  {canSpeak && (
                    <button
                      type="button"
                      disabled={disableReplay}
                      onClick={() => onReplay(turn.reply_en)}
                      aria-label="Escuchar respuesta"
                      className="inline-flex items-center gap-1.5 transition-colors hover:text-[#FAFAFA] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <SpeakerIcon className="h-3.5 w-3.5" />
                      <span>Escuchar</span>
                    </button>
                  )}
                </div>
              )}

              {/* On-demand Spanish translation */}
              {turn.reply_es && showTranslation && (
                <p className="natia-fade-in max-w-[92%] text-[13.5px] leading-relaxed text-[#A1A1AA]">
                  {turn.reply_es}
                </p>
              )}

              {/* Inline vocabulary separated by middle dots */}
              {hasVocabulary && (
                <p className="text-[12.5px] leading-relaxed text-[#71717A]">
                  {turn.key_vocabulary.map((item, vocabIdx) => {
                    const { term, meaning } = parseVocabItem(item);
                    return (
                      <Fragment key={`${turn.id}-vocab-${vocabIdx}`}>
                        {vocabIdx > 0 && (
                          <span className="mx-2 text-[#52525B]" aria-hidden="true">
                            ·
                          </span>
                        )}
                        <span lang="en" className="font-medium text-[#D4D4D8]">
                          {term}
                        </span>
                        {meaning && <span>: {meaning}</span>}
                      </Fragment>
                    );
                  })}
                </p>
              )}
            </div>

            {/* Spanish correction & pronunciation — subtle 2px left border, no heading or icon */}
            {showFeedback && (
              <div className="flex items-start justify-between gap-3 border-l-2 border-[#D97706] bg-[#121212] px-4 py-3">
                <div className="flex flex-1 flex-col gap-2 text-[13.5px] leading-relaxed">
                  {turn.correction_es && <p className="text-[#E5E5E5]">{turn.correction_es}</p>}
                  {turn.pronunciation_tip && (
                    <p className="text-[#A1A1AA]">{turn.pronunciation_tip}</p>
                  )}
                </div>

                {canSpeak && (
                  <button
                    type="button"
                    disabled={disableReplay}
                    onClick={() => onReplayFeedback(turn.correction_es, turn.pronunciation_tip)}
                    aria-label="Escuchar corrección"
                    title="Escuchar corrección"
                    className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#A1A1AA] transition-colors hover:bg-white/[0.05] hover:text-[#FAFAFA] disabled:cursor-not-allowed disabled:opacity-35"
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
