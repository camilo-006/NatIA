import { useCallback, useEffect, useMemo, useState } from 'react';

const STORAGE_KEY = 'natia_progress_v1';
const MAX_VOCABULARY = 200;

export interface UserProgress {
  streak: number;
  lastPracticeDate: string | null;
  totalTurns: number;
  vocabulary: string[];
}

const DEFAULT_PROGRESS: UserProgress = {
  streak: 0,
  lastPracticeDate: null,
  totalTurns: 0,
  vocabulary: [],
};

function getLocalDateString(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getYesterdayLocalDateString(now: Date = new Date()): string {
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  return getLocalDateString(yesterday);
}

function deduplicateVocabulary(items: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const raw of items) {
    const cleaned = raw.trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(cleaned);
    }
    if (result.length >= MAX_VOCABULARY) break;
  }

  return result;
}

function loadStoredProgress(): UserProgress {
  if (typeof window === 'undefined') return DEFAULT_PROGRESS;

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PROGRESS;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return DEFAULT_PROGRESS;

    const p = parsed as Partial<UserProgress>;
    const lastPracticeDate =
      typeof p.lastPracticeDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.lastPracticeDate)
        ? p.lastPracticeDate
        : null;

    const storedStreak =
      typeof p.streak === 'number' && Number.isFinite(p.streak) && p.streak >= 0
        ? Math.floor(p.streak)
        : 0;

    const today = getLocalDateString();
    const yesterday = getYesterdayLocalDateString();
    const streak =
      lastPracticeDate === today || lastPracticeDate === yesterday ? storedStreak : 0;

    const totalTurns =
      typeof p.totalTurns === 'number' && Number.isFinite(p.totalTurns) && p.totalTurns >= 0
        ? Math.floor(p.totalTurns)
        : 0;

    const vocabulary = Array.isArray(p.vocabulary)
      ? deduplicateVocabulary(p.vocabulary.filter((item): item is string => typeof item === 'string'))
      : [];

    return {
      streak,
      lastPracticeDate,
      totalTurns,
      vocabulary,
    };
  } catch {
    return DEFAULT_PROGRESS;
  }
}

export function useProgress() {
  const [progress, setProgress] = useState<UserProgress>(() => loadStoredProgress());

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
    } catch {
      // Ignore storage quota or Safari Private Browsing write errors.
    }
  }, [progress]);

  const recordTurn = useCallback((newVocabulary: string[] = []) => {
    const now = new Date();
    const today = getLocalDateString(now);
    const yesterday = getYesterdayLocalDateString(now);

    setProgress((prev) => {
      let nextStreak: number;
      if (prev.lastPracticeDate === today) {
        nextStreak = Math.max(1, prev.streak);
      } else if (prev.lastPracticeDate === yesterday) {
        nextStreak = prev.streak + 1;
      } else {
        nextStreak = 1;
      }

      const incoming = newVocabulary
        .map((item) => item.trim())
        .filter((item) => item.length > 0);
      const mergedVocabulary =
        incoming.length > 0
          ? deduplicateVocabulary([...incoming, ...prev.vocabulary])
          : prev.vocabulary;

      return {
        streak: nextStreak,
        lastPracticeDate: today,
        totalTurns: prev.totalTurns + 1,
        vocabulary: mergedVocabulary,
      };
    });
  }, []);

  const removeVocabularyItem = useCallback((entry: string) => {
    const target = entry.trim().toLowerCase();
    setProgress((prev) => ({
      ...prev,
      vocabulary: prev.vocabulary.filter((item) => item.trim().toLowerCase() !== target),
    }));
  }, []);

  const clearVocabulary = useCallback(() => {
    setProgress((prev) => ({
      ...prev,
      vocabulary: [],
    }));
  }, []);

  return useMemo(
    () => ({
      progress,
      recordTurn,
      removeVocabularyItem,
      clearVocabulary,
    }),
    [progress, recordTurn, removeVocabularyItem, clearVocabulary],
  );
}
