import { ttsMiddleware } from "../server/tts.js";
import { sendJson } from "../server/http.js";

const middleware = ttsMiddleware();

export default function handler(req, res) {
  return middleware(req, res, () => sendJson(res, 404, { error: "Ruta desconocida" }));
}
