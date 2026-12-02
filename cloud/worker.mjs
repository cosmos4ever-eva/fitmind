// Bundled by build.mjs with the same validated planner used by the local app.
import { planWithModel, providerConfig } from "../fitmind-server/src/agent-provider.mjs";

const buckets = new Map();
const PAGE_ORIGIN = "https://cosmos4ever-eva.github.io";
export async function cloudFetch(request, env, assets = {}, planner = planWithModel) {
  const url = new URL(request.url);
  const origin = request.headers.get("Origin");
  const allowed = !origin || origin === url.origin || origin === PAGE_ORIGIN;
  const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Vary": "Origin" };
  if (allowed && origin) headers["Access-Control-Allow-Origin"] = origin;
  const json = (status, body) => Response.json(body, { status, headers });
  if (url.pathname.startsWith("/api/")) {
    if (!allowed) return json(403, { error: "ORIGIN_NOT_ALLOWED" });
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...headers,
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "600" } });
    const config = providerConfig(env);
    if (url.pathname === "/api/agent/status" && request.method === "GET") return json(200, {
      configured: !!(config.apiKey && config.baseUrl && config.model), model: config.model, deployment: "cloud", framework: "langgraph" });
    if (url.pathname !== "/api/agent/chat" || request.method !== "POST") return json(404, { error: "NOT_FOUND" });
    if (!request.headers.get("Content-Type")?.startsWith("application/json")) return json(415, { error: "JSON_REQUIRED" });
    // Best-effort demo limits per Worker isolate, not a durable account quota.
    const now = Date.now();
    for (const [key, value] of buckets) if (now - value.started >= 60000) buckets.delete(key);
    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    const bucket = buckets.get(ip) || { started: now, count: 0, active: 0 };
    if (bucket.count >= 6 || bucket.active >= 2 || buckets.size >= 10000) return json(429, { error: "RATE_LIMITED", fallback: true });
    bucket.count++; bucket.active++; buckets.set(ip, bucket);
    try {
      if (Number(request.headers.get("Content-Length")) > 32000) return json(413, { error: "REQUEST_TOO_LARGE" });
      const reader = request.body?.getReader();
      if (!reader) return json(400, { error: "INVALID_INPUT" });
      const chunks = []; let size = 0;
      while (true) { const { done, value } = await reader.read(); if (done) break;
        size += value.length; if (size > 32000) { await reader.cancel(); return json(413, { error: "REQUEST_TOO_LARGE" }); } chunks.push(value); }
      const bytes = new Uint8Array(size); let offset = 0;
      for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
      const input = JSON.parse(new TextDecoder().decode(bytes));
      if (!input || Array.isArray(input) || Object.keys(input).some(key => !["message", "turns", "memory", "session"].includes(key))) return json(400, { error: "UNSUPPORTED_INPUT" });
      return json(200, await planner(input, { config }));
    } catch (error) { return json(error instanceof SyntaxError || error instanceof TypeError ? 400 : 503, { error: "AGENT_UNAVAILABLE", fallback: true }); }
    finally { bucket.active--; }
  }
  if (!["GET", "HEAD"].includes(request.method)) return json(405, { error: "METHOD_NOT_ALLOWED" });
  const asset = assets[url.pathname === "/" ? "/index.html" : url.pathname];
  if (!asset) return json(404, { error: "NOT_FOUND" });
  return new Response(request.method === "HEAD" ? null : asset.body, { headers: { ...headers, "Content-Type": asset.type } });
}
