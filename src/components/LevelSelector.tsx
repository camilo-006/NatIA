import { LEVELS, type Level } from '../types/chat';

interface LevelSelectorProps {
  value: Level;
  onChange: (level: Level) => void;
  disabled?: boolean;
}

export function LevelSelector({ value, onChange, disabled = false }: LevelSelectorProps) {
  return (
    <div
      role="radiogroup"
      aria-label="Nivel de inglés"
      className="inline-flex items-center gap-0.5 rounded-lg border border-white/[0.08] bg-[#0D1320] p-0.5"
    >
      {LEVELS.map((level) => {
        const active = level === value;
        return (
          <button
            key={level}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={disabled}
            onClick={() => onChange(level)}
            className={`rounded-md px-2 py-1 font-mono text-[11px] font-semibold tracking-tight transition-all disabled:cursor-not-allowed disabled:opacity-50 ${
              active
                ? 'bg-indigo-500/25 text-indigo-100 ring-1 ring-inset ring-indigo-400/40'
                : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'
            }`}
          >
            {level}
          </button>
        );
      })}
    </div>
  );
}
