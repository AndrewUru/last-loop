import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { Readable } from "node:stream";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { aiMiddleware, aiRoutes } from "../server/ai.js";
import { createRequestGuard } from "../server/http.js";
import { createApp } from "../server/app.js";
import vercelAi from "../api/ai/[route].js";

async function serve(t, handler) {
  const server = createServer(handler);
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  return `http://127.0.0.1:${server.address().port}`;
}

function env(t, values) {
  const before = {};
  for (const [key, value] of Object.entries(values)) {
    before[key] = process.env[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  t.after(() => {
    for (const [key, value] of Object.entries(before)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
}

test("a visitor outside localhost can use AI without supplying credentials", async () => {
  let received;
  const middleware = aiMiddleware({ routes: { comms: async body => {
    received = body;
    return { enabled: true, text: "Despegue confirmado" };
  } } });
  const req = Readable.from([JSON.stringify({ event: "liftoff" })]);
  Object.assign(req, {
    url: "/api/ai/comms", method: "POST",
    headers: { "content-type": "application/json", host: "game.example", origin: "https://game.example" },
    socket: { remoteAddress: "203.0.113.42" },
  });
  const res = { setHeader() {}, end(body) { this.body = JSON.parse(body); } };
  await middleware(req, res, () => assert.fail("request fell through"));
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.text, "Despegue confirmado");
  assert.deepEqual(received, { event: "liftoff" });
});

test("public endpoints reject invalid routes, methods, origins and request bodies", async t => {
  let calls = 0;
  const middleware = aiMiddleware({ routes: {
    status: async () => ({ enabled: true }),
    comms: async () => { calls++; return { enabled: true, text: "Nominal" }; },
  } });
  const url = await serve(t, (req, res) => middleware(req, res, () => { res.statusCode = 404; res.end(); }));
  const post = { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" };
  for (const [path, options, status] of [
    ["comms", {}, 405],
    ["status", post, 405],
    ["constructor", post, 404],
    ["comms/extra", post, 404],
    ["comms", { ...post, headers: { ...post.headers, Origin: "https://other.example" } }, 403],
    ["comms", { ...post, headers: { "Content-Type": "text/plain" } }, 415],
    ["comms", { ...post, body: "not json" }, 400],
    ["comms", { ...post, body: "null" }, 400],
    ["comms", { ...post, body: "[]" }, 400],
    ["comms", { ...post, body: JSON.stringify({ text: "é".repeat(17_000) }) }, 413],
  ]) {
    const response = await fetch(`${url}/api/ai/${path}`, options);
    assert.equal(response.status, status, `${path}: ${options.body?.slice(0, 20)}`);
    await response.text();
  }
  assert.equal(calls, 0);
  const status = await fetch(`${url}/api/ai/status?check=1`);
  assert.equal(status.status, 200);
  assert.equal(status.headers.get("cache-control"), "no-store");
});

test("public generation limits recover and cannot be bypassed with forwarding headers", async t => {
  let time = 0;
  let calls = 0;
  const middleware = aiMiddleware({
    guard: createRequestGuard({ perMinute: 1, totalPerMinute: 2, now: () => time }),
    routes: { comms: async () => { calls++; return { enabled: true, text: "Nominal" }; } },
  });
  const url = await serve(t, (req, res) => middleware(req, res, () => res.end()));
  const request = ip => fetch(`${url}/api/ai/comms`, {
    method: "POST", headers: { "Content-Type": "application/json", "X-Forwarded-For": ip }, body: "{}",
  });
  assert.equal((await request("1.1.1.1")).status, 200);
  const blocked = await request("2.2.2.2");
  assert.equal(blocked.status, 429);
  assert.equal(blocked.headers.get("retry-after"), "60");
  assert.equal(calls, 1);
  time = 60_000;
  assert.equal((await request("2.2.2.2")).status, 200);
});

test("OpenAI receives the server key and telemetry and returns radio text", async t => {
  env(t, { OPENAI_API_KEY: "test-server-secret", OPENAI_BASE_URL: undefined });
  let status = "completed";
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (input, init) => {
    calls++;
    assert.equal(String(input), "https://api.openai.com/v1/responses");
    assert.equal(new Headers(init.headers).get("authorization"), "Bearer test-server-secret");
    const payload = JSON.parse(init.body);
    assert.equal(payload.model, "gpt-6-luna");
    assert.equal(payload.store, false);
    assert.match(payload.instructions, /Control de Misión/);
    assert.match(payload.input[0].content, /liftoff/);
    return Response.json({ id: "resp_1", object: "response", status, output: [
      { type: "message", role: "assistant", content: [{ type: "output_text", text: "  Despegue nominal.  ", annotations: [] }] },
    ] });
  });
  const event = { event: "liftoff", telemetry: { altitud_km: 1 } };
  assert.deepEqual(await aiRoutes.comms(event), { enabled: true, text: "Despegue nominal." });
  // A reply cut short by the token limit is never read out.
  status = "incomplete";
  assert.deepEqual(await aiRoutes.comms(event), { enabled: true, text: "" });
  assert.equal(calls, 2);
  const report = await aiRoutes.status();
  assert.equal(report.provider, "openai");
  assert.equal(JSON.stringify(report).includes("test-server-secret"), false);
});

test("without a configured key, public clients receive the local fallback status", async t => {
  env(t, { OPENAI_API_KEY: undefined });
  assert.equal((await aiRoutes.status()).enabled, false);
  assert.deepEqual(await aiRoutes.comms({ event: "liftoff" }), { enabled: false });
});

test("Vercel handles parsed bodies and reports missing credentials without hanging", async t => {
  env(t, { OPENAI_API_KEY: undefined });
  const req = {
    url: "/api/ai/comms", method: "POST",
    headers: { "content-type": "application/json", host: "game.example" },
    body: { event: "liftoff", telemetry: { altitud_km: 1 } },
    socket: { remoteAddress: "203.0.113.42" },
  };
  const res = { setHeader() {}, end(body) { this.body = JSON.parse(body); } };
  await vercelAi(req, res);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, { enabled: false });
  req.body = { event: "é".repeat(17_000) };
  await vercelAi(req, res);
  assert.equal(res.statusCode, 413);
  Object.defineProperty(req, "body", { get() { throw new Error("malformed JSON"); } });
  await vercelAi(req, res);
  assert.equal(res.statusCode, 400);
});

test("provider failures fall back without returning sensitive error messages", async t => {
  const middleware = aiMiddleware({ routes: {
    comms: async () => { throw new Error("sensitive-provider-detail"); },
  } });
  const url = await serve(t, (req, res) => middleware(req, res, () => res.end()));
  const response = await fetch(`${url}/api/ai/comms`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: "{}",
  });
  const body = await response.json();
  assert.equal(body.text, "");
  assert.equal(JSON.stringify(body).includes("sensitive-provider-detail"), false);
});

test("production serves the build and JSON API without exposing project secrets", async t => {
  env(t, { OPENAI_API_KEY: undefined });
  const root = await mkdtemp(join(tmpdir(), "last-loop-server-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(join(root, "index.html"), "<h1>Last Loop</h1>");
  await writeFile(join(root, ".env"), "PRIVATE_VALUE=never-public");
  const url = await serve(t, createApp({ distDir: root }));
  assert.match(await (await fetch(url)).text(), /Last Loop/);
  const status = await fetch(`${url}/api/ai/status`);
  assert.equal(status.status, 200);
  assert.equal((await status.json()).enabled, false);
  for (const path of ["/.env", "/server/ai.js", "/api/missing"]) {
    const response = await fetch(`${url}${path}`);
    assert.equal(response.status, 404);
    assert.equal((await response.text()).includes("never-public"), false);
  }
});
