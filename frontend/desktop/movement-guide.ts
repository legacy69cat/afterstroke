import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { FilesetResolver, PoseLandmarker } from "@mediapipe/tasks-vision";
import { posePoint, type PosePoint } from "./pose-capture";

export type GuideExercise = "arm-forward" | "arm-side" | "elbow";
type Phase = "unknown" | "rest" | "active" | "middle";

const upperBody = [11, 12, 13, 14, 15, 16];
const connections: [number, number][] = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16]];

function angle(a: PosePoint, b: PosePoint, c: PosePoint) {
  const first = [a.x - b.x, a.y - b.y];
  const second = [c.x - b.x, c.y - b.y];
  const denominator = Math.hypot(...first) * Math.hypot(...second);
  if (!denominator) return Number.NaN;
  return Math.acos(Math.max(-1, Math.min(1, (first[0] * second[0] + first[1] * second[1]) / denominator))) * 180 / Math.PI;
}

function bestArm(points: PosePoint[]) {
  const candidates = [[11, 13, 15], [12, 14, 16]];
  return candidates.reduce((best, arm) => {
    const quality = arm.reduce((sum, index) => sum + points[index].visibility, 0) / arm.length;
    return quality > best.quality ? { arm, quality } : best;
  }, { arm: candidates[0], quality: 0 });
}

export function movementPhase(exercise: GuideExercise, points: PosePoint[]): { phase: Phase; quality: number } {
  if (points.length !== 33) return { phase: "unknown", quality: 0 };
  const upperQuality = upperBody.reduce((sum, index) => sum + points[index].visibility, 0) / upperBody.length;
  const { arm, quality } = bestArm(points);
  if (upperQuality < 0.45 || quality < 0.45) return { phase: "unknown", quality: Math.min(upperQuality, quality) };
  const [shoulder, elbow, wrist] = arm.map((index) => points[index]);
  if (exercise === "elbow") {
    const value = angle(shoulder, elbow, wrist);
    if (!Number.isFinite(value)) return { phase: "unknown", quality: 0 };
    return { phase: value <= 110 ? "active" : value >= 150 ? "rest" : "middle", quality: Math.min(upperQuality, quality) };
  }
  // A webcam can observe lift height, but cannot reliably distinguish forward from side lift.
  const lift = shoulder.y - wrist.y;
  return { phase: lift >= 0.14 ? "active" : lift <= 0.04 ? "rest" : "middle", quality: Math.min(upperQuality, quality) };
}

export function nextGuideState(
  before: { phase: Phase; activeAt: number; sawMiddle: boolean; reps: number; incomplete: number; fast: number },
  phase: Phase,
  timestamp: number,
) {
  // Arm a new cycle only from rest. Losing tracking discards the unfinished cycle.
  if (phase === "unknown") return { ...before, phase, activeAt: 0, sawMiddle: false };
  if (before.phase === "unknown") return phase === "rest" ? { ...before, phase } : before;
  // Keep the reached endpoint latched while the arm travels back through the middle.
  if (phase === "middle") return before.phase === "active" ? before : { ...before, phase, sawMiddle: true };
  if (phase === "active" && before.phase !== "active") return { ...before, phase, activeAt: timestamp, sawMiddle: false };
  if (phase === "rest" && before.phase === "active") {
    const duration = timestamp - before.activeAt;
    return { phase, activeAt: 0, sawMiddle: false, reps: before.reps + 1, incomplete: before.incomplete, fast: duration < 650 ? before.fast + 1 : before.fast };
  }
  if (phase === "rest" && before.phase === "middle" && before.sawMiddle) {
    return { ...before, phase, sawMiddle: false, incomplete: before.incomplete + 1 };
  }
  return { ...before, phase, sawMiddle: false };
}

export function useMovementGuide(videoRef: RefObject<HTMLVideoElement | null>, exerciseId: string, initialReps = 0) {
  const pose = useRef<PoseLandmarker | null>(null);
  const request = useRef(0);
  const active = useRef(false);
  const generation = useRef(0);
  const lastFrameAt = useRef(0);
  const guide = useRef({ phase: "unknown" as Phase, activeAt: 0, sawMiddle: false, reps: initialReps, incomplete: 0, fast: 0 });
  const canvas = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<"idle" | "loading" | "ready" | "tracking" | "error">("idle");
  const [error, setError] = useState("");
  const [reps, setReps] = useState(initialReps);
  const [incomplete, setIncomplete] = useState(0);
  const [fast, setFast] = useState(0);
  const [quality, setQuality] = useState(0);
  const [prompt, setPrompt] = useState("Нажмите «Начать занятие», чтобы включить технический счёт.");

  const clear = useCallback(() => {
    const context = canvas.current?.getContext("2d");
    if (context && canvas.current) context.clearRect(0, 0, canvas.current.width, canvas.current.height);
  }, []);
  const stop = useCallback(() => {
    generation.current += 1;
    active.current = false;
    guide.current = nextGuideState(guide.current, "unknown", 0);
    cancelAnimationFrame(request.current);
    clear();
    setState((value) => value === "error" ? value : "ready");
  }, [clear]);
  const dispose = useCallback(() => {
    generation.current += 1;
    active.current = false;
    cancelAnimationFrame(request.current);
    pose.current?.close();
    pose.current = null;
    clear();
  }, [clear]);
  useEffect(() => dispose, [dispose]);

  const draw = useCallback((points: PosePoint[]) => {
    const video = videoRef.current;
    const element = canvas.current;
    if (!video || !element || !video.videoWidth || !video.videoHeight) return;
    if (element.width !== video.videoWidth || element.height !== video.videoHeight) { element.width = video.videoWidth; element.height = video.videoHeight; }
    const context = element.getContext("2d");
    if (!context) return;
    context.clearRect(0, 0, element.width, element.height);
    context.strokeStyle = "rgba(226, 255, 244, .9)";
    context.fillStyle = "rgba(226, 255, 244, .96)";
    context.lineWidth = Math.max(2, element.width / 280);
    for (const [from, to] of connections) {
      if (points[from].visibility < 0.45 || points[to].visibility < 0.45) continue;
      context.beginPath(); context.moveTo(points[from].x * element.width, points[from].y * element.height); context.lineTo(points[to].x * element.width, points[to].y * element.height); context.stroke();
    }
  }, [videoRef]);

  const initialize = useCallback(async (attempt: number) => {
    if (pose.current) return true;
    setState("loading"); setError("");
    try {
      const vision = await FilesetResolver.forVisionTasks("/mediapipe/wasm");
      if (attempt !== generation.current) return false;
      const detector = await PoseLandmarker.createFromOptions(vision, { baseOptions: { modelAssetPath: "/models/pose_landmarker_lite.task" }, runningMode: "VIDEO", numPoses: 1, minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5 });
      if (attempt !== generation.current) { detector.close(); return false; }
      pose.current = detector;
      setState("ready"); return true;
    } catch (caught) {
      if (attempt !== generation.current) return false;
      pose.current?.close(); pose.current = null; setState("error"); setError("Не удалось открыть локальный датчик движения. Можно продолжить с ручным счётом."); console.error("Local movement guide initialization failed", caught); return false;
    }
  }, []);

  const start = useCallback(async () => {
    if (active.current) return true;
    const attempt = ++generation.current;
    const video = videoRef.current;
    if (!video || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return false;
    if (!(["arm-forward", "arm-side", "elbow"] as string[]).includes(exerciseId)) return false;
    if (!(await initialize(attempt)) || attempt !== generation.current) return false;
    guide.current = nextGuideState(guide.current, "unknown", 0);
    setQuality(0); setPrompt("Расположите плечи, локти и кисть в кадре.");
    active.current = true; lastFrameAt.current = 0; setState("tracking");
    const loop = (timestamp: number) => {
      if (!active.current || !pose.current) return;
      if (timestamp - lastFrameAt.current >= 160) {
        lastFrameAt.current = timestamp;
        try {
          const result = pose.current.detectForVideo(videoRef.current!, timestamp);
          const points = result.landmarks[0]?.map(posePoint);
          if (points?.length === 33) {
            const observation = movementPhase(exerciseId as GuideExercise, points);
            guide.current = nextGuideState(guide.current, observation.phase, timestamp);
            setQuality(observation.quality);
            draw(points);
            if (observation.phase === "unknown") setPrompt("В кадре должны быть плечи, локти и кисть.");
            else {
              const next = guide.current;
              guide.current = next; setReps(next.reps); setIncomplete(next.incomplete); setFast(next.fast);
              setPrompt(observation.phase === "active" ? "Плавно верните руку в исходное положение." : observation.phase === "rest" ? "Начинайте следующий повтор, когда будете готовы." : "Двигайтесь в комфортном диапазоне.");
            }
          } else { guide.current = nextGuideState(guide.current, "unknown", timestamp); setQuality(0); setPrompt("Поза не видна. Проверьте положение камеры."); clear(); }
        } catch (caught) { active.current = false; setState("error"); setError("Технический счёт остановлен. Камера остаётся доступна как зеркало."); console.error("Local movement guide frame failed", caught); return; }
      }
      request.current = requestAnimationFrame(loop);
    };
    request.current = requestAnimationFrame(loop);
    return true;
  }, [clear, draw, exerciseId, initialize, videoRef]);

  const snapshot = useCallback(() => ({ ...guide.current }), []);
  return { canvas, state, error, reps, incomplete, fast, quality, prompt, start, stop, snapshot, dispose };
}
