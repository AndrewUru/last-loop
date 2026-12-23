// Mission Control's brain, shared by development and the public server.
// API keys stay on the server and never reach the browser. Without a key
// every route answers
// { enabled: false } and the game falls back to its built-in lines.
import OpenAI from "openai";
import { createRequestGuard, readJson, sendJson } from "./http.js";

// Small and fast: one server key pays for every player, and radio calls cannot wait.
const MODEL = process.env.OPENAI_MODEL || "gpt-6-luna";

const GAME_CONTEXT = `Last Loop es un juego 2D de cohetes en español. El jugador pilota cohetes
históricos (Soyuz, Saturno V, Transbordador, Energía, Ariane 5, Falcon 9, Electron,
Falcon Heavy, SLS, Starship) hasta la órbita, separando etapas cuando se vacían; algunas
misiones siguen después: subir a una órbita alta (se apunta a la marca, se impulsa y se
suelta el motor: el cohete frena solo al llegar) o acelerar rumbo a la Luna. Si nombras un
control, usa el que figure en "controles", que depende de si juega en móvil o con teclado. En este
mundo simplificado hay que aflojar la potencia en Max-Q o el cohete se rompe, soltar etapas y cofia en el
momento justo y resolver averías: una fuga (event "leak") se cierra aflojando la potencia, un panel suelto
("panel") manteniendo el rumbo y un fallo de motor ("engine") apagando y reencendiendo.
La órbita baja empieza en 170 km y hace falta 6 km/s de velocidad lateral. También hay una misión de aterrizaje de propulsores.`;

const PROMPTS = {
  comms: `Eres el Control de Misión de ${"Last Loop"}: un controlador de vuelo veterano,
sereno y cálido, que habla por radio con el piloto. ${GAME_CONTEXT}
Te llega un evento del vuelo con su telemetría. Responde con UNA sola transmisión de radio
en español, de 6 a 18 palabras, sin comillas ni prefijos ("Control:"), sin emojis.
Suena a radio real (jerga breve: "confirmado", "nominal", "buen trabajo") y usa el dato
más relevante de la telemetría. Si el evento es un fallo, sé tranquilo y útil.`,
  briefing: `Eres el Control de Misión de Last Loop dando el briefing previo al despegue.
${GAME_CONTEXT}
Recibes el cohete, la misión del jugador y noticias espaciales reales de hoy (próximos
lanzamientos reales y la posición de la Estación Espacial Internacional).
Escribe en español 2 frases cortas (máximo 28 palabras en total), para leer en voz alta
durante la cuenta atrás: el objetivo del piloto y UNA noticia real concreta. Sin
instrucciones de manejo, sin listas, sin emojis, sin comillas.`,
  debrief: `Eres el director de vuelo de Last Loop analizando la telemetría de un vuelo.
${GAME_CONTEXT}
Escribe en español un informe breve para el piloto (máximo 70 palabras, 3 frases):
1) qué pasó y por qué, con datos concretos de la telemetría; 2) el error o el acierto
principal; 3) UN consejo accionable para el próximo intento. Tono de mentor, directo.
Sin listas, sin títulos, sin emojis.`,
  engineer: `Eres Marta, ingeniera de propulsión del hangar de Last Loop. Respondes preguntas del
piloto sobre cohetes reales, física orbital y cómo se juega. ${GAME_CONTEXT}
Responde en español, claro y con entusiasmo, en 2-5 frases (máximo 110 palabras),
pensando en alguien curioso sin formación técnica. Si preguntan por el juego, da consejos
concretos (separar etapas a tiempo, girar pronto hacia la derecha, soltar el motor al
llegar a 6 km/s). Sin markdown.`,
};

// Per route: how hard to think and how long the reply may be. Reasoning counts
// towards the limit. Radio calls do not reason: the game waits 4.5 s for them.
const SETTINGS = {
  comms: { effort: "none", maxTokens: 300 },
  briefing: { effort: "low", maxTokens: 1500 },
  debrief: { effort: "low", maxTokens: 2000 },
  engineer: { effort: "low", maxTokens: 2000 },
};

let client = null;
function getClient() {
  if (!client && isAiEnabled()) {
    client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 20_000, maxRetries: 0 });
  }
  return client;
}

export function isAiEnabled() {
  return Boolean(process.env.OPENAI_API_KEY);
}

// The prompts are written in Spanish; English players get their answers in English.
const LANGUAGE_NOTES = {
  en: "\n\nIMPORTANT: this player is playing in English. Write your whole reply in natural English, keeping every other rule (length, tone, format). Use English names for rockets, missions and controls.",
};

// input: Responses API messages (user/assistant turns).
async function ask(route, input, lang) {
  if (!isAiEnabled()) return { enabled: false };
  const { effort, maxTokens } = SETTINGS[route];
  const response = await getClient().responses.create({
    model: MODEL,
    instructions: PROMPTS[route] + (LANGUAGE_NOTES[lang] || ""),
    input,
    reasoning: { effort },
    max_output_tokens: maxTokens,
    store: false,
  });
  // A line cut short is worse on the radio than the game's own.
  if (response.status !== "completed") return { enabled: true, text: "" };
  return { enabled: true, text: response.output_text.trim() };
}

const asJson = (value) => JSON.stringify(value, null, 1);

export const aiRoutes = {
  status: async () => ({ enabled: isAiEnabled(), provider: "openai", model: MODEL }),
  comms: async ({ event, telemetry, lang }) =>
    ask("comms", [{ role: "user", content: `Evento: ${event}\nTelemetría:\n${asJson(telemetry)}` }], lang),
  briefing: async ({ rocket, mission, news, lang }) =>
    ask("briefing", [
      { role: "user", content: `Cohete: ${asJson(rocket)}\nMisión: ${asJson(mission)}\nNoticias reales:\n${asJson(news)}` },
    ], lang),
  debrief: async ({ telemetry, lang }) => ask("debrief", [{ role: "user", content: `Telemetría del vuelo:\n${asJson(telemetry)}` }], lang),
  // history: [{ role: "user" | "assistant", content: string }], last one from the user.
  engineer: async ({ history, rocket, lang }) => {
    const turns = (Array.isArray(history) ? history : [])
      .filter((turn) => turn && (turn.role === "user" || turn.role === "assistant") && typeof turn.content === "string")
      .slice(-12)
      .map((turn) => ({ role: turn.role, content: turn.content.slice(0, 1500) }));
    if (!turns.length || turns[0].role !== "user") {
      return { enabled: isAiEnabled(), text: "" };
    }
    if (rocket) {
      turns[turns.length - 1] = {
        role: "user",
        content: `(Cohete seleccionado en el hangar: ${asJson(rocket)})\n${turns[turns.length - 1].content}`,
      };
    }
    return ask("engineer", turns, lang);
  },
};

// Connect-style middleware for both Vite and the production server.
export function aiMiddleware({ routes = aiRoutes, guard = createRequestGuard() } = {}) {
  return async (req, res, next) => {
    const path = req.url?.split("?")[0];
    if (!path?.startsWith("/api/ai/")) return next();
    const match = path.match(/^\/api\/ai\/([a-z]+)$/);
    if (!match) {
      return sendJson(res, 404, { error: "Ruta desconocida" });
    }
    const send = (status, body) => {
      sendJson(res, status, body);
    };
    const handler = Object.hasOwn(routes, match[1]) ? routes[match[1]] : null;
    if (!handler) {
      return send(404, { error: "Ruta desconocida" });
    }
    const method = match[1] === "status" ? "GET" : "POST";
    if (req.method !== method) {
      res.setHeader("Allow", method);
      return send(405, { error: "Método no permitido" });
    }
    let body = {};
    if (req.method === "POST") {
      if (!guard(req, res)) return;
      try {
        body = await readJson(req);
      } catch (error) {
        return send(error.status || 400, { error: "JSON no válido o demasiado grande" });
      }
    }
    try {
      send(200, await handler(body));
    } catch (error) {
      // Only the status and code: provider messages may contain private details.
      console.error("[ai]", match[1], error?.status ?? error?.name, error?.code ?? "");
      if (error instanceof OpenAI.AuthenticationError) {
        send(200, { enabled: false, error: "Clave de API no válida" });
      } else if (error instanceof OpenAI.RateLimitError) {
        send(200, { enabled: true, text: "", error: "Límite de peticiones; reintenta luego" });
      } else if (error instanceof OpenAI.APIError && error.status) {
        send(200, { enabled: true, text: "", error: `Error de la API (${error.status})` });
      } else {
        send(200, { enabled: true, text: "", error: "Sin conexión con la IA" });
      }
    }
  };
}
