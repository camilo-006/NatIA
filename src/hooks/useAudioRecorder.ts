import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export const MAX_RECORDING_SECONDS = 60;

const MIME_CANDIDATES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'] as const;

export interface RecordingResult {
  blob: Blob;
  mimeType: string;
}

interface UseAudioRecorderOptions {
  /** Called when the 60s safety limit stops the recording automatically. */
  onAutoStop?: (result: RecordingResult) => void;
}

function pickMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  return MIME_CANDIDATES.find((type) => MediaRecorder.isTypeSupported(type));
}

function createMediaRecorder(stream: MediaStream, mimeType?: string): MediaRecorder {
  const preferred: MediaRecorderOptions = {
    ...(mimeType ? { mimeType } : {}),
    audioBitsPerSecond: 32000,
  };
  try {
    return new MediaRecorder(stream, preferred);
  } catch {
    // Some Safari iOS versions reject audioBitsPerSecond; fall back to browser defaults.
    return mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
  }
}

type AudioContextCtor = typeof AudioContext;

function getAudioContextCtor(): AudioContextCtor | undefined {
  const w = window as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return w.AudioContext ?? w.webkitAudioContext;
}

export function useAudioRecorder(options: UseAudioRecorderOptions = {}) {
  const [isRecording, setIsRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);

  /** Live microphone level (0..1). A ref avoids re-rendering at 60fps. */
  const audioLevelRef = useRef(0);

  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const tickRef = useRef<number | null>(null);
  const limitRef = useRef<number | null>(null);
  const startedAtRef = useRef(0);
  const startingRef = useRef(false);
  const sessionIdRef = useRef(0);
  const stopPromiseRef = useRef<Promise<RecordingResult | null> | null>(null);
  const onAutoStopRef = useRef(options.onAutoStop);

  useEffect(() => {
    onAutoStopRef.current = options.onAutoStop;
  }, [options.onAutoStop]);

  const releaseResources = useCallback(() => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    if (tickRef.current !== null) window.clearInterval(tickRef.current);
    if (limitRef.current !== null) window.clearTimeout(limitRef.current);
    rafRef.current = null;
    tickRef.current = null;
    limitRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    void audioCtxRef.current?.close().catch(() => undefined);
    audioCtxRef.current = null;
    audioLevelRef.current = 0;
  }, []);

  const stop = useCallback((): Promise<RecordingResult | null> => {
    if (stopPromiseRef.current) {
      return stopPromiseRef.current;
    }
    const recorder = recorderRef.current;
    if (!recorder || recorder.state === 'inactive') {
      return Promise.resolve(null);
    }

    const pending = new Promise<RecordingResult | null>((resolve) => {
      let settled = false;
      const finish = (result: RecordingResult | null) => {
        if (settled) return;
        settled = true;
        chunksRef.current = [];
        recorderRef.current = null;
        stopPromiseRef.current = null;
        releaseResources();
        setIsRecording(false);
        setElapsed(0);
        resolve(result);
      };

      recorder.onstop = () => {
        const mimeType = recorder.mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: mimeType });
        finish(blob.size > 0 ? { blob, mimeType } : null);
      };
      recorder.onerror = () => {
        setError('Ocurrió un error durante la grabación. Inténtalo de nuevo.');
        finish(null);
      };

      try {
        recorder.stop();
      } catch {
        finish(null);
      }
    });

    stopPromiseRef.current = pending;
    return pending;
  }, [releaseResources]);

  const start = useCallback(async (): Promise<boolean> => {
    if (recorderRef.current || startingRef.current) return false;
    setError(null);

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Tu navegador no permite grabar audio. Prueba con Chrome o Safari actualizados.');
      return false;
    }

    startingRef.current = true;
    const activeSession = sessionIdRef.current;

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });
    } catch (err) {
      startingRef.current = false;
      if (sessionIdRef.current !== activeSession) return false;
      const name = err instanceof DOMException ? err.name : '';
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        setError(
          'Permiso de micrófono denegado. Actívalo en los ajustes del navegador para poder hablar con NatIA.',
        );
      } else if (name === 'NotFoundError' || name === 'OverconstrainedError') {
        setError('No se encontró ningún micrófono en tu dispositivo.');
      } else {
        setError('No se pudo acceder al micrófono. Inténtalo de nuevo.');
      }
      return false;
    }

    // If cancel() or unmount happened while awaiting microphone permission, immediately release the stream.
    if (sessionIdRef.current !== activeSession) {
      stream.getTracks().forEach((track) => track.stop());
      startingRef.current = false;
      return false;
    }

    streamRef.current = stream;
    chunksRef.current = [];

    try {
      const mimeType = pickMimeType();
      const recorder = createMediaRecorder(stream, mimeType);
      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onerror = () => {
        recorderRef.current = null;
        chunksRef.current = [];
        stopPromiseRef.current = null;
        releaseResources();
        setIsRecording(false);
        setElapsed(0);
        setError('Ocurrió un error al grabar audio. Inténtalo de nuevo.');
      };
      recorderRef.current = recorder;

      const Ctor = getAudioContextCtor();
      if (Ctor) {
        const ctx = new Ctor();
        void ctx.resume().catch(() => undefined);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        ctx.createMediaStreamSource(stream).connect(analyser);
        audioCtxRef.current = ctx;

        const buffer = new Uint8Array(analyser.fftSize);
        const loop = () => {
          analyser.getByteTimeDomainData(buffer);
          let sum = 0;
          for (let i = 0; i < buffer.length; i += 1) {
            const v = (buffer[i] - 128) / 128;
            sum += v * v;
          }
          const rms = Math.sqrt(sum / buffer.length);
          const target = Math.min(1, rms * 4);
          audioLevelRef.current += (target - audioLevelRef.current) * 0.35;
          rafRef.current = requestAnimationFrame(loop);
        };
        rafRef.current = requestAnimationFrame(loop);
      }

      // Start without a timeslice so Safari/iOS produces a single complete MP4 container on stop.
      recorder.start();
      startedAtRef.current = Date.now();
      setElapsed(0);
      setIsRecording(true);

      tickRef.current = window.setInterval(() => {
        const seconds = Math.min(
          MAX_RECORDING_SECONDS,
          Math.floor((Date.now() - startedAtRef.current) / 1000),
        );
        setElapsed(seconds);
      }, 250);

      limitRef.current = window.setTimeout(() => {
        void stop().then((result) => {
          if (result) onAutoStopRef.current?.(result);
        });
      }, MAX_RECORDING_SECONDS * 1000);

      return true;
    } catch {
      recorderRef.current = null;
      releaseResources();
      setError('No se pudo iniciar la grabación. Inténtalo de nuevo.');
      return false;
    } finally {
      startingRef.current = false;
    }
  }, [releaseResources, stop]);

  const cancel = useCallback(() => {
    sessionIdRef.current += 1;
    startingRef.current = false;
    stopPromiseRef.current = null;
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.onstop = null;
      recorder.onerror = null;
      try {
        recorder.stop();
      } catch {
        // Ignore stop errors during teardown.
      }
    }
    recorderRef.current = null;
    chunksRef.current = [];
    releaseResources();
    setIsRecording(false);
    setElapsed(0);
  }, [releaseResources]);

  useEffect(() => cancel, [cancel]);

  const clearError = useCallback(() => setError(null), []);

  return useMemo(
    () => ({ isRecording, elapsed, error, audioLevelRef, start, stop, cancel, clearError }),
    [isRecording, elapsed, error, start, stop, cancel, clearError],
  );
}
