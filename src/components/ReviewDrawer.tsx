import { useEffect } from 'react';
import { SCENARIO_LABEL, type ReviewNote } from '../types/chat';
import { CloseIcon, SpeakerIcon, TrashIcon } from './Icons';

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
        aria-label="Cerrar notas"
        onClick={onClose}
        className="fixed inset-0 bg-black/75 backdrop-blur-[2px]"
      />

      {/* Minimalist Graphite Sheet / Modal */}
      <div className="natia-sheet-in relative z-10 flex max-h-[82dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-xl border border-white/[0.08] bg-[#0E0E0E] sm:rounded-xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-4">
          <div className="flex items-baseline gap-2">
            <h2 id="review-drawer-title" className="text-sm font-medium text-[#FAFAFA]">
              Notas
            </h2>
            <span className="text-xs text-[#71717A]">{notes.length}</span>
          </div>

          <div className="flex items-center gap-3">
            {notes.length > 0 && (
              <button
                type="button"
                onClick={onClearAll}
                className="text-xs text-[#71717A] transition-colors hover:text-[#FAFAFA]"
              >
                Borrar todo
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar"
              className="flex h-7 w-7 items-center justify-center rounded-md text-[#A1A1AA] transition-colors hover:bg-white/[0.05] hover:text-[#FAFAFA]"
            >
              <CloseIcon className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Notes list */}
        <div className="natia-scroll flex-1 overflow-y-auto px-5 py-4 pb-[max(env(safe-area-inset-bottom),1.25rem)]">
          {notes.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-sm text-[#A1A1AA]">Sin correcciones guardadas</p>
              <p className="mx-auto mt-1.5 max-w-xs text-xs leading-relaxed text-[#71717A]">
                Las correcciones en español aparecerán aquí automáticamente para repasarlas cuando quieras.
              </p>
            </div>
          ) : (
            <ul className="flex flex-col gap-3">
              {notes.map((note) => (
                <li
                  key={note.id}
                  className="border-l-2 border-[#D97706] bg-[#121212] px-4 py-3"
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-[#71717A]">
                      {note.level} · {SCENARIO_LABEL[note.scenario]} · {formatDate(note.createdAt)}
                    </span>

                    <div className="flex items-center gap-1">
                      {canSpeak && (
                        <button
                          type="button"
                          disabled={disableReplay}
                          onClick={() => onReplayFeedback(note.correction_es, note.pronunciation_tip)}
                          aria-label="Escuchar corrección"
                          title="Escuchar corrección"
                          className="flex h-7 w-7 items-center justify-center rounded-md text-[#A1A1AA] transition-colors hover:bg-white/[0.05] hover:text-[#FAFAFA] disabled:cursor-not-allowed disabled:opacity-35"
                        >
                          <SpeakerIcon className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onRemove(note.id)}
                        aria-label="Eliminar nota"
                        title="Eliminar nota"
                        className="flex h-7 w-7 items-center justify-center rounded-md text-[#71717A] transition-colors hover:bg-white/[0.05] hover:text-[#FAFAFA]"
                      >
                        <TrashIcon className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {note.user_transcript && (
                    <p lang="en" className="mb-1.5 text-xs italic leading-relaxed text-[#71717A]">
                      “{note.user_transcript}”
                    </p>
                  )}

                  <p className="text-[13.5px] leading-relaxed text-[#E5E5E5]">{note.correction_es}</p>

                  {note.pronunciation_tip && (
                    <p className="mt-1.5 text-xs leading-relaxed text-[#A1A1AA]">
                      {note.pronunciation_tip}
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
