export type RehabSessionType = "movement" | "speech" | "hand" | "cognitive";

export type RehabSession = {
  id: string;
  type: RehabSessionType;
  title: string;
  completedAt: string;
  durationSeconds: number;
  fullReps?: number;
  incompleteReps?: number;
  tooFastReps?: number;
  estimatedRom?: number;
  speechPace?: string;
  speechPauses?: string;
  painLevel: number;
  fatigueLevel: number;
  difficulty: "easy" | "normal" | "hard";
  safetyEvent?: "pain" | "too_hard";
};

const STORAGE_KEY = "rehabbridge_sessions";

const seedSessions: RehabSession[] = [
  {
    id: "seed-movement-baseline",
    type: "movement",
    title: "Точка отсчёта движения",
    completedAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 5).toISOString(),
    durationSeconds: 260,
    fullReps: 3,
    incompleteReps: 2,
    tooFastReps: 0,
    estimatedRom: 58,
    painLevel: 0,
    fatigueLevel: 3,
    difficulty: "normal"
  },
  {
    id: "seed-speech",
    type: "speech",
    title: "Речевая оценка",
    completedAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 2).toISOString(),
    durationSeconds: 150,
    speechPace: "ровный",
    speechPauses: "короткие паузы",
    painLevel: 0,
    fatigueLevel: 2,
    difficulty: "normal"
  }
];

function canUseStorage() {
  return typeof window !== "undefined" && typeof window.localStorage?.getItem === "function";
}

export function loadRehabSessions(): RehabSession[] {
  if (!canUseStorage()) return seedSessions;
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (!raw) return seedSessions;
  try {
    const parsed = JSON.parse(raw) as RehabSession[];
    return Array.isArray(parsed) ? parsed : seedSessions;
  } catch {
    return seedSessions;
  }
}

export function saveRehabSessions(sessions: RehabSession[]) {
  if (!canUseStorage()) return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions.slice(0, 80)));
}

export function appendRehabSession(session: RehabSession) {
  const sessions = [session, ...loadRehabSessions()];
  saveRehabSessions(sessions);
  return sessions;
}

export function createSessionFromExercise(input: {
  mode: string;
  elapsed: number;
  repCount: number;
  incompleteReps: number;
  tooFastReps: number;
  estimatedRom: number;
  safetyEvent?: "pain" | "too_hard";
}): RehabSession {
  const isSpeech = input.mode.startsWith("speech");
  const isMovement = input.mode.startsWith("movement");
  return {
    id: `session-${Date.now()}`,
    type: isSpeech ? "speech" : isMovement ? "movement" : input.mode === "hand" ? "hand" : "cognitive",
    title: isSpeech ? "Речевая оценка" : isMovement ? "Подъём руки перед собой" : input.mode === "hand" ? "Тренировка руки" : "Память и внимание",
    completedAt: new Date().toISOString(),
    durationSeconds: Math.max(30, input.elapsed || 180),
    fullReps: isMovement ? input.repCount : undefined,
    incompleteReps: isMovement ? input.incompleteReps : undefined,
    tooFastReps: isMovement ? input.tooFastReps : undefined,
    estimatedRom: isMovement ? input.estimatedRom : undefined,
    speechPace: isSpeech ? "удобный темп" : undefined,
    speechPauses: isSpeech ? "короткие паузы" : undefined,
    painLevel: input.safetyEvent === "pain" ? 6 : 1,
    fatigueLevel: input.safetyEvent === "too_hard" ? 7 : 3,
    difficulty: input.safetyEvent ? "hard" : "normal",
    safetyEvent: input.safetyEvent
  };
}

export function weeklyCompletion(sessions: RehabSession[]) {
  const now = Date.now();
  const weekAgo = now - 1000 * 60 * 60 * 24 * 7;
  return sessions.filter((session) => new Date(session.completedAt).getTime() >= weekAgo).length;
}

export function latestMovement(sessions: RehabSession[]) {
  return sessions.find((session) => session.type === "movement");
}

export function latestSpeech(sessions: RehabSession[]) {
  return sessions.find((session) => session.type === "speech");
}
