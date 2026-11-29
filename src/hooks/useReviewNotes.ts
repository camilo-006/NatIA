import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Level, ReviewNote, Scenario } from '../types/chat';

const STORAGE_KEY = 'natia_review_notes_v1';
const MAX_NOTES = 100;

function createNoteId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function loadStoredNotes(): ReviewNote[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is ReviewNote => {
        if (!item || typeof item !== 'object') return false;
        const n = item as Partial<ReviewNote>;
        return (
          typeof n.id === 'string' &&
          typeof n.correction_es === 'string' &&
          n.correction_es.trim().length > 0 &&
          typeof n.createdAt === 'number'
        );
      })
      .slice(0, MAX_NOTES);
  } catch {
    return [];
  }
}

interface AddNoteInput {
  correction_es: string;
  pronunciation_tip?: string | null;
  user_transcript: string;
  scenario: Scenario;
  level: Level;
}

export function useReviewNotes() {
  const [notes, setNotes] = useState<ReviewNote[]>(() => loadStoredNotes());

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(notes));
    } catch {
      // Ignore storage quota or Safari Private Browsing write errors.
    }
  }, [notes]);

  const addNote = useCallback((input: AddNoteInput) => {
    const cleaned = input.correction_es.trim();
    if (!cleaned) return;

    setNotes((prev) => {
      // Avoid duplicate consecutive notes for identical corrections.
      if (prev[0]?.correction_es.trim().toLowerCase() === cleaned.toLowerCase()) {
        return prev;
      }
      const next: ReviewNote = {
        id: createNoteId(),
        correction_es: cleaned,
        pronunciation_tip: input.pronunciation_tip?.trim() || null,
        user_transcript: input.user_transcript.trim(),
        scenario: input.scenario,
        level: input.level,
        createdAt: Date.now(),
      };
      return [next, ...prev].slice(0, MAX_NOTES);
    });
  }, []);

  const removeNote = useCallback((id: string) => {
    setNotes((prev) => prev.filter((note) => note.id !== id));
  }, []);

  const clearNotes = useCallback(() => {
    setNotes([]);
  }, []);

  return useMemo(
    () => ({ notes, addNote, removeNote, clearNotes }),
    [notes, addNote, removeNote, clearNotes],
  );
}
