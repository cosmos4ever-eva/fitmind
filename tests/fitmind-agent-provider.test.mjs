import test from "node:test";
import assert from "node:assert/strict";
import { planWithModel } from "../fitmind-server/src/agent-provider.mjs";
import { createAgentHttpServer } from "../fitmind-server/src/agent-http.mjs";

test("compatible provider sends JSON request and validates returned memory scope", async () => {
  const config = { apiKey: "test-secret", baseUrl: "https://example.test/v1", model: "test-model" };
  const result = await planWithModel({ message: "今天少提醒" }, { config, fetchImpl: async (url, options) => {
    assert.equal(String(url), "https://example.test/v1/chat/completions");
    assert.equal(new Headers(options.headers).get("Authorization"), "Bearer test-secret");
    assert.equal(JSON.parse(options.body).response_format.type, "json_object");
    return Response.json({ choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: JSON.stringify({ intent: "memory", reply: "", memories: [
      { category: "reminder-preference", value: "更少提醒", scope: "long_term", evidence: "今天少提醒" },
    ] }) } }] });
  } });
  assert.equal(result.plan.memories[0].scope, "session");
  assert.ok(!JSON.stringify(result).includes("test-secret"));
});
test("HTTP adapter refuses cross-origin and file access; failures expose no credential", async () => {
  const server = createAgentHttpServer({ config: { apiKey: "test-secret", baseUrl: "https://example.test", model: "test" },
    planner: async () => { throw new Error("test-secret upstream body"); } });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const root = `http://127.0.0.1:${server.address().port}`;
  try {
    assert.equal((await fetch(root + "/api/agent/chat", { method: "POST", headers: { Origin: "https://evil.example" }, body: "{}" })).status, 403);
    assert.equal((await fetch(root + "/fitmind-server/src/agent-provider.mjs")).status, 404);
    const response = await fetch(root + "/api/agent/chat", { method: "POST", body: JSON.stringify({ message: "hi" }) });
    assert.equal(response.status, 503);
    assert.ok(!(await response.text()).includes("test-secret"));
  } finally { await new Promise(resolve => server.close(resolve)); }
});
