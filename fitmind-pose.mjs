import { sampleFromLandmarks } from "./fitmind-motion.mjs";

const SDK_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/+esm";
const WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm";
const MODEL_URL = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";
const SAMPLE_INTERVAL_MS = 180;
async function createLandmarker() {
  const { FilesetResolver, PoseLandmarker } = await import(SDK_URL);
  const vision = await FilesetResolver.forVisionTasks(WASM_URL);
  const options = {
    baseOptions: { modelAssetPath: MODEL_URL, delegate: "CPU" },
    runningMode: "VIDEO",
    numPoses: 1,
    minPoseDetectionConfidence: 0.5,
    minPosePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  };
  return PoseLandmarker.createFromOptions(vision, options);
}

// Analyze decoded frames at fixed video timestamps, independent of playback speed.
export async function analyzeVideoFrames(video, landmarker, callbacks = {}) {
  const samples = [];
  video.pause();
  video.muted = true;
  for (let timestampMs = 0; timestampMs < Math.floor(video.duration * 1000); timestampMs += SAMPLE_INTERVAL_MS) {
    if (callbacks.signal?.aborted) throw new DOMException("分析已取消。", "AbortError");
    await seekFrame(video, timestampMs / 1000, callbacks.signal);
    if (callbacks.signal?.aborted) throw new DOMException("分析已取消。", "AbortError");
    const landmarks = landmarker.detectForVideo(video, timestampMs).landmarks?.[0];
    const sample = landmarks ? sampleFromLandmarks(landmarks, timestampMs) : null;
    // Missing detections must remain in the visibility denominator.
    samples.push(sample ?? {
      timestampMs, torsoAngle: Number.NaN,
      left: { kneeAngle: Number.NaN, lift: Number.NaN, visibility: 0 },
      right: { kneeAngle: Number.NaN, lift: Number.NaN, visibility: 0 },
    });
    callbacks.onLandmarks?.(landmarks ?? null, timestampMs);
    callbacks.onProgress?.(Math.min(1, (timestampMs + SAMPLE_INTERVAL_MS) / (video.duration * 1000)));
  }
  return samples;
}

function seekFrame(video, seconds, signal) {
  if (Math.abs(video.currentTime - seconds) < 0.00001 && video.readyState >= 2 && !video.seeking) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const finish = (error) => {
      clearTimeout(timer);
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("error", onError);
      signal?.removeEventListener("abort", onAbort);
      if (error) reject(error); else resolve();
    };
    const onSeeked = () => finish();
    const onError = () => finish(new Error("无法读取视频帧，请重试或更换视频格式。"));
    const onAbort = () => finish(new DOMException("分析已取消。", "AbortError"));
    const timer = setTimeout(onError, 15000);
    video.addEventListener("seeked", onSeeked);
    video.addEventListener("error", onError);
    signal?.addEventListener("abort", onAbort, { once: true });
    if (signal?.aborted) return onAbort();
    try { video.currentTime = seconds; } catch (error) { finish(error); }
  });
}

export async function analyzeLocalVideo(video, callbacks = {}) {
  if (!Number.isFinite(video.duration) || video.duration <= 0) throw new Error("视频尚未加载完成。");
  if (video.duration > 60.5) throw new Error("暂时只分析 60 秒以内的视频，请先截取一个动作片段。");
  // MediaPipe VIDEO timestamps must increase within one instance. A fresh
  // instance also prevents tracking state leaking into the next workout.
  const landmarker = await createLandmarker();
  try {
    return await analyzeVideoFrames(video, landmarker, callbacks);
  } finally {
    landmarker.close();
    video.pause();
    video.playbackRate = 1;
    video.currentTime = 0;
  }
}
