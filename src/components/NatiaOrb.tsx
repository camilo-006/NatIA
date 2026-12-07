import { useEffect, useRef, useState, type RefObject } from 'react';
import type { OrbState } from '../types/chat';

interface NatiaOrbProps {
  state: OrbState;
  /** Optional direct audio level prop (0..1) if not driving via audioLevelRef. */
  audioLevel?: number;
  /** Live microphone level, 0..1 (read every frame to avoid 60fps React re-renders). */
  audioLevelRef?: RefObject<number>;
  /** Word-boundary pulse while speaking, 0..1 (read every frame). */
  speechPulseRef?: RefObject<number>;
  onClick: () => void;
  disabled?: boolean;
  compact?: boolean;
  ariaLabel: string;
}

const WAVE_LEFT = 18;
const WAVE_RIGHT = 46;
const WAVE_BASE_Y = 39;
const WAVE_SAMPLES = 20;

/**
 * Generates a smooth geometric wave SVG path tapered to 0 at both endpoints
 * so the vocal line always rests cleanly inside the architectural circle.
 */
function buildWavePath(amplitude: number, phase: number, frequency: number): string {
  const span = WAVE_RIGHT - WAVE_LEFT;
  let path = '';

  for (let i = 0; i <= WAVE_SAMPLES; i += 1) {
    const u = i / WAVE_SAMPLES;
    const x = WAVE_LEFT + u * span;
    const envelope = Math.sin(Math.PI * u);
    const shaped = envelope * envelope;
    const y =
      WAVE_BASE_Y +
      Math.sin(u * Math.PI * frequency + phase) * amplitude * shaped;
    path += i === 0 ? `M ${x.toFixed(2)} ${y.toFixed(2)}` : ` L ${x.toFixed(2)} ${y.toFixed(2)}`;
  }

  return path;
}

const FLAT_WAVE_PATH = `M ${WAVE_LEFT} ${WAVE_BASE_Y} L ${WAVE_RIGHT} ${WAVE_BASE_Y}`;

export function NatiaOrb({
  state,
  audioLevel,
  audioLevelRef,
  speechPulseRef,
  onClick,
  disabled = false,
  compact = false,
  ariaLabel,
}: NatiaOrbProps) {
  const [isBlinking, setIsBlinking] = useState(false);

  const primaryWaveRef = useRef<SVGPathElement | null>(null);
  const accentWaveRef = useRef<SVGPathElement | null>(null);
  const stateRef = useRef<OrbState>(state);
  const audioLevelPropRef = useRef(audioLevel ?? 0);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    audioLevelPropRef.current = audioLevel ?? 0;
  }, [audioLevel]);

  // Natural random blink every 4-6 seconds while idle.
  useEffect(() => {
    if (state !== 'idle') {
      setIsBlinking(false);
      return undefined;
    }

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) return undefined;

    let cancelled = false;
    let blinkTimeout: number | null = null;
    let restoreTimeout: number | null = null;

    const scheduleNextBlink = () => {
      const delay = 4000 + Math.random() * 2000;
      blinkTimeout = window.setTimeout(() => {
        if (cancelled) return;
        setIsBlinking(true);
        restoreTimeout = window.setTimeout(() => {
          if (cancelled) return;
          setIsBlinking(false);
          scheduleNextBlink();
        }, 145);
      }, delay);
    };

    scheduleNextBlink();

    return () => {
      cancelled = true;
      if (blinkTimeout !== null) window.clearTimeout(blinkTimeout);
      if (restoreTimeout !== null) window.clearTimeout(restoreTimeout);
    };
  }, [state]);

  // Animate the central vocal wave at 60fps directly on SVG path elements.
  useEffect(() => {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let currentAmp = 0.6;
    let phase = 0;
    let lastTime = performance.now();
    let raf = 0;

    const tick = (now: number) => {
      if (document.hidden) {
        raf = 0;
        return;
      }

      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const currentState = stateRef.current;
      let targetAmp = 0.55;
      let speed = 1.6;
      let frequency = 2.0;

      if (currentState === 'listening') {
        const liveLevel = Math.max(
          0,
          Math.min(1, audioLevelRef?.current ?? audioLevelPropRef.current),
        );
        targetAmp = reduceMotion ? 1.8 : 1.6 + liveLevel * 7.8;
        speed = 5.4 + liveLevel * 4.2;
        frequency = 2.4;
      } else if (currentState === 'speaking') {
        const pulse = speechPulseRef ? speechPulseRef.current : 0;
        if (speechPulseRef) {
          speechPulseRef.current *= 0.91;
        }
        const organicCadence = 0.5 + 0.5 * Math.sin(now * 0.0055);
        targetAmp = reduceMotion ? 2.2 : 1.9 + organicCadence * 2.4 + pulse * 4.4;
        speed = 6.2;
        frequency = 2.8;
      } else if (currentState === 'thinking') {
        targetAmp = 0.35;
        speed = 2.0;
        frequency = 1.5;
      } else {
        targetAmp = reduceMotion ? 0 : 0.55;
        speed = 1.4;
        frequency = 1.8;
      }

      currentAmp += (targetAmp - currentAmp) * 0.2;
      phase += dt * speed;

      const primary = primaryWaveRef.current;
      const accent = accentWaveRef.current;

      if (reduceMotion && currentState === 'idle') {
        if (primary) primary.setAttribute('d', FLAT_WAVE_PATH);
        if (accent) accent.setAttribute('d', FLAT_WAVE_PATH);
      } else {
        if (primary) {
          primary.setAttribute('d', buildWavePath(currentAmp, phase, frequency));
        }
        if (accent) {
          accent.setAttribute(
            'd',
            buildWavePath(currentAmp * 0.72, phase - 1.05, frequency * 0.9),
          );
        }
      }

      raf = requestAnimationFrame(tick);
    };

    const handleVisibilityChange = () => {
      if (!document.hidden && raf === 0) {
        lastTime = performance.now();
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
  const isActive = state === 'listening' || state === 'speaking';

  const buttonSurface =
    state === 'listening'
      ? 'border-[#046A38] bg-[#141414]'
      : state === 'speaking'
        ? 'border-[#046A38]/80 bg-[#141414]'
        : 'border-white/[0.14] bg-[#141414] hover:border-white/[0.24]';

  const gazeOpacity = state === 'thinking' ? 'opacity-30' : 'opacity-100';
  const gazeScaleY = isBlinking ? 0.14 : 1;

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      className={`relative flex ${sizeClass} items-center justify-center rounded-full border transition-colors duration-200 outline-none focus-visible:ring-1 focus-visible:ring-[#046A38] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0A0A0A] active:scale-[0.97] disabled:cursor-wait ${buttonSurface}`}
      style={{ touchAction: 'manipulation' }}
    >
      <svg
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        className="h-full w-full overflow-visible"
      >
        {/* Subtle breathing architectural ring in idle / active forest accent ring */}
        <circle
          cx="32"
          cy="32"
          r="26.5"
          stroke={isActive ? '#046A38' : 'rgba(255,255,255,0.08)'}
          strokeWidth="1.5"
          className={state === 'idle' ? 'natia-breathe' : 'transition-colors duration-200'}
        />

        {/* Constant-speed orbital arc while thinking */}
        {state === 'thinking' && (
          <circle
            cx="32"
            cy="32"
            r="30.5"
            stroke="#FAFAFA"
            strokeOpacity="0.82"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeDasharray="36 156"
            className="natia-orbit"
          />
        )}

        {/* Upper abstract gaze strokes (blink naturally every 4-6s when idle) */}
        <g
          className={`transition-opacity duration-300 ${gazeOpacity}`}
          stroke="#FAFAFA"
          strokeWidth="1.5"
          strokeLinecap="round"
        >
          <line
            x1="24"
            y1="22.25"
            x2="24"
            y2="25.75"
            style={{
              transformBox: 'fill-box',
              transformOrigin: 'center',
              transform: `scaleY(${gazeScaleY})`,
              transition: 'transform 110ms ease-in-out',
            }}
          />
          <line
            x1="40"
            y1="22.25"
            x2="40"
            y2="25.75"
            style={{
              transformBox: 'fill-box',
              transformOrigin: 'center',
              transform: `scaleY(${gazeScaleY})`,
              transition: 'transform 110ms ease-in-out',
            }}
          />
        </g>

        {/* Secondary forest-green acoustic echo trace when active */}
        <path
          ref={accentWaveRef}
          d={FLAT_WAVE_PATH}
          stroke="#046A38"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={`transition-opacity duration-200 ${isActive ? 'opacity-90' : 'opacity-0'}`}
        />

        {/* Primary central vocal line */}
        <path
          ref={primaryWaveRef}
          d={FLAT_WAVE_PATH}
          stroke={state === 'thinking' ? '#A1A1AA' : '#FAFAFA'}
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
}
