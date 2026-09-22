import { describe, expect, it } from "vitest";
import { feedbackOf, formatTime, mediaError } from "./api";

describe("desktop session values", () => {
  it("formats measured elapsed time", () => {
    expect(formatTime(0)).toBe("00:00");
    expect(formatTime(65)).toBe("01:05");
  });
  it("does not fabricate assessment fields", () => {
    const value = feedbackOf({
      elapsed_seconds: 12,
      manual_reps: 0,
      step: 0,
      pain: null,
      fatigue: null,
      difficulty: null,
      safety_event: null,
      notes: "",
    });
    expect(value.manual_reps).toBe(0);
    expect(value).not.toHaveProperty("estimated_rom");
    expect(value.pain).toBeNull();
  });
  it("uses understandable device errors", () => {
    expect(mediaError(new DOMException("denied", "NotAllowedError"))).toContain(
      "Доступ запрещён",
    );
    expect(mediaError(new DOMException("missing", "NotFoundError"))).toContain(
      "не найдено",
    );
  });
});
