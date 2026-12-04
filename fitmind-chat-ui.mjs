import { agentApiRoot } from "./fitmind-deployment.mjs";
import { activeSession, newAgentSession, localAgentPlan, applyAgentTurn, decideCandidate, recordAgentBehavior } from "./fitmind-agent.mjs";
import { answerKnowledgeQuestion } from "./fitmind-rag.mjs";
import { answerWithEmbeddings } from "./fitmind-embedding.mjs";
import { compareWithPreviousWorkout } from "./fitmind-history.mjs";
import { resolveRepCount } from "./fitmind-memory.mjs";
import { createReflection, captureReflection } from "./fitmind-reflection.mjs";

const SESSION_KEY = "fitmind.agent-session.v1";
const API_ROOT = agentApiRoot();
export function readAgentSession() {
  try { return activeSession(JSON.parse(sessionStorage.getItem(SESSION_KEY))); }
  catch { return newAgentSession(); }
}
function saveSession(session) {
  try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(session)); return true; } catch { return false; }
}

export function initAgentChat({ getMemory, setMemory, getReport, getHistory, getReviews, onChange, onSaveReflection, onSeek }) {
  const $ = id => document.getElementById(id);
  let configured = false, busy = false, lastTrace = [], mode = "本地模式：有限的偏好识别，未调用大模型";
  let session = readAgentSession();
  const append = text => {
    session.turns = [...session.turns, { role: "assistant", content: text }].slice(-16);
    saveSession(session);
  };
  function render() {
    const expired = session.expiresAt <= Date.now();
    session = activeSession(session);
    if (expired) { saveSession(session); onChange(); }
    $("agent-mode").textContent = mode;
    $("agent-turns").replaceChildren();
    for (const turn of session.turns) {
      const item = document.createElement("p"); item.className = `agent-turn ${turn.role}`;
      item.textContent = `${turn.role === "user" ? "你" : "FitMind"}：${turn.content}`;
      $("agent-turns").append(item);
    }
    const entries = Object.entries(session.temporary).map(([category, item]) => category === "time-budget" ? `${item.value} 分钟` : item.value);
    $("agent-short-memory").textContent = entries.length ? `本次暂记：${entries.join("；")}。结束会话或闲置30分钟后清除。` : "本次没有临时要求。短期记忆不会自动变成长期偏好。";
    $("agent-pending").replaceChildren();
    for (const candidate of session.pending) {
      const box = document.createElement("div"); box.className = "agent-candidate";
      const text = document.createElement("p"); text.textContent = `以后也按“${candidate.value}”处理吗？依据：${candidate.evidence}`; box.append(text);
      for (const [label, accept] of [["是，记住", true], ["不用记住", false]]) {
        const button = document.createElement("button"); button.type = "button"; button.textContent = label; button.disabled = busy;
        button.addEventListener("click", () => confirm(candidate.category, accept)); box.append(button);
      }
      $("agent-pending").append(box);
    }
    $("agent-trace").textContent = lastTrace.map(item => JSON.stringify(item)).join("\n") || "发送消息后显示读取记忆、工具调用与记忆去向。";
    $("agent-send").disabled = busy; $("agent-new-session").disabled = busy;
    const replyButton = $("reflection-reply-form").querySelector("button");
    replyButton.disabled = busy;
    $("reflection-reply-status").textContent = busy ? "正在回复…" : [session.turns.filter(turn => turn.role === "assistant").at(-1)?.content, $("agent-status").textContent].filter(Boolean).join("\n");
    const reflection = session.reflection;
    const valid = reflection && getReport()?.workoutId === reflection.workoutId;
    $("agent-reflection").hidden = !valid;
    if (valid) {
      $("reflection-question").textContent = reflection.question;
      $("reflection-feedback").textContent = reflection.state === "skipped" ? "已跳过，本次不会形成对话复盘记录。"
        : reflection.feedback ? `你补充：${reflection.feedback.text}（用户自述，${reflection.saved ? "已确认保存" : "尚未保存"}；不是系统测量）。` : "可以描述当时的感受，也可以纠正我的观察。";
      $("reflection-seek").disabled = busy || reflection.timestampMs === null;
      $("reflection-skip").disabled = busy || reflection.saved || reflection.state === "skipped";
      $("reflection-save").disabled = busy || reflection.state !== "answered" || !!reflection.saved;
    }
  }
  function confirm(category, accept) {
    try {
      const result = decideCandidate({ session, memories: getMemory(), category, accept });
      if (accept && !setMemory(result.memories)) throw new Error("浏览器阻止了保存，长期记忆尚未更新。");
      session = result.session;
      append(accept ? "已记住这项偏好，之后会按它调整；你可以随时让我忘记。" : "好的，这项推测不会写入长期记忆。");
      lastTrace = [{ tool: "confirm_memory", accepted: accept, category }];
      onChange(); render();
    } catch (error) { $("agent-status").textContent = error.message; }
  }
  async function toolAnswer(intent, message) {
    if (/记得|记住了什么|刚才.*(?:说了什么|要求|安排)|今天.*安排|本次.*要求/u.test(message)) {
      const temporary = Object.entries(session.temporary).map(([key, item]) => key === "time-budget" ? `${item.value} 分钟` : item.value);
      return `本次要求：${temporary.join("；") || "尚未记录"}。长期偏好：${getMemory().map(item => item.value).join("；") || "尚未记录"}。`;
    }
    const report = getReport();
    if (/疼|痛|受伤|诊断|治疗/u.test(message)) intent = "knowledge";
    if (intent === "review") {
      lastTrace.push({ tool: "read_workout", workoutId: report?.workoutId ?? null });
      if (!report || report.status !== "ready") return "当前没有可用于复盘的有效报告，请先分析一段视频；我不会补写次数或动作表现。";
      const count = resolveRepCount(report, getReviews());
      return `本次记录 ${count.value} 次（${count.source === "user-confirmed" ? "用户确认" : "模型预测"}；原始预测 ${count.original} 次）。次数不代表动作质量合格，可在报告中回看并纠正。`;
    }
    if (intent === "compare") {
      lastTrace.push({ tool: "compare_workouts" });
      const comparison = compareWithPreviousWorkout(report, getHistory(), getReviews());
      if (comparison.status !== "comparable") return `${comparison.reason}，目前无法进行可靠的跨次比较。`;
      const change = comparison.changes.repCount;
      return `次数从上次 ${change.previous} 次变为本次 ${change.current} 次。上次来源：${change.previousSource === "user-confirmed" ? "用户确认" : "模型预测"}；本次来源：${change.currentSource === "user-confirmed" ? "用户确认" : "模型预测"}。${comparison.versionNote}次数更多不自动代表表现更好。`;
    }
    if (intent === "knowledge") {
      lastTrace.push({ tool: "retrieve_knowledge" });
      const result = await answerWithEmbeddings({ query: message, motionReport: report, onProgress: text => { $("agent-status").textContent = text; } });
      if (getReport()?.workoutId !== report?.workoutId) return "训练报告已经变化，请重新提问，我会使用当前报告。";
      lastTrace.push({ tool: "local_knowledge_retrieval", mode: result.retrievalMode, model: result.embeddingModel,
        sources: result.retrieval.map(hit => ({ sourceId: hit.sourceId, semanticScore: hit.semanticScore, lexicalScore: hit.lexicalScore })) });
      return (result.fallbackReason ? result.fallbackReason + "\n" : "") + result.answer + (result.citations?.length ? "\n" + result.citations.map(c => `[${c.index}] ${c.title}：${c.url}`).join("\n") : "");
    }
    return "";
  }
  $("agent-form").addEventListener("submit", async event => {
    event.preventDefault(); if (busy) return;
    const message = $("agent-input").value.trim(); if (!message) return;
    const requestWorkoutId = getReport()?.workoutId;
    session = activeSession(session);
    if (session.pending.length === 1 && /^(是的?|好|好的|记住|不用|不用记住|不要)$/u.test(message)) {
      confirm(session.pending[0].category, !/不用|不要/u.test(message)); $("agent-input").value = ""; return;
    }
    busy = true; $("agent-status").textContent = "正在理解并读取相关记忆…"; render();
    let plan = localAgentPlan(message);
    lastTrace = [{ tool: "read_memory", longTerm: getMemory().length, sessionTurns: session.turns.length }];
    try {
      if (configured && $("agent-use-model").checked) {
        try {
          const response = await fetch(`${API_ROOT}/chat`, { method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ message, turns: session.turns, memory: getMemory(), session: session.temporary }), signal: AbortSignal.timeout(35000) });
          if (!response.ok) throw new Error(response.status === 429 ? "请求较频繁，请稍后再试" : "模型服务暂不可用");
          const data = await response.json(); plan = data.plan;
          mode = `模型已调用：${data.model}${data.framework === "langgraph" ? " · LangGraph" : ""}`;
          lastTrace.push({ tool: "model_plan", model: data.model });
          if (Array.isArray(data.trace)) lastTrace.push(...data.trace);
        } catch (error) {
          mode = `${error.message === "请求较频繁，请稍后再试" ? error.message : "模型调用失败"}：本轮已降级为本地有限识别`;
          lastTrace.push({ tool: "fallback", reason: "model-unavailable" });
        }
      } else mode = "本地模式：有限的偏好识别，未调用大模型";
      let result;
      try { result = applyAgentTurn({ session, memories: getMemory(), message, plan }); }
      catch { result = applyAgentTurn({ session, memories: getMemory(), message, plan: localAgentPlan(message) }); mode = "模型输出不合规范：本轮使用本地有限识别"; }
      session = result.session; lastTrace.push(...result.trace);
      if (!setMemory(result.memories)) throw new Error("浏览器阻止了长期记忆保存；本轮不能确认已记住偏好。");
      const before = session.reflection;
      session.reflection = getReport()?.workoutId === requestWorkoutId ? captureReflection(before, getReport(), message, Date.now(), result.reflectionAnswer) : before;
      const captured = session.reflection !== before;
      if (captured) { session.reflection.saved = false;
        session.pending = session.pending.map(item => item.evidence === message ? { ...item, workoutId: session.reflection.workoutId } : item);
        lastTrace.push({ tool: "record_session_reflection", workoutId: session.reflection.workoutId, source: "user-self-report" }); }
      const answer = /疼|痛|受伤|诊断|治疗/u.test(message) ? await toolAnswer("knowledge", message)
        : captured ? "了解，这是你对这次训练的补充，不是画面能够确定的原因。已放入本次会话；如希望下次参考，请点击保存反馈。长期偏好仍单独确认。" : await toolAnswer(result.intent, message)
          || (session.reflection?.state === "awaiting" && !result.notices.length ? "这句话是在解释刚才那段动作吗？可以补充它与片段的关系；确认前不会写入训练反馈。" : "");
      const safeChat = result.intent === "chat" && !/[\d]|记住|保存|删除|诊断|治疗|保证|肌肉|瘦|减脂/u.test(result.reply) ? result.reply : "";
      append([...result.notices, answer || (result.notices.length ? "" : safeChat || "你可以告诉我本次要求、长期提醒偏好，或询问这次报告与历史变化。")].filter(Boolean).join("\n"));
      if (!saveSession(session)) $("agent-status").textContent = "短期存储被浏览器阻止，本次对话关闭后将丢失。";
      else $("agent-status").textContent = "已完成。视频与关键点没有发送给模型。";
      $("agent-input").value = ""; onChange();
    } catch (error) { $("agent-status").textContent = error.message; }
    finally { busy = false; render(); }
  });
  $("reflection-reply-form").addEventListener("submit", event => {
    event.preventDefault();
    if (busy) return;
    const message = $("reflection-reply").value.trim();
    if (!message) return;
    $("agent-input").value = message;
    $("agent-form").requestSubmit();
  });
  $("agent-new-session").addEventListener("click", () => {
    session = newAgentSession(); saveSession(session); lastTrace = [];
    $("agent-status").textContent = "本次对话、临时要求与待确认推测已清除，长期偏好保留。"; onChange(); render();
  });
  $("reflection-seek").addEventListener("click", () => {
    if (session.reflection?.workoutId === getReport()?.workoutId && Number.isFinite(session.reflection?.timestampMs)) onSeek(session.reflection.timestampMs);
  });
  $("reflection-skip").addEventListener("click", () => {
    if (!session.reflection) return;
    session.reflection = { ...session.reflection, state: "skipped", feedback: null }; saveSession(session); render();
  });
  $("reflection-save").addEventListener("click", () => {
    try {
      session = activeSession(session);
      onSaveReflection(session.reflection, getReport());
      session.reflection.saved = true; saveSession(session);
      $("agent-status").textContent = "已保存这次反馈与报告，下次会读取；本次感受不会变成长期身体状态。";
      onChange(); render();
    } catch (error) { $("agent-status").textContent = error.message; }
  });
  document.querySelectorAll("[data-agent-example]").forEach(button => button.addEventListener("click", () => {
    $("agent-input").value = button.dataset.agentExample; $("agent-input").focus();
  }));
  fetch(`${API_ROOT}/status`, { signal: AbortSignal.timeout(10000) }).then(response => response.ok ? response.json() : {})
    .then(status => { configured = !!status.configured; $("agent-use-model").disabled = !configured;
      mode = configured ? `模型服务已连接：${status.model}` : "本地模式：此页面未连接模型服务"; render(); })
    .catch(() => { $("agent-use-model").disabled = true; mode = "本地模式：此页面未连接模型服务"; render(); });
  setInterval(() => { if (!busy && session.expiresAt <= Date.now()) render(); }, 30000);
  render();
  return {
    beginReview(report) {
      session = activeSession(session);
      if (session.reflection?.workoutId === report?.workoutId) return;
      session.reflection = createReflection(report);
      if (session.reflection) append(session.reflection.question);
      else { saveSession(session); $("agent-status").textContent = "本次报告证据不足，先调整拍摄，不推断表现或原因。"; }
      render();
    },
    clearReview() { delete session.reflection; saveSession(session); render(); },
    behavior(kind) { session = recordAgentBehavior(session, kind); saveSession(session); render(); },
    forget(category) {
      session = activeSession(session); delete session.temporary[category];
      session.pending = session.pending.filter(item => item.category !== category); saveSession(session); render();
    },
    focus(message) { $("agent-input").value = message; $("agent-input").focus(); $("agent-form").scrollIntoView({ block: "center" }); },
  };
}
