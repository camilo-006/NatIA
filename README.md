# NatIA — English Conversation Tutor PWA

Aplicación Web Progresiva (PWA) para practicar conversación en inglés con una tutora nativa impulsada por **Google Gemini (`gemini-3.8-flash` / `gemini-3.8-flash-lite`)**. Combina interacción de voz en inglés con retroalimentación gramatical, vocabulario clave y consejos de pronunciación en español.

> **Fuente de verdad técnica:** [reglas.md](./reglas.md)

---

## Estado Actual del Proyecto

### Base Editorial y Conversacional (Completado)
- **Diseño Editorial en Modo Oscuro (`#0A0A0A` / `#121212` / `#046A38`):**
  - Tipografía editorial `Instrument Serif` para las respuestas en inglés y `Plus Jakarta Sans` para controles y correcciones en español.
  - **Presencia Viva Minimalista (`NatiaOrb.tsx`):** Componente geométrico arquitectónico en SVG puro (`strokeWidth="1.5"`, `#FAFAFA` y acento `#046A38`) con respiración suave y parpadeo natural aleatorio cada 4–6s en `idle`, onda vocal reactiva al micrófono en `listening`, arco orbital constante en `thinking` y modulación orgánica sincronizada con el TTS en `speaking`.
  - **Selector de nivel MCER (`LevelSelector.tsx`):** Cambio dinámico entre `A1`, `A2`, `B1`, `B2` y `C1`.
  - **Selector de escenarios (`ScenarioSelector.tsx`):** Práctica guiada en `Charla libre` (`free`), `Entrevista tech` (`tech_interview`) y `Viajes` (`travel`).
  - **Historial, traducción bajo demanda y vocabulario (`MessageList.tsx`):** Transcripción fiel del usuario (`user_transcript`), respuesta en inglés (`reply_en`) con traducción desplegable (`reply_es`), hasta 2 expresiones clave (`key_vocabulary`) y bloque de corrección/pronunciación en español.
  - **Cajón de Progreso y Notas (`ReviewDrawer.tsx` + `useReviewNotes.ts` + `useProgress.ts`):** Persistencia local (`localStorage`) de racha diaria, turnos totales, correcciones y banco de vocabulario sin duplicados (`natia_progress_v1`), con pestañas `Correcciones` y `Vocabulario` y reproducción por voz.
- **Captura de Audio Multiplataforma (`useAudioRecorder.ts`):**
  - Detección dinámica de MIME type (`audio/webm;codecs=opus`, `audio/webm`, `audio/mp4`) compatible con Chrome, Android, Edge y Safari en iOS/macOS.
  - Límite automático de **60 segundos** por turno y bitrate optimizado (`32 kbps`).
- **Síntesis de Voz Bilingüe (`useSpeech.ts`):**
  - Reproducción mediante `Web Speech API` (`speechSynthesis`), alternando voz nativa en inglés y voz en español al leer correcciones con frases entre comillas (`splitBilingualFeedback`).
  - Desbloqueo silencioso en la primera interacción del usuario para compatibilidad con iOS Safari.
- **PWA Instalable (`vite-plugin-pwa`):**
  - Generación automática de `manifest.json`, *Service Worker* (`sw.js`) e iconos en `public/`.

### Sprint 3 (v1.2) — Presencia Viva y Beta Privada
- **Parte 1 — Backend y Reglas (Completado):**
  - Documentación de reglas v1.2 en `reglas.md` (diseño editorial, Presencia Viva, Beta Privada y persistencia *local-first*).
  - **Modelos activos y fallback estricto (`api/index.py`):** `gemini-3.8-flash` → `gemini-3.8-flash-lite`, saltando de modelo únicamente ante `503`, `429` o mensajes con `high demand` / `unavailable` / `overloaded` y propagando el mensaje real en cualquier otro error.
  - **Protección anti-bucle ligera:** Rate limiter en memoria con ventana deslizante de **100 peticiones/hora por IP** (`x-forwarded-for` con respaldo en `request.client.host`) y limpieza automática de timestamps mayores a 3600s.
  - **Contexto y audio optimizados para Beta Privada (~4 usuarios):** Límite de **4 MB** por audio y conservación de los últimos **6 turnos** de historial (con fallback seguro a `[]` si llega JSON malformado).
  - **System Prompt Proactivo:** Detecta respuestas breves (< 4 palabras), monosílabos o dudas para validar en inglés y lanzar una pregunta abierta o mini-reto adaptado al nivel MCER y escenario activo, manteniendo `reply_en` conciso (2 a 3 oraciones).
  - Endpoint `GET /api/health` actualizado con versión `1.2.0`.
- **Parte 2 — Frontend (Completado):**
  - **Presencia Viva en SVG puro (`NatiaOrb.tsx`):** Círculo arquitectónico minimalista (`#141414`, trazos `1.5px`) con parpadeo orgánico en reposo, deformación vocal en vivo según `AnalyserNode`, arco orbital giratorio en `thinking` y cadencia sincronizada con `onboundary` en `speaking`.
  - **Modo Conversación Continua (*Hands-Free* opcional en `App.tsx` + `useSpeech.ts`):** Interruptor minimalista `Modo continuo` (apagado por defecto) que, al dispararse `onend` del TTS, inicia una cuenta regresiva de `1500 ms` (`"Tu turno en breve..."` + `"Cancelar"`) antes de reactivar el micrófono, con desactivación automática ante errores de red, `429` o denegación de permisos y limpieza segura de temporizadores al detener voz, reiniciar o cambiar de escenario.
  - **Persistencia de Progreso Local (`useProgress.ts`):** Hook dedicado conectado a `localStorage` (`natia_progress_v1`) con `streak`, `lastPracticeDate` (zona horaria local `YYYY-MM-DD`), `totalTurns` y `vocabulary` sin duplicados, integrado en la pantalla inicial y en `ReviewDrawer.tsx`.

---

## Stack Tecnológico

| Capa | Tecnología | Detalles |
| :--- | :--- | :--- |
| **Frontend** | React 19 + Vite 6 + TypeScript | Tipado estricto (`strict: true`). |
| **Estilos** | Tailwind CSS v4 (`@tailwindcss/vite`) | Estética editorial oscura (`#0A0A0A`), diseño *mobile-first*. |
| **PWA** | `vite-plugin-pwa` | `manifest.json` + Service Worker (`generateSW`). |
| **Audio Entrada** | `MediaRecorder API` + `Web Audio API` | Detección dinámica de formato + análisis RMS en tiempo real. |
| **Audio Salida** | `Web Speech API` (`speechSynthesis`) | TTS bilingüe (`en-US`/`en-GB` + `es-*`) + warm-up iOS. |
| **Backend** | Python + FastAPI (`v1.2.0`) | Función Serverless en `/api/index.py` con protección anti-bucle. |
| **IA** | `google-genai` (`gemini-3.8-flash` / `gemini-3.8-flash-lite`) | Audio multimodal + `response_schema=TutorResponse` (Pydantic v2). |
| **Despliegue** | Vercel | Frontend estático + FastAPI Serverless en el mismo repositorio. |

---

## Estructura del Repositorio

```text
NatIA/
├── api/
│   └── index.py                   # App FastAPI v1.2.0 (GET /api/health y POST /api/chat)
├── public/
│   ├── pwa-192x192.png            # Icono PWA 192x192
│   └── pwa-512x512.png            # Icono PWA 512x512
├── src/
│   ├── components/
│   │   ├── Icons.tsx              # Iconografía SVG minimalista
│   │   ├── LevelSelector.tsx      # Selector de nivel MCER (A1 - C1)
│   │   ├── MessageList.tsx        # Historial editorial, traducción, vocabulario y correcciones
│   │   ├── NatiaOrb.tsx           # Presencia Viva geométrica en SVG puro (idle/listening/thinking/speaking)
│   │   ├── ReviewDrawer.tsx       # Panel de progreso, correcciones y banco de vocabulario
│   │   └── ScenarioSelector.tsx   # Pestañas de escenario (Libre, Entrevista tech, Viajes)
│   ├── hooks/
│   │   ├── useAudioRecorder.ts    # Grabación de micrófono, nivel RMS y límite de 60s
│   │   ├── useProgress.ts         # Progreso local en localStorage (racha, turnos y vocabulario)
│   │   ├── useReviewNotes.ts      # Persistencia de correcciones en localStorage
│   │   └── useSpeech.ts           # Web Speech API bilingüe, desbloqueo iOS, pulsos y callback onend
│   ├── services/
│   │   └── api.ts                 # Cliente HTTP para POST /api/chat y manejo de errores
│   ├── types/
│   │   └── chat.ts                # Tipos e interfaces (Level, Scenario, TutorResponse, etc.)
│   ├── App.tsx                    # Interfaz principal y flujo de sesión
│   ├── index.css                  # Configuración de Tailwind CSS y tipografía editorial
│   ├── main.tsx                   # Punto de entrada de React
│   └── vite-env.d.ts              # Tipos de cliente Vite
├── .env.example                   # Plantilla de variables de entorno (GEMINI_API_KEY=)
├── .gitignore                     # Archivos ignorados por Git
├── index.html                     # HTML base en modo oscuro con fuentes y viewport-fit=cover
├── package.json                   # Scripts y dependencias del frontend
├── reglas.md                      # Especificación técnica y fuente de verdad del proyecto
├── requirements.txt               # Dependencias livianas de Python
├── tsconfig.json                  # Configuración raíz de TypeScript
├── vercel.json                    # Rewrites de Vercel (/api/* -> FastAPI, resto -> SPA)
└── vite.config.ts                 # Configuración de Vite, proxy local /api y PWA
```

---

## Contrato de la API

### `GET /api/health`
Verifica que el backend esté activo y reporta la versión actual de la API.
- **Respuesta `200 OK`:**
  ```json
  {
    "status": "ok",
    "app": "NatIA",
    "version": "1.2.0"
  }
  ```

### `POST /api/chat`
Recibe `multipart/form-data` con:
- `audio` (`File`, obligatorio): Audio grabado (`webm`, `mp4`/`m4a`, `ogg`, `wav`, `mp3`, `aac`, `flac`), máximo **4 MB**.
- `level` (`string`, por defecto `"B1"`): Nivel MCER (`"A1"`, `"A2"`, `"B1"`, `"B2"`, `"C1"`).
- `scenario` (`string`, por defecto `"free"`): Escenario activo (`"free"`, `"tech_interview"`, `"travel"`).
- `history` (`string`, por defecto `"[]"`): JSON string con los turnos recientes (`role`: `"user" | "model"`, `text`: `string`). El backend conserva los últimos **6 turnos** y utiliza `[]` si el JSON viene malformado.

- **Protección anti-bucle:** Máximo **100 peticiones por IP cada 3600 segundos** (devuelve HTTP `429` si se excede).

- **Respuesta `200 OK` (`TutorResponse`):**
  ```json
  {
    "user_transcript": "Yesterday I go to the supermarket with my brother.",
    "reply_en": "Nice! What did you end up buying at the supermarket? Did you cook anything special afterward?",
    "reply_es": "¡Qué bien! ¿Qué terminaste comprando en el supermercado? ¿Cocinaste algo especial después?",
    "key_vocabulary": [
      "end up: terminar haciendo algo",
      "afterward: después"
    ],
    "has_error": true,
    "correction_es": "Dijiste \"I go\", pero como hablas de ayer (pasado), debes usar \"I went\": \"Yesterday I went to the supermarket...\".",
    "pronunciation_tip": "En \"supermarket\", recuerda marcar el acento en la primera sílaba: SU-per-mar-ket."
  }
  ```

---

## Configuración y Ejecución en Local

### 1. Variables de entorno
Crea un archivo `.env.local` (o `.env`) en la raíz del proyecto a partir de `.env.example`:

```env
GEMINI_API_KEY=tu_api_key_de_google_ai_studio
```

*(Nunca expongas la clave con prefijo `VITE_`; solo el backend en Python lee `GEMINI_API_KEY`).*

### 2. Instalar dependencias

**Frontend (Node.js):**
```powershell
npm install
```

**Backend (Python 3.11+):**
```powershell
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

### 3. Levantar entorno de desarrollo

**Terminal 1 — Backend FastAPI (`http://127.0.0.1:8000`):**
```powershell
.\venv\Scripts\Activate.ps1
uvicorn api.index:app --reload --port 8000
```
- Documentación interactiva Swagger UI: `http://127.0.0.1:8000/docs`

**Terminal 2 — Frontend Vite (`http://localhost:5173`):**
```powershell
npm run dev
```
- Vite redirige automáticamente todas las peticiones a `/api` hacia `http://127.0.0.1:8000`.

### 4. Compilación de producción
```powershell
npm run build
```

---

## Despliegue en Vercel

1. Conecta el repositorio en Vercel.
2. En **Project Settings → Environment Variables**, agrega `GEMINI_API_KEY` (para Production, Preview y Development) y realiza un **Redeploy**.
   - *(Importante: los archivos `.env` y `.env.local` están en `.gitignore` y no se suben a Vercel; si falta la variable en el panel de Vercel, `/api/chat` devolverá HTTP 500).*
3. Verifica en tu navegador `https://<tu-dominio>.vercel.app/api/health`: debe responder `{"status":"ok","app":"NatIA","version":"1.2.0"}`.
4. Vercel usará automáticamente `vercel.json` para servir `/api/(.*)` mediante la función serverless `api/index.py` (que acepta tanto `/api/chat` como `/chat`) y el resto de rutas con el build estático de React (`dist/`).
