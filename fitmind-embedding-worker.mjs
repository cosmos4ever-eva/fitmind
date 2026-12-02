// Dedicated worker: model inference does not block video controls or typing.
let extractor;
let queue = Promise.resolve();
self.onmessage = event => {
  const { id, texts } = event.data;
  queue = queue.then(async () => {
    try {
      if (!extractor) {
        const { pipeline, env } = await import("https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js");
        env.allowLocalModels = false;
        env.backends.onnx.wasm.numThreads = 1;
        extractor = await pipeline("feature-extraction", "Xenova/bge-small-zh-v1.5", {
          dtype: "q8", device: "wasm", progress_callback: progress => {
            self.postMessage({ id, progress: progress.status === "progress" ? `正在下载语义模型：${Math.round(progress.progress ?? 0)}%` : "正在准备本地语义模型…" });
          },
        });
      }
      const vectors = [];
      for (const text of texts) vectors.push(Array.from((await extractor(text, { pooling: "cls", normalize: true })).data));
      self.postMessage({ id, vectors });
    } catch { extractor = null; self.postMessage({ id, error: "EMBEDDING_UNAVAILABLE" }); }
  });
};
