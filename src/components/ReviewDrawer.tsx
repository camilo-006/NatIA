import { useEffect } from 'react';
import { SCENARIO_LABEL, type ReviewNote } from '../types/chat';
import { BookmarkIcon, CloseIcon, SpeakerIcon, TrashIcon, WaveformIcon } from './Icons';

interface ReviewDrawerProps {
  open: boolean;
  notes: ReviewNote[];
  onClose: () => void;
  onRemove: (id: string) => void;
  onClearAll: () => void;
  onReplayFeedback: (correctionEs?: string | null, pronunciationTip?: string | null) => void;
  canSpeak: boolean;
  disableReplay?: boolean;
}

function formatDate(timestamp: number): string {
  try {
    return new Intl.DateTimeFormat('es', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(timestamp));
  } catch {
    return '';
  }
}

export function ReviewDrawer({
  open,
  notes,
  onClose,
  onRemove,
  onClearAll,
  onReplayFeedback,
  canSpeak,
  disableReplay = false,
}: ReviewDrawerProps) {
  useEffect(() => {
    if (!open) return undefined;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="review-drawer-title"
    >
      {/* Backdrop */}
      <button
        type="button"
        aria-label="Cerrar cajón de repaso"
        onClick={onClose}
        className="fixed inset-0 bg-black/70 backdrop-blur-sm transition-opacity"
      />

      {/* Sheet / Modal Panel */}
      <div className="natia-sheet-in relative z-10 flex max-h-[84dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-white/[0.09] bg-[#0D1320] shadow-2xl shadow-black/70 sm:rounded-2xl">
        {/* Grab handle (mobile) */}
        <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
          <div className="h-1 w-10 rounded-full bg-slate-700" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.07] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-amber-400/25 bg-amber-500/10 text-amber-300">
              <BookmarkIcon className="h-3.5 w-3.5" />
            </span>
            <div>
              <h2 id="review-drawer-title" className="text-sm font-semibold text-slate-100">
                Notas de repaso
              </h2>
              <p className="text-[11px] text-slate-400">
                {notes.length === 0
                  ? 'Sin correcciones guardadas'
                  : `${notes.length} ${notes.length === 1 ? 'corrección guardada' : 'correcciones guardadas'}`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {notes.length > 0 && (
              <button
                type="button"
                onClick={onClearAll}
                className="rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1.5 text-[11px] font-medium text-slate-300 transition hover:border-rose-400/30 hover:bg-rose-500/10 hover:text-rose-200"
              >
                Borrar todo
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.03] text-slate-400 transition hover:bg-white/[0.07] hover:text-slate-100"
            >
              <CloseIcon className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Notes list */}
        <div className="flex-1 overflow-y-auto px-4 py-4 pb-[max(env(safe-area-inset-bottom),1.25rem)]">
          {notes.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-white/[0.09] bg-white/[0.015] px-6 py-10 text-center">
              <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-white/[0.08] bg-[#131B2E] text-slate-400">
                <BookmarkIcon className="h-4 w-4" />
              </span>
              <p className="text-sm font-medium text-slate-200">Tu libreta está limpia</p>
              <p className="mt-1 max-w-xs text-xs leading-relaxed text-slate-400">
                Cada vez que NatIA corrija una frase en español, la guardaremos automáticamente aquí para que puedas repasarla.
              </p>
            </div>
          ) : (
            <ul className="flex flex-col gap-3">
              {notes.map((note) => (
                <li
                  key={note.id}
                  className="rounded-xl border border-white/[0.07] border-l-2 border-l-amber-400/75 bg-[#12192B]/90 p-3.5"
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md border border-indigo-400/20 bg-indigo-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-indigo-300">
                        {note.level}
                      </span>
                      <span className="rounded-md border border-white/[0.07] bg-white/[0.03] px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
                        {SCENARIO_LABEL[note.scenario]}
                      </span>
                      <span className="text-[10px] text-slate-500">{formatDate(note.createdAt)}</span>
                    </div>

                    <div className="flex items-center gap-1">
                      {canSpeak && (
                        <button
                          type="button"
                          disabled={disableReplay}
                          onClick={() => onReplayFeedback(note.correction_es, note.pronunciation_tip)}
                          aria-label="Escuchar corrección"
                          title="Escuchar corrección"
                          className="flex h-7 w-7 items-center justify-center rounded-lg border border-amber-400/20 bg-amber-500/10 text-amber-300 transition hover:bg-amber-500/20 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <SpeakerIcon className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onRemove(note.id)}
                        aria-label="Eliminar nota"
                        title="Eliminar nota"
                        className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/[0.07] bg-white/[0.02] text-slate-400 transition hover:border-rose-400/30 hover:bg-rose-500/10 hover:text-rose-300"
                      >
                        <TrashIcon className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {note.user_transcript && (
                    <p
                      lang="en"
                      className="mb-2 rounded-lg border border-white/[0.05] bg-[#0B101C] px-2.5 py-1.5 text-xs italic text-slate-400"
                    >
                      “{note.user_transcript}”
                    </p>
                  )}

                  <p className="text-[13px] leading-relaxed text-amber-100/95">{note.correction_es}</p>

                  {note.pronunciation_tip && (
                    <p className="mt-2 flex items-start gap-1.5 border-t border-white/[0.06] pt-2 text-xs leading-relaxed text-slate-300">
                      <WaveformIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-400" />
                      <span>{note.pronunciation_tip}</span>
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
