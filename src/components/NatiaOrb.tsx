import { useEffect, useRef, type RefObject } from 'react';
import type { OrbState } from '../types/chat';

interface NatiaOrbProps {
  state: OrbState;
  /** Live microphone level, 0..1 (read every frame). */
  audioLevelRef: RefObject<number>;
  /** Word-boundary pulse while speaking, 0..1 (read every frame). */
  speechPulseRef: RefObject<number>;
  onClick: () => void;
  disabled?: boolean;
  compact?: boolean;
  ariaLabel: string;
}

const BAR_COUNT = 5;
const BAR_WEIGHTS = [0.58, 0.86, 1.0, 0.84, 0.56] as const;
const IDLE_LEVELS = [0.22, 0.36, 0.5, 0.36, 0.22] as const;
const BAR_PHASES = [0.0, 0.9, 1.8, 2.7, 3.6] as const;

export function NatiaOrb({
  state,
  audioLevelRef,
  speechPulseRef,
  onClick,
  disabled = false,
  compact = false,
  ariaLabel,
}: NatiaOrbProps) {
  const barRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const stateRef = useRef<OrbState>(state);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const heights: number[] = [...IDLE_LEVELS];
    const start = performance.now();
    let raf = 0;

    const tick = (now: number) => {
      if (document.hidden) {
        raf = 0;
        return;
      }

      const t = (now - start) / 1000;
      const current = stateRef.current;

      if (current === 'speaking') {
        speechPulseRef.current *= 0.92;
      }

      for (let i = 0; i < BAR_COUNT; i += 1) {
        let target: number = IDLE_LEVELS[i];

        if (current === 'listening') {
          const level = audioLevelRef.current;
          const shimmer = reduceMotion ? 0 : Math.sin(t * 9 + BAR_PHASES[i]) * 0.08;
          target = Math.min(1, Math.max(0.18, (0.22 + level * 0.85) * BAR_WEIGHTS[i] + shimmer));
        } else if (current === 'thinking') {
          const wave = reduceMotion ? 0.38 : 0.34 + 0.24 * Math.sin(t * 4.2 - i * 0.72);
          target = Math.min(0.82, Math.max(0.16, wave));
        } else if (current === 'speaking') {
          const pulse = speechPulseRef.current;
          const cadence = reduceMotion
            ? 0.42
            : 0.32 + 0.2 * Math.sin(t * 6.4 + BAR_PHASES[i]) + pulse * 0.42;
          target = Math.min(1, Math.max(0.18, cadence * BAR_WEIGHTS[i]));
        } else if (!reduceMotion) {
          target = IDLE_LEVELS[i] + Math.sin(t * 1.4 + i * 0.5) * 0.03;
        }

        heights[i] += (target - heights[i]) * 0.22;
        const el = barRefs.current[i];
        if (el) {
          el.style.transform = `scaleY(${heights[i].toFixed(3)})`;
        }
      }

      raf = requestAnimationFrame(tick);
    };

    const handleVisibilityChange = () => {
      if (!document.hidden && raf === 0) {
        raf = requestAnimationFrame(tick);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    raf = requestAnimationFrame(tick);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (raf !== 0) cancelAnimationFrame(raf);
    };
  }, [audioLevelRef, speechPulseRef]);

  const sizeClass = compact ? 'h-14 w-14' : 'h-16 w-16';
  const barTrackHeight = compact ? 'h-6' : 'h-7';

  const buttonSurface =
    state === 'listening'
      ? 'border-[#15803D] bg-[#046A38]'
      : state === 'speaking'
        ? 'border-[#15803D]/70 bg-[#141414]'
        : 'border-white/15 bg-[#141414] hover:border-white/25 hover:bg-[#191919]';

  const barColor =
    state === 'listening'
      ? 'bg-[#F5F5F4]'
      : state === 'speaking'
        ? 'bg-[#15803D]'
        : state === 'thinking'
          ? 'bg-[#A1A1AA]'
          : 'bg-[#F5F5F4]/90';

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      className={`relative flex ${sizeClass} items-center justify-center rounded-full border transition-all duration-200 outline-none focus-visible:ring-2 focus-visible:ring-[#15803D] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0A0A0A] active:scale-[0.96] disabled:cursor-wait disabled:opacity-70 ${buttonSurface}`}
      style={{ touchAction: 'manipulation' }}
    >
      <span className={`flex ${barTrackHeight} items-center gap-[3.5px]`} aria-hidden="true">
        {Array.from({ length: BAR_COUNT }, (_, i) => (
          <span
            key={i}
            ref={(node) => {
              barRefs.current[i] = node;
            }}
            className={`h-full w-[2.5px] origin-center rounded-full transition-colors duration-200 will-change-transform ${barColor}`}
            style={{ transform: `scaleY(${IDLE_LEVELS[i]})` }}
          />
        ))}
      </span>
    </button>
  );
}
