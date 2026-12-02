import { Annotation, StateGraph, START, END } from "@langchain/langgraph/web";
import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { validateAgentPlan } from "../../fitmind-agent.mjs";
import { answerKnowledgeQuestion } from "../../fitmind-rag.mjs";

const State = Annotation.Root({
  input: Annotation(), memory: Annotation(), rawPlan: Annotation(), plan: Annotation(),
  toolResult: Annotation(), trace: Annotation({ reducer: (a, b) => a.concat(b), default: () => [] }),
});

export function createAgentGraph(invokeModel) {
  const readMemory = tool(async ({ memory, session }) => ({ longTerm: memory, temporary: session }), {
    name: "read_memory", description: "Read supplied preference context without persistence or inference.",
    schema: z.object({ memory: z.array(z.any()), session: z.record(z.string(), z.any()) }),
  });
  const knowledge = tool(async ({ query }) => answerKnowledgeQuestion({ query }), {
    name: "retrieve_knowledge", description: "Retrieve cited knowledge with medical and report-evidence refusal gates. Browser may augment retrieval using local embeddings.",
    schema: z.object({ query: z.string().min(1).max(2000) }),
  });
  const stageMemory = tool(async ({ candidates }) => ({ candidates, persisted: false }), {
    name: "stage_memory", description: "Return validated memory proposals; never approve or persist them.",
    schema: z.object({ candidates: z.array(z.any()).max(3) }),
  });
  return new StateGraph(State)
    .addNode("read_memory", async s => ({ memory: await readMemory.invoke({ memory: s.input.memory, session: s.input.session }), trace: [{ node: "read_memory", tool: "read_memory" }] }))
    .addNode("infer_plan", async s => ({ rawPlan: await invokeModel({ ...s.input, memory: s.memory.longTerm, session: s.memory.temporary }), trace: [{ node: "infer_plan", provider: "langchain-chatopenai" }] }))
    .addNode("validate", s => ({ plan: validateAgentPlan(s.rawPlan, s.input.message), trace: [{ node: "validate", boundary: "current-message-evidence" }] }))
    .addNode("knowledge", async s => ({ toolResult: await knowledge.invoke({ query: s.input.message }), trace: [{ node: "knowledge", tool: "retrieve_knowledge", retrievalMode: "lexical-server" }] }))
    .addNode("stage_candidates", async s => ({ toolResult: await stageMemory.invoke({ candidates: s.plan.memories }), trace: [{ node: "stage_candidates", tool: "stage_memory", persisted: false }] }))
    .addNode("local_tool", s => ({ toolResult: { delegated: s.plan.intent === "review" ? "read_workout" : s.plan.intent === "compare" ? "compare_workouts" : "chat", location: "browser" }, trace: [{ node: "local_tool", location: "browser", intent: s.plan.intent }] }))
    .addNode("output_guard", s => ({ plan: validateAgentPlan(s.plan, s.input.message), trace: [{ node: "output_guard" }] }))
    .addEdge(START, "read_memory").addEdge("read_memory", "infer_plan").addEdge("infer_plan", "validate")
    .addConditionalEdges("validate", s => s.plan.intent === "knowledge" ? "knowledge" : s.plan.intent === "memory" ? "stage_candidates" : "local_tool")
    .addEdge("knowledge", "output_guard").addEdge("stage_candidates", "output_guard").addEdge("local_tool", "output_guard")
    .addEdge("output_guard", END).compile();
}
