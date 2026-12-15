// Mission Control's voice: POST /api/tts { text } -> audio/mpeg from
// ElevenLabs. Shared by development and production; the key stays on the
// server. Without ELEVENLABS_API_KEY it answers 503 and the
// game falls back to the browser's speech synthesis.
import { ElevenLabsClient } from "@elevenlabs/elevenlabs-js";
import { createRequestGuard, readJson } from "./http.js";

const VOICE_ID = "onwK4e9ZLuTAKqWW03F9"; // Daniel: calm, authoritative
// Flash keeps the delay between the event and the radio call short.
const MODEL_ID = "eleven_flash_v2_5";

let client = null;
function getClient() {
  if (!client && process.env.ELEVENLABS_API_KEY) client = new ElevenLabsClient();
  return client;
}

export function ttsMiddleware({ guard = createRequestGuard() } = {}) {
  return async (req, res, next) => {
    if (req.url?.split("?")[0] !== "/api/tts") return next();
    if (req.method !== "POST") {
      res.statusCode = 405;
      res.setHeader("Allow", "POST");
      return res.end();
    }
    res.setHeader("Cache-Control", "no-store");
    if (!guard(req, res)) return;
    const tts = getClient();
    if (!tts) {
      res.statusCode = 503;
      return res.end("tts disabled");
    }
    try {
      const { text, lang } = await readJson(req, 10_000);
      if (typeof text !== "string" || !text.trim() || text.length > 600) {
        res.statusCode = 400;
        return res.end("bad text");
      }
      const audio = await tts.textToSpeech.convert(VOICE_ID, {
        text,
        modelId: MODEL_ID,
        languageCode: lang === "en" ? "en" : "es",
        outputFormat: "mp3_44100_64",
        voiceSettings: { stability: 0.55, similarityBoost: 0.75 },
      });
      const chunks = [];
      for await (const chunk of audio) chunks.push(Buffer.from(chunk));
      res.setHeader("Content-Type", "audio/mpeg");
      res.end(Buffer.concat(chunks));
    } catch (error) {
      // Do not log provider response bodies or credentials.
      res.statusCode = error.status === 400 || error.status === 413 ? error.status : 502;
      res.end("tts failed");
    }
  };
}
