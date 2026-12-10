// Shared limits for the public AI and voice endpoints. All counters are per
// server process; a multi-instance deployment also needs a shared edge limit.
export function createRequestGuard({ perMinute = 60, totalPerMinute = 300, now = Date.now } = {}) {
  let expires = 0;
  let total = 0;
  const clients = new Map();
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
      expires = time + 60_000;
    }
    // Express resolves req.ip only through explicitly trusted proxy hops.
    // Vite uses the socket address; never trust a client-supplied forwarding header.
    // Vercel overwrites this header at its edge. Outside Vercel it is untrusted.
    const vercelIp = process.env.VERCEL === "1" ? req.headers["x-vercel-forwarded-for"] : null;
    const ip = vercelIp || req.ip || req.socket?.remoteAddress || "unknown";
    const count = clients.get(ip) || 0;
    if (count >= perMinute || total >= totalPerMinute) {
      res.setHeader("Retry-After", String(Math.max(1, Math.ceil((expires - time) / 1000))));
      sendJson(res, 429, { enabled: true, text: "", error: "Límite de peticiones; reintenta luego" });
      return false;
    }
    clients.set(ip, count + 1);
    total++;
    return true;
  };
}

export function sendJson(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

export function readJson(req, limit = 32_000) {
  return new Promise((resolve, reject) => {
    // Vercel may have consumed the stream and exposes JSON via a lazy getter.
    try {
      const body = req.body;
      if (body !== undefined) {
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
