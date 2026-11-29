import { SCENARIOS, type Scenario } from '../types/chat';

interface ScenarioSelectorProps {
  value: Scenario;
  onChange: (scenario: Scenario) => void;
  disabled?: boolean;
}

export function ScenarioSelector({ value, onChange, disabled = false }: ScenarioSelectorProps) {
  return (
    <nav
      role="tablist"
      aria-label="Escenario de práctica"
      className="flex items-center gap-6 border-b border-white/[0.08]"
    >
      {SCENARIOS.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            disabled={disabled}
            onClick={() => onChange(item.id)}
            className={`relative -mb-px whitespace-nowrap pb-2.5 pt-1 text-[13px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
              active
                ? 'text-[#FAFAFA] after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:bg-[#15803D]'
                : 'text-[#71717A] hover:text-[#A1A1AA]'
            }`}
          >
            {item.label}
          </button>
        );
      })}
    </nav>
  );
}
