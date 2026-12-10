// vite.config.js
import { defineConfig, loadEnv } from "file:///C:/Users/Andres/Documents/GitHub/last-loop/node_modules/vite/dist/node/index.js";

// server/ai.js
import Anthropic from "file:///C:/Users/Andres/Documents/GitHub/last-loop/node_modules/@anthropic-ai/sdk/index.mjs";

// server/http.js
function createRequestGuard({ perMinute = 60, totalPerMinute = 300, now = Date.now } = {}) {
  let expires = 0;
  let total = 0;
  const clients = /* @__PURE__ */ new Map();
  return (req, res) => {
    const origin = req.headers.origin;
    let foreignOrigin = false;
    if (origin) {
      try {
        foreignOrigin = new URL(origin).host !== req.headers.host;
      } catch {
        foreignOrigin = true;
      }
    }
    if (foreignOrigin || req.headers["sec-fetch-site"] === "cross-site") {
      sendJson(res, 403, { enabled: false, error: "Origen no permitido" });
      return false;
    }
    if (req.headers["content-type"]?.split(";")[0].trim().toLowerCase() !== "application/json") {
      sendJson(res, 415, { error: "Se requiere application/json" });
      return false;
    }
    const time = now();
    if (time >= expires) {
      clients.clear();
      total = 0;
      expires = time + 6e4;
    }
    const vercelIp = process.env.VERCEL === "1" ? req.headers["x-vercel-forwarded-for"] : null;
    const ip = vercelIp || req.ip || req.socket?.remoteAddress || "unknown";
    const count = clients.get(ip) || 0;
    if (count >= perMinute || total >= totalPerMinute) {
      res.setHeader("Retry-After", String(Math.max(1, Math.ceil((expires - time) / 1e3))));
      sendJson(res, 429, { enabled: true, text: "", error: "L\xEDmite de peticiones; reintenta luego" });
      return false;
    }
    clients.set(ip, count + 1);
    total++;
    return true;
  };
}
function sendJson(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}
function readJson(req, limit = 32e3) {
  return new Promise((resolve, reject) => {
    try {
      const body = req.body;
      if (body !== void 0) {
        if (!body || typeof body !== "object" || Array.isArray(body) || Buffer.isBuffer(body)) {
          return reject(Object.assign(new Error("Invalid request body"), { status: 400 }));
        }
        if (Buffer.byteLength(JSON.stringify(body)) > limit) {
          return reject(Object.assign(new Error("Request body too large"), { status: 413 }));
        }
        return resolve(body);
      }
    } catch {
      return reject(Object.assign(new Error("Invalid request body"), { status: 400 }));
    }
    const chunks = [];
    let size = 0;
    let failed = false;
    const fail = (status) => {
      failed = true;
      chunks.length = 0;
      reject(Object.assign(new Error("Invalid request body"), { status }));
    };
    req.on("data", (chunk) => {
      if (failed) return;
      size += Buffer.byteLength(chunk);
      if (size > limit) return fail(413);
      chunks.push(Buffer.from(chunk));
    });
    req.on("end", () => {
      if (failed) return;
      try {
        const body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
        if (!body || typeof body !== "object" || Array.isArray(body)) return fail(400);
        resolve(body);
      } catch {
        fail(400);
      }
    });
    req.on("error", () => fail(400));
    req.on("aborted", () => fail(400));
  });
}

// server/ai.js
var MODEL = "claude-opus-5-5";
var FALLBACK = { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" };
var GAME_CONTEXT = `Last Loop es un juego 2D de cohetes en espa\xF1ol. El jugador pilota cohetes
hist\xF3ricos (Soyuz, Saturno V, Transbordador, Energ\xEDa, Ariane 5, Falcon 9, Electron,
Falcon Heavy, SLS, Starship) hasta la \xF3rbita, separando etapas con la tecla S; algunas
misiones siguen despu\xE9s: subir a una \xF3rbita alta o acelerar rumbo a la Luna. En este
mundo simplificado la \xF3rbita baja empieza en 170 km y hace falta 6 km/s de velocidad
lateral. Tambi\xE9n hay una misi\xF3n de aterrizaje de propulsores.`;
var PROMPTS = {
  comms: `Eres el Control de Misi\xF3n de ${"Last Loop"}: un controlador de vuelo veterano,
sereno y c\xE1lido, que habla por radio con el piloto. ${GAME_CONTEXT}
Te llega un evento del vuelo con su telemetr\xEDa. Responde con UNA sola transmisi\xF3n de radio
en espa\xF1ol, de 6 a 18 palabras, sin comillas ni prefijos ("Control:"), sin emojis.
Suena a radio real (jerga breve: "confirmado", "nominal", "buen trabajo") y usa el dato
m\xE1s relevante de la telemetr\xEDa. Si el evento es un fallo, s\xE9 tranquilo y \xFAtil.`,
  briefing: `Eres el Control de Misi\xF3n de Last Loop dando el briefing previo al despegue.
${GAME_CONTEXT}
Recibes el cohete, la misi\xF3n del jugador y noticias espaciales reales de hoy (pr\xF3ximos
lanzamientos reales y la posici\xF3n de la Estaci\xF3n Espacial Internacional).
Escribe en espa\xF1ol 2 o 3 frases cortas (m\xE1ximo 55 palabras en total), para leer en voz
alta: saluda al piloto, resume el objetivo y sus etapas, y conecta con UNA noticia real
concreta (nombre y fecha aproximada). Sin listas, sin emojis, sin comillas.`,
  debrief: `Eres el director de vuelo de Last Loop analizando la telemetr\xEDa de un vuelo.
${GAME_CONTEXT}
Escribe en espa\xF1ol un informe breve para el piloto (m\xE1ximo 70 palabras, 3 frases):
1) qu\xE9 pas\xF3 y por qu\xE9, con datos concretos de la telemetr\xEDa; 2) el error o el acierto
principal; 3) UN consejo accionable para el pr\xF3ximo intento. Tono de mentor, directo.
Sin listas, sin t\xEDtulos, sin emojis.`,
  engineer: `Eres Marta, ingeniera de propulsi\xF3n del hangar de Last Loop. Respondes preguntas del
piloto sobre cohetes reales, f\xEDsica orbital y c\xF3mo se juega. ${GAME_CONTEXT}
Responde en espa\xF1ol, claro y con entusiasmo, en 2-5 frases (m\xE1ximo 110 palabras),
pensando en alguien curioso sin formaci\xF3n t\xE9cnica. Si preguntan por el juego, da consejos
concretos (separar etapas a tiempo, girar pronto hacia la derecha, soltar el motor al
llegar a 6 km/s). Sin markdown.`
};
var SETTINGS = {
  comms: { effort: "low", max_tokens: 1500 },
  briefing: { effort: "low", max_tokens: 2e3 },
  debrief: { effort: "medium", max_tokens: 3e3 },
  engineer: { effort: "medium", max_tokens: 3e3 }
};
var client = null;
function getClient() {
  if (!client && process.env.ANTHROPIC_API_KEY) {
    client = new Anthropic({ timeout: 2e4, maxRetries: 0 });
  }
  return client;
}
function isAiEnabled() {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}
async function ask(route, messages) {
  if (!isAiEnabled()) return { enabled: false };
  const anthropic = getClient();
  if (!anthropic) {
    return { enabled: false };
  }
  const { effort, max_tokens } = SETTINGS[route];
  const response = await anthropic.beta.messages.create({
    model: MODEL,
    max_tokens,
    system: PROMPTS[route],
    output_config: { effort },
    messages,
    ...FALLBACK
  });
  if (response.stop_reason === "refusal") {
    return { enabled: true, text: "" };
  }
  const text = response.content.filter((block) => block.type === "text").map((block) => block.text).join("").trim();
  return { enabled: true, text };
}
var asJson = (value) => JSON.stringify(value, null, 1);
var aiRoutes = {
  status: async () => ({ enabled: isAiEnabled(), provider: "anthropic", model: MODEL }),
  comms: async ({ event, telemetry }) => ask("comms", [{ role: "user", content: `Evento: ${event}
Telemetr\xEDa:
${asJson(telemetry)}` }]),
  briefing: async ({ rocket, mission, news }) => ask("briefing", [
    { role: "user", content: `Cohete: ${asJson(rocket)}
Misi\xF3n: ${asJson(mission)}
Noticias reales:
${asJson(news)}` }
  ]),
  debrief: async ({ telemetry }) => ask("debrief", [{ role: "user", content: `Telemetr\xEDa del vuelo:
${asJson(telemetry)}` }]),
  // history: [{ role: "user" | "assistant", content: string }], last one from the user.
  engineer: async ({ history, rocket }) => {
    const turns = (Array.isArray(history) ? history : []).filter((turn) => turn && (turn.role === "user" || turn.role === "assistant") && typeof turn.content === "string").slice(-12).map((turn) => ({ role: turn.role, content: turn.content.slice(0, 1500) }));
    if (!turns.length || turns[0].role !== "user") {
      return { enabled: isAiEnabled(), text: "" };
    }
    if (rocket) {
      turns[turns.length - 1] = {
        role: "user",
        content: `(Cohete seleccionado en el hangar: ${asJson(rocket)})
${turns[turns.length - 1].content}`
      };
    }
    return ask("engineer", turns);
  }
};
function aiMiddleware({ routes = aiRoutes, guard = createRequestGuard() } = {}) {
  return async (req, res, next) => {
    const path = req.url?.split("?")[0];
    if (!path?.startsWith("/api/ai/")) return next();
    const match = path.match(/^\/api\/ai\/([a-z]+)$/);
    if (!match) {
      return sendJson(res, 404, { error: "Ruta desconocida" });
    }
    const send = (status, body2) => {
      sendJson(res, status, body2);
    };
    const handler = Object.hasOwn(routes, match[1]) ? routes[match[1]] : null;
    if (!handler) {
      return send(404, { error: "Ruta desconocida" });
    }
    const method = match[1] === "status" ? "GET" : "POST";
    if (req.method !== method) {
      res.setHeader("Allow", method);
      return send(405, { error: "M\xE9todo no permitido" });
    }
    let body = {};
    if (req.method === "POST") {
      if (!guard(req, res)) return;
      try {
        body = await readJson(req);
      } catch (error) {
        return send(error.status || 400, { error: "JSON no v\xE1lido o demasiado grande" });
      }
    }
    try {
      send(200, await handler(body));
    } catch (error) {
      if (error instanceof Anthropic.AuthenticationError) {
        send(200, { enabled: false, error: "Clave de API no v\xE1lida" });
      } else if (error instanceof Anthropic.RateLimitError) {
        send(200, { enabled: true, text: "", error: "L\xEDmite de peticiones; reintenta luego" });
      } else if (error instanceof Anthropic.APIError) {
        send(200, { enabled: true, text: "", error: `Error de la API (${error.status})` });
      } else {
        send(200, { enabled: true, text: "", error: "Sin conexi\xF3n con la IA" });
      }
    }
  };
}

// server/tts.js
import { ElevenLabsClient } from "file:///C:/Users/Andres/Documents/GitHub/last-loop/node_modules/@elevenlabs/elevenlabs-js/index.js";
var VOICE_ID = "onwK4e9ZLuTAKqWW03F9";
var MODEL_ID = "eleven_flash_v2_5";
var client2 = null;
function getClient2() {
  if (!client2 && process.env.ELEVENLABS_API_KEY) client2 = new ElevenLabsClient();
  return client2;
}
function ttsMiddleware({ guard = createRequestGuard() } = {}) {
  return async (req, res, next) => {
    if (req.url?.split("?")[0] !== "/api/tts") return next();
    if (req.method !== "POST") {
      res.statusCode = 405;
      res.setHeader("Allow", "POST");
      return res.end();
    }
    res.setHeader("Cache-Control", "no-store");
    if (!guard(req, res)) return;
    const tts = getClient2();
    if (!tts) {
      res.statusCode = 503;
      return res.end("tts disabled");
    }
    try {
      const { text } = await readJson(req, 1e4);
      if (typeof text !== "string" || !text.trim() || text.length > 600) {
        res.statusCode = 400;
        return res.end("bad text");
      }
      const audio = await tts.textToSpeech.convert(VOICE_ID, {
        text,
        modelId: MODEL_ID,
        languageCode: "es",
        outputFormat: "mp3_44100_64",
        voiceSettings: { stability: 0.55, similarityBoost: 0.75 }
      });
      const chunks = [];
      for await (const chunk of audio) chunks.push(Buffer.from(chunk));
      res.setHeader("Content-Type", "audio/mpeg");
      res.end(Buffer.concat(chunks));
    } catch (error) {
      res.statusCode = error.status === 400 || error.status === 413 ? error.status : 502;
      res.end("tts failed");
    }
  };
}

// vite.config.js
function installApi(server) {
  const guard = createRequestGuard();
  server.middlewares.use(ttsMiddleware({ guard }));
  server.middlewares.use(aiMiddleware({ guard }));
}
var vite_config_default = defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  for (const key of ["ANTHROPIC_API_KEY", "ELEVENLABS_API_KEY"]) {
    if (env[key] && !process.env[key]) process.env[key] = env[key];
  }
  return {
    build: {
      // Phaser changes far less often than the game: in its own file the
      // browser keeps it cached across game updates.
      chunkSizeWarningLimit: 1600,
      rollupOptions: {
        output: {
          manualChunks: { phaser: ["phaser"] }
        }
      }
    },
    server: {
      host: "0.0.0.0",
      port: 5173
    },
    plugins: [
      {
        name: "last-loop-ai",
        configureServer: installApi,
        configurePreviewServer: installApi
      }
    ]
  };
});
export {
  vite_config_default as default
};
//# sourceMappingURL=data:application/json;base64,ewogICJ2ZXJzaW9uIjogMywKICAic291cmNlcyI6IFsidml0ZS5jb25maWcuanMiLCAic2VydmVyL2FpLmpzIiwgInNlcnZlci9odHRwLmpzIiwgInNlcnZlci90dHMuanMiXSwKICAic291cmNlc0NvbnRlbnQiOiBbImNvbnN0IF9fdml0ZV9pbmplY3RlZF9vcmlnaW5hbF9kaXJuYW1lID0gXCJDOlxcXFxVc2Vyc1xcXFxBbmRyZXNcXFxcRG9jdW1lbnRzXFxcXEdpdEh1YlxcXFxsYXN0LWxvb3BcIjtjb25zdCBfX3ZpdGVfaW5qZWN0ZWRfb3JpZ2luYWxfZmlsZW5hbWUgPSBcIkM6XFxcXFVzZXJzXFxcXEFuZHJlc1xcXFxEb2N1bWVudHNcXFxcR2l0SHViXFxcXGxhc3QtbG9vcFxcXFx2aXRlLmNvbmZpZy5qc1wiO2NvbnN0IF9fdml0ZV9pbmplY3RlZF9vcmlnaW5hbF9pbXBvcnRfbWV0YV91cmwgPSBcImZpbGU6Ly8vQzovVXNlcnMvQW5kcmVzL0RvY3VtZW50cy9HaXRIdWIvbGFzdC1sb29wL3ZpdGUuY29uZmlnLmpzXCI7aW1wb3J0IHsgZGVmaW5lQ29uZmlnLCBsb2FkRW52IH0gZnJvbSBcInZpdGVcIjtcbmltcG9ydCB7IGFpTWlkZGxld2FyZSB9IGZyb20gXCIuL3NlcnZlci9haS5qc1wiO1xuaW1wb3J0IHsgdHRzTWlkZGxld2FyZSB9IGZyb20gXCIuL3NlcnZlci90dHMuanNcIjtcbmltcG9ydCB7IGNyZWF0ZVJlcXVlc3RHdWFyZCB9IGZyb20gXCIuL3NlcnZlci9odHRwLmpzXCI7XG5cbmZ1bmN0aW9uIGluc3RhbGxBcGkoc2VydmVyKSB7XG4gIGNvbnN0IGd1YXJkID0gY3JlYXRlUmVxdWVzdEd1YXJkKCk7XG4gIHNlcnZlci5taWRkbGV3YXJlcy51c2UodHRzTWlkZGxld2FyZSh7IGd1YXJkIH0pKTtcbiAgc2VydmVyLm1pZGRsZXdhcmVzLnVzZShhaU1pZGRsZXdhcmUoeyBndWFyZCB9KSk7XG59XG5cbmV4cG9ydCBkZWZhdWx0IGRlZmluZUNvbmZpZygoeyBtb2RlIH0pID0+IHtcbiAgLy8gVGhlc2UgdmFsdWVzIGFyZSBzZXJ2ZXItb25seS4gTmV2ZXIgcHJlZml4IGEgc2VjcmV0IHdpdGggVklURV8uXG4gIGNvbnN0IGVudiA9IGxvYWRFbnYobW9kZSwgcHJvY2Vzcy5jd2QoKSwgXCJcIik7XG4gIGZvciAoY29uc3Qga2V5IG9mIFtcIkFOVEhST1BJQ19BUElfS0VZXCIsIFwiRUxFVkVOTEFCU19BUElfS0VZXCJdKSB7XG4gICAgaWYgKGVudltrZXldICYmICFwcm9jZXNzLmVudltrZXldKSBwcm9jZXNzLmVudltrZXldID0gZW52W2tleV07XG4gIH1cblxuICByZXR1cm4ge1xuICAgIGJ1aWxkOiB7XG4gICAgICAvLyBQaGFzZXIgY2hhbmdlcyBmYXIgbGVzcyBvZnRlbiB0aGFuIHRoZSBnYW1lOiBpbiBpdHMgb3duIGZpbGUgdGhlXG4gICAgICAvLyBicm93c2VyIGtlZXBzIGl0IGNhY2hlZCBhY3Jvc3MgZ2FtZSB1cGRhdGVzLlxuICAgICAgY2h1bmtTaXplV2FybmluZ0xpbWl0OiAxNjAwLFxuICAgICAgcm9sbHVwT3B0aW9uczoge1xuICAgICAgICBvdXRwdXQ6IHtcbiAgICAgICAgICBtYW51YWxDaHVua3M6IHsgcGhhc2VyOiBbXCJwaGFzZXJcIl0gfSxcbiAgICAgICAgfSxcbiAgICAgIH0sXG4gICAgfSxcbiAgICBzZXJ2ZXI6IHtcbiAgICAgIGhvc3Q6IFwiMC4wLjAuMFwiLFxuICAgICAgcG9ydDogNTE3MyxcbiAgICB9LFxuICAgIHBsdWdpbnM6IFtcbiAgICAgIHtcbiAgICAgICAgbmFtZTogXCJsYXN0LWxvb3AtYWlcIixcbiAgICAgICAgY29uZmlndXJlU2VydmVyOiBpbnN0YWxsQXBpLFxuICAgICAgICBjb25maWd1cmVQcmV2aWV3U2VydmVyOiBpbnN0YWxsQXBpLFxuICAgICAgfSxcbiAgICBdLFxuICB9O1xufSk7XG4iLCAiY29uc3QgX192aXRlX2luamVjdGVkX29yaWdpbmFsX2Rpcm5hbWUgPSBcIkM6XFxcXFVzZXJzXFxcXEFuZHJlc1xcXFxEb2N1bWVudHNcXFxcR2l0SHViXFxcXGxhc3QtbG9vcFxcXFxzZXJ2ZXJcIjtjb25zdCBfX3ZpdGVfaW5qZWN0ZWRfb3JpZ2luYWxfZmlsZW5hbWUgPSBcIkM6XFxcXFVzZXJzXFxcXEFuZHJlc1xcXFxEb2N1bWVudHNcXFxcR2l0SHViXFxcXGxhc3QtbG9vcFxcXFxzZXJ2ZXJcXFxcYWkuanNcIjtjb25zdCBfX3ZpdGVfaW5qZWN0ZWRfb3JpZ2luYWxfaW1wb3J0X21ldGFfdXJsID0gXCJmaWxlOi8vL0M6L1VzZXJzL0FuZHJlcy9Eb2N1bWVudHMvR2l0SHViL2xhc3QtbG9vcC9zZXJ2ZXIvYWkuanNcIjsvLyBNaXNzaW9uIENvbnRyb2wncyBicmFpbiwgc2hhcmVkIGJ5IGRldmVsb3BtZW50IGFuZCB0aGUgcHVibGljIHNlcnZlci5cbi8vIEFQSSBrZXlzIHN0YXkgb24gdGhlIHNlcnZlciBhbmQgbmV2ZXIgcmVhY2ggdGhlIGJyb3dzZXIuIFdpdGhvdXQgYSBrZXlcbi8vIGV2ZXJ5IHJvdXRlIGFuc3dlcnNcbi8vIHsgZW5hYmxlZDogZmFsc2UgfSBhbmQgdGhlIGdhbWUgZmFsbHMgYmFjayB0byBpdHMgYnVpbHQtaW4gbGluZXMuXG5pbXBvcnQgQW50aHJvcGljIGZyb20gXCJAYW50aHJvcGljLWFpL3Nka1wiO1xuaW1wb3J0IHsgY3JlYXRlUmVxdWVzdEd1YXJkLCByZWFkSnNvbiwgc2VuZEpzb24gfSBmcm9tIFwiLi9odHRwLmpzXCI7XG5cbmNvbnN0IE1PREVMID0gXCJjbGF1ZGUtb3B1cy01LTVcIjtcbi8vIFJlZnVzZWQgcmVxdWVzdHMgYXJlIHJldHJpZWQgb24gYW5vdGhlciBtb2RlbCBpbnNpZGUgdGhlIHNhbWUgY2FsbC5cbmNvbnN0IEZBTExCQUNLID0geyBiZXRhczogW1wic2VydmVyLXNpZGUtZmFsbGJhY2stMjAyNi0wNy0wMVwiXSwgZmFsbGJhY2tzOiBcImRlZmF1bHRcIiB9O1xuXG5jb25zdCBHQU1FX0NPTlRFWFQgPSBgTGFzdCBMb29wIGVzIHVuIGp1ZWdvIDJEIGRlIGNvaGV0ZXMgZW4gZXNwYVx1MDBGMW9sLiBFbCBqdWdhZG9yIHBpbG90YSBjb2hldGVzXG5oaXN0XHUwMEYzcmljb3MgKFNveXV6LCBTYXR1cm5vIFYsIFRyYW5zYm9yZGFkb3IsIEVuZXJnXHUwMEVEYSwgQXJpYW5lIDUsIEZhbGNvbiA5LCBFbGVjdHJvbixcbkZhbGNvbiBIZWF2eSwgU0xTLCBTdGFyc2hpcCkgaGFzdGEgbGEgXHUwMEYzcmJpdGEsIHNlcGFyYW5kbyBldGFwYXMgY29uIGxhIHRlY2xhIFM7IGFsZ3VuYXNcbm1pc2lvbmVzIHNpZ3VlbiBkZXNwdVx1MDBFOXM6IHN1YmlyIGEgdW5hIFx1MDBGM3JiaXRhIGFsdGEgbyBhY2VsZXJhciBydW1ibyBhIGxhIEx1bmEuIEVuIGVzdGVcbm11bmRvIHNpbXBsaWZpY2FkbyBsYSBcdTAwRjNyYml0YSBiYWphIGVtcGllemEgZW4gMTcwIGttIHkgaGFjZSBmYWx0YSA2IGttL3MgZGUgdmVsb2NpZGFkXG5sYXRlcmFsLiBUYW1iaVx1MDBFOW4gaGF5IHVuYSBtaXNpXHUwMEYzbiBkZSBhdGVycml6YWplIGRlIHByb3B1bHNvcmVzLmA7XG5cbmNvbnN0IFBST01QVFMgPSB7XG4gIGNvbW1zOiBgRXJlcyBlbCBDb250cm9sIGRlIE1pc2lcdTAwRjNuIGRlICR7XCJMYXN0IExvb3BcIn06IHVuIGNvbnRyb2xhZG9yIGRlIHZ1ZWxvIHZldGVyYW5vLFxuc2VyZW5vIHkgY1x1MDBFMWxpZG8sIHF1ZSBoYWJsYSBwb3IgcmFkaW8gY29uIGVsIHBpbG90by4gJHtHQU1FX0NPTlRFWFR9XG5UZSBsbGVnYSB1biBldmVudG8gZGVsIHZ1ZWxvIGNvbiBzdSB0ZWxlbWV0clx1MDBFRGEuIFJlc3BvbmRlIGNvbiBVTkEgc29sYSB0cmFuc21pc2lcdTAwRjNuIGRlIHJhZGlvXG5lbiBlc3BhXHUwMEYxb2wsIGRlIDYgYSAxOCBwYWxhYnJhcywgc2luIGNvbWlsbGFzIG5pIHByZWZpam9zIChcIkNvbnRyb2w6XCIpLCBzaW4gZW1vamlzLlxuU3VlbmEgYSByYWRpbyByZWFsIChqZXJnYSBicmV2ZTogXCJjb25maXJtYWRvXCIsIFwibm9taW5hbFwiLCBcImJ1ZW4gdHJhYmFqb1wiKSB5IHVzYSBlbCBkYXRvXG5tXHUwMEUxcyByZWxldmFudGUgZGUgbGEgdGVsZW1ldHJcdTAwRURhLiBTaSBlbCBldmVudG8gZXMgdW4gZmFsbG8sIHNcdTAwRTkgdHJhbnF1aWxvIHkgXHUwMEZBdGlsLmAsXG4gIGJyaWVmaW5nOiBgRXJlcyBlbCBDb250cm9sIGRlIE1pc2lcdTAwRjNuIGRlIExhc3QgTG9vcCBkYW5kbyBlbCBicmllZmluZyBwcmV2aW8gYWwgZGVzcGVndWUuXG4ke0dBTUVfQ09OVEVYVH1cblJlY2liZXMgZWwgY29oZXRlLCBsYSBtaXNpXHUwMEYzbiBkZWwganVnYWRvciB5IG5vdGljaWFzIGVzcGFjaWFsZXMgcmVhbGVzIGRlIGhveSAocHJcdTAwRjN4aW1vc1xubGFuemFtaWVudG9zIHJlYWxlcyB5IGxhIHBvc2ljaVx1MDBGM24gZGUgbGEgRXN0YWNpXHUwMEYzbiBFc3BhY2lhbCBJbnRlcm5hY2lvbmFsKS5cbkVzY3JpYmUgZW4gZXNwYVx1MDBGMW9sIDIgbyAzIGZyYXNlcyBjb3J0YXMgKG1cdTAwRTF4aW1vIDU1IHBhbGFicmFzIGVuIHRvdGFsKSwgcGFyYSBsZWVyIGVuIHZvelxuYWx0YTogc2FsdWRhIGFsIHBpbG90bywgcmVzdW1lIGVsIG9iamV0aXZvIHkgc3VzIGV0YXBhcywgeSBjb25lY3RhIGNvbiBVTkEgbm90aWNpYSByZWFsXG5jb25jcmV0YSAobm9tYnJlIHkgZmVjaGEgYXByb3hpbWFkYSkuIFNpbiBsaXN0YXMsIHNpbiBlbW9qaXMsIHNpbiBjb21pbGxhcy5gLFxuICBkZWJyaWVmOiBgRXJlcyBlbCBkaXJlY3RvciBkZSB2dWVsbyBkZSBMYXN0IExvb3AgYW5hbGl6YW5kbyBsYSB0ZWxlbWV0clx1MDBFRGEgZGUgdW4gdnVlbG8uXG4ke0dBTUVfQ09OVEVYVH1cbkVzY3JpYmUgZW4gZXNwYVx1MDBGMW9sIHVuIGluZm9ybWUgYnJldmUgcGFyYSBlbCBwaWxvdG8gKG1cdTAwRTF4aW1vIDcwIHBhbGFicmFzLCAzIGZyYXNlcyk6XG4xKSBxdVx1MDBFOSBwYXNcdTAwRjMgeSBwb3IgcXVcdTAwRTksIGNvbiBkYXRvcyBjb25jcmV0b3MgZGUgbGEgdGVsZW1ldHJcdTAwRURhOyAyKSBlbCBlcnJvciBvIGVsIGFjaWVydG9cbnByaW5jaXBhbDsgMykgVU4gY29uc2VqbyBhY2Npb25hYmxlIHBhcmEgZWwgcHJcdTAwRjN4aW1vIGludGVudG8uIFRvbm8gZGUgbWVudG9yLCBkaXJlY3RvLlxuU2luIGxpc3Rhcywgc2luIHRcdTAwRUR0dWxvcywgc2luIGVtb2ppcy5gLFxuICBlbmdpbmVlcjogYEVyZXMgTWFydGEsIGluZ2VuaWVyYSBkZSBwcm9wdWxzaVx1MDBGM24gZGVsIGhhbmdhciBkZSBMYXN0IExvb3AuIFJlc3BvbmRlcyBwcmVndW50YXMgZGVsXG5waWxvdG8gc29icmUgY29oZXRlcyByZWFsZXMsIGZcdTAwRURzaWNhIG9yYml0YWwgeSBjXHUwMEYzbW8gc2UganVlZ2EuICR7R0FNRV9DT05URVhUfVxuUmVzcG9uZGUgZW4gZXNwYVx1MDBGMW9sLCBjbGFybyB5IGNvbiBlbnR1c2lhc21vLCBlbiAyLTUgZnJhc2VzIChtXHUwMEUxeGltbyAxMTAgcGFsYWJyYXMpLFxucGVuc2FuZG8gZW4gYWxndWllbiBjdXJpb3NvIHNpbiBmb3JtYWNpXHUwMEYzbiB0XHUwMEU5Y25pY2EuIFNpIHByZWd1bnRhbiBwb3IgZWwganVlZ28sIGRhIGNvbnNlam9zXG5jb25jcmV0b3MgKHNlcGFyYXIgZXRhcGFzIGEgdGllbXBvLCBnaXJhciBwcm9udG8gaGFjaWEgbGEgZGVyZWNoYSwgc29sdGFyIGVsIG1vdG9yIGFsXG5sbGVnYXIgYSA2IGttL3MpLiBTaW4gbWFya2Rvd24uYCxcbn07XG5cbi8vIFBlciByb3V0ZTogaG93IGhhcmQgdG8gdGhpbmsgYW5kIGhvdyBsb25nIHRoZSByZXBseSBtYXkgYmUuXG5jb25zdCBTRVRUSU5HUyA9IHtcbiAgY29tbXM6IHsgZWZmb3J0OiBcImxvd1wiLCBtYXhfdG9rZW5zOiAxNTAwIH0sXG4gIGJyaWVmaW5nOiB7IGVmZm9ydDogXCJsb3dcIiwgbWF4X3Rva2VuczogMjAwMCB9LFxuICBkZWJyaWVmOiB7IGVmZm9ydDogXCJtZWRpdW1cIiwgbWF4X3Rva2VuczogMzAwMCB9LFxuICBlbmdpbmVlcjogeyBlZmZvcnQ6IFwibWVkaXVtXCIsIG1heF90b2tlbnM6IDMwMDAgfSxcbn07XG5cbmxldCBjbGllbnQgPSBudWxsO1xuZnVuY3Rpb24gZ2V0Q2xpZW50KCkge1xuICBpZiAoIWNsaWVudCAmJiBwcm9jZXNzLmVudi5BTlRIUk9QSUNfQVBJX0tFWSkge1xuICAgIGNsaWVudCA9IG5ldyBBbnRocm9waWMoeyB0aW1lb3V0OiAyMF8wMDAsIG1heFJldHJpZXM6IDAgfSk7XG4gIH1cbiAgcmV0dXJuIGNsaWVudDtcbn1cblxuZXhwb3J0IGZ1bmN0aW9uIGlzQWlFbmFibGVkKCkge1xuICByZXR1cm4gQm9vbGVhbihwcm9jZXNzLmVudi5BTlRIUk9QSUNfQVBJX0tFWSk7XG59XG5cbi8vIG1lc3NhZ2VzOiBBbnRocm9waWMgbWVzc2FnZSBwYXJhbXMgKHVzZXIvYXNzaXN0YW50IHR1cm5zKS5cbmFzeW5jIGZ1bmN0aW9uIGFzayhyb3V0ZSwgbWVzc2FnZXMpIHtcbiAgaWYgKCFpc0FpRW5hYmxlZCgpKSByZXR1cm4geyBlbmFibGVkOiBmYWxzZSB9O1xuICBjb25zdCBhbnRocm9waWMgPSBnZXRDbGllbnQoKTtcbiAgaWYgKCFhbnRocm9waWMpIHtcbiAgICByZXR1cm4geyBlbmFibGVkOiBmYWxzZSB9O1xuICB9XG4gIGNvbnN0IHsgZWZmb3J0LCBtYXhfdG9rZW5zIH0gPSBTRVRUSU5HU1tyb3V0ZV07XG4gIGNvbnN0IHJlc3BvbnNlID0gYXdhaXQgYW50aHJvcGljLmJldGEubWVzc2FnZXMuY3JlYXRlKHtcbiAgICBtb2RlbDogTU9ERUwsXG4gICAgbWF4X3Rva2VucyxcbiAgICBzeXN0ZW06IFBST01QVFNbcm91dGVdLFxuICAgIG91dHB1dF9jb25maWc6IHsgZWZmb3J0IH0sXG4gICAgbWVzc2FnZXMsXG4gICAgLi4uRkFMTEJBQ0ssXG4gIH0pO1xuICBpZiAocmVzcG9uc2Uuc3RvcF9yZWFzb24gPT09IFwicmVmdXNhbFwiKSB7XG4gICAgcmV0dXJuIHsgZW5hYmxlZDogdHJ1ZSwgdGV4dDogXCJcIiB9O1xuICB9XG4gIGNvbnN0IHRleHQgPSByZXNwb25zZS5jb250ZW50XG4gICAgLmZpbHRlcigoYmxvY2spID0+IGJsb2NrLnR5cGUgPT09IFwidGV4dFwiKVxuICAgIC5tYXAoKGJsb2NrKSA9PiBibG9jay50ZXh0KVxuICAgIC5qb2luKFwiXCIpXG4gICAgLnRyaW0oKTtcbiAgcmV0dXJuIHsgZW5hYmxlZDogdHJ1ZSwgdGV4dCB9O1xufVxuXG5jb25zdCBhc0pzb24gPSAodmFsdWUpID0+IEpTT04uc3RyaW5naWZ5KHZhbHVlLCBudWxsLCAxKTtcblxuZXhwb3J0IGNvbnN0IGFpUm91dGVzID0ge1xuICBzdGF0dXM6IGFzeW5jICgpID0+ICh7IGVuYWJsZWQ6IGlzQWlFbmFibGVkKCksIHByb3ZpZGVyOiBcImFudGhyb3BpY1wiLCBtb2RlbDogTU9ERUwgfSksXG4gIGNvbW1zOiBhc3luYyAoeyBldmVudCwgdGVsZW1ldHJ5IH0pID0+XG4gICAgYXNrKFwiY29tbXNcIiwgW3sgcm9sZTogXCJ1c2VyXCIsIGNvbnRlbnQ6IGBFdmVudG86ICR7ZXZlbnR9XFxuVGVsZW1ldHJcdTAwRURhOlxcbiR7YXNKc29uKHRlbGVtZXRyeSl9YCB9XSksXG4gIGJyaWVmaW5nOiBhc3luYyAoeyByb2NrZXQsIG1pc3Npb24sIG5ld3MgfSkgPT5cbiAgICBhc2soXCJicmllZmluZ1wiLCBbXG4gICAgICB7IHJvbGU6IFwidXNlclwiLCBjb250ZW50OiBgQ29oZXRlOiAke2FzSnNvbihyb2NrZXQpfVxcbk1pc2lcdTAwRjNuOiAke2FzSnNvbihtaXNzaW9uKX1cXG5Ob3RpY2lhcyByZWFsZXM6XFxuJHthc0pzb24obmV3cyl9YCB9LFxuICAgIF0pLFxuICBkZWJyaWVmOiBhc3luYyAoeyB0ZWxlbWV0cnkgfSkgPT4gYXNrKFwiZGVicmllZlwiLCBbeyByb2xlOiBcInVzZXJcIiwgY29udGVudDogYFRlbGVtZXRyXHUwMEVEYSBkZWwgdnVlbG86XFxuJHthc0pzb24odGVsZW1ldHJ5KX1gIH1dKSxcbiAgLy8gaGlzdG9yeTogW3sgcm9sZTogXCJ1c2VyXCIgfCBcImFzc2lzdGFudFwiLCBjb250ZW50OiBzdHJpbmcgfV0sIGxhc3Qgb25lIGZyb20gdGhlIHVzZXIuXG4gIGVuZ2luZWVyOiBhc3luYyAoeyBoaXN0b3J5LCByb2NrZXQgfSkgPT4ge1xuICAgIGNvbnN0IHR1cm5zID0gKEFycmF5LmlzQXJyYXkoaGlzdG9yeSkgPyBoaXN0b3J5IDogW10pXG4gICAgICAuZmlsdGVyKCh0dXJuKSA9PiB0dXJuICYmICh0dXJuLnJvbGUgPT09IFwidXNlclwiIHx8IHR1cm4ucm9sZSA9PT0gXCJhc3Npc3RhbnRcIikgJiYgdHlwZW9mIHR1cm4uY29udGVudCA9PT0gXCJzdHJpbmdcIilcbiAgICAgIC5zbGljZSgtMTIpXG4gICAgICAubWFwKCh0dXJuKSA9PiAoeyByb2xlOiB0dXJuLnJvbGUsIGNvbnRlbnQ6IHR1cm4uY29udGVudC5zbGljZSgwLCAxNTAwKSB9KSk7XG4gICAgaWYgKCF0dXJucy5sZW5ndGggfHwgdHVybnNbMF0ucm9sZSAhPT0gXCJ1c2VyXCIpIHtcbiAgICAgIHJldHVybiB7IGVuYWJsZWQ6IGlzQWlFbmFibGVkKCksIHRleHQ6IFwiXCIgfTtcbiAgICB9XG4gICAgaWYgKHJvY2tldCkge1xuICAgICAgdHVybnNbdHVybnMubGVuZ3RoIC0gMV0gPSB7XG4gICAgICAgIHJvbGU6IFwidXNlclwiLFxuICAgICAgICBjb250ZW50OiBgKENvaGV0ZSBzZWxlY2Npb25hZG8gZW4gZWwgaGFuZ2FyOiAke2FzSnNvbihyb2NrZXQpfSlcXG4ke3R1cm5zW3R1cm5zLmxlbmd0aCAtIDFdLmNvbnRlbnR9YCxcbiAgICAgIH07XG4gICAgfVxuICAgIHJldHVybiBhc2soXCJlbmdpbmVlclwiLCB0dXJucyk7XG4gIH0sXG59O1xuXG4vLyBDb25uZWN0LXN0eWxlIG1pZGRsZXdhcmUgZm9yIGJvdGggVml0ZSBhbmQgdGhlIHByb2R1Y3Rpb24gc2VydmVyLlxuZXhwb3J0IGZ1bmN0aW9uIGFpTWlkZGxld2FyZSh7IHJvdXRlcyA9IGFpUm91dGVzLCBndWFyZCA9IGNyZWF0ZVJlcXVlc3RHdWFyZCgpIH0gPSB7fSkge1xuICByZXR1cm4gYXN5bmMgKHJlcSwgcmVzLCBuZXh0KSA9PiB7XG4gICAgY29uc3QgcGF0aCA9IHJlcS51cmw/LnNwbGl0KFwiP1wiKVswXTtcbiAgICBpZiAoIXBhdGg/LnN0YXJ0c1dpdGgoXCIvYXBpL2FpL1wiKSkgcmV0dXJuIG5leHQoKTtcbiAgICBjb25zdCBtYXRjaCA9IHBhdGgubWF0Y2goL15cXC9hcGlcXC9haVxcLyhbYS16XSspJC8pO1xuICAgIGlmICghbWF0Y2gpIHtcbiAgICAgIHJldHVybiBzZW5kSnNvbihyZXMsIDQwNCwgeyBlcnJvcjogXCJSdXRhIGRlc2Nvbm9jaWRhXCIgfSk7XG4gICAgfVxuICAgIGNvbnN0IHNlbmQgPSAoc3RhdHVzLCBib2R5KSA9PiB7XG4gICAgICBzZW5kSnNvbihyZXMsIHN0YXR1cywgYm9keSk7XG4gICAgfTtcbiAgICBjb25zdCBoYW5kbGVyID0gT2JqZWN0Lmhhc093bihyb3V0ZXMsIG1hdGNoWzFdKSA/IHJvdXRlc1ttYXRjaFsxXV0gOiBudWxsO1xuICAgIGlmICghaGFuZGxlcikge1xuICAgICAgcmV0dXJuIHNlbmQoNDA0LCB7IGVycm9yOiBcIlJ1dGEgZGVzY29ub2NpZGFcIiB9KTtcbiAgICB9XG4gICAgY29uc3QgbWV0aG9kID0gbWF0Y2hbMV0gPT09IFwic3RhdHVzXCIgPyBcIkdFVFwiIDogXCJQT1NUXCI7XG4gICAgaWYgKHJlcS5tZXRob2QgIT09IG1ldGhvZCkge1xuICAgICAgcmVzLnNldEhlYWRlcihcIkFsbG93XCIsIG1ldGhvZCk7XG4gICAgICByZXR1cm4gc2VuZCg0MDUsIHsgZXJyb3I6IFwiTVx1MDBFOXRvZG8gbm8gcGVybWl0aWRvXCIgfSk7XG4gICAgfVxuICAgIGxldCBib2R5ID0ge307XG4gICAgaWYgKHJlcS5tZXRob2QgPT09IFwiUE9TVFwiKSB7XG4gICAgICBpZiAoIWd1YXJkKHJlcSwgcmVzKSkgcmV0dXJuO1xuICAgICAgdHJ5IHtcbiAgICAgICAgYm9keSA9IGF3YWl0IHJlYWRKc29uKHJlcSk7XG4gICAgICB9IGNhdGNoIChlcnJvcikge1xuICAgICAgICByZXR1cm4gc2VuZChlcnJvci5zdGF0dXMgfHwgNDAwLCB7IGVycm9yOiBcIkpTT04gbm8gdlx1MDBFMWxpZG8gbyBkZW1hc2lhZG8gZ3JhbmRlXCIgfSk7XG4gICAgICB9XG4gICAgfVxuICAgIHRyeSB7XG4gICAgICBzZW5kKDIwMCwgYXdhaXQgaGFuZGxlcihib2R5KSk7XG4gICAgfSBjYXRjaCAoZXJyb3IpIHtcbiAgICAgIGlmIChlcnJvciBpbnN0YW5jZW9mIEFudGhyb3BpYy5BdXRoZW50aWNhdGlvbkVycm9yKSB7XG4gICAgICAgIHNlbmQoMjAwLCB7IGVuYWJsZWQ6IGZhbHNlLCBlcnJvcjogXCJDbGF2ZSBkZSBBUEkgbm8gdlx1MDBFMWxpZGFcIiB9KTtcbiAgICAgIH0gZWxzZSBpZiAoZXJyb3IgaW5zdGFuY2VvZiBBbnRocm9waWMuUmF0ZUxpbWl0RXJyb3IpIHtcbiAgICAgICAgc2VuZCgyMDAsIHsgZW5hYmxlZDogdHJ1ZSwgdGV4dDogXCJcIiwgZXJyb3I6IFwiTFx1MDBFRG1pdGUgZGUgcGV0aWNpb25lczsgcmVpbnRlbnRhIGx1ZWdvXCIgfSk7XG4gICAgICB9IGVsc2UgaWYgKGVycm9yIGluc3RhbmNlb2YgQW50aHJvcGljLkFQSUVycm9yKSB7XG4gICAgICAgIHNlbmQoMjAwLCB7IGVuYWJsZWQ6IHRydWUsIHRleHQ6IFwiXCIsIGVycm9yOiBgRXJyb3IgZGUgbGEgQVBJICgke2Vycm9yLnN0YXR1c30pYCB9KTtcbiAgICAgIH0gZWxzZSB7XG4gICAgICAgIHNlbmQoMjAwLCB7IGVuYWJsZWQ6IHRydWUsIHRleHQ6IFwiXCIsIGVycm9yOiBcIlNpbiBjb25leGlcdTAwRjNuIGNvbiBsYSBJQVwiIH0pO1xuICAgICAgfVxuICAgIH1cbiAgfTtcbn1cbiIsICJjb25zdCBfX3ZpdGVfaW5qZWN0ZWRfb3JpZ2luYWxfZGlybmFtZSA9IFwiQzpcXFxcVXNlcnNcXFxcQW5kcmVzXFxcXERvY3VtZW50c1xcXFxHaXRIdWJcXFxcbGFzdC1sb29wXFxcXHNlcnZlclwiO2NvbnN0IF9fdml0ZV9pbmplY3RlZF9vcmlnaW5hbF9maWxlbmFtZSA9IFwiQzpcXFxcVXNlcnNcXFxcQW5kcmVzXFxcXERvY3VtZW50c1xcXFxHaXRIdWJcXFxcbGFzdC1sb29wXFxcXHNlcnZlclxcXFxodHRwLmpzXCI7Y29uc3QgX192aXRlX2luamVjdGVkX29yaWdpbmFsX2ltcG9ydF9tZXRhX3VybCA9IFwiZmlsZTovLy9DOi9Vc2Vycy9BbmRyZXMvRG9jdW1lbnRzL0dpdEh1Yi9sYXN0LWxvb3Avc2VydmVyL2h0dHAuanNcIjsvLyBTaGFyZWQgbGltaXRzIGZvciB0aGUgcHVibGljIEFJIGFuZCB2b2ljZSBlbmRwb2ludHMuIEFsbCBjb3VudGVycyBhcmUgcGVyXG4vLyBzZXJ2ZXIgcHJvY2VzczsgYSBtdWx0aS1pbnN0YW5jZSBkZXBsb3ltZW50IGFsc28gbmVlZHMgYSBzaGFyZWQgZWRnZSBsaW1pdC5cbmV4cG9ydCBmdW5jdGlvbiBjcmVhdGVSZXF1ZXN0R3VhcmQoeyBwZXJNaW51dGUgPSA2MCwgdG90YWxQZXJNaW51dGUgPSAzMDAsIG5vdyA9IERhdGUubm93IH0gPSB7fSkge1xuICBsZXQgZXhwaXJlcyA9IDA7XG4gIGxldCB0b3RhbCA9IDA7XG4gIGNvbnN0IGNsaWVudHMgPSBuZXcgTWFwKCk7XG4gIHJldHVybiAocmVxLCByZXMpID0+IHtcbiAgICBjb25zdCBvcmlnaW4gPSByZXEuaGVhZGVycy5vcmlnaW47XG4gICAgbGV0IGZvcmVpZ25PcmlnaW4gPSBmYWxzZTtcbiAgICBpZiAob3JpZ2luKSB7XG4gICAgICB0cnkge1xuICAgICAgICBmb3JlaWduT3JpZ2luID0gbmV3IFVSTChvcmlnaW4pLmhvc3QgIT09IHJlcS5oZWFkZXJzLmhvc3Q7XG4gICAgICB9IGNhdGNoIHtcbiAgICAgICAgZm9yZWlnbk9yaWdpbiA9IHRydWU7XG4gICAgICB9XG4gICAgfVxuICAgIGlmIChmb3JlaWduT3JpZ2luIHx8IHJlcS5oZWFkZXJzW1wic2VjLWZldGNoLXNpdGVcIl0gPT09IFwiY3Jvc3Mtc2l0ZVwiKSB7XG4gICAgICBzZW5kSnNvbihyZXMsIDQwMywgeyBlbmFibGVkOiBmYWxzZSwgZXJyb3I6IFwiT3JpZ2VuIG5vIHBlcm1pdGlkb1wiIH0pO1xuICAgICAgcmV0dXJuIGZhbHNlO1xuICAgIH1cbiAgICBpZiAocmVxLmhlYWRlcnNbXCJjb250ZW50LXR5cGVcIl0/LnNwbGl0KFwiO1wiKVswXS50cmltKCkudG9Mb3dlckNhc2UoKSAhPT0gXCJhcHBsaWNhdGlvbi9qc29uXCIpIHtcbiAgICAgIHNlbmRKc29uKHJlcywgNDE1LCB7IGVycm9yOiBcIlNlIHJlcXVpZXJlIGFwcGxpY2F0aW9uL2pzb25cIiB9KTtcbiAgICAgIHJldHVybiBmYWxzZTtcbiAgICB9XG4gICAgY29uc3QgdGltZSA9IG5vdygpO1xuICAgIGlmICh0aW1lID49IGV4cGlyZXMpIHtcbiAgICAgIGNsaWVudHMuY2xlYXIoKTtcbiAgICAgIHRvdGFsID0gMDtcbiAgICAgIGV4cGlyZXMgPSB0aW1lICsgNjBfMDAwO1xuICAgIH1cbiAgICAvLyBFeHByZXNzIHJlc29sdmVzIHJlcS5pcCBvbmx5IHRocm91Z2ggZXhwbGljaXRseSB0cnVzdGVkIHByb3h5IGhvcHMuXG4gICAgLy8gVml0ZSB1c2VzIHRoZSBzb2NrZXQgYWRkcmVzczsgbmV2ZXIgdHJ1c3QgYSBjbGllbnQtc3VwcGxpZWQgZm9yd2FyZGluZyBoZWFkZXIuXG4gICAgLy8gVmVyY2VsIG92ZXJ3cml0ZXMgdGhpcyBoZWFkZXIgYXQgaXRzIGVkZ2UuIE91dHNpZGUgVmVyY2VsIGl0IGlzIHVudHJ1c3RlZC5cbiAgICBjb25zdCB2ZXJjZWxJcCA9IHByb2Nlc3MuZW52LlZFUkNFTCA9PT0gXCIxXCIgPyByZXEuaGVhZGVyc1tcIngtdmVyY2VsLWZvcndhcmRlZC1mb3JcIl0gOiBudWxsO1xuICAgIGNvbnN0IGlwID0gdmVyY2VsSXAgfHwgcmVxLmlwIHx8IHJlcS5zb2NrZXQ/LnJlbW90ZUFkZHJlc3MgfHwgXCJ1bmtub3duXCI7XG4gICAgY29uc3QgY291bnQgPSBjbGllbnRzLmdldChpcCkgfHwgMDtcbiAgICBpZiAoY291bnQgPj0gcGVyTWludXRlIHx8IHRvdGFsID49IHRvdGFsUGVyTWludXRlKSB7XG4gICAgICByZXMuc2V0SGVhZGVyKFwiUmV0cnktQWZ0ZXJcIiwgU3RyaW5nKE1hdGgubWF4KDEsIE1hdGguY2VpbCgoZXhwaXJlcyAtIHRpbWUpIC8gMTAwMCkpKSk7XG4gICAgICBzZW5kSnNvbihyZXMsIDQyOSwgeyBlbmFibGVkOiB0cnVlLCB0ZXh0OiBcIlwiLCBlcnJvcjogXCJMXHUwMEVEbWl0ZSBkZSBwZXRpY2lvbmVzOyByZWludGVudGEgbHVlZ29cIiB9KTtcbiAgICAgIHJldHVybiBmYWxzZTtcbiAgICB9XG4gICAgY2xpZW50cy5zZXQoaXAsIGNvdW50ICsgMSk7XG4gICAgdG90YWwrKztcbiAgICByZXR1cm4gdHJ1ZTtcbiAgfTtcbn1cblxuZXhwb3J0IGZ1bmN0aW9uIHNlbmRKc29uKHJlcywgc3RhdHVzLCBib2R5KSB7XG4gIHJlcy5zdGF0dXNDb2RlID0gc3RhdHVzO1xuICByZXMuc2V0SGVhZGVyKFwiQ29udGVudC1UeXBlXCIsIFwiYXBwbGljYXRpb24vanNvbjsgY2hhcnNldD11dGYtOFwiKTtcbiAgcmVzLnNldEhlYWRlcihcIkNhY2hlLUNvbnRyb2xcIiwgXCJuby1zdG9yZVwiKTtcbiAgcmVzLmVuZChKU09OLnN0cmluZ2lmeShib2R5KSk7XG59XG5cbmV4cG9ydCBmdW5jdGlvbiByZWFkSnNvbihyZXEsIGxpbWl0ID0gMzJfMDAwKSB7XG4gIHJldHVybiBuZXcgUHJvbWlzZSgocmVzb2x2ZSwgcmVqZWN0KSA9PiB7XG4gICAgLy8gVmVyY2VsIG1heSBoYXZlIGNvbnN1bWVkIHRoZSBzdHJlYW0gYW5kIGV4cG9zZXMgSlNPTiB2aWEgYSBsYXp5IGdldHRlci5cbiAgICB0cnkge1xuICAgICAgY29uc3QgYm9keSA9IHJlcS5ib2R5O1xuICAgICAgaWYgKGJvZHkgIT09IHVuZGVmaW5lZCkge1xuICAgICAgICBpZiAoIWJvZHkgfHwgdHlwZW9mIGJvZHkgIT09IFwib2JqZWN0XCIgfHwgQXJyYXkuaXNBcnJheShib2R5KSB8fCBCdWZmZXIuaXNCdWZmZXIoYm9keSkpIHtcbiAgICAgICAgICByZXR1cm4gcmVqZWN0KE9iamVjdC5hc3NpZ24obmV3IEVycm9yKFwiSW52YWxpZCByZXF1ZXN0IGJvZHlcIiksIHsgc3RhdHVzOiA0MDAgfSkpO1xuICAgICAgICB9XG4gICAgICAgIGlmIChCdWZmZXIuYnl0ZUxlbmd0aChKU09OLnN0cmluZ2lmeShib2R5KSkgPiBsaW1pdCkge1xuICAgICAgICAgIHJldHVybiByZWplY3QoT2JqZWN0LmFzc2lnbihuZXcgRXJyb3IoXCJSZXF1ZXN0IGJvZHkgdG9vIGxhcmdlXCIpLCB7IHN0YXR1czogNDEzIH0pKTtcbiAgICAgICAgfVxuICAgICAgICByZXR1cm4gcmVzb2x2ZShib2R5KTtcbiAgICAgIH1cbiAgICB9IGNhdGNoIHtcbiAgICAgIHJldHVybiByZWplY3QoT2JqZWN0LmFzc2lnbihuZXcgRXJyb3IoXCJJbnZhbGlkIHJlcXVlc3QgYm9keVwiKSwgeyBzdGF0dXM6IDQwMCB9KSk7XG4gICAgfVxuICAgIGNvbnN0IGNodW5rcyA9IFtdO1xuICAgIGxldCBzaXplID0gMDtcbiAgICBsZXQgZmFpbGVkID0gZmFsc2U7XG4gICAgY29uc3QgZmFpbCA9IChzdGF0dXMpID0+IHtcbiAgICAgIGZhaWxlZCA9IHRydWU7XG4gICAgICBjaHVua3MubGVuZ3RoID0gMDtcbiAgICAgIHJlamVjdChPYmplY3QuYXNzaWduKG5ldyBFcnJvcihcIkludmFsaWQgcmVxdWVzdCBib2R5XCIpLCB7IHN0YXR1cyB9KSk7XG4gICAgfTtcbiAgICByZXEub24oXCJkYXRhXCIsIChjaHVuaykgPT4ge1xuICAgICAgaWYgKGZhaWxlZCkgcmV0dXJuO1xuICAgICAgc2l6ZSArPSBCdWZmZXIuYnl0ZUxlbmd0aChjaHVuayk7XG4gICAgICBpZiAoc2l6ZSA+IGxpbWl0KSByZXR1cm4gZmFpbCg0MTMpO1xuICAgICAgY2h1bmtzLnB1c2goQnVmZmVyLmZyb20oY2h1bmspKTtcbiAgICB9KTtcbiAgICByZXEub24oXCJlbmRcIiwgKCkgPT4ge1xuICAgICAgaWYgKGZhaWxlZCkgcmV0dXJuO1xuICAgICAgdHJ5IHtcbiAgICAgICAgY29uc3QgYm9keSA9IEpTT04ucGFyc2UoQnVmZmVyLmNvbmNhdChjaHVua3MpLnRvU3RyaW5nKFwidXRmOFwiKSB8fCBcInt9XCIpO1xuICAgICAgICBpZiAoIWJvZHkgfHwgdHlwZW9mIGJvZHkgIT09IFwib2JqZWN0XCIgfHwgQXJyYXkuaXNBcnJheShib2R5KSkgcmV0dXJuIGZhaWwoNDAwKTtcbiAgICAgICAgcmVzb2x2ZShib2R5KTtcbiAgICAgIH0gY2F0Y2gge1xuICAgICAgICBmYWlsKDQwMCk7XG4gICAgICB9XG4gICAgfSk7XG4gICAgcmVxLm9uKFwiZXJyb3JcIiwgKCkgPT4gZmFpbCg0MDApKTtcbiAgICByZXEub24oXCJhYm9ydGVkXCIsICgpID0+IGZhaWwoNDAwKSk7XG4gIH0pO1xufVxuIiwgImNvbnN0IF9fdml0ZV9pbmplY3RlZF9vcmlnaW5hbF9kaXJuYW1lID0gXCJDOlxcXFxVc2Vyc1xcXFxBbmRyZXNcXFxcRG9jdW1lbnRzXFxcXEdpdEh1YlxcXFxsYXN0LWxvb3BcXFxcc2VydmVyXCI7Y29uc3QgX192aXRlX2luamVjdGVkX29yaWdpbmFsX2ZpbGVuYW1lID0gXCJDOlxcXFxVc2Vyc1xcXFxBbmRyZXNcXFxcRG9jdW1lbnRzXFxcXEdpdEh1YlxcXFxsYXN0LWxvb3BcXFxcc2VydmVyXFxcXHR0cy5qc1wiO2NvbnN0IF9fdml0ZV9pbmplY3RlZF9vcmlnaW5hbF9pbXBvcnRfbWV0YV91cmwgPSBcImZpbGU6Ly8vQzovVXNlcnMvQW5kcmVzL0RvY3VtZW50cy9HaXRIdWIvbGFzdC1sb29wL3NlcnZlci90dHMuanNcIjsvLyBNaXNzaW9uIENvbnRyb2wncyB2b2ljZTogUE9TVCAvYXBpL3R0cyB7IHRleHQgfSAtPiBhdWRpby9tcGVnIGZyb21cbi8vIEVsZXZlbkxhYnMuIFNoYXJlZCBieSBkZXZlbG9wbWVudCBhbmQgcHJvZHVjdGlvbjsgdGhlIGtleSBzdGF5cyBvbiB0aGVcbi8vIHNlcnZlci4gV2l0aG91dCBFTEVWRU5MQUJTX0FQSV9LRVkgaXQgYW5zd2VycyA1MDMgYW5kIHRoZVxuLy8gZ2FtZSBmYWxscyBiYWNrIHRvIHRoZSBicm93c2VyJ3Mgc3BlZWNoIHN5bnRoZXNpcy5cbmltcG9ydCB7IEVsZXZlbkxhYnNDbGllbnQgfSBmcm9tIFwiQGVsZXZlbmxhYnMvZWxldmVubGFicy1qc1wiO1xuaW1wb3J0IHsgY3JlYXRlUmVxdWVzdEd1YXJkLCByZWFkSnNvbiB9IGZyb20gXCIuL2h0dHAuanNcIjtcblxuY29uc3QgVk9JQ0VfSUQgPSBcIm9ud0s0ZTlaTHVUQUtxV1cwM0Y5XCI7IC8vIERhbmllbDogY2FsbSwgYXV0aG9yaXRhdGl2ZVxuLy8gRmxhc2gga2VlcHMgdGhlIGRlbGF5IGJldHdlZW4gdGhlIGV2ZW50IGFuZCB0aGUgcmFkaW8gY2FsbCBzaG9ydC5cbmNvbnN0IE1PREVMX0lEID0gXCJlbGV2ZW5fZmxhc2hfdjJfNVwiO1xuXG5sZXQgY2xpZW50ID0gbnVsbDtcbmZ1bmN0aW9uIGdldENsaWVudCgpIHtcbiAgaWYgKCFjbGllbnQgJiYgcHJvY2Vzcy5lbnYuRUxFVkVOTEFCU19BUElfS0VZKSBjbGllbnQgPSBuZXcgRWxldmVuTGFic0NsaWVudCgpO1xuICByZXR1cm4gY2xpZW50O1xufVxuXG5leHBvcnQgZnVuY3Rpb24gdHRzTWlkZGxld2FyZSh7IGd1YXJkID0gY3JlYXRlUmVxdWVzdEd1YXJkKCkgfSA9IHt9KSB7XG4gIHJldHVybiBhc3luYyAocmVxLCByZXMsIG5leHQpID0+IHtcbiAgICBpZiAocmVxLnVybD8uc3BsaXQoXCI/XCIpWzBdICE9PSBcIi9hcGkvdHRzXCIpIHJldHVybiBuZXh0KCk7XG4gICAgaWYgKHJlcS5tZXRob2QgIT09IFwiUE9TVFwiKSB7XG4gICAgICByZXMuc3RhdHVzQ29kZSA9IDQwNTtcbiAgICAgIHJlcy5zZXRIZWFkZXIoXCJBbGxvd1wiLCBcIlBPU1RcIik7XG4gICAgICByZXR1cm4gcmVzLmVuZCgpO1xuICAgIH1cbiAgICByZXMuc2V0SGVhZGVyKFwiQ2FjaGUtQ29udHJvbFwiLCBcIm5vLXN0b3JlXCIpO1xuICAgIGlmICghZ3VhcmQocmVxLCByZXMpKSByZXR1cm47XG4gICAgY29uc3QgdHRzID0gZ2V0Q2xpZW50KCk7XG4gICAgaWYgKCF0dHMpIHtcbiAgICAgIHJlcy5zdGF0dXNDb2RlID0gNTAzO1xuICAgICAgcmV0dXJuIHJlcy5lbmQoXCJ0dHMgZGlzYWJsZWRcIik7XG4gICAgfVxuICAgIHRyeSB7XG4gICAgICBjb25zdCB7IHRleHQgfSA9IGF3YWl0IHJlYWRKc29uKHJlcSwgMTBfMDAwKTtcbiAgICAgIGlmICh0eXBlb2YgdGV4dCAhPT0gXCJzdHJpbmdcIiB8fCAhdGV4dC50cmltKCkgfHwgdGV4dC5sZW5ndGggPiA2MDApIHtcbiAgICAgICAgcmVzLnN0YXR1c0NvZGUgPSA0MDA7XG4gICAgICAgIHJldHVybiByZXMuZW5kKFwiYmFkIHRleHRcIik7XG4gICAgICB9XG4gICAgICBjb25zdCBhdWRpbyA9IGF3YWl0IHR0cy50ZXh0VG9TcGVlY2guY29udmVydChWT0lDRV9JRCwge1xuICAgICAgICB0ZXh0LFxuICAgICAgICBtb2RlbElkOiBNT0RFTF9JRCxcbiAgICAgICAgbGFuZ3VhZ2VDb2RlOiBcImVzXCIsXG4gICAgICAgIG91dHB1dEZvcm1hdDogXCJtcDNfNDQxMDBfNjRcIixcbiAgICAgICAgdm9pY2VTZXR0aW5nczogeyBzdGFiaWxpdHk6IDAuNTUsIHNpbWlsYXJpdHlCb29zdDogMC43NSB9LFxuICAgICAgfSk7XG4gICAgICBjb25zdCBjaHVua3MgPSBbXTtcbiAgICAgIGZvciBhd2FpdCAoY29uc3QgY2h1bmsgb2YgYXVkaW8pIGNodW5rcy5wdXNoKEJ1ZmZlci5mcm9tKGNodW5rKSk7XG4gICAgICByZXMuc2V0SGVhZGVyKFwiQ29udGVudC1UeXBlXCIsIFwiYXVkaW8vbXBlZ1wiKTtcbiAgICAgIHJlcy5lbmQoQnVmZmVyLmNvbmNhdChjaHVua3MpKTtcbiAgICB9IGNhdGNoIChlcnJvcikge1xuICAgICAgLy8gRG8gbm90IGxvZyBwcm92aWRlciByZXNwb25zZSBib2RpZXMgb3IgY3JlZGVudGlhbHMuXG4gICAgICByZXMuc3RhdHVzQ29kZSA9IGVycm9yLnN0YXR1cyA9PT0gNDAwIHx8IGVycm9yLnN0YXR1cyA9PT0gNDEzID8gZXJyb3Iuc3RhdHVzIDogNTAyO1xuICAgICAgcmVzLmVuZChcInR0cyBmYWlsZWRcIik7XG4gICAgfVxuICB9O1xufVxuIl0sCiAgIm1hcHBpbmdzIjogIjtBQUE0VCxTQUFTLGNBQWMsZUFBZTs7O0FDSWxXLE9BQU8sZUFBZTs7O0FDRmYsU0FBUyxtQkFBbUIsRUFBRSxZQUFZLElBQUksaUJBQWlCLEtBQUssTUFBTSxLQUFLLElBQUksSUFBSSxDQUFDLEdBQUc7QUFDaEcsTUFBSSxVQUFVO0FBQ2QsTUFBSSxRQUFRO0FBQ1osUUFBTSxVQUFVLG9CQUFJLElBQUk7QUFDeEIsU0FBTyxDQUFDLEtBQUssUUFBUTtBQUNuQixVQUFNLFNBQVMsSUFBSSxRQUFRO0FBQzNCLFFBQUksZ0JBQWdCO0FBQ3BCLFFBQUksUUFBUTtBQUNWLFVBQUk7QUFDRix3QkFBZ0IsSUFBSSxJQUFJLE1BQU0sRUFBRSxTQUFTLElBQUksUUFBUTtBQUFBLE1BQ3ZELFFBQVE7QUFDTix3QkFBZ0I7QUFBQSxNQUNsQjtBQUFBLElBQ0Y7QUFDQSxRQUFJLGlCQUFpQixJQUFJLFFBQVEsZ0JBQWdCLE1BQU0sY0FBYztBQUNuRSxlQUFTLEtBQUssS0FBSyxFQUFFLFNBQVMsT0FBTyxPQUFPLHNCQUFzQixDQUFDO0FBQ25FLGFBQU87QUFBQSxJQUNUO0FBQ0EsUUFBSSxJQUFJLFFBQVEsY0FBYyxHQUFHLE1BQU0sR0FBRyxFQUFFLENBQUMsRUFBRSxLQUFLLEVBQUUsWUFBWSxNQUFNLG9CQUFvQjtBQUMxRixlQUFTLEtBQUssS0FBSyxFQUFFLE9BQU8sK0JBQStCLENBQUM7QUFDNUQsYUFBTztBQUFBLElBQ1Q7QUFDQSxVQUFNLE9BQU8sSUFBSTtBQUNqQixRQUFJLFFBQVEsU0FBUztBQUNuQixjQUFRLE1BQU07QUFDZCxjQUFRO0FBQ1IsZ0JBQVUsT0FBTztBQUFBLElBQ25CO0FBSUEsVUFBTSxXQUFXLFFBQVEsSUFBSSxXQUFXLE1BQU0sSUFBSSxRQUFRLHdCQUF3QixJQUFJO0FBQ3RGLFVBQU0sS0FBSyxZQUFZLElBQUksTUFBTSxJQUFJLFFBQVEsaUJBQWlCO0FBQzlELFVBQU0sUUFBUSxRQUFRLElBQUksRUFBRSxLQUFLO0FBQ2pDLFFBQUksU0FBUyxhQUFhLFNBQVMsZ0JBQWdCO0FBQ2pELFVBQUksVUFBVSxlQUFlLE9BQU8sS0FBSyxJQUFJLEdBQUcsS0FBSyxNQUFNLFVBQVUsUUFBUSxHQUFJLENBQUMsQ0FBQyxDQUFDO0FBQ3BGLGVBQVMsS0FBSyxLQUFLLEVBQUUsU0FBUyxNQUFNLE1BQU0sSUFBSSxPQUFPLDJDQUF3QyxDQUFDO0FBQzlGLGFBQU87QUFBQSxJQUNUO0FBQ0EsWUFBUSxJQUFJLElBQUksUUFBUSxDQUFDO0FBQ3pCO0FBQ0EsV0FBTztBQUFBLEVBQ1Q7QUFDRjtBQUVPLFNBQVMsU0FBUyxLQUFLLFFBQVEsTUFBTTtBQUMxQyxNQUFJLGFBQWE7QUFDakIsTUFBSSxVQUFVLGdCQUFnQixpQ0FBaUM7QUFDL0QsTUFBSSxVQUFVLGlCQUFpQixVQUFVO0FBQ3pDLE1BQUksSUFBSSxLQUFLLFVBQVUsSUFBSSxDQUFDO0FBQzlCO0FBRU8sU0FBUyxTQUFTLEtBQUssUUFBUSxNQUFRO0FBQzVDLFNBQU8sSUFBSSxRQUFRLENBQUMsU0FBUyxXQUFXO0FBRXRDLFFBQUk7QUFDRixZQUFNLE9BQU8sSUFBSTtBQUNqQixVQUFJLFNBQVMsUUFBVztBQUN0QixZQUFJLENBQUMsUUFBUSxPQUFPLFNBQVMsWUFBWSxNQUFNLFFBQVEsSUFBSSxLQUFLLE9BQU8sU0FBUyxJQUFJLEdBQUc7QUFDckYsaUJBQU8sT0FBTyxPQUFPLE9BQU8sSUFBSSxNQUFNLHNCQUFzQixHQUFHLEVBQUUsUUFBUSxJQUFJLENBQUMsQ0FBQztBQUFBLFFBQ2pGO0FBQ0EsWUFBSSxPQUFPLFdBQVcsS0FBSyxVQUFVLElBQUksQ0FBQyxJQUFJLE9BQU87QUFDbkQsaUJBQU8sT0FBTyxPQUFPLE9BQU8sSUFBSSxNQUFNLHdCQUF3QixHQUFHLEVBQUUsUUFBUSxJQUFJLENBQUMsQ0FBQztBQUFBLFFBQ25GO0FBQ0EsZUFBTyxRQUFRLElBQUk7QUFBQSxNQUNyQjtBQUFBLElBQ0YsUUFBUTtBQUNOLGFBQU8sT0FBTyxPQUFPLE9BQU8sSUFBSSxNQUFNLHNCQUFzQixHQUFHLEVBQUUsUUFBUSxJQUFJLENBQUMsQ0FBQztBQUFBLElBQ2pGO0FBQ0EsVUFBTSxTQUFTLENBQUM7QUFDaEIsUUFBSSxPQUFPO0FBQ1gsUUFBSSxTQUFTO0FBQ2IsVUFBTSxPQUFPLENBQUMsV0FBVztBQUN2QixlQUFTO0FBQ1QsYUFBTyxTQUFTO0FBQ2hCLGFBQU8sT0FBTyxPQUFPLElBQUksTUFBTSxzQkFBc0IsR0FBRyxFQUFFLE9BQU8sQ0FBQyxDQUFDO0FBQUEsSUFDckU7QUFDQSxRQUFJLEdBQUcsUUFBUSxDQUFDLFVBQVU7QUFDeEIsVUFBSSxPQUFRO0FBQ1osY0FBUSxPQUFPLFdBQVcsS0FBSztBQUMvQixVQUFJLE9BQU8sTUFBTyxRQUFPLEtBQUssR0FBRztBQUNqQyxhQUFPLEtBQUssT0FBTyxLQUFLLEtBQUssQ0FBQztBQUFBLElBQ2hDLENBQUM7QUFDRCxRQUFJLEdBQUcsT0FBTyxNQUFNO0FBQ2xCLFVBQUksT0FBUTtBQUNaLFVBQUk7QUFDRixjQUFNLE9BQU8sS0FBSyxNQUFNLE9BQU8sT0FBTyxNQUFNLEVBQUUsU0FBUyxNQUFNLEtBQUssSUFBSTtBQUN0RSxZQUFJLENBQUMsUUFBUSxPQUFPLFNBQVMsWUFBWSxNQUFNLFFBQVEsSUFBSSxFQUFHLFFBQU8sS0FBSyxHQUFHO0FBQzdFLGdCQUFRLElBQUk7QUFBQSxNQUNkLFFBQVE7QUFDTixhQUFLLEdBQUc7QUFBQSxNQUNWO0FBQUEsSUFDRixDQUFDO0FBQ0QsUUFBSSxHQUFHLFNBQVMsTUFBTSxLQUFLLEdBQUcsQ0FBQztBQUMvQixRQUFJLEdBQUcsV0FBVyxNQUFNLEtBQUssR0FBRyxDQUFDO0FBQUEsRUFDbkMsQ0FBQztBQUNIOzs7QUQzRkEsSUFBTSxRQUFRO0FBRWQsSUFBTSxXQUFXLEVBQUUsT0FBTyxDQUFDLGlDQUFpQyxHQUFHLFdBQVcsVUFBVTtBQUVwRixJQUFNLGVBQWU7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBT3JCLElBQU0sVUFBVTtBQUFBLEVBQ2QsT0FBTyxtQ0FBZ0MsV0FBVztBQUFBLHlEQUNFLFlBQVk7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBLEVBS2hFLFVBQVU7QUFBQSxFQUNWLFlBQVk7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUEsRUFNWixTQUFTO0FBQUEsRUFDVCxZQUFZO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQSxFQUtaLFVBQVU7QUFBQSxxRUFDbUQsWUFBWTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBSzNFO0FBR0EsSUFBTSxXQUFXO0FBQUEsRUFDZixPQUFPLEVBQUUsUUFBUSxPQUFPLFlBQVksS0FBSztBQUFBLEVBQ3pDLFVBQVUsRUFBRSxRQUFRLE9BQU8sWUFBWSxJQUFLO0FBQUEsRUFDNUMsU0FBUyxFQUFFLFFBQVEsVUFBVSxZQUFZLElBQUs7QUFBQSxFQUM5QyxVQUFVLEVBQUUsUUFBUSxVQUFVLFlBQVksSUFBSztBQUNqRDtBQUVBLElBQUksU0FBUztBQUNiLFNBQVMsWUFBWTtBQUNuQixNQUFJLENBQUMsVUFBVSxRQUFRLElBQUksbUJBQW1CO0FBQzVDLGFBQVMsSUFBSSxVQUFVLEVBQUUsU0FBUyxLQUFRLFlBQVksRUFBRSxDQUFDO0FBQUEsRUFDM0Q7QUFDQSxTQUFPO0FBQ1Q7QUFFTyxTQUFTLGNBQWM7QUFDNUIsU0FBTyxRQUFRLFFBQVEsSUFBSSxpQkFBaUI7QUFDOUM7QUFHQSxlQUFlLElBQUksT0FBTyxVQUFVO0FBQ2xDLE1BQUksQ0FBQyxZQUFZLEVBQUcsUUFBTyxFQUFFLFNBQVMsTUFBTTtBQUM1QyxRQUFNLFlBQVksVUFBVTtBQUM1QixNQUFJLENBQUMsV0FBVztBQUNkLFdBQU8sRUFBRSxTQUFTLE1BQU07QUFBQSxFQUMxQjtBQUNBLFFBQU0sRUFBRSxRQUFRLFdBQVcsSUFBSSxTQUFTLEtBQUs7QUFDN0MsUUFBTSxXQUFXLE1BQU0sVUFBVSxLQUFLLFNBQVMsT0FBTztBQUFBLElBQ3BELE9BQU87QUFBQSxJQUNQO0FBQUEsSUFDQSxRQUFRLFFBQVEsS0FBSztBQUFBLElBQ3JCLGVBQWUsRUFBRSxPQUFPO0FBQUEsSUFDeEI7QUFBQSxJQUNBLEdBQUc7QUFBQSxFQUNMLENBQUM7QUFDRCxNQUFJLFNBQVMsZ0JBQWdCLFdBQVc7QUFDdEMsV0FBTyxFQUFFLFNBQVMsTUFBTSxNQUFNLEdBQUc7QUFBQSxFQUNuQztBQUNBLFFBQU0sT0FBTyxTQUFTLFFBQ25CLE9BQU8sQ0FBQyxVQUFVLE1BQU0sU0FBUyxNQUFNLEVBQ3ZDLElBQUksQ0FBQyxVQUFVLE1BQU0sSUFBSSxFQUN6QixLQUFLLEVBQUUsRUFDUCxLQUFLO0FBQ1IsU0FBTyxFQUFFLFNBQVMsTUFBTSxLQUFLO0FBQy9CO0FBRUEsSUFBTSxTQUFTLENBQUMsVUFBVSxLQUFLLFVBQVUsT0FBTyxNQUFNLENBQUM7QUFFaEQsSUFBTSxXQUFXO0FBQUEsRUFDdEIsUUFBUSxhQUFhLEVBQUUsU0FBUyxZQUFZLEdBQUcsVUFBVSxhQUFhLE9BQU8sTUFBTTtBQUFBLEVBQ25GLE9BQU8sT0FBTyxFQUFFLE9BQU8sVUFBVSxNQUMvQixJQUFJLFNBQVMsQ0FBQyxFQUFFLE1BQU0sUUFBUSxTQUFTLFdBQVcsS0FBSztBQUFBO0FBQUEsRUFBa0IsT0FBTyxTQUFTLENBQUMsR0FBRyxDQUFDLENBQUM7QUFBQSxFQUNqRyxVQUFVLE9BQU8sRUFBRSxRQUFRLFNBQVMsS0FBSyxNQUN2QyxJQUFJLFlBQVk7QUFBQSxJQUNkLEVBQUUsTUFBTSxRQUFRLFNBQVMsV0FBVyxPQUFPLE1BQU0sQ0FBQztBQUFBLGFBQWEsT0FBTyxPQUFPLENBQUM7QUFBQTtBQUFBLEVBQXVCLE9BQU8sSUFBSSxDQUFDLEdBQUc7QUFBQSxFQUN0SCxDQUFDO0FBQUEsRUFDSCxTQUFTLE9BQU8sRUFBRSxVQUFVLE1BQU0sSUFBSSxXQUFXLENBQUMsRUFBRSxNQUFNLFFBQVEsU0FBUztBQUFBLEVBQTBCLE9BQU8sU0FBUyxDQUFDLEdBQUcsQ0FBQyxDQUFDO0FBQUE7QUFBQSxFQUUzSCxVQUFVLE9BQU8sRUFBRSxTQUFTLE9BQU8sTUFBTTtBQUN2QyxVQUFNLFNBQVMsTUFBTSxRQUFRLE9BQU8sSUFBSSxVQUFVLENBQUMsR0FDaEQsT0FBTyxDQUFDLFNBQVMsU0FBUyxLQUFLLFNBQVMsVUFBVSxLQUFLLFNBQVMsZ0JBQWdCLE9BQU8sS0FBSyxZQUFZLFFBQVEsRUFDaEgsTUFBTSxHQUFHLEVBQ1QsSUFBSSxDQUFDLFVBQVUsRUFBRSxNQUFNLEtBQUssTUFBTSxTQUFTLEtBQUssUUFBUSxNQUFNLEdBQUcsSUFBSSxFQUFFLEVBQUU7QUFDNUUsUUFBSSxDQUFDLE1BQU0sVUFBVSxNQUFNLENBQUMsRUFBRSxTQUFTLFFBQVE7QUFDN0MsYUFBTyxFQUFFLFNBQVMsWUFBWSxHQUFHLE1BQU0sR0FBRztBQUFBLElBQzVDO0FBQ0EsUUFBSSxRQUFRO0FBQ1YsWUFBTSxNQUFNLFNBQVMsQ0FBQyxJQUFJO0FBQUEsUUFDeEIsTUFBTTtBQUFBLFFBQ04sU0FBUyxzQ0FBc0MsT0FBTyxNQUFNLENBQUM7QUFBQSxFQUFNLE1BQU0sTUFBTSxTQUFTLENBQUMsRUFBRSxPQUFPO0FBQUEsTUFDcEc7QUFBQSxJQUNGO0FBQ0EsV0FBTyxJQUFJLFlBQVksS0FBSztBQUFBLEVBQzlCO0FBQ0Y7QUFHTyxTQUFTLGFBQWEsRUFBRSxTQUFTLFVBQVUsUUFBUSxtQkFBbUIsRUFBRSxJQUFJLENBQUMsR0FBRztBQUNyRixTQUFPLE9BQU8sS0FBSyxLQUFLLFNBQVM7QUFDL0IsVUFBTSxPQUFPLElBQUksS0FBSyxNQUFNLEdBQUcsRUFBRSxDQUFDO0FBQ2xDLFFBQUksQ0FBQyxNQUFNLFdBQVcsVUFBVSxFQUFHLFFBQU8sS0FBSztBQUMvQyxVQUFNLFFBQVEsS0FBSyxNQUFNLHVCQUF1QjtBQUNoRCxRQUFJLENBQUMsT0FBTztBQUNWLGFBQU8sU0FBUyxLQUFLLEtBQUssRUFBRSxPQUFPLG1CQUFtQixDQUFDO0FBQUEsSUFDekQ7QUFDQSxVQUFNLE9BQU8sQ0FBQyxRQUFRQSxVQUFTO0FBQzdCLGVBQVMsS0FBSyxRQUFRQSxLQUFJO0FBQUEsSUFDNUI7QUFDQSxVQUFNLFVBQVUsT0FBTyxPQUFPLFFBQVEsTUFBTSxDQUFDLENBQUMsSUFBSSxPQUFPLE1BQU0sQ0FBQyxDQUFDLElBQUk7QUFDckUsUUFBSSxDQUFDLFNBQVM7QUFDWixhQUFPLEtBQUssS0FBSyxFQUFFLE9BQU8sbUJBQW1CLENBQUM7QUFBQSxJQUNoRDtBQUNBLFVBQU0sU0FBUyxNQUFNLENBQUMsTUFBTSxXQUFXLFFBQVE7QUFDL0MsUUFBSSxJQUFJLFdBQVcsUUFBUTtBQUN6QixVQUFJLFVBQVUsU0FBUyxNQUFNO0FBQzdCLGFBQU8sS0FBSyxLQUFLLEVBQUUsT0FBTyx5QkFBc0IsQ0FBQztBQUFBLElBQ25EO0FBQ0EsUUFBSSxPQUFPLENBQUM7QUFDWixRQUFJLElBQUksV0FBVyxRQUFRO0FBQ3pCLFVBQUksQ0FBQyxNQUFNLEtBQUssR0FBRyxFQUFHO0FBQ3RCLFVBQUk7QUFDRixlQUFPLE1BQU0sU0FBUyxHQUFHO0FBQUEsTUFDM0IsU0FBUyxPQUFPO0FBQ2QsZUFBTyxLQUFLLE1BQU0sVUFBVSxLQUFLLEVBQUUsT0FBTyx1Q0FBb0MsQ0FBQztBQUFBLE1BQ2pGO0FBQUEsSUFDRjtBQUNBLFFBQUk7QUFDRixXQUFLLEtBQUssTUFBTSxRQUFRLElBQUksQ0FBQztBQUFBLElBQy9CLFNBQVMsT0FBTztBQUNkLFVBQUksaUJBQWlCLFVBQVUscUJBQXFCO0FBQ2xELGFBQUssS0FBSyxFQUFFLFNBQVMsT0FBTyxPQUFPLDRCQUF5QixDQUFDO0FBQUEsTUFDL0QsV0FBVyxpQkFBaUIsVUFBVSxnQkFBZ0I7QUFDcEQsYUFBSyxLQUFLLEVBQUUsU0FBUyxNQUFNLE1BQU0sSUFBSSxPQUFPLDJDQUF3QyxDQUFDO0FBQUEsTUFDdkYsV0FBVyxpQkFBaUIsVUFBVSxVQUFVO0FBQzlDLGFBQUssS0FBSyxFQUFFLFNBQVMsTUFBTSxNQUFNLElBQUksT0FBTyxvQkFBb0IsTUFBTSxNQUFNLElBQUksQ0FBQztBQUFBLE1BQ25GLE9BQU87QUFDTCxhQUFLLEtBQUssRUFBRSxTQUFTLE1BQU0sTUFBTSxJQUFJLE9BQU8sNEJBQXlCLENBQUM7QUFBQSxNQUN4RTtBQUFBLElBQ0Y7QUFBQSxFQUNGO0FBQ0Y7OztBRW5LQSxTQUFTLHdCQUF3QjtBQUdqQyxJQUFNLFdBQVc7QUFFakIsSUFBTSxXQUFXO0FBRWpCLElBQUlDLFVBQVM7QUFDYixTQUFTQyxhQUFZO0FBQ25CLE1BQUksQ0FBQ0QsV0FBVSxRQUFRLElBQUksbUJBQW9CLENBQUFBLFVBQVMsSUFBSSxpQkFBaUI7QUFDN0UsU0FBT0E7QUFDVDtBQUVPLFNBQVMsY0FBYyxFQUFFLFFBQVEsbUJBQW1CLEVBQUUsSUFBSSxDQUFDLEdBQUc7QUFDbkUsU0FBTyxPQUFPLEtBQUssS0FBSyxTQUFTO0FBQy9CLFFBQUksSUFBSSxLQUFLLE1BQU0sR0FBRyxFQUFFLENBQUMsTUFBTSxXQUFZLFFBQU8sS0FBSztBQUN2RCxRQUFJLElBQUksV0FBVyxRQUFRO0FBQ3pCLFVBQUksYUFBYTtBQUNqQixVQUFJLFVBQVUsU0FBUyxNQUFNO0FBQzdCLGFBQU8sSUFBSSxJQUFJO0FBQUEsSUFDakI7QUFDQSxRQUFJLFVBQVUsaUJBQWlCLFVBQVU7QUFDekMsUUFBSSxDQUFDLE1BQU0sS0FBSyxHQUFHLEVBQUc7QUFDdEIsVUFBTSxNQUFNQyxXQUFVO0FBQ3RCLFFBQUksQ0FBQyxLQUFLO0FBQ1IsVUFBSSxhQUFhO0FBQ2pCLGFBQU8sSUFBSSxJQUFJLGNBQWM7QUFBQSxJQUMvQjtBQUNBLFFBQUk7QUFDRixZQUFNLEVBQUUsS0FBSyxJQUFJLE1BQU0sU0FBUyxLQUFLLEdBQU07QUFDM0MsVUFBSSxPQUFPLFNBQVMsWUFBWSxDQUFDLEtBQUssS0FBSyxLQUFLLEtBQUssU0FBUyxLQUFLO0FBQ2pFLFlBQUksYUFBYTtBQUNqQixlQUFPLElBQUksSUFBSSxVQUFVO0FBQUEsTUFDM0I7QUFDQSxZQUFNLFFBQVEsTUFBTSxJQUFJLGFBQWEsUUFBUSxVQUFVO0FBQUEsUUFDckQ7QUFBQSxRQUNBLFNBQVM7QUFBQSxRQUNULGNBQWM7QUFBQSxRQUNkLGNBQWM7QUFBQSxRQUNkLGVBQWUsRUFBRSxXQUFXLE1BQU0saUJBQWlCLEtBQUs7QUFBQSxNQUMxRCxDQUFDO0FBQ0QsWUFBTSxTQUFTLENBQUM7QUFDaEIsdUJBQWlCLFNBQVMsTUFBTyxRQUFPLEtBQUssT0FBTyxLQUFLLEtBQUssQ0FBQztBQUMvRCxVQUFJLFVBQVUsZ0JBQWdCLFlBQVk7QUFDMUMsVUFBSSxJQUFJLE9BQU8sT0FBTyxNQUFNLENBQUM7QUFBQSxJQUMvQixTQUFTLE9BQU87QUFFZCxVQUFJLGFBQWEsTUFBTSxXQUFXLE9BQU8sTUFBTSxXQUFXLE1BQU0sTUFBTSxTQUFTO0FBQy9FLFVBQUksSUFBSSxZQUFZO0FBQUEsSUFDdEI7QUFBQSxFQUNGO0FBQ0Y7OztBSGxEQSxTQUFTLFdBQVcsUUFBUTtBQUMxQixRQUFNLFFBQVEsbUJBQW1CO0FBQ2pDLFNBQU8sWUFBWSxJQUFJLGNBQWMsRUFBRSxNQUFNLENBQUMsQ0FBQztBQUMvQyxTQUFPLFlBQVksSUFBSSxhQUFhLEVBQUUsTUFBTSxDQUFDLENBQUM7QUFDaEQ7QUFFQSxJQUFPLHNCQUFRLGFBQWEsQ0FBQyxFQUFFLEtBQUssTUFBTTtBQUV4QyxRQUFNLE1BQU0sUUFBUSxNQUFNLFFBQVEsSUFBSSxHQUFHLEVBQUU7QUFDM0MsYUFBVyxPQUFPLENBQUMscUJBQXFCLG9CQUFvQixHQUFHO0FBQzdELFFBQUksSUFBSSxHQUFHLEtBQUssQ0FBQyxRQUFRLElBQUksR0FBRyxFQUFHLFNBQVEsSUFBSSxHQUFHLElBQUksSUFBSSxHQUFHO0FBQUEsRUFDL0Q7QUFFQSxTQUFPO0FBQUEsSUFDTCxPQUFPO0FBQUE7QUFBQTtBQUFBLE1BR0wsdUJBQXVCO0FBQUEsTUFDdkIsZUFBZTtBQUFBLFFBQ2IsUUFBUTtBQUFBLFVBQ04sY0FBYyxFQUFFLFFBQVEsQ0FBQyxRQUFRLEVBQUU7QUFBQSxRQUNyQztBQUFBLE1BQ0Y7QUFBQSxJQUNGO0FBQUEsSUFDQSxRQUFRO0FBQUEsTUFDTixNQUFNO0FBQUEsTUFDTixNQUFNO0FBQUEsSUFDUjtBQUFBLElBQ0EsU0FBUztBQUFBLE1BQ1A7QUFBQSxRQUNFLE1BQU07QUFBQSxRQUNOLGlCQUFpQjtBQUFBLFFBQ2pCLHdCQUF3QjtBQUFBLE1BQzFCO0FBQUEsSUFDRjtBQUFBLEVBQ0Y7QUFDRixDQUFDOyIsCiAgIm5hbWVzIjogWyJib2R5IiwgImNsaWVudCIsICJnZXRDbGllbnQiXQp9Cg==
