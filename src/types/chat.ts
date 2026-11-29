export type Level = 'A1' | 'A2' | 'B1' | 'B2' | 'C1';

export const LEVELS: readonly Level[] = ['A1', 'A2', 'B1', 'B2', 'C1'];

export type Scenario = 'free' | 'tech_interview' | 'travel';

export interface ScenarioMeta {
  id: Scenario;
  label: string;
  shortLabel: string;
  subtitle: string;
  promptHint: string;
}

export const SCENARIOS: readonly ScenarioMeta[] = [
  {
    id: 'free',
    label: 'Charla libre',
    shortLabel: 'Libre',
    subtitle: 'Conversación cotidiana y fluida sobre intereses diarios.',
    promptHint: 'Di "Hi NatIA" o cuéntame cómo va tu día para empezar.',
  },
  {
    id: 'tech_interview',
    label: 'Entrevista tech',
    shortLabel: 'Entrevista',
    subtitle: 'Simulación con reclutador técnico para roles de desarrollo.',
    promptHint: 'Preséntate en inglés o pide tu primera pregunta técnica.',
  },
  {
    id: 'travel',
    label: 'Viajes',
    shortLabel: 'Viajes',
    subtitle: 'Aeropuerto, hotel, restaurantes y direcciones en situaciones reales.',
    promptHint: 'Inicia una situación de viaje o di "Let’s practice at the airport".',
  },
];

export const SCENARIO_LABEL: Record<Scenario, string> = {
  free: 'Charla libre',
  tech_interview: 'Entrevista tech',
  travel: 'Viajes',
};

export type OrbState = 'idle' | 'listening' | 'thinking' | 'speaking';

/** Mirrors the `TutorResponse` Pydantic model in api/index.py. */
export interface TutorResponse {
  user_transcript: string;
  reply_en: string;
  reply_es: string | null;
  key_vocabulary: string[];
  has_error: boolean;
  correction_es: string | null;
  pronunciation_tip: string | null;
}

/** Mirrors the `HistoryTurn` Pydantic model in api/index.py. */
export interface HistoryTurn {
  role: 'user' | 'model';
  text: string;
}

/** One full exchange rendered in the conversation panel. */
export interface ChatTurn extends TutorResponse {
  id: string;
  scenario: Scenario;
  level: Level;
}

/** Persistent correction item stored in localStorage for later review. */
export interface ReviewNote {
  id: string;
  correction_es: string;
  pronunciation_tip: string | null;
  user_transcript: string;
  scenario: Scenario;
  level: Level;
  createdAt: number;
}
