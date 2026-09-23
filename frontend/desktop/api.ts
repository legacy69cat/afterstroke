export type Exercise = {
  id: string;
  type: "movement" | "speech";
  name: string;
  area: string;
  duration: number;
  steps: string[];
};
export type Profile = {
  name: string;
  goals: ("movement" | "speech")[];
  duration: 5 | 10 | 15;
  voice: boolean;
  large_text: boolean;
  onboarding_completed: boolean;
};
export type Feedback = {
  elapsed_seconds: number;
  manual_reps: number;
  technical_reps?: number | null;
  step: number;
  pain: "none" | "mild" | "strong" | null;
  fatigue: "none" | "medium" | "strong" | null;
  difficulty: "easy" | "normal" | "hard" | null;
  safety_event: "pain" | "difficulty" | null;
  notes: string;
};
export type Session = Feedback & {
  id: string;
  exercise_id: string;
  name: string;
  type: "movement" | "speech";
  baseline: boolean;
  status: "draft" | "completed";
  started_at: string;
  completed_at: string | null;
  has_audio: boolean;
  audio_consent: boolean;
  analysis: { status: "not_available"; metrics: null };
};
export type PoseCaptureSummary = {
  id: string;
  created_at: string;
  exercise_id: string;
  exercise_name: string;
  protocol_version: "pose-capture-v1";
  pose_provider: "mediapipe-pose-landmarker-lite";
  consent_to_local_keypoints: true;
  notes: string;
  frame_count: number;
  duration_ms: number;
  upper_body_visibility_mean: number;
  annotation: PoseCaptureAnnotation;
};
export type PoseCaptureAnnotation = {
  manual_rep_count: number | null;
  participant_code: number | null;
  cycle_label: "complete_cycle" | "partial_attempt" | "not_recorded";
  body_position: "seated" | "standing" | "not_recorded";
  camera_view: "front" | "left" | "right" | "not_recorded";
  movement_side: "left" | "right" | "both" | "not_recorded";
  dataset_status: "unreviewed" | "usable" | "exclude";
  review_notes: string;
};
export type PoseValidationRecord = {
  capture_id: string;
  exercise_id: "arm-forward" | "arm-side" | "elbow";
  manual_reps: number;
  technical_reps: number;
  incomplete_attempts: number;
  fast_reps: number;
  absolute_error: number;
};
export type PoseValidationReport = {
  schema: "rehabbridge-technical-repetition-validation-v1";
  captures: number;
  by_exercise: Record<string, {
    captures: number;
    mean_absolute_error: number;
    exact_match_rate: number;
  }>;
  records: PoseValidationRecord[];
  warning: string;
};
export function feedbackOf(session: Feedback): Feedback {
  const {
    elapsed_seconds,
    manual_reps,
    technical_reps,
    step,
    pain,
    fatigue,
    difficulty,
    safety_event,
    notes,
  } = session;
  return {
    elapsed_seconds,
    manual_reps,
    technical_reps: technical_reps ?? null,
    step,
    pain,
    fatigue,
    difficulty,
    safety_event,
    notes,
  };
}
export async function api<T>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/desktop${path}`, {
      method,
      headers: body !== undefined ? { "Content-Type": "application/json" } : {},
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new Error(
      "Локальный сервис не отвечает. Ваш черновик не закрыт. Попробуйте ещё раз.",
    );
  }
  if (!response.ok)
    throw new Error(
      response.status === 401
        ? "Откройте RehabBridge как настольное приложение. Доступ из браузера закрыт."
        : response.status === 409
          ? "Занятие уже изменено. Вернитесь к списку и откройте его снова."
          : "Не удалось сохранить данные. Проверьте заполненные поля и попробуйте ещё раз.",
    );
  return response.status === 204 ? (undefined as T) : response.json();
}
export function formatTime(seconds: number) {
  return `${Math.floor(seconds / 60)
    .toString()
    .padStart(2, "0")}:${(seconds % 60).toString().padStart(2, "0")}`;
}
export function mediaError(error: unknown) {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError")
    return "Доступ запрещён. Разрешите камеру или микрофон для RehabBridge в настройках конфиденциальности системы, затем повторите.";
  if (name === "NotFoundError")
    return "Устройство не найдено. Подключите камеру или микрофон и повторите.";
  if (name === "NotReadableError")
    return "Устройство занято другим приложением или недоступно. Закройте другие программы с камерой или микрофоном.";
  return "Не удалось подключить устройство. Проверьте подключение и попробуйте ещё раз.";
}
export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
