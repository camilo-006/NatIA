import { SCENARIOS, type Scenario } from '../types/chat';
import { ChatBubbleIcon, CompassIcon, TerminalIcon } from './Icons';

interface ScenarioSelectorProps {
  value: Scenario;
  onChange: (scenario: Scenario) => void;
  disabled?: boolean;
}

function ScenarioIcon({ scenario }: { scenario: Scenario }) {
  if (scenario === 'tech_interview') return <TerminalIcon className="h-3.5 w-3.5 shrink-0" />;
  if (scenario === 'travel') return <CompassIcon className="h-3.5 w-3.5 shrink-0" />;
  return <ChatBubbleIcon className="h-3.5 w-3.5 shrink-0" />;
}

export function ScenarioSelector({ value, onChange, disabled = false }: ScenarioSelectorProps) {
  return (
    <div
      role="tablist"
      aria-label="Escenario de práctica"
      className="grid grid-cols-3 gap-1 rounded-xl border border-white/[0.07] bg-[#0D1320]/90 p-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]"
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
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-all disabled:cursor-not-allowed disabled:opacity-50 ${
              active
                ? 'border border-indigo-400/30 bg-[#172138] text-slate-50 shadow-[inset_0_1px_0_rgba(255,255,255,0.07)]'
                : 'border border-transparent text-slate-400 hover:bg-white/[0.03] hover:text-slate-200'
            }`}
          >
            <span className={active ? 'text-cyan-300' : 'text-slate-500'}>
              <ScenarioIcon scenario={item.id} />
            </span>
            <span className="truncate">{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}
