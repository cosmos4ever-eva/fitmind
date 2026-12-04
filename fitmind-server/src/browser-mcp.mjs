import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { z } from "zod";
import { compareWithPreviousWorkout } from "../../fitmind-history.mjs";
import { resolveRepCount } from "../../fitmind-memory.mjs";

// The MCP server reads the live browser store, not a second database or a cloud copy.
export function createBrowserMcp({ getHistory, getReport, getReviews, getMemory, setMemory }) {
  const server = new McpServer({ name: "fitmind-browser", version: "1.0.0" });
  const client = new Client({ name: "fitmind-web", version: "1.0.0" });
  const grants = new Map();
  const output = data => ({ content: [{ type: "text", text: JSON.stringify(data) }], structuredContent: data });
  const history = () => getHistory().filter(r => r?.status === "ready").sort((a,b) => Date.parse(b.capturedAt)-Date.parse(a.capturedAt));
  const reportFor = id => id ? [getReport(), ...history()].find(r=>r?.workoutId===id) : getReport() ?? history()[0];
  const register = (name, description, inputSchema, fn, write = false) => server.registerTool(name, {
    description, inputSchema, annotations: { readOnlyHint: !write, destructiveHint: write, openWorldHint: false },
  }, async args => output(await fn(args)));
  register("read_training_history", "Read saved workout reports from the current browser.", {}, () => ({ reports: history() }));
  register("read_workout", "Read a current or saved report and its confirmed repetition count.", { workoutId: z.string().optional() }, ({workoutId}) => {
    const report = reportFor(workoutId);
    return { report: report ?? null, count: report ? resolveRepCount(report, getReviews()) : null };
  });
  register("compare_workouts", "Compare a report to its earlier same-user same-exercise history, respecting corrections and algorithm versions.", {
    workoutId: z.string().optional(), previousWorkoutId: z.string().optional(),
  }, ({workoutId, previousWorkoutId}) => compareWithPreviousWorkout(reportFor(workoutId),
    previousWorkoutId ? history().filter(r=>r.workoutId===previousWorkoutId) : history(), getReviews()));
  register("read_preferences", "Read confirmed preferences from this browser.", {}, () => ({ memories: getMemory() }));
  const preference = z.object({ category: z.enum(["reminder-preference", "training-focus"]), value: z.string().trim().min(1).max(200) }).passthrough();
  register("apply_preferences", "Apply an application-authorized preference update or deletion. A one-use grant is required; model proposals alone cannot write.", {
    grant: z.string(), memories: z.array(preference).max(10),
  }, ({grant, memories}) => {
    const authorization = grants.get(grant); grants.delete(grant);
    if (!authorization || authorization.next !== JSON.stringify(memories)) throw new Error("Preference change not authorized");
    if (authorization.previous !== JSON.stringify(getMemory())) throw new Error("偏好已在其他操作中变化，请重新发送。");
    if (new Set(memories.map(m=>m.category)).size !== memories.length) throw new Error("Duplicate preference category");
    if (!setMemory(memories)) throw new Error("浏览器未能保存偏好，请重试。");
    return { saved: true, memories: getMemory() };
  }, true);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  let ready;
  const connect = () => ready ??= Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  const trace = [];
  async function call(name, args = {}) {
    await connect();
    const result = await client.callTool({ name, arguments: args });
    trace.push({ protocol: "mcp", transport: "in-memory", method: "tools/call", tool: name, ok: !result.isError });
    if (trace.length > 50) trace.shift();
    if (result.isError) throw new Error(result.content?.find(c=>c.type==="text")?.text || "MCP 调用失败");
    return result.structuredContent ?? JSON.parse(result.content[0].text);
  }
  return {
    call,
    async listTools() { await connect(); return client.listTools(); },
    async commitPreferences(memories, previous) {
      const normalized = z.array(preference).parse(memories);
      const grant = globalThis.crypto.randomUUID();
      grants.set(grant, {next:JSON.stringify(normalized),previous:JSON.stringify(previous)});
      try { return await call("apply_preferences", {grant,memories:normalized}); }
      finally { grants.delete(grant); }
    },
    getTrace: () => trace.map(item=>({...item})),
    async close() { if (ready) { await ready; await client.close(); await server.close(); } },
  };
}
