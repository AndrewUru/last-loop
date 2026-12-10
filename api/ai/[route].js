import { aiMiddleware } from "../../server/ai.js";
import { sendJson } from "../../server/http.js";

const middleware = aiMiddleware();

// Vercel's Node.js request/response handler reuses the local server routes.
export default function handler(req, res) {
  return middleware(req, res, () => sendJson(res, 404, { error: "Ruta desconocida" }));
}
