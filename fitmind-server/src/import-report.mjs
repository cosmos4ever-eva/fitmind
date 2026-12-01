import { readFileSync } from "node:fs";

import { validateMotionReport } from "../../fitmind-report.mjs";
import { openLocalStore } from "./local-store.mjs";

const reportPath = process.argv[2];
if (!reportPath) throw new Error("Usage: npm run import:report -- <motion-report.json>");

const report = JSON.parse(readFileSync(reportPath, "utf8"));
const validation = validateMotionReport(report);
if (!validation.ok) throw new Error(validation.errors.join("; "));

const store = openLocalStore();
store.saveWorkout(report);
store.close();
console.log(`Imported ${report.workoutId} (${report.status})`);
