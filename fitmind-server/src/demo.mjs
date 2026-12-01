import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createMotionReport } from "../../fitmind-report.mjs";
import { createMockCoachResponse, validateCoachResponse } from "./coach-boundary.mjs";
import { createFitMindStore } from "./store.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const dataDirectory = join(here, "..", "data");
mkdirSync(dataDirectory, { recursive: true });
const store = createFitMindStore({ filename: join(dataDirectory, "fitmind.sqlite") });

const report = createMotionReport({
  workoutId: "demo-workout-001",
  userId: "local-user",
  capturedAt: new Date().toISOString(),
  analysis: {
    status: "ready",
    repCount: 8,
    amplitudeRetentionPercent: 82,
    medianPeakKneeAngle: 156,
    maxTorsoDriftDegrees: 8,
    visibilityCoverage: 0.93,
    reviewMoments: [{ timestampMs: 18_200, kind: "amplitude-drop", repNumber: 6, retentionPercent: 73 }],
  },
});

store.saveWorkout(report);
const response = createMockCoachResponse({
  report,
  confirmedMemory: store.getConfirmedMemory(report.userId),
});
const validation = validateCoachResponse({ report, response });
if (!validation.ok) throw new Error(validation.errors.join("; "));

store.appendSessionTurn({
  sessionId: "demo-session",
  role: "assistant",
  content: JSON.stringify(response),
});

let memoryCandidate = null;
if (response.memoryProposal) {
  memoryCandidate = store.proposeMemory({
    userId: report.userId,
    ...response.memoryProposal,
    sourceWorkoutId: report.workoutId,
  });
}

console.log(JSON.stringify({
  reportSaved: report.workoutId,
  coachResponse: response,
  shortTermTurns: store.getSessionTurns("demo-session").length,
  confirmedLongTermMemory: store.getConfirmedMemory(report.userId),
  memoryCandidate,
  boundary: "The candidate is not long-term memory until the user confirms it outside the agent.",
}, null, 2));

store.close();
