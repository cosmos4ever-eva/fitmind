import { saveMemory } from "./fitmind-memory.mjs";

export const SESSION_TTL_MS = 30 * 60 * 1000;
export function newAgentSession(now = Date.now()) {
  return { version: 1, expiresAt: now + SESSION_TTL_MS, turns: [], temporary: {}, pending: [], events: {} };
}
export function activeSession(value, now = Date.now()) {
  return value?.version === 1 && value.expiresAt > now ? structuredClone(value) : newAgentSession(now);
}
const temporaryWords = /今天|这次|本次|这一组|现在|暂时|仅这|只这/u;
const durableWords = /以后|今后|每次|长期|一直|默认|记住|从今/u;
const noStore = /别记|不要记|不用记|不保存|别保存/u;
const forgetWords = /忘掉|忘记|删除|清除/u;
export function extractExplicitPreferences(message) {
  const text = message.trim();
  const clauses = text.split(/[，,。；;！？\n]+/u).map(part => part.trim()).filter(Boolean);
  if (clauses.length > 1) {
    let inheritedScope = null;
    return clauses.flatMap(clause => {
      const explicitScope = temporaryWords.test(clause) || noStore.test(clause) ? "session"
        : durableWords.test(clause) && !/可能|也许|如果|假如|比如|例如|他说|她说|朋友/u.test(clause) ? "long_term" : null;
      if (explicitScope) inheritedScope = explicitScope;
      return extractExplicitPreferences(clause).map(action => ({ ...action,
        scope: action.scope === "candidate" && inheritedScope ? inheritedScope : action.scope }));
    });
  }
  if (forgetWords.test(text)) {
    const category = /提醒|打断/u.test(text) ? "reminder-preference" : /重点|关注/u.test(text) ? "training-focus" : null;
    return category ? [{ scope: "forget", category, evidence: text }] : /所有|全部/u.test(text)
      ? ["reminder-preference", "training-focus"].map(category => ({ scope: "forget", category, evidence: text })) : [];
  }
  const scope = temporaryWords.test(text) || noStore.test(text) ? "session"
    : durableWords.test(text) && !/可能|也许|如果|假如|比如|例如|他说|她说|朋友/u.test(text) ? "long_term" : "candidate";
  const result = [];
  let reminder = null;
  if (/恢复.*提醒|正常提醒|默认提醒|不要少提醒|不用少提醒|别减少提醒/u.test(text)) reminder = "默认提醒";
  else if (/少.{0,5}提醒|少.{0,5}打断|别.{0,5}打断|不要.{0,5}打断|提醒太多|打断太多|太频繁/u.test(text)) reminder = "更少提醒";
  if (reminder) result.push({ scope, category: "reminder-preference", value: reminder, evidence: text });
  const focus = text.match(/(?:重点(?:是|放在)?|优先(?:关注)?|关注)([^。！？；]{2,80})/u);
  if (focus && !/应该|什么|哪里|如何|怎么/u.test(text)) result.push({ scope, category: "training-focus", value: focus[1].replace(/^(?:改为|放在|是|为)/u, "").trim(), evidence: text });
  else if (/(?:习惯|喜欢).{0,8}(?:慢一点|慢一些|慢点|慢节奏)/u.test(text) && !/不喜欢|不习惯|不是/u.test(text)) result.push({ scope, category: "training-focus", value: "按自己习惯的慢节奏复盘", evidence: text });
  const minutes = text.match(/(\d{1,3}|二十|三十|十五|十)\s*(?:分钟|分)(?!钟以外)/u);
  if (minutes && /练|训练|时间|分钟/u.test(text)) {
    const number = Number(minutes[1]) || ({ 十: 10, 二十: 20, 三十: 30, 十五: 15, 半个小时: 30 })[minutes[1]];
    if (number > 0 && number <= 180) result.push({ scope: "session", category: "time-budget", value: String(number), evidence: text });
  }
  return result;
}

export function validateAgentPlan(plan, message) {
  if (!plan || !["memory", "review", "compare", "knowledge", "chat"].includes(plan.intent) || !Array.isArray(plan.memories)) {
    throw new TypeError("Invalid agent plan");
  }
  const explicit = extractExplicitPreferences(message);
  const memories = plan.memories.slice(0, 3).filter(item => item &&
    ["reminder-preference", "training-focus", "time-budget"].includes(item.category) &&
    ["session", "candidate", "long_term"].includes(item.scope) &&
    typeof item.value === "string" && item.value.trim().length > 0 && item.value.length <= 200 &&
    typeof item.evidence === "string" && item.evidence.trim().length > 0 && message.includes(item.evidence))
    .map(item => {
      const direct = explicit.find(action => action.category === item.category && action.value === item.value);
      const temporary = direct?.scope === "session" || temporaryWords.test(item.evidence) || noStore.test(item.evidence) || item.category === "time-budget";
      // The model never authorizes a durable write. Only an explicit matching
      // user directive or a later confirmation can do that.
      return { ...item, scope: temporary ? "session" : direct?.scope === "long_term" ? "long_term" : "candidate" };
    }).filter(item => item.category !== "time-budget" || /^\d{1,3}$/u.test(item.value) && Number(item.value) > 0 && Number(item.value) <= 180);
  const reply = typeof plan.reply === "string" ? plan.reply.slice(0, 1000) : "";
  const reflectionAnswer = plan.reflectionAnswer?.evidence === message ? { evidence: message } : null;
  return { intent: plan.intent, memories, reply, reflectionAnswer };
}

export function localAgentPlan(message) {
  const intent = /上次|比较|进步|变化/u.test(message) ? "compare"
    : /这次.*(?:怎么样|表现|做了|几次)|本次.*(?:报告|分析)|训练记录|历史记录|保存过/u.test(message) ? "review"
      : /怎么|为什么|应该|注意|疼|痛|受伤/u.test(message) ? "knowledge" : "memory";
  return { intent, memories: [], reply: "" };
}

export function applyAgentTurn({ session, memories, message, plan, now = Date.now() }) {
  const next = activeSession(session, now);
  let durable = structuredClone(memories);
  const notices = [], trace = [];
  const explicit = extractExplicitPreferences(message);
  const validated = validateAgentPlan(plan, message);
  const actions = [...explicit, ...validated.memories.filter(item => !explicit.some(action => action.category === item.category))];
  for (const action of actions) {
    trace.push({ tool: action.scope === "forget" ? "forget_preference" : "route_memory", category: action.category, scope: action.scope });
    if (action.scope === "forget") {
      durable = durable.filter(item => item.category !== action.category);
      delete next.temporary[action.category];
      next.pending = next.pending.filter(item => item.category !== action.category);
      notices.push("已忘记这项偏好，后续不再按它调整。");
    } else if (action.scope === "session") {
      next.temporary[action.category] = { value: action.value, evidence: action.evidence, updatedAt: new Date(now).toISOString() };
      notices.push(`本次会话记住：${action.category === "time-budget" ? action.value + " 分钟的时间限制" : action.value}。不会自动转为长期偏好。`);
    } else if (action.scope === "long_term") {
      durable = saveMemory(durable, { category: action.category, value: action.value, source: "explicit-user-directive", reason: action.evidence }, new Date(now).toISOString());
      next.pending = next.pending.filter(item => item.category !== action.category);
      delete next.temporary[action.category];
      notices.push(`已根据你的明确要求记住“${action.value}”，以后会使用；你可以随时让我忘记。`);
    } else if (!durable.some(item => item.category === action.category && item.value === action.value)) {
      next.pending = [...next.pending.filter(item => item.category !== action.category), {
        category: action.category, value: action.value, evidence: action.evidence, createdAt: new Date(now).toISOString(),
      }].slice(-3);
      notices.push(`我推测你可能偏好“${action.value}”。要以后也这样吗？确认前不会写入长期记忆。`);
    }
  }
  next.turns = [...next.turns, { role: "user", content: message.slice(0, 2000) }].slice(-16);
  next.expiresAt = now + SESSION_TTL_MS;
  return { session: next, memories: durable, notices, trace, intent: validated.intent, reply: validated.reply, reflectionAnswer: validated.reflectionAnswer };
}

export function decideCandidate({ session, memories, category, accept, now = Date.now() }) {
  const next = activeSession(session, now);
  const candidate = next.pending.find(item => item.category === category);
  if (!candidate) throw new Error("这条记忆候选已过期或不存在。");
  const durable = accept ? saveMemory(memories, { ...candidate, source: "agent-inference-confirmed", reason: candidate.evidence }, new Date(now).toISOString()) : memories;
  next.pending = next.pending.filter(item => item.category !== category);
  return { session: next, memories: durable };
}

export function effectiveAgentMemory(memories, session, now = Date.now()) {
  const active = activeSession(session, now);
  return [...Object.entries(active.temporary).filter(([category]) => category !== "time-budget")
    .map(([category, item]) => ({ category, value: item.value, source: "session" })),
    ...memories.filter(item => !Object.hasOwn(active.temporary, item.category))];
}

export function recordAgentBehavior(session, kind, now = Date.now()) {
  const next = activeSession(session, now);
  if (kind !== "dismiss-reminder") return next;
  next.events[kind] = (next.events[kind] || 0) + 1;
  if (next.events[kind] === 3 && !next.pending.some(item => item.category === "reminder-preference")) {
    next.pending.push({ category: "reminder-preference", value: "更少提醒", evidence: "本会话三次选择跳过提醒", createdAt: new Date(now).toISOString() });
  }
  return next;
}
