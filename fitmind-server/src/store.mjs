import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";

import { validateMotionReport } from "../../fitmind-report.mjs";

export function createFitMindStore({ filename, now = () => Date.now() }) {
  const db = new DatabaseSync(filename);
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS workout_reports (
      workout_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      exercise_id TEXT NOT NULL,
      captured_at TEXT NOT NULL,
      status TEXT NOT NULL,
      report_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS workout_reports_user_time
      ON workout_reports(user_id, captured_at DESC);
    CREATE TABLE IF NOT EXISTS memory_facts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      category TEXT NOT NULL,
      value TEXT NOT NULL,
      source_workout_id TEXT,
      status TEXT NOT NULL CHECK(status IN ('proposed', 'confirmed', 'rejected')),
      approval_token TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      confirmed_at TEXT
    );
    CREATE INDEX IF NOT EXISTS memory_facts_user_status
      ON memory_facts(user_id, status, created_at DESC);
    CREATE TABLE IF NOT EXISTS agent_session_turns (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('user', 'assistant', 'tool')),
      content TEXT NOT NULL,
      created_at_ms INTEGER NOT NULL,
      expires_at_ms INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS agent_session_turns_session
      ON agent_session_turns(session_id, id);
  `);

  const saveStatement = db.prepare(`
    INSERT INTO workout_reports
      (workout_id, user_id, exercise_id, captured_at, status, report_json)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const getStatement = db.prepare("SELECT report_json FROM workout_reports WHERE workout_id = ?");
  const listStatement = db.prepare(`
    SELECT report_json FROM workout_reports
    WHERE user_id = ? ORDER BY captured_at DESC
  `);
  const proposeMemoryStatement = db.prepare(`
    INSERT INTO memory_facts
      (id, user_id, category, value, source_workout_id, status)
    VALUES (?, ?, ?, ?, ?, 'proposed')
  `);
  const issueApprovalStatement = db.prepare(`
    UPDATE memory_facts SET approval_token = ? WHERE id = ? AND status = 'proposed'
  `);
  const confirmMemoryStatement = db.prepare(`
    UPDATE memory_facts
    SET status = 'confirmed', approval_token = NULL, confirmed_at = CURRENT_TIMESTAMP
    WHERE id = ? AND status = 'proposed' AND approval_token = ?
  `);
  const confirmedMemoryStatement = db.prepare(`
    SELECT id, category, value, source_workout_id
    FROM memory_facts
    WHERE user_id = ? AND status = 'confirmed'
    ORDER BY confirmed_at ASC
  `);
  const appendSessionStatement = db.prepare(`
    INSERT INTO agent_session_turns
      (session_id, role, content, created_at_ms, expires_at_ms)
    VALUES (?, ?, ?, ?, ?)
  `);
  const sessionTurnsStatement = db.prepare(`
    SELECT role, content FROM agent_session_turns
    WHERE session_id = ? AND expires_at_ms > ?
    ORDER BY id ASC
  `);
  const deleteExpiredTurnsStatement = db.prepare(
    "DELETE FROM agent_session_turns WHERE expires_at_ms <= ?",
  );

  return Object.freeze({
    saveWorkout(report) {
      const validation = validateMotionReport(report);
      if (!validation.ok) throw new TypeError(validation.errors.join("; "));
      const existing = getStatement.get(report.workoutId);
      if (existing) {
        if (existing.report_json === JSON.stringify(report)) return report.workoutId;
        throw new Error(`MotionReport ${report.workoutId} is immutable and cannot be overwritten`);
      }
      saveStatement.run(
        report.workoutId,
        report.userId,
        report.exerciseId,
        report.capturedAt,
        report.status,
        JSON.stringify(report),
      );
      return report.workoutId;
    },
    getWorkout(workoutId) {
      const row = getStatement.get(workoutId);
      return row ? JSON.parse(row.report_json) : null;
    },
    listWorkouts(userId) {
      return listStatement.all(userId).map((row) => JSON.parse(row.report_json));
    },
    proposeMemory({ userId, category, value, sourceWorkoutId = null }) {
      if (!userId || !category || !value) throw new TypeError("userId, category, and value are required");
      const id = randomUUID();
      proposeMemoryStatement.run(id, userId, category, value, sourceWorkoutId);
      return { id, category, value, sourceWorkoutId, status: "proposed" };
    },
    issueApprovalToken(candidateId) {
      const token = randomUUID();
      const result = issueApprovalStatement.run(token, candidateId);
      if (result.changes !== 1) throw new Error("Memory candidate is unavailable for approval");
      return token;
    },
    confirmMemory(candidateId, approvalToken) {
      const result = confirmMemoryStatement.run(candidateId, approvalToken);
      if (result.changes !== 1) throw new Error("Invalid approval token or memory candidate state");
      return candidateId;
    },
    getConfirmedMemory(userId) {
      return confirmedMemoryStatement.all(userId).map((row) => ({
        id: row.id,
        category: row.category,
        value: row.value,
        sourceWorkoutId: row.source_workout_id,
      }));
    },
    appendSessionTurn({ sessionId, role, content, ttlMs = 86_400_000 }) {
      if (!sessionId || !["user", "assistant", "tool"].includes(role) || !content) {
        throw new TypeError("sessionId, valid role, and content are required");
      }
      const createdAtMs = now();
      appendSessionStatement.run(sessionId, role, content, createdAtMs, createdAtMs + ttlMs);
    },
    getSessionTurns(sessionId) {
      const timestamp = now();
      deleteExpiredTurnsStatement.run(timestamp);
      return sessionTurnsStatement.all(sessionId, timestamp).map((row) => ({
        role: row.role,
        content: row.content,
      }));
    },
    close() {
      db.close();
    },
  });
}
