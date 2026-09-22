import { describe, expect, it } from "vitest";
import { posePoint, upperBodyVisibility } from "./pose-capture";

describe("pose capture schema helpers", () => {
  it("keeps only finite, bounded landmark values", () => {
    expect(
      posePoint({ x: Number.NaN, y: Infinity, z: -Infinity, visibility: 2, presence: -1 }),
    ).toEqual({ x: 0, y: 0, z: 0, visibility: 1, presence: 0 });
  });

  it("requires the full MediaPipe pose layout for upper-body coverage", () => {
    expect(upperBodyVisibility([])).toBe(0);
    const points = Array.from({ length: 33 }, () =>
      posePoint({ x: 0.5, y: 0.5, z: 0, visibility: 0.6, presence: 0.6 }),
    );
    points[11].visibility = 0.9;
    expect(upperBodyVisibility(points)).toBeCloseTo(0.65);
  });
});
