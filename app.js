const video = document.querySelector("#sculptureVideo");
const cameraInput = document.querySelector("#cameraInput");
const canvas = document.querySelector("#cameraCanvas");
const ctx = canvas.getContext("2d");
const statusText = document.querySelector("#statusText");
const permissionText = document.querySelector("#permissionText");
const progressValue = document.querySelector("#progressValue");
const progressBar = document.querySelector("#progressBar");
const timeValue = document.querySelector("#timeValue");
const timeBar = document.querySelector("#timeBar");

const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const lerp = (from, to, amount) => from + (to - from) * amount;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const progressEase = 0.08;
const timelineEase = 0.035;

let rawCloseProgress = 0;
let handCloseProgress = 0;
let openRatioPeak = 1.45;
let closedRatioFloor = 0.82;
let hasHand = false;
let lastHandAt = 0;
let videoReady = false;

video.autoplay = false;
video.loop = false;
video.muted = true;
video.playsInline = true;

video.addEventListener("loadedmetadata", () => {
  videoReady = Number.isFinite(video.duration) && video.duration > 0;
  video.pause();
  video.currentTime = 0;
  updateMeters();
});

function averageLandmark(points) {
  return points.reduce(
    (center, point) => ({
      x: center.x + point.x / points.length,
      y: center.y + point.y / points.length,
      z: center.z + point.z / points.length,
    }),
    { x: 0, y: 0, z: 0 }
  );
}

function getHandCloseProgress(landmarks) {
  const wrist = landmarks[0];
  const palmCenter = averageLandmark([wrist, landmarks[5], landmarks[9], landmarks[13], landmarks[17]]);
  const palmWidth = Math.max(dist(landmarks[5], landmarks[17]), dist(wrist, landmarks[9]) * 0.72, 0.001);
  const fingertips = [landmarks[8], landmarks[12], landmarks[16], landmarks[20]];
  const averageTipDistance = fingertips.reduce((sum, tip) => sum + dist(tip, palmCenter), 0) / fingertips.length;
  const openRatio = averageTipDistance / palmWidth;
  const fingerCurl = fingertips.reduce((sum, tip, index) => {
    const pip = landmarks[[6, 10, 14, 18][index]];
    return sum + clamp(1 - dist(tip, wrist) / Math.max(dist(pip, wrist) * 1.72, 0.001));
  }, 0) / fingertips.length;

  openRatioPeak = Math.max(openRatioPeak * 0.995, openRatio);
  closedRatioFloor = Math.min(closedRatioFloor * 1.005, openRatio);

  const closedEnd = clamp(closedRatioFloor + 0.08, 0.68, 0.95);
  const openEnd = clamp(openRatioPeak * 0.9, 1.34, 1.75);
  const openness = clamp((openRatio - closedEnd) / Math.max(openEnd - closedEnd, 0.001));
  const distanceClose = 1 - openness * openness * (3 - 2 * openness);
  const closeProgress = clamp(distanceClose * 0.82 + fingerCurl * 0.18);

  if (closeProgress < 0.1) return 0;
  if (closeProgress > 0.9) return 1;
  return closeProgress;
}

function drawCamera(results) {
  ctx.save();
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.scale(-1, 1);
  ctx.drawImage(results.image, -canvas.width, 0, canvas.width, canvas.height);
  ctx.restore();

  if (!results.multiHandLandmarks?.length) return;

  for (const landmarks of results.multiHandLandmarks) {
    const mirroredLandmarks = landmarks.map((landmark) => ({
      ...landmark,
      x: 1 - landmark.x,
    }));

    window.drawConnectors(ctx, mirroredLandmarks, window.HAND_CONNECTIONS, {
      color: "rgba(217, 255, 106, 0.88)",
      lineWidth: 2,
    });
    window.drawLandmarks(ctx, mirroredLandmarks, {
      color: "#ff6f59",
      lineWidth: 1,
      radius: 3,
    });
  }
}

function onResults(results) {
  drawCamera(results);

  if (!results.multiHandLandmarks?.length) {
    hasHand = performance.now() - lastHandAt < 260;
    if (!hasHand) setStatus("Waiting for Gesture", "waiting");
    return;
  }

  hasHand = true;
  lastHandAt = performance.now();
  rawCloseProgress = getHandCloseProgress(results.multiHandLandmarks[0]);
}

function setStatus(text, mode) {
  statusText.textContent = text;
  statusText.className = `status ${mode}`;
}

function updateMeters() {
  const duration = videoReady ? video.duration : 0;
  const timeProgress = duration ? clamp(video.currentTime / duration) : 0;

  progressValue.textContent = handCloseProgress.toFixed(2);
  progressBar.style.width = `${handCloseProgress * 100}%`;
  timeValue.textContent = `${video.currentTime.toFixed(2)}s`;
  timeBar.style.width = `${timeProgress * 100}%`;
}

function tick() {
  if (videoReady && hasHand) {
    if (rawCloseProgress === 0) {
      handCloseProgress = 0;
    } else {
      handCloseProgress = lerp(handCloseProgress, rawCloseProgress, progressEase);
    }

    const targetTime = handCloseProgress * video.duration;
    video.currentTime = clamp(lerp(video.currentTime, targetTime, timelineEase), 0, video.duration);

    if (handCloseProgress === 0 && video.currentTime < 0.08) {
      video.currentTime = 0;
    } else if (handCloseProgress === 1 && video.duration - video.currentTime < 0.08) {
      video.currentTime = video.duration;
    }

    if (handCloseProgress >= 0.5) {
      setStatus("Hand Closed / Crumpling", "closed");
    } else {
      setStatus("Hand Open / Folding Back", "open");
    }
  }

  updateMeters();
  requestAnimationFrame(tick);
}

async function bootMediaPipe() {
  if (!window.Hands || !window.Camera) {
    permissionText.textContent = "MediaPipe 资源尚未加载，请检查网络后刷新页面。";
    setStatus("Waiting for Gesture", "waiting");
    return;
  }

  const hands = new window.Hands({
    locateFile: (file) => `./assets/vendor/mediapipe/hands/${file}`,
  });

  hands.setOptions({
    maxNumHands: 1,
    modelComplexity: 1,
    minDetectionConfidence: 0.68,
    minTrackingConfidence: 0.62,
  });
  hands.onResults(onResults);

  const camera = new window.Camera(cameraInput, {
    width: 640,
    height: 480,
    onFrame: async () => {
      await hands.send({ image: cameraInput });
    },
  });

  try {
    await camera.start();
    permissionText.textContent = "摄像头已连接。张开手回到头像，聚拢或握拳揉成纸团。";
  } catch (error) {
    permissionText.textContent = "摄像头权限未开启。请在浏览器地址栏允许 Camera 权限后刷新页面。";
    setStatus("Waiting for Gesture", "waiting");
    console.error(error);
  }
}

video.pause();
tick();
bootMediaPipe();
