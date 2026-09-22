import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { FilesetResolver, PoseLandmarker } from "@mediapipe/tasks-vision";

export type PosePoint = {
  x: number;
  y: number;
  z: number;
  visibility: number;
  presence: number;
};

export type PoseFrame = {
  timestamp_ms: number;
  image_landmarks: PosePoint[];
  world_landmarks: PosePoint[];
};

type RawPoint = Partial<PosePoint>;
const intervalMs = 200;
const maxFrames = 300;
const upperBody = [11, 12, 13, 14, 15, 16];
const connections: [number, number][] = [
  [11, 12],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
];

function number(value: number | undefined) {
  return Number.isFinite(value) ? value! : 0;
}

export function posePoint(point: RawPoint): PosePoint {
  return {
    x: number(point.x),
    y: number(point.y),
    z: number(point.z),
    visibility: Math.max(0, Math.min(1, number(point.visibility))),
    presence: Math.max(0, Math.min(1, number(point.presence))),
  };
}

export function upperBodyVisibility(points: PosePoint[]) {
  if (points.length !== 33) return 0;
  return upperBody.reduce((sum, index) => sum + points[index].visibility, 0) / upperBody.length;
}

export function usePoseCapture(videoRef: RefObject<HTMLVideoElement | null>) {
  const pose = useRef<PoseLandmarker | null>(null);
  const request = useRef(0);
  const active = useRef(false);
  const startedAt = useRef(0);
  const lastFrameAt = useRef(-intervalMs);
  const collected = useRef<PoseFrame[]>([]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<"idle" | "loading" | "ready" | "capturing" | "error">("idle");
  const [error, setError] = useState("");
  const [frameCount, setFrameCount] = useState(0);
  const [tracking, setTracking] = useState(0);
  const [durationMs, setDurationMs] = useState(0);

  const clearOverlay = useCallback(() => {
    const context = canvas.current?.getContext("2d");
    if (context && canvas.current) context.clearRect(0, 0, canvas.current.width, canvas.current.height);
  }, []);

  const stop = useCallback(() => {
    active.current = false;
    cancelAnimationFrame(request.current);
    setState((value) => (value === "error" ? value : "ready"));
    clearOverlay();
    return collected.current.slice();
  }, [clearOverlay]);

  const dispose = useCallback(() => {
    active.current = false;
    cancelAnimationFrame(request.current);
    pose.current?.close();
    pose.current = null;
    clearOverlay();
  }, [clearOverlay]);

  useEffect(() => dispose, [dispose]);

  const draw = useCallback((points: PosePoint[]) => {
    const video = videoRef.current;
    const element = canvas.current;
    if (!video || !element || !video.videoWidth || !video.videoHeight) return;
    if (element.width !== video.videoWidth || element.height !== video.videoHeight) {
      element.width = video.videoWidth;
      element.height = video.videoHeight;
    }
    const context = element.getContext("2d");
    if (!context) return;
    context.clearRect(0, 0, element.width, element.height);
    context.strokeStyle = "rgba(226, 255, 244, .9)";
    context.fillStyle = "rgba(226, 255, 244, .96)";
    context.lineWidth = Math.max(2, element.width / 280);
    for (const [from, to] of connections) {
      if (points[from].visibility < 0.45 || points[to].visibility < 0.45) continue;
      context.beginPath();
      context.moveTo(points[from].x * element.width, points[from].y * element.height);
      context.lineTo(points[to].x * element.width, points[to].y * element.height);
      context.stroke();
    }
    for (const index of upperBody) {
      if (points[index].visibility < 0.45) continue;
      context.beginPath();
      context.arc(points[index].x * element.width, points[index].y * element.height, Math.max(3, element.width / 130), 0, Math.PI * 2);
      context.fill();
    }
  }, [videoRef]);

  const initialize = useCallback(async () => {
    if (pose.current) return true;
    setState("loading");
    setError("");
    try {
      const vision = await FilesetResolver.forVisionTasks("/mediapipe/wasm");
      pose.current = await PoseLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: "/models/pose_landmarker_lite.task" },
        runningMode: "VIDEO",
        numPoses: 1,
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
      setState("ready");
      return true;
    } catch (caught) {
      pose.current?.close();
      pose.current = null;
      setState("error");
      setError("Не удалось открыть локальный датчик позы. Проверьте установку приложения и попробуйте снова.");
      console.error("Local pose initialization failed", caught);
      return false;
    }
  }, []);

  const start = useCallback(async () => {
    const video = videoRef.current;
    if (!video || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
      setError("Сначала включите камеру и дождитесь изображения.");
      return false;
    }
    if (!(await initialize())) return false;
    collected.current = [];
    startedAt.current = performance.now();
    lastFrameAt.current = -intervalMs;
    active.current = true;
    setFrameCount(0);
    setTracking(0);
    setDurationMs(0);
    setError("");
    setState("capturing");
    const loop = (timestamp: number) => {
      if (!active.current || !pose.current) return;
      const source = videoRef.current;
      if (source && source.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && timestamp - lastFrameAt.current >= intervalMs) {
        lastFrameAt.current = timestamp;
        try {
          const result = pose.current.detectForVideo(source, timestamp);
          const image = result.landmarks[0]?.map(posePoint);
          const world = result.worldLandmarks[0]?.map(posePoint);
          if (image?.length === 33 && world?.length === 33) {
            const visibility = upperBodyVisibility(image);
            setTracking(visibility);
            draw(image);
            if (visibility >= 0.45) {
              collected.current.push({
                timestamp_ms: Math.round(timestamp - startedAt.current),
                image_landmarks: image,
                world_landmarks: world,
              });
              if (collected.current.length % 5 === 0) setFrameCount(collected.current.length);
            }
          } else {
            setTracking(0);
            clearOverlay();
          }
        } catch (caught) {
          active.current = false;
          setState("error");
          setError("Обработка позы остановлена. Камера продолжает работать без сохранения keypoints.");
          console.error("Local pose frame failed", caught);
          return;
        }
      }
      const elapsed = Math.round(timestamp - startedAt.current);
      setDurationMs(elapsed);
      if (elapsed >= 60_000 || collected.current.length >= maxFrames) {
        active.current = false;
        setFrameCount(collected.current.length);
        setState("ready");
        setError("Сбор остановлен: достигнут лимит 60 секунд или 300 кадров.");
        return;
      }
      request.current = requestAnimationFrame(loop);
    };
    request.current = requestAnimationFrame(loop);
    return true;
  }, [clearOverlay, draw, initialize, videoRef]);

  const reset = useCallback(() => {
    stop();
    collected.current = [];
    setFrameCount(0);
    setTracking(0);
    setDurationMs(0);
    setError("");
  }, [stop]);

  return { canvas, state, error, frameCount, tracking, durationMs, start, stop, reset, dispose };
}
