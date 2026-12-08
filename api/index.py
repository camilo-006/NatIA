import asyncio
import json
import logging
import mimetypes
import os
import time
from typing import Literal, Optional

from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile, status
from google import genai
from google.genai import errors as genai_errors
from google.genai import types
from pydantic import BaseModel, Field

load_dotenv(".env.local")
load_dotenv()

logger = logging.getLogger("natia.api")

APP_VERSION = "1.2.0"
GEMINI_MODEL = "gemini-3.6-flash"
MODELS_FALLBACK = [
    "gemini-3.6-flash",
    "gemini-3.5-flash",
]
MODEL_THINKING_LEVELS: dict[str, types.ThinkingLevel] = {
    "gemini-3.6-flash": types.ThinkingLevel.LOW,
    "gemini-3.5-flash": types.ThinkingLevel.MINIMAL,
}
FALLBACK_ERROR_TOKENS = ("503", "429", "high demand", "unavailable", "overloaded")
MAX_AUDIO_BYTES = 4 * 1024 * 1024  # 4 MB limit (Vercel payload safety margin)
MAX_HISTORY_TURNS = 6
MAX_HISTORY_CHARS = 12_000
MAX_TURN_TEXT_CHARS = 1_500
RATE_LIMIT_MAX_REQUESTS = 100
RATE_LIMIT_WINDOW_SECONDS = 3600
VERCEL_TOTAL_TIMEOUT_SECONDS = 9.0
VERCEL_PRIMARY_TIMEOUT_SECONDS = 5.0
LOCAL_PER_MODEL_TIMEOUT_SECONDS = 12.0
ALLOWED_LEVELS = {"A1", "A2", "B1", "B2", "C1"}
ALLOWED_SCENARIOS = {"free", "tech_interview", "travel"}

_rate_limit_store: dict[str, list[float]] = {}

SCENARIO_PROMPTS: dict[str, tuple[str, str]] = {
    "free": (
        "Free Conversation",
        "Act as a warm, curious friend having a casual, natural conversation about everyday life, hobbies, plans, food, movies, or personal interests.",
    ),
    "tech_interview": (
        "Software Developer Technical Interview",
        "Act as a friendly yet realistic technical recruiter / engineering interviewer conducting a job interview for a software developer role. Ask short, concrete interview questions (about projects, stack, debugging, teamwork, APIs, or architecture scaled to the student's CEFR level) and react naturally to their answers.",
    ),
    "travel": (
        "Real-World Travel Practice",
        "Act as a helpful local, airline agent, hotel receptionist, or waiter in realistic travel situations (airport check-in, hotel, ordering food, asking for directions, or solving travel hiccups). Keep the roleplay natural and practical.",
    ),
}

SUPPORTED_AUDIO_MIME_TYPES = {
    "audio/webm",
    "audio/mp4",
    "audio/ogg",
    "audio/wav",
    "audio/mpeg",
    "audio/aac",
    "audio/flac",
}

MIME_ALIASES = {
    "audio/x-m4a": "audio/mp4",
    "audio/m4a": "audio/mp4",
    "audio/mp4a-latm": "audio/mp4",
    "audio/aacp": "audio/aac",
    "video/mp4": "audio/mp4",
    "video/webm": "audio/webm",
    "audio/x-wav": "audio/wav",
    "audio/wave": "audio/wav",
    "audio/mp3": "audio/mpeg",
}

EXTENSION_MIME_FALLBACK = {
    ".webm": "audio/webm",
    ".mp4": "audio/mp4",
    ".m4a": "audio/mp4",
    ".ogg": "audio/ogg",
    ".oga": "audio/ogg",
    ".wav": "audio/wav",
    ".mp3": "audio/mpeg",
    ".aac": "audio/aac",
    ".flac": "audio/flac",
}

SYSTEM_PROMPT_TEMPLATE = """You are NatIA, a natural native English conversation tutor helping a Spanish-speaking student practice speaking.

STUDENT LEVEL: {level} (CEFR standard).
Adapt your English vocabulary, grammar complexity, and expressions strictly to this level:
- A1/A2: Use simple, everyday vocabulary and short, clear sentences.
- B1/B2: Use natural conversational English, common phrasal verbs, and moderate complexity.
- C1: Use idiomatic expressions, nuanced vocabulary, and natural native phrasing.

ACTIVE SCENARIO: {scenario_title}
SCENARIO ROLE: {scenario_instruction}
CONVERSATION STATE: {turn_context}

RULES:
1. Listen carefully to the user's audio (meaning, grammar, and pronunciation).
2. Transcribe faithfully what the user actually said in `user_transcript` (do not silently fix their mistakes in the transcript).
3. Be conversationally proactive in `reply_en` while staying strictly in character for the active scenario:
   - Keep `reply_en` natural, spoken-friendly, and concise (2 to 3 short sentences maximum so voice playback stays fast and agile), always ending with an engaging open-ended question.
   - If the user replies with monosyllables, fewer than 4 words, or hesitation (e.g., "yes", "no", "good", "okay", "I don't know"), briefly validate their answer in English and immediately launch an interesting open-ended question or a quick mini-challenge tailored to their CEFR level ({level}) and the active scenario ({scenario_title}).
   - If this is the first turn (empty history) or the user asks to change the topic, proactively open with an engaging question tailored to the active scenario and CEFR level.
4. NEVER put grammar explanations, translations, or corrections inside `reply_en`. `reply_en` is ONLY for the natural English conversation.
5. Always fill `reply_es` with a natural, accurate Spanish translation of your `reply_en`.
6. Fill `key_vocabulary` with up to 2 useful English words, phrasal verbs, or expressions that actually appear in `reply_en`, each formatted as `"expression: significado breve en español"` (for example, `"to deploy: desplegar en producción"`). Keep them genuinely helpful for the student's CEFR level.
7. Set `has_error` to true whenever:
   - The user makes a clear grammatical, word-order, or vocabulary mistake, OR
   - The user explicitly asks in Spanish or English to be corrected, asks how to say something, or asks for feedback/help.
   (Do not nitpick minor pauses or filler words).
8. When `has_error` is true, write `correction_es` ALWAYS in natural, encouraging Spanish (1 to 2 short sentences, spoken-friendly), and ALWAYS wrap any English words or example phrases in double quotes `"..."` so the bilingual voice synthesizer pronounces those quoted segments in native English.
   Example: Recuerda que para hacer una pregunta cambiamos el orden: en vez de decir "I am late?", di "Am I late?".
   If `has_error` is false, set `correction_es` to null.
9. Only fill `pronunciation_tip` (ALWAYS in Spanish, maximum 1 short sentence, wrapping English words in double quotes `"..."`) if you actually hear a clear pronunciation mistake in the audio. Otherwise, return null.
"""


class TutorResponse(BaseModel):
    user_transcript: str = Field(
        description="Faithful transcription of what the user said in the audio."
    )
    reply_en: str = Field(
        description="Natural, spoken-friendly conversational reply in English (2 to 3 short sentences max, ending with an engaging open-ended question)."
    )
    reply_es: Optional[str] = Field(
        default=None,
        description="Natural Spanish translation of reply_en for on-demand consultation.",
    )
    key_vocabulary: list[str] = Field(
        default_factory=list,
        description="Up to 2 useful words or expressions used in reply_en formatted as 'expression: brief Spanish meaning'.",
    )
    has_error: bool = Field(
        description="True if there was a clear grammatical, vocabulary, or pronunciation mistake; otherwise false."
    )
    correction_es: Optional[str] = Field(
        default=None,
        description="Brief, encouraging correction in Spanish if has_error is true; otherwise null.",
    )
    pronunciation_tip: Optional[str] = Field(
        default=None,
        description="Specific pronunciation tip in Spanish only if a noticeable pronunciation issue was heard; otherwise null.",
    )


class HistoryTurn(BaseModel):
    role: Literal["user", "model"]
    text: str


app = FastAPI(title="NatIA API", version=APP_VERSION)


def get_client_ip(request: Request) -> str:
    """Extract client IP from x-forwarded-for (Vercel) with fallback to request.client.host."""
    forwarded_for = request.headers.get("x-forwarded-for")
    if forwarded_for:
        first_ip = forwarded_for.split(",", 1)[0].strip()
        if first_ip:
            return first_ip
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def enforce_rate_limit(client_ip: str) -> None:
    """Lightweight in-memory sliding-window anti-loop guard (100 requests/hour per IP)."""
    now = time.time()
    cutoff = now - RATE_LIMIT_WINDOW_SECONDS

    expired_ips: list[str] = []
    for ip, timestamps in _rate_limit_store.items():
        valid = [ts for ts in timestamps if ts > cutoff]
        if valid:
            _rate_limit_store[ip] = valid
        else:
            expired_ips.append(ip)
    for ip in expired_ips:
        del _rate_limit_store[ip]

    recent = _rate_limit_store.get(client_ip, [])
    if len(recent) >= RATE_LIMIT_MAX_REQUESTS:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Se pausó temporalmente la sesión por exceso de peticiones seguidas. Intenta de nuevo en unos minutos.",
        )

    recent.append(now)
    _rate_limit_store[client_ip] = recent


def should_fallback_to_next_model(exc: Exception) -> bool:
    """Switch to the next fallback model only on 503, 429, or explicit high-demand/availability errors."""
    if isinstance(exc, genai_errors.APIError):
        if exc.code in {429, 503}:
            return True
        err_text = (exc.message or str(exc)).lower()
        return any(token in err_text for token in FALLBACK_ERROR_TOKENS)

    err_text = str(exc).lower()
    return any(token in err_text for token in FALLBACK_ERROR_TOKENS)


def raise_for_gemini_error(exc: Exception) -> None:
    """Log the upstream Gemini error and propagate its real message for debugging."""
    logger.error("Gemini request failed (%s): %s", type(exc).__name__, exc, exc_info=True)

    if isinstance(exc, (asyncio.TimeoutError, TimeoutError)):
        detail_msg = str(exc).strip() or "Timeout esperando respuesta de Gemini."
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail=f"NatIA tardó demasiado en responder (HTTP 504): {detail_msg}",
        ) from exc

    if isinstance(exc, genai_errors.APIError):
        code = exc.code or 500
        msg = (exc.message or str(exc)).strip()
        lower_msg = msg.lower()

        if code in {401, 403} or "api_key_invalid" in lower_msg or "api key not valid" in lower_msg:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail=f"La GEMINI_API_KEY es inválida o no tiene permisos (HTTP {code}): {msg}",
            ) from exc

        if code == 404:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"El modelo de Gemini configurado no está disponible en la API (HTTP 404): {msg}",
            ) from exc

        if code == 429 or "resource_exhausted" in lower_msg or "quota" in lower_msg:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Se alcanzó el límite de cuota o peticiones por minuto de Gemini (HTTP 429): {msg}",
            ) from exc

        if code == 400 or "invalid_argument" in lower_msg:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Error en la solicitud a Gemini (HTTP 400): {msg}",
            ) from exc

        if code == 504 or "deadline_exceeded" in lower_msg or "timeout" in lower_msg:
            raise HTTPException(
                status_code=status.HTTP_504_GATEWAY_TIMEOUT,
                detail=f"NatIA tardó demasiado en responder (HTTP 504): {msg}",
            ) from exc

        if code in {500, 502, 503} or any(
            token in lower_msg for token in ("503", "high demand", "overloaded", "unavailable")
        ):
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=f"Los servidores de Gemini están temporalmente saturados (HTTP {code}): {msg}",
            ) from exc

        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Error de comunicación con la API de Gemini (HTTP {code}): {msg}",
        ) from exc

    err_msg = str(exc).strip() or type(exc).__name__
    if "timeout" in err_msg.lower() or "timed out" in err_msg.lower():
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail=f"Tiempo de espera agotado al conectar con Gemini (HTTP 504): {err_msg}",
        ) from exc

    raise HTTPException(
        status_code=status.HTTP_502_BAD_GATEWAY,
        detail=f"Error al comunicarse con Gemini ({type(exc).__name__}): {err_msg}",
    ) from exc


def detect_mime_from_bytes(audio_bytes: bytes) -> Optional[str]:
    """Fallback magic-byte inspection for mobile browsers that omit or mislabel content-type."""
    if audio_bytes.startswith(b"\x1a\x45\xdf\xa3"):
        return "audio/webm"
    if len(audio_bytes) >= 12 and audio_bytes[4:8] == b"ftyp":
        return "audio/mp4"
    if audio_bytes.startswith(b"OggS"):
        return "audio/ogg"
    if audio_bytes.startswith(b"RIFF") and audio_bytes[8:12] == b"WAVE":
        return "audio/wav"
    if audio_bytes.startswith(b"fLaC"):
        return "audio/flac"
    if audio_bytes.startswith((b"ID3", b"\xff\xfb", b"\xff\xf3", b"\xff\xf2")):
        return "audio/mpeg"
    return None


def resolve_audio_mime_type(upload: UploadFile, audio_bytes: bytes) -> str:
    """Normalize the uploaded audio MIME type across desktop, Android, and iOS browsers."""
    raw_content_type = (upload.content_type or "").split(";", 1)[0].strip().lower()
    if raw_content_type and raw_content_type != "application/octet-stream":
        normalized = MIME_ALIASES.get(raw_content_type, raw_content_type)
        if normalized in SUPPORTED_AUDIO_MIME_TYPES:
            return normalized

    sniffed = detect_mime_from_bytes(audio_bytes)
    if sniffed:
        return sniffed

    filename = (upload.filename or "").lower()
    _, ext = os.path.splitext(filename)
    if ext in EXTENSION_MIME_FALLBACK:
        return EXTENSION_MIME_FALLBACK[ext]

    guessed_type, _ = mimetypes.guess_type(filename)
    if guessed_type:
        normalized_guess = MIME_ALIASES.get(guessed_type.lower(), guessed_type.lower())
        if normalized_guess in SUPPORTED_AUDIO_MIME_TYPES:
            return normalized_guess

    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail=(
            f"Formato de audio no soportado ('{upload.content_type or 'desconocido'}'). "
            "Formatos válidos: webm, mp4/m4a, ogg, wav, mp3, aac, flac."
        ),
    )


def parse_history(raw_history: str) -> list[HistoryTurn]:
    """Parse and normalize recent conversation history JSON (capped to last 6 turns); fallback to [] on malformed JSON."""
    if not raw_history or not raw_history.strip():
        return []

    if len(raw_history) > MAX_HISTORY_CHARS:
        logger.warning("History payload exceeded %d chars; falling back to empty history.", MAX_HISTORY_CHARS)
        return []

    try:
        decoded = json.loads(raw_history)
    except json.JSONDecodeError:
        logger.warning("Malformed history JSON received; falling back to empty history.")
        return []

    if not isinstance(decoded, list):
        logger.warning("History JSON is not a list; falling back to empty history.")
        return []

    cleaned: list[HistoryTurn] = []
    for item in decoded[-MAX_HISTORY_TURNS:]:
        try:
            turn = HistoryTurn.model_validate(item)
        except Exception:
            continue
        text = turn.text.strip()[:MAX_TURN_TEXT_CHARS]
        if not text:
            continue
        if cleaned and cleaned[-1].role == turn.role:
            merged = f"{cleaned[-1].text} {text}"[:MAX_TURN_TEXT_CHARS]
            cleaned[-1] = HistoryTurn(role=turn.role, text=merged)
        else:
            cleaned.append(HistoryTurn(role=turn.role, text=text))

    # Keep the last 6 turns and ensure alternating user -> model sequence
    # so appending the incoming user audio never produces consecutive same-role turns.
    turns = cleaned[-MAX_HISTORY_TURNS:]
    while turns and turns[0].role != "user":
        turns.pop(0)
    while turns and turns[-1].role != "model":
        turns.pop()

    return turns


def normalize_tutor_response(result: TutorResponse) -> TutorResponse:
    """Ensure blank optional fields become None, cap key_vocabulary to 2, and keep has_error consistent."""
    reply_es = (result.reply_es or "").strip() or None
    correction = (result.correction_es or "").strip() or None
    pronunciation = (result.pronunciation_tip or "").strip() or None

    seen_vocab: set[str] = set()
    vocab: list[str] = []
    for raw_item in result.key_vocabulary or []:
        item = raw_item.strip()
        key = item.lower()
        if item and key not in seen_vocab:
            seen_vocab.add(key)
            vocab.append(item)
        if len(vocab) >= 2:
            break

    has_error = bool(result.has_error or correction is not None)
    if not has_error:
        correction = None

    return TutorResponse(
        user_transcript=result.user_transcript.strip(),
        reply_en=result.reply_en.strip(),
        reply_es=reply_es,
        key_vocabulary=vocab,
        has_error=has_error,
        correction_es=correction,
        pronunciation_tip=pronunciation,
    )


@app.get("/api/health")
@app.get("/health")
def health_check() -> dict[str, str]:
    """Return service health status and current API version."""
    return {
        "status": "ok",
        "app": "NatIA",
        "version": APP_VERSION,
    }


@app.post("/api/chat", response_model=TutorResponse)
@app.post("/chat", response_model=TutorResponse)
async def chat_with_tutor(
    request: Request,
    audio: UploadFile = File(...),
    level: str = Form("B1"),
    history: str = Form("[]"),
    scenario: str = Form("free"),
) -> TutorResponse:
    """Process user audio, apply CEFR level, scenario, and history, and return structured tutor feedback."""
    enforce_rate_limit(get_client_ip(request))

    normalized_level = level.strip().upper()
    if normalized_level not in ALLOWED_LEVELS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Nivel MCER inválido '{level}'. Valores permitidos: A1, A2, B1, B2, C1.",
        )

    normalized_scenario = scenario.strip().lower()
    if normalized_scenario not in ALLOWED_SCENARIOS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Escenario inválido '{scenario}'. Valores permitidos: free, tech_interview, travel.",
        )

    audio_bytes = await audio.read(MAX_AUDIO_BYTES + 1)
    if not audio_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="El archivo de audio llegó vacío. Intenta grabar de nuevo.",
        )

    if len(audio_bytes) > MAX_AUDIO_BYTES:
        raise HTTPException(
            status_code=413,
            detail="El archivo de audio supera el límite de 4 MB. Intenta grabar una intervención más corta.",
        )

    mime_type = resolve_audio_mime_type(audio, audio_bytes)
    recent_turns = parse_history(history)

    api_key = (os.environ.get("GEMINI_API_KEY") or "").strip().strip("\"'")
    if not api_key:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Falta configurar la variable de entorno GEMINI_API_KEY en el servidor (Vercel).",
        )

    contents: list[types.Content] = [
        types.Content(
            role=turn.role,
            parts=[types.Part.from_text(text=turn.text)],
        )
        for turn in recent_turns
    ]
    contents.append(
        types.Content(
            role="user",
            parts=[
                types.Part.from_bytes(data=audio_bytes, mime_type=mime_type),
                types.Part.from_text(
                    text="Listen to this student's audio message and respond with the TutorResponse JSON."
                ),
            ],
        )
    )

    scenario_title, scenario_instruction = SCENARIO_PROMPTS[normalized_scenario]
    turn_context = (
        "This is the FIRST turn of the conversation (history is empty). Warmly respond to the student and proactively open the scenario with an engaging question suited to their CEFR level."
        if not recent_turns
        else "This is an ongoing conversation. Continue naturally, or if the student asks to change the topic, smoothly propose a fresh question suited to the active scenario and CEFR level."
    )
    system_instruction = SYSTEM_PROMPT_TEMPLATE.format(
        level=normalized_level,
        scenario_title=scenario_title,
        scenario_instruction=scenario_instruction,
        turn_context=turn_context,
    )

    response = None
    last_error: Optional[Exception] = None
    is_vercel = os.environ.get("VERCEL") == "1"
    loop = asyncio.get_running_loop()
    deadline = loop.time() + VERCEL_TOTAL_TIMEOUT_SECONDS if is_vercel else None

    client_http_options = (
        types.HttpOptions(retry_options=types.HttpRetryOptions(attempts=1))
        if hasattr(types, "HttpRetryOptions")
        else None
    )
    async with genai.Client(api_key=api_key, http_options=client_http_options).aio as aclient:
        for idx, model_name in enumerate(MODELS_FALLBACK):
            has_next = idx < len(MODELS_FALLBACK) - 1
            if deadline is not None:
                remaining = deadline - loop.time()
                if remaining <= 0.5:
                    last_error = last_error or asyncio.TimeoutError(
                        "Vercel execution budget exhausted before next fallback model"
                    )
                    break
                attempt_timeout = (
                    min(remaining, VERCEL_PRIMARY_TIMEOUT_SECONDS)
                    if has_next and remaining > VERCEL_PRIMARY_TIMEOUT_SECONDS
                    else remaining
                )
            else:
                attempt_timeout = LOCAL_PER_MODEL_TIMEOUT_SECONDS

            thinking_level = MODEL_THINKING_LEVELS.get(model_name)
            model_config = types.GenerateContentConfig(
                system_instruction=system_instruction,
                response_mime_type="application/json",
                response_schema=TutorResponse,
                temperature=0.6,
                thinking_config=(
                    types.ThinkingConfig(thinking_level=thinking_level)
                    if thinking_level is not None
                    else None
                ),
            )

            try:
                response = await asyncio.wait_for(
                    aclient.models.generate_content(
                        model=model_name,
                        contents=contents,
                        config=model_config,
                    ),
                    timeout=attempt_timeout,
                )
                logger.info("Gemini response succeeded with model=%s", model_name)
                break
            except Exception as exc:
                last_error = exc
                if should_fallback_to_next_model(exc):
                    logger.warning(
                        "Gemini model=%s failed with retryable error (%s); trying fallback",
                        model_name,
                        exc,
                    )
                    continue
                raise_for_gemini_error(exc)

    if response is None:
        if last_error is not None:
            raise_for_gemini_error(last_error)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Los servidores de Gemini no están disponibles en este momento.",
        )

    if isinstance(response.parsed, TutorResponse):
        return normalize_tutor_response(response.parsed)

    if response.text:
        try:
            return normalize_tutor_response(TutorResponse.model_validate_json(response.text))
        except Exception as exc:
            logger.error("Failed to parse Gemini JSON response: %s", exc, exc_info=True)
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Gemini devolvió una respuesta con formato inesperado.",
            ) from exc

    raise HTTPException(
        status_code=status.HTTP_502_BAD_GATEWAY,
        detail="Gemini devolvió una respuesta vacía.",
    )
