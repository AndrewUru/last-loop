import { config } from "dotenv";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { createApp, defaultDistDir } from "./app.js";

// Hosting environment variables take precedence over local development secrets.
config({ path: [".env.local", ".env"], quiet: true });
if (!existsSync(join(defaultDistDir, "index.html"))) {
  console.error("Falta el build del juego. Ejecuta npm run build antes de npm start.");
  process.exitCode = 1;
} else {
  const port = Number(process.env.PORT || 3000);
  const server = createApp().listen(port, "0.0.0.0", () => {
    console.log(`Last Loop disponible en el puerto ${port}`);
  });
  server.requestTimeout = 30_000;
  server.headersTimeout = 15_000;
}
