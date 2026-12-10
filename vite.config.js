import { defineConfig, loadEnv } from "vite";
import { aiMiddleware } from "./server/ai.js";
import { ttsMiddleware } from "./server/tts.js";
import { createRequestGuard } from "./server/http.js";

function installApi(server) {
  const guard = createRequestGuard();
  server.middlewares.use(ttsMiddleware({ guard }));
  server.middlewares.use(aiMiddleware({ guard }));
}

export default defineConfig(({ mode }) => {
  // These values are server-only. Never prefix a secret with VITE_.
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
          manualChunks: { phaser: ["phaser"] },
        },
      },
    },
    server: {
      host: "0.0.0.0",
      port: 5173,
    },
    plugins: [
      {
        name: "last-loop-ai",
        configureServer: installApi,
        configurePreviewServer: installApi,
      },
    ],
  };
});
