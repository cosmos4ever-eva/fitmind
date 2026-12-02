const CATEGORIES = new Set(["reminder-preference", "training-focus"]);
export function saveMemory(existing, { category, value, source = "user", reason = "", workoutId = null }, now = new Date().toISOString()) {
  if (!CATEGORIES.has(category) || typeof value !== "string" || !value.trim() || value.trim().length > 200) {
    throw new TypeError("请选择记忆类型，并填写 1–200 字的内容。");
  }
  const previous = existing.find(item => item?.category === category);
  return [{ category, value: value.trim(), source, reason, workoutId, status: "confirmed",
    createdAt: previous?.createdAt ?? now, updatedAt: now },
    ...existing.filter(item => item?.category !== category)];
}

export function resolveRepCount(report, reviews = []) {
  const correction = reviews.filter(record => record?.schemaVersion === "fitmind-review/v2" &&
    record.report?.workoutId === report?.workoutId && record.report?.userId === report?.userId &&
    record.report?.exerciseId === report?.exerciseId && record.correction?.source === "user")
    .sort((a, b) => (Date.parse(b.recordedAt) || 0) - (Date.parse(a.recordedAt) || 0))[0];
  const actual = correction?.correction.actualRepCount;
  const valid = Number.isInteger(actual) && actual >= 0 && actual <= 999;
  return { value: valid ? actual : report?.metrics?.repCount,
    source: valid ? "user-confirmed" : "model", original: report?.metrics?.repCount,
    confirmedAt: valid ? correction.recordedAt : null };
}
