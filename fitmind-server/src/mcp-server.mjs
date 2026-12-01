#!/usr/bin/env node
import { pathToFileURL } from "node:url";

import { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import * as z from "zod/v4";

import { openLocalStore } from "./local-store.mjs";

function textAndStructured(value) {
  return {
    content: [{ type: "text", text: JSON.stringify(value, null, 2) }],
    structuredContent: value,
  };
}

function compareWorkouts(current, previous) {
  if (!current || !previous) throw new Error("Both workout reports must exist");
  if (current.exerciseId !== previous.exerciseId) throw new Error("Only the same exercise can be compared");
  if (current.status !== "ready" || previous.status !== "ready") {
    throw new Error("Refused workout reports cannot be compared as scored evidence");
  }
  const delta = (key) => Math.round((current.metrics[key] - previous.metrics[key]) * 100) / 100;
  return {
    currentWorkoutId: current.workoutId,
    previousWorkoutId: previous.workoutId,
    exerciseId: current.exerciseId,
    repCountDelta: delta("repCount"),
    amplitudeRetentionPercentDelta: delta("amplitudeRetentionPercent"),
    medianPeakKneeAngleDelta: delta("medianPeakKneeAngle"),
    maxTorsoDriftDegreesDelta: delta("maxTorsoDriftDegrees"),
  };
}

export function createFitMindMcpServer({ store }) {
  const server = new McpServer({ name: "fitmind-local", version: "0.2.0" });

  server.registerResource(
    "workout-report",
    new ResourceTemplate("fitmind://workouts/{workoutId}/report", { list: undefined }),
    {
      title: "FitMind MotionReport v1",
      description: "Read-only deterministic motion evidence. The agent must not alter these metrics.",
      mimeType: "application/json",
    },
    async (uri, { workoutId }) => {
      const report = store.getWorkout(String(workoutId));
      if (!report) throw new Error(`Workout not found: ${workoutId}`);
      return { contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify(report) }] };
    },
  );

  server.registerResource(
    "confirmed-memory",
    new ResourceTemplate("fitmind://users/{userId}/memory", { list: undefined }),
    {
      title: "Confirmed FitMind memory",
      description: "Only user-confirmed long-term memory; proposed facts are excluded.",
      mimeType: "application/json",
    },
    async (uri, { userId }) => ({
      contents: [{
        uri: uri.href,
        mimeType: "application/json",
        text: JSON.stringify(store.getConfirmedMemory(String(userId))),
      }],
    }),
  );

  server.registerTool(
    "compare_workouts",
    {
      title: "Compare two FitMind workouts",
      description: "Deterministically compares two scoreable reports for the same exercise.",
      inputSchema: {
        currentWorkoutId: z.string().min(1),
        previousWorkoutId: z.string().min(1),
      },
      outputSchema: {
        currentWorkoutId: z.string(),
        previousWorkoutId: z.string(),
        exerciseId: z.string(),
        repCountDelta: z.number(),
        amplitudeRetentionPercentDelta: z.number(),
        medianPeakKneeAngleDelta: z.number(),
        maxTorsoDriftDegreesDelta: z.number(),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    },
    async ({ currentWorkoutId, previousWorkoutId }) => textAndStructured(
      compareWorkouts(store.getWorkout(currentWorkoutId), store.getWorkout(previousWorkoutId)),
    ),
  );

  server.registerTool(
    "propose_memory_update",
    {
      title: "Propose a FitMind memory",
      description: "Creates an unconfirmed memory candidate. It never confirms or exposes an approval token.",
      inputSchema: {
        userId: z.string().min(1),
        category: z.enum(["training-focus", "recording-preference", "exercise-preference", "reminder-preference"]),
        value: z.string().min(1).max(240),
        sourceWorkoutId: z.string().min(1).optional(),
      },
      outputSchema: {
        id: z.string(),
        category: z.string(),
        value: z.string(),
        sourceWorkoutId: z.string().nullable(),
        status: z.literal("proposed"),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    async (input) => textAndStructured(store.proposeMemory(input)),
  );

  return server;
}

async function main() {
  const store = openLocalStore();
  const server = createFitMindMcpServer({ store });
  await server.connect(new StdioServerTransport());
  console.error("FitMind MCP server running on stdio");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
