from __future__ import annotations

import math
from typing import Protocol


class MovementAssessmentProvider(Protocol):
    def assess(self, exercise: str, keypoints: list[dict]) -> dict: ...


def joint_angle(a: tuple[float, float], b: tuple[float, float], c: tuple[float, float]) -> float:
    ab = (a[0] - b[0], a[1] - b[1])
    cb = (c[0] - b[0], c[1] - b[1])
    denominator = math.hypot(*ab) * math.hypot(*cb)
    if not denominator:
        return 0.0
    cosine = max(-1.0, min(1.0, (ab[0] * cb[0] + ab[1] * cb[1]) / denominator))
    return math.degrees(math.acos(cosine))


class RuleBasedMovementProvider:
    supported = {
        "arm_raise",
        "arm_abduction",
        "elbow_flexion",
        "shoulder_circle",
        "hand_squeeze",
        "forearm_rotation",
        "trunk_lean",
        "knee_raise",
        "chair_stand",
    }

    def assess(self, exercise: str, keypoints: list[dict]) -> dict:
        if exercise not in self.supported:
            raise ValueError("Unsupported exercise")
        visible_frames = [frame for frame in keypoints if frame.get("person_visible", True)]
        angles = [float(frame.get("primary_angle", 0)) for frame in visible_frames]
        repetitions = 0
        incomplete_reps = 0
        too_fast_reps = 0
        phase = "low"
        for angle in angles:
            if phase == "low" and angle >= 70:
                phase = "high"
            elif phase == "high" and angle <= 35:
                repetitions += 1
                phase = "low"
        peaks = [angle for angle in angles if angle >= 50]
        incomplete_reps = max(0, len(peaks) - repetitions)
        timestamps = [
            int(frame.get("timestamp_ms", index * 1000))
            for index, frame in enumerate(visible_frames)
            if frame.get("primary_angle", 0) <= 35
        ]
        intervals = [
            (timestamps[index] - timestamps[index - 1]) / 1000
            for index in range(1, len(timestamps))
            if timestamps[index] > timestamps[index - 1]
        ]
        if intervals:
            too_fast_reps = sum(1 for interval in intervals if interval < 1.2)
        average_tempo = round(sum(intervals) / len(intervals), 2) if intervals else 0
        rom = round((max(angles) - min(angles)) if angles else 0, 1)
        tracking_quality = round(len(visible_frames) / len(keypoints), 2) if keypoints else 0
        return {
            "provider": "rule_based/1.0",
            "rep_count": repetitions,
            "full_reps": repetitions,
            "repetitions": repetitions,
            "estimated_range_of_motion": rom,
            "range_of_motion": rom,
            "average_tempo": average_tempo,
            "incomplete_reps": incomplete_reps,
            "too_fast_reps": too_fast_reps,
            "tracking_quality": tracking_quality,
            "out_of_frame_frames": len(keypoints) - len(visible_frames),
            "keypoint_summary": {
                "frames": len(keypoints),
                "visible_frames": len(visible_frames),
                "min_angle": min(angles) if angles else None,
                "max_angle": max(angles) if angles else None,
            },
            "feedback": [
                "Хороший темп." if average_tempo >= 1.2 or not intervals else "Двигайтесь чуть медленнее.",
                "Повтор засчитан." if repetitions else "Попробуйте выполнить движение до комфортной высоты.",
                "Остановитесь, если появилась боль.",
            ],
            "status": "completed" if visible_frames else "inconclusive",
        }
