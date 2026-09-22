"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { api, loadSession, Patient, TokenPair, userMessageForError } from "@/lib/api";
import { appendRehabSession, createSessionFromExercise, loadRehabSessions, RehabSession } from "@/lib/rehab-store";
import { AppShell, defaultRouteForRole } from "./app-shell";
import { ExerciseCompletion, ExerciseMode, ExercisePlayer } from "./exercise-player";
import { PatientWorkspace } from "./patient-workspace";
import { ErrorState, Skeleton } from "./ui";

const demoSession: TokenPair = {
  access_token: "demo-local-access-token",
  refresh_token: "demo-local-refresh-token",
  user: {
    id: "demo-user",
    email: "patient@rehabbridge.example.com",
    full_name: "Пользователь RehabBridge",
    role: "patient",
    patient_id: "demo-user"
  }
};

export default function Workspace({ initialActive }: { initialActive?: string } = {}) {
  const router = useRouter();
  const [session, setSession] = useState<TokenPair | null>(null);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [selected, setSelected] = useState("");
  const [active, setActive] = useState(initialActive ?? "today");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [progress] = useState<Record<string, unknown> | null>(null);
  const [exerciseMode, setExerciseMode] = useState<ExerciseMode | null>(null);
  const [rehabSessions, setRehabSessions] = useState<RehabSession[]>(() => loadRehabSessions());

  useEffect(() => {
    async function bootstrap() {
      await Promise.resolve();
      const saved = loadSession() ?? demoSession;
      if (!loadSession()) localStorage.setItem("rehabbridge_session", JSON.stringify(demoSession));
      setSession(saved);
      setActive(initialActive ?? defaultRouteForRole());
      try {
        const patientData = await api<Patient[]>("/patients", {}, saved.access_token);
        setPatients(patientData);
        setSelected(patientData[0]?.id ?? saved.user.patient_id ?? "");
      } catch (caught) {
        if (caught instanceof TypeError) {
          const fallbackPatient = {
            id: saved.user.patient_id ?? "local-user",
            full_name: saved.user.full_name,
            diagnosis_notes: [],
            limitations: []
          };
          setPatients([fallbackPatient]);
          setSelected(fallbackPatient.id);
        } else {
          setError(userMessageForError(caught));
        }
      } finally {
        setLoading(false);
      }
    }
    void bootstrap();
  }, [router, initialActive]);

  const patient = useMemo(() => patients.find((item) => item.id === selected), [patients, selected]);

  function clearFeedback() {
    setError("");
    setMessage("");
  }

  async function completeExercise(completion: ExerciseCompletion) {
    const mode = completion.mode;
    if (mode === "movement-baseline") localStorage.setItem("rehabbridge_movement_baseline_completed", "true");
    if (mode === "speech-assessment") localStorage.setItem("rehabbridge_speech_baseline_completed", "true");
    const sessionRecord = createSessionFromExercise(completion);
    setRehabSessions(appendRehabSession(sessionRecord));
    setMessage(mode.startsWith("speech")
      ? "Речевая сессия сохранена. Следующая рекомендация будет опираться на вашу прошлую запись."
      : "Двигательная сессия сохранена. Следующий план будет сравниваться с вашей точкой отсчёта.");
    setExerciseMode(null);
  }

  function logout() {
    localStorage.removeItem("rehabbridge_session");
    router.replace("/login");
  }

  if (loading || !session) {
    return (
      <main className="loading-screen" aria-busy="true">
        <div className="loading-brand">
          <strong>RehabBridge</strong>
        </div>
        <Skeleton lines={4} />
        <p>Подготавливаем ваш план на сегодня…</p>
      </main>
    );
  }

  const completed = Number(progress?.sessions_completed ?? 0) + rehabSessions.length;

  return (
    <AppShell role={session.user.role} userName={session.user.full_name} active={active} onNavigate={(id) => { setActive(id); clearFeedback(); }} onLogout={logout}>
      {error && <div className="global-feedback global-feedback--error"><ErrorState description={error} onRetry={() => window.location.reload()} /></div>}
      {message && <div className="global-feedback" role="status"><span>{message}</span><button aria-label="Закрыть сообщение" onClick={() => setMessage("")}>×</button></div>}

      <PatientWorkspace
        active={active}
        patient={patient}
        sessionsCompleted={completed}
        sessions={rehabSessions}
        onNavigate={setActive}
        onStartExercise={setExerciseMode}
      />

      {exerciseMode && <ExercisePlayer mode={exerciseMode} onClose={() => setExerciseMode(null)} onComplete={completeExercise} />}
    </AppShell>
  );
}
