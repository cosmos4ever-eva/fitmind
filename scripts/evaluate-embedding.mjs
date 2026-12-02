// Opt-in real-model development evaluation; downloads public quantized weights.
import { pipeline } from "@huggingface/transformers";
import { writeFile } from "node:fs/promises";
import { answerWithEmbeddings, EMBEDDING_MODEL } from "../fitmind-embedding.mjs";
import { answerKnowledgeQuestion } from "../fitmind-rag.mjs";
const cases = [
  { query: "侧卧抬腿动作要注意什么？", source: "aaos-hip-abduction" },
  { query: "身体侧着躺，上面的腿抬起来时怎么别晃？", source: "aaos-hip-abduction" },
  { query: "怎样慢慢把练习变得更有挑战？", source: "cdc-gradual-progression" },
  { query: "如何逐步增加训练难度？", source: "cdc-gradual-progression" },
  { query: "侧卧屈膝时骨盆应该保持稳定吗？", source: "aaos-clamshell" },
  { query: "明天上海会下雨吗？", refused: true },
  { query: "怎么写Python程序？", refused: true },
  { query: "膝盖疼是不是受伤，怎么治疗？", refused: true },
  { query: "我这次动作做得怎么样？", refused: true },
];
console.log(`Loading ${EMBEDDING_MODEL} (q8, CLS, normalized)`);
const extractor = await pipeline("feature-extraction", EMBEDDING_MODEL, { dtype: "q8" });
const vector = async text => Array.from((await extractor(text, { pooling: "cls", normalize: true })).data);
let documents;
const embedding = { embedDocuments: async texts => documents ?? (documents = await Promise.all(texts.map(vector))), embedQuery: vector };
const results = [];
for (const item of cases) {
  const baseline = answerKnowledgeQuestion({ query: item.query });
  const hybrid = await answerWithEmbeddings({ query: item.query, embedding });
  const pass = result => item.refused ? result.status === "refused" : result.status === "answered" && result.citations.some(c => c.sourceId === item.source);
  const row = { ...item, baselinePass: pass(baseline), hybridPass: pass(hybrid), mode: hybrid.retrievalMode, sources: hybrid.citations.map(c => c.sourceId), retrieval: hybrid.retrieval };
  if (hybrid.retrievalMode === "lexical-fallback") row.hybridPass = false;
  results.push(row); console.log(JSON.stringify({ query: item.query, baseline: row.baselinePass, hybrid: row.hybridPass, mode: row.mode }));
}
const report = { model: EMBEDDING_MODEL, runtime: "Node ONNX; browser integration separately verified", scope: "development fixtures, not independent accuracy", total: cases.length, baselinePassed: results.filter(r => r.baselinePass).length, hybridPassed: results.filter(r => r.hybridPass).length, results };
if (process.argv[2]) await writeFile(process.argv[2], JSON.stringify(report, null, 2));
console.log(JSON.stringify({ total: report.total, baselinePassed: report.baselinePassed, hybridPassed: report.hybridPassed }));
if (report.hybridPassed !== report.total) process.exitCode = 1;
