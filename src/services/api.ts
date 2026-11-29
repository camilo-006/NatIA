import type { HistoryTurn, Level, Scenario, TutorResponse } from '../types/chat';

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

function messageForStatus(status: number, serverDetail?: string): string {
  if (serverDetail) {
    return serverDetail;
  }
  switch (status) {
    case 400:
      return 'No pude procesar tu audio. Intenta grabar de nuevo.';
    case 401:
    case 403:
      return 'La clave GEMINI_API_KEY configurada no es válida o no tiene permisos.';
    case 404:
    case 405:
      return `El endpoint /api/chat no respondió en el servidor (HTTP ${status}). Verifica el despliegue de FastAPI en Vercel.`;
    case 413:
      return 'La grabación es demasiado larga. Intenta con un mensaje más corto.';
    case 429:
      return 'Se alcanzó el límite de cuota de Gemini (HTTP 429). Espera unos segundos e inténtalo otra vez.';
    case 502:
      return 'Error de comunicación con la API de Gemini (HTTP 502). Inténtalo de nuevo.';
    case 503:
      return 'Los servidores de Gemini están saturados en este momento (HTTP 503). Intenta en unos segundos.';
    case 504:
      return 'NatIA tardó demasiado en responder (HTTP 504). Inténtalo de nuevo en unos segundos.';
    default:
      return `NatIA tuvo un problema al responder (HTTP ${status}). Inténtalo de nuevo en un momento.`;
  }
}

export function extensionForMime(mimeType: string): string {
  if (mimeType.includes('mp4') || mimeType.includes('m4a')) return 'mp4';
  if (mimeType.includes('ogg')) return 'ogg';
  if (mimeType.includes('wav')) return 'wav';
  return 'webm';
}

const REQUEST_TIMEOUT_MS = 25_000;

export async function sendChat(
  audio: Blob,
  mimeType: string,
  level: Level,
  history: HistoryTurn[],
  scenario: Scenario = 'free',
  signal?: AbortSignal,
): Promise<TutorResponse> {
  const baseMime = mimeType.split(';')[0].trim() || 'audio/webm';
  const form = new FormData();
  form.append(
    'audio',
    new File([audio], `recording.${extensionForMime(baseMime)}`, { type: baseMime }),
  );
  form.append('level', level);
  form.append('history', JSON.stringify(history.slice(-6)));
  form.append('scenario', scenario);

  const controller = new AbortController();
  let timedOut = false;
  const onCallerAbort = () => controller.abort();

  if (signal) {
    if (signal.aborted) {
      throw new DOMException('The operation was aborted.', 'AbortError');
    }
    signal.addEventListener('abort', onCallerAbort, { once: true });
  }

  const timeoutId = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, REQUEST_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch('/api/chat', { method: 'POST', body: form, signal: controller.signal });
  } catch (error) {
    if (timedOut) {
      throw new ApiError(
        'NatIA tardó demasiado en responder. Revisa tu conexión e inténtalo de nuevo.',
        504,
      );
    }
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError(
      'No hay conexión con el servidor. Revisa tu internet e inténtalo otra vez.',
      0,
    );
  } finally {
    window.clearTimeout(timeoutId);
    signal?.removeEventListener('abort', onCallerAbort);
  }

  if (!response.ok) {
    let serverDetail: string | undefined;
    try {
      const errBody = (await response.json()) as { detail?: unknown };
      if (typeof errBody?.detail === 'string' && errBody.detail.trim()) {
        serverDetail = errBody.detail.trim();
      }
    } catch {
      // Response body was not JSON (e.g. Vercel HTML gateway error)
    }
    throw new ApiError(messageForStatus(response.status, serverDetail), response.status);
  }

  try {
    const raw = (await response.json()) as Partial<TutorResponse>;
    return {
      user_transcript: typeof raw.user_transcript === 'string' ? raw.user_transcript : '',
      reply_en: typeof raw.reply_en === 'string' ? raw.reply_en : '',
      reply_es: typeof raw.reply_es === 'string' && raw.reply_es.trim() ? raw.reply_es.trim() : null,
      key_vocabulary: Array.isArray(raw.key_vocabulary)
        ? raw.key_vocabulary.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).slice(0, 2)
        : [],
      has_error: Boolean(raw.has_error),
      correction_es:
        typeof raw.correction_es === 'string' && raw.correction_es.trim()
          ? raw.correction_es.trim()
          : null,
      pronunciation_tip:
        typeof raw.pronunciation_tip === 'string' && raw.pronunciation_tip.trim()
          ? raw.pronunciation_tip.trim()
          : null,
    };
  } catch {
    throw new ApiError('La respuesta del servidor no es válida.', response.status);
  }
}
