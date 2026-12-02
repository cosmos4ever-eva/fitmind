import test from "node:test";
import assert from "node:assert/strict";
import { cloudFetch } from "../cloud/worker.mjs";
const base = "https://fitmind.example";
const env = { FITMIND_LLM_API_KEY: "test-secret", FITMIND_LLM_BASE_URL: "https://provider.example", FITMIND_LLM_MODEL: "test" };
const request = (body, extra = {}) => new Request(base + "/api/agent/chat", { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://cosmos4ever-eva.github.io", "CF-Connecting-IP": "test", ...extra }, body: JSON.stringify(body) });
test("cloud permits Pages preflight, rejects other origins and protects source files", async () => {
  const preflight = await cloudFetch(new Request(base + "/api/agent/chat", { method: "OPTIONS", headers: { Origin: "https://cosmos4ever-eva.github.io" } }), env);
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("Access-Control-Allow-Origin"), "https://cosmos4ever-eva.github.io");
  assert.equal((await cloudFetch(request({}, { Origin: "https://evil.example" }), env)).status, 403);
  assert.equal((await cloudFetch(new Request(base + "/.env"), env)).status, 404);
});
test("cloud calls validated planner, limits payloads and hides provider errors", async () => {
  let calls = 0;
  const response = await cloudFetch(request({ message: "今天十分钟" }), env, {}, async (input, { config }) => {
    calls++; assert.equal(config.apiKey, "test-secret"); return { mode: "model", plan: { intent: "memory", memories: [] } };
  });
  assert.equal(response.status, 200); assert.equal(calls, 1);
  assert.equal((await cloudFetch(request({ message: "x".repeat(33000) }), env)).status, 413);
  assert.equal((await cloudFetch(request({ video: "data" }), env)).status, 400);
  const failure = await cloudFetch(request({ message: "hello" }), env, {}, async () => { throw Error("test-secret"); });
  assert.equal(failure.status, 503); assert.ok(!(await failure.text()).includes("test-secret"));
});
test("cloud applies per-isolate demo request limits", async () => {
  const planner = async () => ({ mode: "model" });
  for (let i = 0; i < 6; i++) assert.equal((await cloudFetch(request({ message: "hi" }, { "CF-Connecting-IP": "limit-test" }), env, {}, planner)).status, 200);
  assert.equal((await cloudFetch(request({ message: "hi" }, { "CF-Connecting-IP": "limit-test" }), env, {}, planner)).status, 429);
});
