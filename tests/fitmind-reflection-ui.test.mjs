import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { initAgentChat } from "../fitmind-chat-ui.mjs";

test("chat event flow: proactive question, user answer, explicit save and refusal", async t => {
  const html = await readFile(new URL("../fitmind-demo.html", import.meta.url), "utf8");
  const elements = new Map();
  const element = () => ({ children: [], events: {}, value: "", checked: false,
    append(...items) { this.children.push(...items); }, replaceChildren() { this.children = []; },
    addEventListener(name, fn) { this.events[name] = fn; }, querySelector() { return this.button ??= element(); }, focus() {}, scrollIntoView() {} });
  t.mock.method(globalThis, "setInterval", () => 0);
  const originalDocument = globalThis.document, originalStorage = globalThis.sessionStorage;
  const data = new Map();
  globalThis.sessionStorage = { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
  globalThis.document = { getElementById(id) { assert.ok(html.includes(`id="${id}"`), `Missing HTML control ${id}`); if (!elements.has(id)) elements.set(id, element()); return elements.get(id); }, createElement: element, querySelectorAll: () => [] };
  t.after(() => { globalThis.document = originalDocument; globalThis.sessionStorage = originalStorage; });
  t.mock.method(globalThis, "fetch", async () => ({ ok: true, json: async () => ({ configured: true, model: "test", plan: {intent:"chat", reply:"你好", memories:[]} }) }));
  let report = { status: "ready", workoutId: "fixture", userId: "local-user", exerciseId: "test", metrics: { amplitudeRetentionPercent: 80 }, reviewMoments: [{ timestampMs: 10000 }] };
  let memories = [], saves = 0, seeks = 0, history = [];
  const chat = initAgentChat({ getMemory: () => memories, setMemory: value => { memories = value; return true; }, getReport: () => report, getHistory: () => history, getReviews: () => [], onChange() {}, onSeek: ms => { seeks++; assert.equal(ms, 10000); }, onSaveReflection: reflection => { assert.equal(reflection.state, "answered"); saves++; } });
  t.after(() => chat.close());
  chat.beginReview(report);
  assert.equal(elements.get("agent-reflection").hidden, false);
  assert.ok(elements.get("reflection-question").textContent.includes("80%"));
  document.getElementById("agent-input").value = "今天没睡好，有点累";
  await elements.get("agent-form").events.submit({ preventDefault() {} });
  assert.equal(saves, 0); assert.equal(memories.length, 0);
  chat.saveReviewFeedback(); assert.equal(saves, 1);
  chat.saveReviewFeedback(); assert.equal(saves, 1);
  assert.ok(chat.getMcpTrace().some(item=>item.tool==="read_preferences" && item.ok));
  report = { ...report, workoutId: "next-fixture" }; chat.beginReview(report);
  document.getElementById("agent-input").value = "刚才有人按门铃";
  await elements.get("agent-form").events.submit({ preventDefault() {} });
  assert.ok(elements.get("agent-turns").children.at(-1).textContent.includes("这句话是在解释"));
  chat.saveReviewFeedback(); assert.equal(saves, 1);
  chat.clearReview(); report = { ...report, status: "insufficient-visibility", workoutId: "refused" }; chat.beginReview(report);
  assert.equal(elements.get("agent-reflection").hidden, true);
  assert.ok(elements.get("agent-status").textContent.includes("证据不足"));
  const send = async message => { document.getElementById("agent-input").value=message; await elements.get("agent-form").events.submit({preventDefault(){}}); };
  await send("今天少提醒我"); assert.equal(memories.length,0);
  await send("以后少提醒我"); assert.equal(memories[0].value,"更少提醒");
  assert.ok(chat.getMcpTrace().some(item=>item.tool==="apply_preferences" && item.ok));
  await send("以后恢复默认提醒"); assert.equal(memories[0].value,"默认提醒");
  await send("删除提醒偏好"); assert.equal(memories.length,0);
  await send("提醒太多了"); assert.equal(memories.length,0);
  await send("记住"); assert.equal(memories[0].value,"更少提醒");
  await chat.deletePreference("reminder-preference"); assert.equal(memories.length,0);
  chat.clearReview(); report=null;
  history=[{schemaVersion:"motion-report/v1",status:"ready",workoutId:"saved-a",userId:"local-user",exerciseId:"test",capturedAt:"2026-12-01T10:00:00Z",provenance:{algorithmVersion:"1"},metrics:{repCount:10,amplitudeRetentionPercent:90,medianPeakKneeAngle:170,maxTorsoDriftDegrees:10}},
    {schemaVersion:"motion-report/v1",status:"ready",workoutId:"saved-b",userId:"local-user",exerciseId:"test",capturedAt:"2026-12-02T10:00:00Z",provenance:{algorithmVersion:"1"},metrics:{repCount:15,amplitudeRetentionPercent:97,medianPeakKneeAngle:176,maxTorsoDriftDegrees:8}}];
  await send("查看训练记录");
  assert.ok(elements.get("agent-turns").children.at(-1).textContent.includes("已保存 2 次"));
  // A cloud planner can classify a direct history request as general chat.
  document.getElementById("agent-use-model").checked=true;
  await send("查看训练记录");
  assert.ok(elements.get("agent-turns").children.at(-1).textContent.includes("已保存 2 次"));
  await send("和上次比较");
  assert.ok(elements.get("agent-turns").children.at(-1).textContent.includes("10 次变为本次 15 次"));
  document.getElementById("agent-use-model").checked=false;
  await send("这次做了几次");
  assert.ok(elements.get("agent-turns").children.at(-1).textContent.includes("15 次"));
  await send("和上次比较");
  assert.ok(elements.get("agent-turns").children.at(-1).textContent.includes("10 次变为本次 15 次"));
  assert.ok(chat.getMcpTrace().some(item=>item.tool==="compare_workouts"));
});
