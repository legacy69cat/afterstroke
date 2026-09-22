import { describe, expect, it } from "vitest";
import { movementPhase, nextGuideState } from "./movement-guide";
import type { PosePoint } from "./pose-capture";

const initial = { phase: "unknown" as const, activeAt: 0, sawMiddle: false, reps: 0, incomplete: 0, fast: 0 };
const points = (): PosePoint[] => Array.from({ length: 33 }, () => ({ x: .5, y: .5, z: 0, visibility: .9, presence: .9 }));

describe("rule-based movement guide", () => {
  it("counts a complete lift only after the arm returns", () => {
    const resting = nextGuideState(initial, "rest", 0);
    const lifted = nextGuideState(resting, "active", 1000);
    expect(nextGuideState(lifted, "rest", 2200)).toMatchObject({ reps: 1, incomplete: 0, fast: 0 });
  });

  it("marks an interrupted or too-fast attempt without calling it a quality score", () => {
    const partial = nextGuideState(nextGuideState(initial, "rest", 0), "middle", 300);
    expect(nextGuideState(partial, "rest", 600).incomplete).toBe(1);
    const raised = nextGuideState(nextGuideState(initial, "rest", 0), "active", 1000);
    expect(nextGuideState(raised, "rest", 1400).fast).toBe(1);
  });

  it("uses only visible pose landmarks and a conservative lift threshold", () => {
    const frame = points();
    frame[11].y = .6; frame[13].y = .55; frame[15].y = .35;
    expect(movementPhase("arm-forward", frame)).toMatchObject({ phase: "active" });
    frame[13].visibility = 0; frame[14].visibility = 0; frame[15].visibility = 0; frame[16].visibility = 0;
    expect(movementPhase("arm-forward", frame).phase).toBe("unknown");
  });
});
