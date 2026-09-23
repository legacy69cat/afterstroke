import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SessionPlayer } from "./session-player";
import { api, type Session } from "./api";

const { startGuide, stopGuide, snapshot } = vi.hoisted(() => ({
  startGuide: vi.fn().mockResolvedValue(true),
  stopGuide: vi.fn(),
  snapshot: vi.fn(() => ({ reps: 4 })),
}));
vi.mock("./api", async (original) => ({
  ...await original<typeof import("./api")>(),
  api: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("./movement-guide", () => ({
  useMovementGuide: () => ({
    canvas: { current: null }, error: "", reps: 4, incomplete: 0, fast: 0,
    quality: 0, prompt: "", start: startGuide, stop: stopGuide, snapshot,
  }),
}));
vi.mock("./use-media", () => ({
  useMedia: () => ({
    attachVideo: vi.fn(), videoElement: { current: null }, cameraOn: false,
    stopRecording: vi.fn(), blob: null, recording: false, busy: false,
  }),
}));
afterEach(() => vi.clearAllMocks());

it("saves a resumed movement draft's camera count even when the camera stays off", async () => {
  const exit = vi.fn();
  render(<SessionPlayer
    initial={{
      id: "draft", exercise_id: "arm-forward", name: "Подъём руки", type: "movement",
      baseline: false, status: "draft", started_at: "", completed_at: null,
      has_audio: false, audio_consent: false, analysis: { status: "not_available", metrics: null },
      elapsed_seconds: 30, manual_reps: 2, technical_reps: 4, step: 0,
      pain: null, fatigue: null, difficulty: null, safety_event: null, notes: "",
    } satisfies Session}
    exercise={{ id: "arm-forward", type: "movement", name: "Подъём руки", area: "Рука", duration: 5, steps: ["Приготовьтесь"] }}
    profile={{ name: "Тест", goals: ["movement"], duration: 5, voice: false, large_text: false, onboarding_completed: true }}
    onExit={exit}
  />);
  expect(screen.getByRole("button", { name: "Дальше" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Сохранить и выйти" }));
  await waitFor(() => expect(exit).toHaveBeenCalledOnce());
  expect(api).toHaveBeenCalledWith("/sessions/draft", "PUT", expect.objectContaining({
    technical_reps: 4, manual_reps: 2,
  }));
  expect(startGuide).not.toHaveBeenCalled();
});
