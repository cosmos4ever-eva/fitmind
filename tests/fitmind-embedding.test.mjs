import test from "node:test";
import assert from "node:assert/strict";
import { hybridMatches, cosine, answerWithEmbeddings } from "../fitmind-embedding.mjs";
import { KNOWLEDGE_BASE } from "../fitmind-rag.mjs";
const vectors = KNOWLEDGE_BASE.map((_, i) => i === 0 ? [1, 0] : [0, 1]);
test("semantic retrieval can retrieve without literal term overlap", () => {
  const hits = hybridMatches("测试近义表达", [1, 0], vectors);
  assert.equal(hits[0].sourceId, KNOWLEDGE_BASE[0].sourceId); assert.equal(hits[0].lexicalScore, 0);
  assert.equal(hits[0].semanticScore, 1);
  assert.throws(() => cosine([0, 0], [1, 0])); assert.throws(() => cosine([1], [1, 2]));
});
test("medical and missing-report refusal gates run before any embedding", async () => {
  let calls = 0; const embedding = { embedDocuments() { calls++; throw Error(); } };
  for (const query of ["膝盖疼怎么治疗", "我这次动作如何"]) {
    const r = await answerWithEmbeddings({ query, embedding }); assert.equal(r.status, "refused"); assert.equal(r.retrievalMode, "boundary");
  }
  assert.equal(calls, 0);
});
test("hybrid answers retain canonical citations and invalid vectors fail to labeled lexical fallback", async () => {
  const result = await answerWithEmbeddings({ query: "测试近义表达", embedding: { embedDocuments: async () => vectors, embedQuery: async () => [1, 0] } });
  assert.equal(result.retrievalMode, "hybrid-local-embedding"); assert.equal(result.status, "answered");
  assert.equal(result.citations[0].url, KNOWLEDGE_BASE[0].url);
  const failure = await answerWithEmbeddings({ query: "侧卧抬腿要注意什么", embedding: { embedDocuments: async () => { throw Error("offline"); } } });
  assert.equal(failure.retrievalMode, "lexical-fallback"); assert.ok(failure.fallbackReason);
});
