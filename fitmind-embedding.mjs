import { KNOWLEDGE_BASE, retrieveKnowledge, knowledgeBoundary, knowledgeRetrievalQuery, answerKnowledgeQuestion } from "./fitmind-rag.mjs";

export const EMBEDDING_MODEL = "Xenova/bge-small-zh-v1.5";
const CACHE_KEY = "fitmind.knowledge-embeddings.v1";
const corpus = KNOWLEDGE_BASE.map(doc => `${doc.title}\n${doc.content}\n${doc.answerPoint}`);
const corpusSignature = JSON.stringify({ model: EMBEDDING_MODEL, dtype: "q8", pooling: "cls", corpus });
export function cosine(a, b) {
  if (!a?.length || a.length !== b?.length || [...a, ...b].some(x => !Number.isFinite(x))) throw new TypeError("INVALID_VECTOR");
  const dot = a.reduce((sum, value, i) => sum + value * b[i], 0);
  const norm = Math.hypot(...a) * Math.hypot(...b);
  if (!norm) throw new TypeError("EMPTY_VECTOR");
  return Math.max(-1, Math.min(1, dot / norm));
}
export function hybridMatches(query, queryVector, vectors) {
  if (vectors.length !== KNOWLEDGE_BASE.length) throw new TypeError("CORPUS_MISMATCH");
  const lexical = retrieveKnowledge(query, { limit: KNOWLEDGE_BASE.length });
  return KNOWLEDGE_BASE.map((doc, index) => {
    const hit = lexical.find(item => item.sourceId === doc.sourceId);
    const semanticScore = cosine(queryVector, vectors[index]);
    const lexicalScore = hit?.score ?? 0;
    return { sourceId: doc.sourceId, title: doc.title, semanticScore, lexicalScore,
      score: 2 + .7 * semanticScore + .3 * Math.min(lexicalScore / 8, 1), matchedTerms: hit?.matchedTerms ?? [] };
  }).filter(hit => hit.semanticScore >= .55 || hit.lexicalScore >= 2)
    .sort((a, b) => b.score - a.score || a.sourceId.localeCompare(b.sourceId)).slice(0, 3);
}

let worker, counter = 0;
const pending = new Map();
function embed(texts, onProgress = () => {}) {
  if (!worker) {
    worker = new Worker(new URL("./fitmind-embedding-worker.mjs", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }) => {
      const task = pending.get(data.id); if (!task) return;
      if (data.progress) { task.onProgress(data.progress); return; }
      clearTimeout(task.timer); pending.delete(data.id);
      if (data.error) task.reject(new Error(data.error)); else task.resolve(data.vectors);
    };
    worker.onerror = () => resetWorker();
  }
  return new Promise((resolve, reject) => {
    const id = ++counter;
    const timer = setTimeout(resetWorker, 300000);
    pending.set(id, { resolve, reject, onProgress, timer }); worker.postMessage({ id, texts });
  });
}
function resetWorker() {
  worker?.terminate(); worker = null;
  for (const task of pending.values()) { clearTimeout(task.timer); task.reject(new Error("EMBEDDING_UNAVAILABLE")); } pending.clear();
}
export function cancelEmbedding() { resetWorker(); }
let vectorCache;
async function documentVectors(onProgress) {
  if (!vectorCache) vectorCache = (async () => {
    try {
      const cached = JSON.parse(localStorage.getItem(CACHE_KEY));
      if (cached?.signature === corpusSignature && cached.vectors.length === corpus.length && cached.vectors.every(v => v.length === 512 && v.every(Number.isFinite))) return cached.vectors;
    } catch { /* Storage is optional. Only public corpus vectors are cached. */ }
    const vectors = await embed(corpus, onProgress);
    try { localStorage.setItem(CACHE_KEY, JSON.stringify({ signature: corpusSignature, vectors })); } catch { /* no persistent cache */ }
    return vectors;
  })().catch(error => { vectorCache = null; throw error; });
  return vectorCache;
}
export async function answerWithEmbeddings({ query, motionReport = null, onProgress = () => {}, embedding = null } = {}) {
  const boundary = knowledgeBoundary({ query, motionReport });
  if (boundary) return { ...boundary, retrievalMode: "boundary", embeddingModel: null };
  try {
    onProgress("正在本地生成语义向量；首次使用需要下载模型…");
    const retrievalQuery = knowledgeRetrievalQuery(query, motionReport);
    const vectors = embedding ? await embedding.embedDocuments(corpus) : await documentVectors(onProgress);
    const queryVector = embedding ? await embedding.embedQuery(retrievalQuery) : (await embed([retrievalQuery], onProgress))[0];
    const matches = hybridMatches(retrievalQuery, queryVector, vectors);
    const result = answerKnowledgeQuestion({ query, motionReport, matches });
    return { ...result, retrieval: result.retrieval.map(hit => ({ ...hit, semanticScore: matches.find(m => m.sourceId === hit.sourceId)?.semanticScore,
      lexicalScore: matches.find(m => m.sourceId === hit.sourceId)?.lexicalScore })), retrievalMode: "hybrid-local-embedding", embeddingModel: EMBEDDING_MODEL };
  } catch {
    return { ...answerKnowledgeQuestion({ query, motionReport }), retrievalMode: "lexical-fallback", embeddingModel: null,
      fallbackReason: "本地语义模型未能加载或运行，已降级为词项检索；可稍后重试。" };
  }
}
