import { LEVELS, type Level } from '../types/chat';

interface LevelSelectorProps {
  value: Level;
  onChange: (level: Level) => void;
  disabled?: boolean;
}

export function LevelSelector({ value, onChange, disabled = false }: LevelSelectorProps) {
  return (
    <div className="relative inline-flex items-center">
      <select
        aria-label="Nivel de inglés"
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value as Level)}
        className="h-7 cursor-pointer appearance-none rounded-md border border-white/[0.08] bg-[#121212] pl-2.5 pr-6 text-xs font-medium text-[#F5F5F4] outline-none transition hover:border-white/20 focus-visible:border-[#046A38] disabled:cursor-not-allowed disabled:opacity-45"
      >
        {LEVELS.map((level) => (
          <option key={level} value={level} className="bg-[#121212] text-[#FAFAFA]">
            {level}
          </option>
        ))}
      </select>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute right-2 text-[9px] text-[#71717A]"
      >
        ▾
      </span>
    </div>
  );
}
