import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useMovementGuide } from "./movement-guide";

const { create, detect, close } = vi.hoisted(() => ({
  create: vi.fn(), detect: vi.fn(), close: vi.fn(),
}));
vi.mock("@mediapipe/tasks-vision", () => ({
  FilesetResolver: { forVisionTasks: vi.fn().mockResolvedValue({}) },
  PoseLandmarker: { createFromOptions: create },
}));
let nextFrame: FrameRequestCallback;
const video = { current: { readyState: 2 } as HTMLVideoElement };
function observe(timestamp: number, wristY: number) {
  const points = Array.from({ length: 33 }, () => ({
    x: 0.5, y: 0.5, z: 0, visibility: 0.9, presence: 0.9,
  }));
  points[15].y = wristY;
  detect.mockReturnValue({ landmarks: [points] });
  act(() => nextFrame(timestamp));
}

beforeEach(() => {
  vi.clearAllMocks();
  create.mockResolvedValue({ detectForVideo: detect, close });
  vi.stubGlobal("requestAnimationFrame", vi.fn((callback) => { nextFrame = callback; return 1; }));
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
});
afterEach(() => vi.unstubAllGlobals());

it("restores the draft total and keeps completed repetitions across pause", async () => {
  const { result, unmount } = renderHook(() => useMovementGuide(video, "arm-forward", 4));
  await act(async () => { await result.current.start(); });
  observe(700, 0.5);
  observe(1400, 0.4);
  observe(2100, 0.3);
  observe(2800, 0.4);
  observe(3500, 0.5);
  expect(result.current.reps).toBe(5);
  act(() => result.current.stop());
  await act(async () => { await result.current.start(); });
  observe(4200, 0.3); // Starting raised must not create a partial repetition.
  observe(4900, 0.5);
  expect(result.current.reps).toBe(5);
  observe(5600, 0.3);
  observe(6300, 0.5);
  expect(result.current.reps).toBe(6);
  unmount();
  expect(close).toHaveBeenCalledOnce();
});

it("closes a detector arriving after the user pauses", async () => {
  let resolve!: (value: unknown) => void;
  create.mockReturnValue(new Promise((done) => { resolve = done; }));
  const { result, unmount } = renderHook(() => useMovementGuide(video, "arm-forward"));
  let pending!: Promise<boolean>;
  await act(async () => { pending = result.current.start(); });
  act(() => result.current.stop());
  await act(async () => {
    resolve({ detectForVideo: detect, close });
    expect(await pending).toBe(false);
  });
  expect(close).toHaveBeenCalledOnce();
  expect(requestAnimationFrame).not.toHaveBeenCalled();
  unmount();
});
