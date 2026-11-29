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

const SIZE = 300;
const RING_COUNT = 5;
const POINTS = 120;

type Rgb = readonly [number, number, number];

const PALETTE: Record<OrbState, readonly [Rgb, Rgb]> = {
  idle: [
    [99, 102, 241], // #6366F1
    [59, 130, 246], // #3B82F6
  ],
  listening: [
    [6, 182, 212], // #06B6D4
    [20, 184, 166], // #14B8A6
  ],
  thinking: [
    [99, 102, 241], // #6366F1
    [59, 130, 246], // #3B82F6
  ],
  speaking: [
    [99, 102, 241], // #6366F1
    [6, 182, 212], // #06B6D4
  ],
};

function rgbCss(c: readonly [number, number, number], alpha = 1): string {
  const r = Math.round(c[0]);
  const g = Math.round(c[1]);
  const b = Math.round(c[2]);
  return alpha >= 1 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function NatiaOrb({
  state,
  audioLevelRef,
  speechPulseRef,
  onClick,
  disabled = false,
  compact = false,
  ariaLabel,
}: NatiaOrbProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<OrbState>(state);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = SIZE * dpr;
    canvas.height = SIZE * dpr;
    ctx.scale(dpr, dpr);

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const center = SIZE / 2;
    let raf = 0;
    let smoothedEnergy = 0;
    const cur1: [number, number, number] = [...PALETTE[stateRef.current][0]];
    const cur2: [number, number, number] = [...PALETTE[stateRef.current][1]];
    const start = performance.now();

    const draw = (now: number) => {
      if (document.hidden) {
        raf = 0;
        return;
      }

      const t = ((now - start) / 1000) * (reduceMotion ? 0.3 : 1);
      const current = stateRef.current;

      // Target energy (0..1) per state.
      let targetEnergy = 0;
      let breathe = 0;
      if (current === 'listening') {
        targetEnergy = 0.15 + audioLevelRef.current * 0.85;
      } else if (current === 'thinking') {
        targetEnergy = 0.35 + 0.25 * Math.sin(t * 9);
      } else if (current === 'speaking') {
        speechPulseRef.current *= 0.93;
        targetEnergy = 0.3 + 0.2 * Math.sin(t * 5) + speechPulseRef.current * 0.5;
      } else {
        breathe = Math.sin(t * 1.1);
        targetEnergy = 0.08;
      }
      smoothedEnergy += (targetEnergy - smoothedEnergy) * 0.12;

      const [target1, target2] = PALETTE[current];
      for (let k = 0; k < 3; k += 1) {
        cur1[k] += (target1[k] - cur1[k]) * 0.1;
        cur2[k] += (target2[k] - cur2[k]) * 0.1;
      }

      const c1 = rgbCss(cur1);
      const c2 = rgbCss(cur2);

      ctx.clearRect(0, 0, SIZE, SIZE);

      const baseRadius = 62 + breathe * (reduceMotion ? 1 : 3) + smoothedEnergy * 10;

      // Ambient glow (replaces costly per-frame shadowBlur on mobile GPUs).
      const glow = ctx.createRadialGradient(center, center, baseRadius * 0.5, center, center, SIZE / 2);
      glow.addColorStop(0, rgbCss(cur1, 0.38 + smoothedEnergy * 0.18));
      glow.addColorStop(0.55, rgbCss(cur1, 0.14 + smoothedEnergy * 0.1));
      glow.addColorStop(1, rgbCss(cur1, 0));
      ctx.globalAlpha = 0.6 + smoothedEnergy * 0.4;
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, SIZE, SIZE);

      // Concentric wave rings.
      const stroke = ctx.createLinearGradient(0, 0, SIZE, SIZE);
      stroke.addColorStop(0, c1);
      stroke.addColorStop(1, c2);

      for (let i = RING_COUNT - 1; i >= 0; i -= 1) {
        const ring = i + 1;
        const spread = current === 'thinking' ? 14 + 6 * Math.sin(t * 9 - i) : 17;
        const radius = baseRadius + ring * spread * (0.6 + smoothedEnergy * 0.6);
        const lobes = current === 'speaking' ? 3 + (i % 3) : 4 + (i % 2);
        const amp = reduceMotion
          ? current === 'idle'
            ? 0.25
            : (1 + ring * 0.5) * (0.2 + smoothedEnergy * 0.8)
          : current === 'idle'
            ? 0.6 + breathe * 0.6
            : (2 + ring * 1.6) * (0.4 + smoothedEnergy * 2.2);
        const speed = current === 'speaking' ? 2.2 : current === 'thinking' ? 3.5 : 1.2;
        const direction = i % 2 === 0 ? 1 : -1;

        ctx.beginPath();
        for (let p = 0; p <= POINTS; p += 1) {
          const theta = (p / POINTS) * Math.PI * 2;
          const wobble =
            Math.sin(theta * lobes + t * speed * direction + i) * amp +
            Math.sin(theta * (lobes + 2) - t * speed * 0.7 + i * 2) * amp * 0.5;
          const r = radius + wobble;
          const x = center + Math.cos(theta) * r;
          const y = center + Math.sin(theta) * r;
          if (p === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.globalAlpha = Math.max(0.08, (0.55 - ring * 0.085) * (0.7 + smoothedEnergy * 0.6));
        ctx.lineWidth = 2.2 - ring * 0.2;
        ctx.strokeStyle = stroke;
        ctx.stroke();
      }

      // Soft outer halo around core sphere.
      const haloRadius = baseRadius + 16 + smoothedEnergy * 18;
      const halo = ctx.createRadialGradient(center, center, baseRadius * 0.85, center, center, haloRadius);
      halo.addColorStop(0, rgbCss(cur1, 0.45));
      halo.addColorStop(1, rgbCss(cur1, 0));
      ctx.globalAlpha = 1;
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(center, center, haloRadius, 0, Math.PI * 2);
      ctx.fill();

      // Core sphere.
      const core = ctx.createRadialGradient(
        center - baseRadius * 0.3,
        center - baseRadius * 0.35,
        baseRadius * 0.1,
        center,
        center,
        baseRadius,
      );
      core.addColorStop(0, 'rgba(255, 255, 255, 0.8)');
      core.addColorStop(0.25, c2);
      core.addColorStop(1, c1);
      ctx.beginPath();
      ctx.arc(center, center, baseRadius, 0, Math.PI * 2);
      ctx.fillStyle = core;
      ctx.fill();

      raf = requestAnimationFrame(draw);
    };

    const handleVisibilityChange = () => {
      if (!document.hidden && raf === 0) {
        raf = requestAnimationFrame(draw);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    raf = requestAnimationFrame(draw);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (raf !== 0) cancelAnimationFrame(raf);
    };
  }, [audioLevelRef, speechPulseRef]);

  const displaySize = compact ? 132 : 216;

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      className="relative flex items-center justify-center rounded-full outline-none transition-[width,height,transform] duration-300 ease-out focus-visible:ring-2 focus-visible:ring-indigo-400/60 active:scale-95 disabled:cursor-wait"
      style={{
        width: displaySize,
        height: displaySize,
        maxWidth: '64vw',
        maxHeight: '64vw',
        touchAction: 'manipulation',
      }}
    >
      <canvas ref={canvasRef} style={{ width: '100%', height: '100%' }} />
    </button>
  );
}
