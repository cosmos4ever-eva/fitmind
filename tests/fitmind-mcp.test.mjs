import assert from "node:assert/strict";
import test from "node:test";

import { Client } from "../fitmind-server/node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js";
import { InMemoryTransport } from "../fitmind-server/node_modules/@modelcontextprotocol/sdk/dist/esm/inMemory.js";
import { createFitMindMcpServer } from "../fitmind-server/src/mcp-server.mjs";
import { createFitMindStore } from "../fitmind-server/src/store.mjs";

function workout(workoutId, amplitudeRetentionPercent, capturedAt) {
  return {
    schemaVersion: "motion-report/v1",
    workoutId,
    userId: "local-user",
    exerciseId: "side-lying-tuck-lift-return",
    capturedAt,
    status: "ready",
    metrics: {
      repCount: 8,
      amplitudeRetentionPercent,
      medianPeakKneeAngle: 156,
      maxTorsoDriftDegrees: 8,
      visibilityCoverage: 0.93,
    },
    reviewMoments: [],
    provenance: { source: "fitmind-motion-engine", algorithmVersion: "0.1.0" },
  };
}

test("MCP exposes read-only workout evidence and deterministic comparison tools", async () => {
  const store = createFitMindStore({ filename: ":memory:" });
  store.saveWorkout(workout("previous", 91, "2026-11-20T10:00:00.000Z"));
  store.saveWorkout(workout("current", 82, "2026-11-24T10:00:00.000Z"));

  const server = createFitMindMcpServer({ store });
  const client = new Client({ name: "fitmind-test-client", version: "1.0.0" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

  const listed = await client.listTools();
  assert.deepEqual(listed.tools.map((tool) => tool.name).sort(), ["compare_workouts", "propose_memory_update"]);

  const comparison = await client.callTool({
    name: "compare_workouts",
    arguments: { currentWorkoutId: "current", previousWorkoutId: "previous" },
  });
  assert.equal(comparison.structuredContent.amplitudeRetentionPercentDelta, -9);

  const resource = await client.readResource({ uri: "fitmind://workouts/current/report" });
  assert.equal(JSON.parse(resource.contents[0].text).workoutId, "current");

  const proposal = await client.callTool({
    name: "propose_memory_update",
    arguments: {
      userId: "local-user",
      category: "training-focus",
      value: "优先关注后半段抬腿幅度",
      sourceWorkoutId: "current",
    },
  });
  assert.equal(proposal.structuredContent.status, "proposed");
  assert.equal("approvalToken" in proposal.structuredContent, false);
  let memory = await client.readResource({ uri: "fitmind://users/local-user/memory" });
  assert.deepEqual(JSON.parse(memory.contents[0].text), []);

  const approvalToken = store.issueApprovalToken(proposal.structuredContent.id);
  store.confirmMemory(proposal.structuredContent.id, approvalToken);
  memory = await client.readResource({ uri: "fitmind://users/local-user/memory" });
  assert.equal(JSON.parse(memory.contents[0].text)[0].value, "优先关注后半段抬腿幅度");

  await client.close();
  await server.close();
  store.close();
});
