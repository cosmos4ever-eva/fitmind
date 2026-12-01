import { sampleFromLandmarks } from "./fitmind-motion.mjs";

const SDK_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/+esm";
const WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm";
const MODEL_URL = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";
const SAMPLE_INTERVAL_MS = 180;
const ANALYSIS_PLAYBACK_RATE = 4;

let landmarkerPromise;

async function createLandmarker() {
  const { FilesetResolver, PoseLandmarker } = await import(SDK_URL);
  const vision = await FilesetResolver.forVisionTasks(WASM_URL);
  const options = {
    baseOptions: { modelAssetPath: MODEL_URL, delegate: "GPU" },
    runningMode: "VIDEO",
    numPoses: 1,
    minPoseDetectionConfidence: 0.5,
    minPosePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  };
  try {
    return await PoseLandmarker.createFromOptions(vision, options);
  } catch (gpuError) {
    console.warn("FitMind: GPU delegate unavailable, falling back to CPU.", gpuError);
    return PoseLandmarker.createFromOptions(vision, {
      ...options,
      baseOptions: { modelAssetPath: MODEL_URL, delegate: "CPU" },
    });
  }
}

function getLandmarker() {
  landmarkerPromise ??= createLandmarker();
  return landmarkerPromise;
}

function restoreVideo(video) {
  video.pause();
  video.playbackRate = 1;
  video.currentTime = 0;
}

export async function analyzeLocalVideo(video, callbacks = {}) {
  if (!Number.isFinite(video.duration) || video.duration <= 0) {
    throw new Error("视频尚未加载完成。");
  }
  if (video.duration > 60.5) {
    throw new Error("v0.1 暂时只分析 60 秒以内的视频，请先截取一个动作片段。");
  }

  const landmarker = await getLandmarker();
  const samples = [];
  let lastSampleMs = -Infinity;
  let animationFrame = null;
  let settled = false;

  video.pause();
  video.currentTime = 0;
  video.muted = true;
  video.playbackRate = ANALYSIS_PLAYBACK_RATE;

  return new Promise((resolve, reject) => {
    const finish = (error) => {
      if (settled) return;
      settled = true;
      if (animationFrame !== null) cancelAnimationFrame(animationFrame);
      restoreVideo(video);
      if (error) reject(error);
      else resolve(samples);
    };

    const tick = () => {
      try {
        if (callbacks.signal?.aborted) {
          finish(new DOMException("分析已取消。", "AbortError"));
          return;
        }
        const timestampMs = Math.round(video.currentTime * 1000);
        if (video.readyState >= 2 && timestampMs - lastSampleMs >= SAMPLE_INTERVAL_MS) {
          const result = landmarker.detectForVideo(video, timestampMs);
          const landmarks = result.landmarks?.[0];
          if (landmarks) {
            const sample = sampleFromLandmarks(landmarks, timestampMs);
            if (sample) samples.push(sample);
            callbacks.onLandmarks?.(landmarks, timestampMs);
          } else {
            callbacks.onLandmarks?.(null, timestampMs);
          }
          lastSampleMs = timestampMs;
          callbacks.onProgress?.(Math.min(1, video.currentTime / video.duration));
        }
        if (video.ended || video.currentTime >= video.duration - 0.04) {
          finish();
          return;
        }
        animationFrame = requestAnimationFrame(tick);
      } catch (error) {
        finish(error);
      }
    };

    video.play()
      .then(() => {
        callbacks.onProgress?.(0);
        animationFrame = requestAnimationFrame(tick);
      })
      .catch(finish);
  });
}
