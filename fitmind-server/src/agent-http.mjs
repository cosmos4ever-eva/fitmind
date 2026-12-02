import http from "node:http";
import { readFile } from "node:fs/promises";
import { resolve, extname, basename } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { planWithModel, providerConfig } from "./agent-provider.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
export function createAgentHttpServer({ config = providerConfig(), planner = planWithModel } = {}) {
  return http.createServer(async (req, res) => {
    const json = (status, body) => { res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }); res.end(JSON.stringify(body)); };
    const path = new URL(req.url, "http://127.0.0.1").pathname;
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/u.test(req.headers.host || "")) return json(403, { error: "HOST_NOT_ALLOWED" });
    // Local service: no wildcard CORS. Same-origin application only.
    if (req.headers.origin && req.headers.origin !== `http://${req.headers.host}`) return json(403, { error: "ORIGIN_NOT_ALLOWED" });
    if (path === "/api/agent/status" && req.method === "GET") return json(200, { configured: !!(config.apiKey && config.baseUrl && config.model), model: config.model || null });
    if (path === "/api/agent/chat" && req.method === "POST") {
      let size = 0; const chunks = [];
      try {
        for await (const chunk of req) { size += chunk.length; if (size > 32000) return json(413, { error: "REQUEST_TOO_LARGE" }); chunks.push(chunk); }
        const input = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if (Object.keys(input).some(key => !["message", "turns", "memory", "session"].includes(key))) return json(400, { error: "UNSUPPORTED_INPUT" });
        return json(200, await planner(input, { config }));
      } catch (error) {
        // Do not return upstream bodies, URLs, credentials, or raw prompts.
        return json(error instanceof SyntaxError || error instanceof TypeError ? 400 : 503, { error: "AGENT_UNAVAILABLE", fallback: true });
      }
    }
    if (req.method !== "GET" || path.startsWith("/api/")) return json(404, { error: "NOT_FOUND" });
    const name = path === "/" ? "fitmind-demo.html" : path.slice(1);
    if (name !== basename(name) || !/^fitmind-[\w-]+\.(html|js|mjs|css|svg)$/u.test(name)) return json(404, { error: "NOT_FOUND" });
    try {
      const data = await readFile(resolve(root, name));
      const type = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" }[extname(name)];
      res.writeHead(200, { "Content-Type": `${type}; charset=utf-8`, "Cache-Control": "no-store" }); res.end(data);
    } catch { json(404, { error: "NOT_FOUND" }); }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.FITMIND_AGENT_PORT || 8787);
  createAgentHttpServer().listen(port, "127.0.0.1", () => console.log(`FitMind Agent: http://127.0.0.1:${port}/fitmind-demo.html (model ${providerConfig().apiKey ? "configured" : "not configured"})`));
}
