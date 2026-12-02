import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { initAgentChat } from "../fitmind-chat-ui.mjs";

test("chat event flow: proactive question, user answer, explicit save and refusal", async t => {
  const html = await readFile(new URL("../fitmind-demo.html", import.meta.url), "utf8");
  const elements = new Map();
  const element = () => ({ children: [], events: {}, value: "", checked: false,
    append(...items) { this.children.push(...items); }, replaceChildren() { this.children = []; },
    addEventListener(name, fn) { this.events[name] = fn; }, focus() {}, scrollIntoView() {} });
  t.mock.method(globalThis, "setInterval", () => 0);
  const originalDocument = globalThis.document, originalStorage = globalThis.sessionStorage;
  const data = new Map();
  globalThis.sessionStorage = { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
  globalThis.document = { getElementById(id) { assert.ok(html.includes(`id="${id}"`), `Missing HTML control ${id}`); if (!elements.has(id)) elements.set(id, element()); return elements.get(id); }, createElement: element, querySelectorAll: () => [] };
  t.after(() => { globalThis.document = originalDocument; globalThis.sessionStorage = originalStorage; });
  t.mock.method(globalThis, "fetch", async () => ({ ok: true, json: async () => ({ configured: false }) }));
  let report = { status: "ready", workoutId: "fixture", userId: "local-user", exerciseId: "test", metrics: { amplitudeRetentionPercent: 80 }, reviewMoments: [{ timestampMs: 10000 }] };
  let memories = [], saves = 0, seeks = 0;
  const chat = initAgentChat({ getMemory: () => memories, setMemory: value => { memories = value; return true; }, getReport: () => report, getHistory: () => [], getReviews: () => [], onChange() {}, onSeek: ms => { seeks++; assert.equal(ms, 10000); }, onSaveReflection: reflection => { assert.equal(reflection.state, "answered"); saves++; } });
  chat.beginReview(report);
  assert.equal(elements.get("agent-reflection").hidden, false);
  assert.ok(elements.get("reflection-question").textContent.includes("80%"));
  elements.get("reflection-seek").events.click(); assert.equal(seeks, 1);
  document.getElementById("agent-input").value = "今天没睡好，有点累";
  await elements.get("agent-form").events.submit({ preventDefault() {} });
  assert.equal(saves, 0); assert.equal(memories.length, 0);
  assert.equal(elements.get("reflection-save").disabled, false);
  elements.get("reflection-save").events.click(); assert.equal(saves, 1);
  assert.equal(elements.get("reflection-save").disabled, true);
  report = { ...report, workoutId: "next-fixture" }; chat.beginReview(report);
  document.getElementById("agent-input").value = "刚才有人按门铃";
  await elements.get("agent-form").events.submit({ preventDefault() {} });
  assert.ok(elements.get("agent-turns").children.at(-1).textContent.includes("这句话是在解释"));
  assert.equal(elements.get("reflection-save").disabled, true);
  chat.clearReview(); report = { ...report, status: "insufficient-visibility", workoutId: "refused" }; chat.beginReview(report);
  assert.equal(elements.get("agent-reflection").hidden, true);
  assert.ok(elements.get("agent-status").textContent.includes("证据不足"));
});
