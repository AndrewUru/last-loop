import express from "express";
import { fileURLToPath } from "node:url";
import { aiMiddleware } from "./ai.js";
import { ttsMiddleware } from "./tts.js";
import { createRequestGuard, sendJson } from "./http.js";

export const defaultDistDir = fileURLToPath(new URL("../dist/", import.meta.url));

export function createApp({ distDir = defaultDistDir, ai, tts } = {}) {
  const app = express();
  app.disable("x-powered-by");
  const hops = Number(process.env.TRUST_PROXY_HOPS || 0);
  if (Number.isInteger(hops) && hops > 0) app.set("trust proxy", hops);
  const guard = createRequestGuard();
  app.use(ai || aiMiddleware({ guard }));
  app.use(tts || ttsMiddleware({ guard }));
  app.use("/api", (_req, res) => sendJson(res, 404, { error: "Ruta desconocida" }));
  // Only the compiled public directory is served, never the project or .env files.
  app.use(express.static(distDir, { dotfiles: "deny" }));
  app.use((_req, res) => res.status(404).send("No encontrado"));
  return app;
}
