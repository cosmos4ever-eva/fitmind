export function createReviewRecord({ report, actualCount = "", events = [], durationSeconds, accuracy, note = "", recordedAt = new Date().toISOString() }) {
  if (!report?.workoutId) throw new TypeError("请先完成一次分析。");
  const actualRepCount = actualCount === "" ? null : Number(actualCount);
  if (actualRepCount !== null && (!Number.isInteger(actualRepCount) || actualRepCount < 0 || actualRepCount > 999)) {
    throw new TypeError("实际次数请输入 0–999 的整数，或留空。");
  }
  const checked = events.map(event => {
    if (!["missed", "extra"].includes(event.kind) || !Number.isFinite(event.timestampMs) ||
        event.timestampMs < 0 || !Number.isFinite(durationSeconds) || event.timestampMs > durationSeconds * 1000) {
      throw new TypeError("纠正时间点必须在当前视频范围内。");
    }
    return { kind: event.kind, timestampMs: Math.round(event.timestampMs), source: "user" };
  });
  return {
    schemaVersion: "fitmind-review/v2",
    report: JSON.parse(JSON.stringify(report)),
    feedback: { accuracy, note: String(note).slice(0, 2000) },
    correction: { actualRepCount, events: checked, source: "user", durationSeconds },
    recordedAt,
  };
}
