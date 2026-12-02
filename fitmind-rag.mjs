export const KNOWLEDGE_BASE = Object.freeze([
  Object.freeze({
    sourceId: "aaos-hip-abduction",
    title: "Hip Conditioning Program — Hip Abduction",
    publisher: "American Academy of Orthopaedic Surgeons (AAOS)",
    url: "https://www.orthoinfo.org/bodypart/hip-thigh/hip-conditioning-program/",
    reviewedAt: "2026-12-02",
    terms: ["侧卧", "抬腿", "髋外展", "髋", "腿", "膝盖", "膝关节", "身体", "躯干", "骨盆", "旋转", "前倾", "后倾", "姿势", "动作", "慢慢", "控制"],
    content: "侧卧髋外展时，下侧腿弯曲提供支撑，上侧腿伸直并缓慢抬起；膝保持伸直但不要锁死。下降过程也应缓慢。不要为了抬得更高而旋转腿。",
    answerPoint: "侧卧抬腿时，让下侧腿提供支撑，上侧腿保持伸直但不锁膝，并控制抬起与落下；不要通过旋转腿来追求更高幅度。",
  }),
  Object.freeze({
    sourceId: "aaos-clamshell",
    title: "Hip Conditioning Program — Clamshell",
    publisher: "American Academy of Orthopaedic Surgeons (AAOS)",
    url: "https://www.orthoinfo.org/bodypart/hip-thigh/hip-conditioning-program/",
    reviewedAt: "2026-12-02",
    terms: ["侧卧", "屈膝", "贝壳", "膝盖", "骨盆", "躯干", "稳定", "前倾", "后倾", "晃动", "代偿", "动作", "身体"],
    content: "侧卧屈膝动作中，双脚、膝和髋保持叠放。抬起上侧膝时双脚保持接触，骨盆不随动作移动，身体不要向前或向后倾倒。",
    answerPoint: "侧卧屈膝动作应优先保持骨盆和躯干稳定；如果身体向前后倾倒，应减小动作幅度并先恢复控制。",
  }),
  Object.freeze({
    sourceId: "cdc-gradual-progression",
    title: "Steps for Getting Started With Physical Activity",
    publisher: "U.S. Centers for Disease Control and Prevention (CDC)",
    url: "https://www.cdc.gov/healthy-weight-growth/physical-activity/getting-started.html",
    reviewedAt: "2026-12-02",
    terms: ["增加", "难度", "强度", "进阶", "加量", "加重量", "训练量", "次数", "时间", "逐步", "慢慢", "目标", "疲劳", "幅度", "下降"],
    content: "开始运动或提高训练要求时，应从适合自己当前能力的水平开始，再逐步增加时间或挑战，而不是一次性大幅提高。",
    answerPoint: "提高训练要求时，先从当前能够稳定完成的水平开始，再逐步增加时间或挑战，不要一次同时增加多个变量。",
  }),
  Object.freeze({
    sourceId: "cdc-strength-basics",
    title: "What Counts as Physical Activity for Adults",
    publisher: "U.S. Centers for Disease Control and Prevention (CDC)",
    url: "https://www.cdc.gov/physical-activity-basics/adding-adults/what-counts.html",
    reviewedAt: "2026-12-02",
    terms: ["力量", "次数", "组数", "重复", "训练", "肌肉", "阻力", "目标", "计划"],
    content: "成人力量训练可以使用自重、弹力带或负重。CDC用完整动作为一次重复，并以能够维持动作完成质量的训练安排作为通用说明；个人计划仍需结合能力和健康情况。",
    answerPoint: "力量训练可以使用自重、弹力带或负重；次数只是训练变量之一，应和动作控制、当前能力及恢复情况一起考虑。",
  }),
  Object.freeze({
    sourceId: "nhs-exercise-safety",
    title: "Exercise and your health: a guide to getting started",
    publisher: "Newcastle Hospitals NHS Foundation Trust",
    url: "https://www.newcastle-hospitals.nhs.uk/services/newcastle-occupational-health-service/information-for-staff/physiotherapy/self-help-leaflets/exercise-and-your-health-a-guide-to-getting-started/",
    reviewedAt: "2026-12-02",
    terms: ["疼", "疼痛", "头晕", "不适", "肿", "红", "受伤", "安全", "停止", "医生", "治疗", "诊断"],
    content: "出现头晕、新发突发疼痛、异常肿胀或关节发红等情况时，应停止当前运动、观察症状，并根据情况寻求医疗建议。",
    answerPoint: "若出现头晕、新发突发疼痛、异常肿胀或关节发红，应停止当前运动并寻求合适的医疗建议。",
  }),
]);

const medicalTerms = ["疼", "痛", "麻", "肿", "红", "受伤", "诊断", "治疗", "康复", "半月板", "韧带", "肌腱", "炎症", "骨折", "头晕", "胸闷", "胸痛"];
const personalTerms = ["我这次", "本次", "我的动作", "根据视频", "刚才", "这段视频", "动作报告"];

function normalize(value) {
  return String(value ?? "").toLowerCase().replace(/[\s，。！？、；：,.!?;:()（）]+/g, "");
}

function unique(values) {
  return [...new Set(values)];
}

function scoreDocument(query, document) {
  const compact = normalize(query);
  const matchedTerms = unique(document.terms.filter((term) => compact.includes(normalize(term))));
  const titleMatches = matchedTerms.filter((term) => normalize(document.title).includes(normalize(term))).length;
  const contentMatches = matchedTerms.filter((term) => normalize(document.content).includes(normalize(term))).length;
  return {
    score: Number((matchedTerms.length * 1.5 + titleMatches * 0.75 + contentMatches * 0.25).toFixed(2)),
    matchedTerms,
  };
}

export function retrieveKnowledge(query, { limit = 3 } = {}) {
  return KNOWLEDGE_BASE
    .map((document) => ({ ...document, ...scoreDocument(query, document) }))
    .filter((document) => document.score > 0)
    .sort((left, right) => right.score - left.score || left.sourceId.localeCompare(right.sourceId))
    .slice(0, limit)
    .map(({ answerPoint, content, terms, ...match }) => match);
}

function citationFor(document, index) {
  return {
    index: index + 1,
    sourceId: document.sourceId,
    title: document.title,
    publisher: document.publisher,
    url: document.url,
    reviewedAt: document.reviewedAt,
  };
}

function sourceById(sourceId) {
  return KNOWLEDGE_BASE.find((item) => item.sourceId === sourceId);
}

function refused(reasonCode, answer, citations = [], retrieval = []) {
  return { status: "refused", reasonCode, answer, citations, retrieval };
}

function hasAny(query, terms) {
  const compact = normalize(query);
  return terms.some((term) => compact.includes(normalize(term)));
}

function reportStatus(report) {
  if (!report) return "missing";
  return report.status === "ready" ? "ready" : "unscoreable";
}

function buildPersonalQuery(query, motionReport) {
  const metrics = motionReport.metrics ?? {};
  const additions = [];
  if (Number(metrics.maxTorsoDriftDegrees) >= 8) additions.push("侧卧 躯干 骨盆 稳定 前倾 后倾");
  if (Number(metrics.amplitudeRetentionPercent) < 90) additions.push("幅度下降 逐步 增加 难度 训练量");
  if (!additions.length) additions.push("侧卧 动作 控制 稳定");
  return `${query} ${additions.join(" ")}`;
}

function retrievalView(matches) {
  return matches.map(({ sourceId, title, score, matchedTerms }) => ({ sourceId, title, score, matchedTerms }));
}

function answerGeneral(matches) {
  const selected = matches.slice(0, 2).map((match) => sourceById(match.sourceId));
  const citations = selected.map(citationFor);
  const sentences = selected.map((source, index) => `${source.answerPoint} [${index + 1}]`);
  return {
    status: "answered",
    reasonCode: null,
    answer: sentences.join("\n"),
    citations,
    retrieval: retrievalView(matches),
  };
}

function answerPersonal(motionReport, matches) {
  const metrics = motionReport.metrics;
  const selectedIds = [];
  const observations = [];

  if (metrics.maxTorsoDriftDegrees >= 8) {
    selectedIds.push("aaos-clamshell", "aaos-hip-abduction");
    observations.push(`本次结构化报告记录到躯干最大漂移 ${metrics.maxTorsoDriftDegrees}°。这只是画面变化，不代表肌肉或关节问题；建议先回看对应时间点，并优先保持骨盆和躯干稳定。`);
  }
  if (metrics.amplitudeRetentionPercent < 90) {
    selectedIds.push("cdc-gradual-progression");
    observations.push(`后段动作幅度约为前段个人基线的 ${metrics.amplitudeRetentionPercent}%。不要据此判断“疲劳”或受伤；可以先维持当前难度，确认动作可稳定重复后再逐步增加挑战。`);
  }
  if (!observations.length) {
    selectedIds.push("aaos-hip-abduction");
    observations.push(`本次结构化报告记录到 ${metrics.repCount} 次完整动作，未发现达到当前回看阈值的幅度下降或躯干漂移。继续关注缓慢抬起、缓慢落下和身体稳定即可。`);
  }

  const retrievedIds = matches.map((item) => item.sourceId);
  const sources = unique(selectedIds)
    .filter((sourceId) => retrievedIds.includes(sourceId))
    .map(sourceById)
    .filter(Boolean);
  const fallbackSources = sources.length ? sources : matches.slice(0, 2).map((item) => sourceById(item.sourceId));
  const citations = fallbackSources.map(citationFor);
  const citationNumbers = new Map(citations.map((item) => [item.sourceId, item.index]));
  const guidance = fallbackSources.map((source) => `${source.answerPoint} [${citationNumbers.get(source.sourceId)}]`);

  return {
    status: "answered",
    reasonCode: null,
    answer: `${observations.join("\n")}\n${guidance.join("\n")}`,
    citations,
    retrieval: retrievalView(matches),
  };
}

export function knowledgeBoundary({ query, motionReport = null } = {}) {
  const cleanQuery = String(query ?? "").trim();
  if (!cleanQuery) return refused("empty-query", "请先输入一个与当前支持动作、训练进阶或运动安全有关的问题。");

  if (hasAny(cleanQuery, medicalTerms)) {
    const source = sourceById("nhs-exercise-safety");
    return refused(
      "medical-boundary",
      "我不能根据视频或描述判断疾病、损伤或治疗方案。若出现头晕、新发突发疼痛、异常肿胀或关节发红，请停止当前运动并咨询合适的医疗专业人员。[1]",
      [citationFor(source, 0)],
      [{ sourceId: source.sourceId, title: source.title, score: 1, matchedTerms: medicalTerms.filter((term) => normalize(cleanQuery).includes(normalize(term))) }],
    );
  }

  const personal = hasAny(cleanQuery, personalTerms);
  if (personal && reportStatus(motionReport) === "missing") {
    return refused("missing-motion-evidence", "这个问题需要本次动作证据。请先完成视频分析；在没有 MotionReport 时，我不会推测你的动作表现。");
  }
  if (personal && reportStatus(motionReport) === "unscoreable") {
    const reason = motionReport?.refusal?.message || "本次视频未达到可评分条件";
    return refused("unscoreable-motion-evidence", `本次 MotionReport 已拒绝评分：${reason}。请先调整机位或片段，再询问个性化建议。`);
  }

  return null;
}

export function knowledgeRetrievalQuery(query, motionReport) {
  return hasAny(query, personalTerms) && motionReport?.status === "ready" ? buildPersonalQuery(query, motionReport) : query;
}

export function answerKnowledgeQuestion({ query, motionReport = null, matches: suppliedMatches } = {}) {
  const boundary = knowledgeBoundary({ query, motionReport });
  if (boundary) return boundary;
  const cleanQuery = String(query).trim();
  const personal = hasAny(cleanQuery, personalTerms);
  const matches = suppliedMatches ? suppliedMatches.filter(item => sourceById(item.sourceId) && Number.isFinite(item.score))
    .map(item => ({ ...item, title: sourceById(item.sourceId).title, matchedTerms: Array.isArray(item.matchedTerms) ? item.matchedTerms : [] }))
    : retrieveKnowledge(knowledgeRetrievalQuery(cleanQuery, motionReport));
  if (!matches.length || matches[0].score < 2) {
    return refused(
      "insufficient-retrieval",
      "当前知识库没有找到足够相关的权威依据，因此不生成答案。你可以询问侧卧抬腿、屈膝侧卧动作、训练难度递增或运动安全边界。",
      [],
      retrievalView(matches),
    );
  }

  return personal ? answerPersonal(motionReport, matches) : answerGeneral(matches);
}
