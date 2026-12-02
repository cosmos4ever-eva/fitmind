// Report observations and user explanations remain separate evidence sources.
export function createReflection(report) {
  if (!report || report.status !== "ready") return null;
  const moment = report.reviewMoments?.find(item => Number.isFinite(item.timestampMs) && item.timestampMs >= 0);
  const retention = report.metrics?.amplitudeRetentionPercent;
  const observation = Number.isFinite(retention)
    ? `报告中的后段幅度保持为 ${retention}%。` : "本次已有动作报告。";
  return { workoutId: report.workoutId, userId: report.userId, exerciseId: report.exerciseId,
    state: "awaiting", timestampMs: moment?.timestampMs ?? null,
    question: `${observation}${moment ? `可以回看 ${Math.round(moment.timestampMs / 1000)} 秒附近。` : "没有可定位的回看片段。"}这和你的实际感受一致吗？你当时是主动调整、感觉累了，还是观察不准确？也可以跳过。我不会仅凭画面猜原因。`,
    feedback: null };
}

export function captureReflection(reflection, report, message, now = Date.now(), modelAnswer = null) {
  if (!reflection || !report || report.status !== "ready" || reflection.workoutId !== report.workoutId || reflection.userId !== report.userId || reflection.exerciseId !== report.exerciseId || reflection.state === "skipped") return reflection;
  // Explicit questions/commands are not answers to the outstanding review.
  if (/忘掉|忘记|删除|清除|[?？]|^(为什么|怎么|如何|帮我|查一下)/u.test(message)) return reflection;
  const relevant = /累|疲|睡|主动|刻意|故意|放慢|慢一点|幅度|准确|不准|机位|挡住|符合|一致|没感觉|不确定|不知道|习惯|喜欢|提醒|打断/u.test(message);
  if (!relevant && modelAnswer?.evidence !== message) return reflection;
  const disputed = /不准|不符合|不一致|看错|误判|调整机位|挡住/u.test(message);
  const intentional = /(?:主动|刻意|故意).{0,8}(?:降低|减小|缩小).{0,4}幅度/u.test(message) && !/不是|并非|没有|不确定|可能/u.test(message);
  const kind = disputed ? "observation-disputed" : intentional ? "intentional-amplitude"
    : /今天|这次|累|疲|睡/u.test(message) ? "session-context" : "self-report";
  return { ...reflection, state: "answered", feedback: { text: message.slice(0, 2000), kind,
    source: "user-self-report", recordedAt: new Date(now).toISOString() } };
}

export function saveReflection(records, reflection, report, now = Date.now()) {
  if (!reflection?.feedback || reflection.state !== "answered" || reflection.workoutId !== report?.workoutId || reflection.userId !== report.userId || reflection.exerciseId !== report.exerciseId || report.status !== "ready") throw new TypeError("请先回答本次复盘问题，再保存。");
  const record = { schemaVersion: "fitmind-reflection/v1", workoutId: report.workoutId, userId: report.userId,
    exerciseId: report.exerciseId, capturedAt: report.capturedAt, savedAt: new Date(now).toISOString(),
    question: reflection.question, timestampMs: reflection.timestampMs, feedback: { ...reflection.feedback },
    algorithmVersion: report.provenance?.algorithmVersion, source: "user-confirmed-reflection" };
  return [record, ...records.filter(item => !(item.workoutId === record.workoutId && item.userId === record.userId && item.exerciseId === record.exerciseId))].slice(0, 20);
}

export function reflectionForReport(records, report) {
  return records.find(item => item.schemaVersion === "fitmind-reflection/v1" && item.source === "user-confirmed-reflection" && item.workoutId === report?.workoutId && item.userId === report.userId && item.exerciseId === report.exerciseId);
}

export function nextSessionBriefing({ reports = [], reflections = [], memories = [], temporary = {} } = {}) {
  const latest = reports.find(report => report.status === "ready");
  const reflection = reflectionForReport(reflections, latest);
  const lines = [latest ? "已读取上次确认的训练记录，用于本次复盘比较。" : "还没有确认的训练记录。本次先记录，分析后我会邀请你一起复盘。"];
  if (reflection) lines.push(["observation-disputed", "intentional-amplitude"].includes(reflection.feedback.kind)
    ? "上次你纠正了幅度观察的含义，本次不依据那次幅度下降自动减少目标；先核对观察。"
    : "上次的个人感受已作为那次训练的反馈保存，不会当成你今天的状态。" );
  for (const category of ["reminder-preference", "training-focus"]) {
    const value = temporary[category]?.value || memories.find(item => item.category === category)?.value;
    if (value) lines.push(`${temporary[category] ? "本次临时要求" : "当前长期偏好"}：${value}。`);
  }
  if (temporary["time-budget"]) lines.push(`本次时间：${temporary["time-budget"].value} 分钟。`);
  return lines.join(" ");
}
