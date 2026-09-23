"""Train a transparent RGB-motion research baseline from source videos.

This deliberately does *not* infer pose or feed the desktop product.  It is a
subject-disjoint benchmark for the source dataset's manual complete/incomplete
labels while the native headless MediaPipe extractor is unavailable on macOS.
"""

from __future__ import annotations

import argparse
import json
import random
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

import cv2
import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, f1_score
from sklearn.preprocessing import StandardScaler

from .data import subject_split
from .source import local_path


def video_features(path: Path, sample_count: int = 8) -> np.ndarray:
    """Compact temporal motion descriptor; no identity or medical features."""
    capture = cv2.VideoCapture(str(path))
    total = int(capture.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    if total < 2:
        capture.release()
        raise ValueError("Video has fewer than two frames")
    wanted = np.linspace(0, total - 1, min(sample_count, total), dtype=int)
    frames = []
    for index in wanted:
        capture.set(cv2.CAP_PROP_POS_FRAMES, int(index))
        ok, frame = capture.read()
        if not ok:
            continue
        gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        frames.append(cv2.resize(gray, (64, 64), interpolation=cv2.INTER_AREA))
    capture.release()
    if len(frames) < 2:
        raise ValueError("Could not sample two frames")
    stack = np.asarray(frames, dtype=np.float32) / 255.0
    difference = np.abs(np.diff(stack, axis=0))
    # Mean/standard deviation of a coarse 8x8 spatial motion map plus
    # temporal motion summary. This avoids raw frames and is intentionally
    # weaker than a production-grade movement-quality model.
    coarse = np.stack(
        [
            cv2.resize(frame, (8, 8), interpolation=cv2.INTER_AREA)
            for frame in difference
        ]
    )
    return np.concatenate(
        (
            coarse.mean(axis=0).ravel(),
            coarse.std(axis=0).ravel(),
            np.array(
                [
                    difference.mean(),
                    difference.std(),
                    np.quantile(difference, 0.9),
                    len(frames),
                ],
                dtype=np.float32,
            ),
        )
    ).astype(np.float32)


def cache_path(cache: Path, record: dict) -> Path:
    return cache / f"{record['file_id']}.npy"


def score(y: np.ndarray, prediction: np.ndarray) -> dict[str, float]:
    return {
        "accuracy": float(accuracy_score(y, prediction)),
        "macro_f1": float(f1_score(y, prediction, average="macro", zero_division=0)),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--videos", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--workers", type=int, default=8)
    parser.add_argument(
        "--feature-cache",
        type=Path,
        help="Ignored local directory for resumable video descriptors",
    )
    parser.add_argument(
        "--max-new-features",
        type=int,
        default=None,
        help="Extract at most this many missing descriptors then stop cleanly",
    )
    parser.add_argument(
        "--compact-subject-sample",
        action="store_true",
        help="Use one deterministic video per person/exercise/label for a fast smoke run",
    )
    args = parser.parse_args()
    if args.output.exists():
        parser.error("Output already exists; never overwrite a research run")
    if not 1 <= args.workers <= 12:
        parser.error("workers must be between 1 and 12")
    if args.max_new_features is not None and args.max_new_features < 1:
        parser.error("max-new-features must be positive")
    manifest = json.loads(args.manifest.read_text())
    if not manifest.get("complete_listing"):
        raise ValueError("Refusing to train from an incomplete source manifest")
    random.seed(args.seed)
    np.random.seed(args.seed)
    source_records = manifest["files"]
    if args.compact_subject_sample:
        selected: dict[tuple[int, int, int], dict] = {}
        for record in sorted(
            source_records,
            key=lambda item: (
                item["subject"],
                item["exercise"],
                item["label"],
                item["filename"],
            ),
        ):
            selected.setdefault(
                (record["subject"], record["exercise"], record["label"]), record
            )
        source_records = list(selected.values())
        if len(source_records) < 40:
            raise ValueError(
                f"Expected at least 40 compact source records, received {len(source_records)}"
            )
    records, features, excluded = [], [], []
    cache = args.feature_cache
    if cache:
        cache.mkdir(parents=True, exist_ok=True)

    def extract(record: dict):
        try:
            return record, video_features(local_path(record, args.videos)), None
        except ValueError as error:
            return record, None, str(error)

    pending = [
        record
        for record in source_records
        if not cache or not cache_path(cache, record).is_file()
    ]
    if args.max_new_features is not None:
        pending = pending[: args.max_new_features]
    extracted = []
    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        futures = [pool.submit(extract, record) for record in pending]
        for future in as_completed(futures):
            record, feature, error = future.result()
            extracted.append((record, feature, error))
            if cache and not error:
                np.save(cache_path(cache, record), feature)
    for record, feature, error in extracted:
        if error:
            excluded.append({"file": record["filename"], "reason": error})
    if cache:
        for record in source_records:
            path = cache_path(cache, record)
            if path.is_file():
                records.append(record)
                features.append(np.load(path, allow_pickle=False))
            else:
                excluded.append(
                    {"file": record["filename"], "reason": "feature_missing"}
                )
    else:
        for record, feature, error in extracted:
            if not error:
                records.append(record)
                features.append(feature)
    if len(records) != len(source_records):
        print(
            json.dumps(
                {
                    "status": "features_incomplete",
                    "cached": len(records),
                    "total": len(source_records),
                },
                ensure_ascii=False,
            )
        )
        return
    x, y = np.stack(features), np.asarray([row["label"] for row in records])
    args.output.mkdir(parents=True)
    results, saved_models, splits_by_exercise = {}, {}, {}
    for exercise in sorted({record["exercise"] for record in records}):
        exercise_ids = np.array(
            [
                index
                for index, record in enumerate(records)
                if record["exercise"] == exercise
            ]
        )
        labels_by_subject = {}
        for index in exercise_ids:
            labels_by_subject.setdefault(records[index]["subject"], set()).add(y[index])
        eligible_subjects = sorted(
            subject for subject, labels in labels_by_subject.items() if labels == {0, 1}
        )
        split = subject_split(eligible_subjects, args.seed)
        masks = {
            name: exercise_ids[
                np.isin([records[index]["subject"] for index in exercise_ids], people)
            ]
            for name, people in split.items()
        }
        if any(len(ids) == 0 or set(y[ids]) != {0, 1} for ids in masks.values()):
            raise ValueError(
                f"Exercise {exercise} has incomplete participant-disjoint labels"
            )
        scaler = StandardScaler().fit(x[masks["train"]])
        model = LogisticRegression(
            C=1.0,
            class_weight="balanced",
            max_iter=1000,
            random_state=args.seed,
        ).fit(scaler.transform(x[masks["train"]]), y[masks["train"]])
        validation = score(
            y[masks["validation"]],
            model.predict(scaler.transform(x[masks["validation"]])),
        )
        test_prediction = model.predict(scaler.transform(x[masks["test"]]))
        results[str(exercise)] = {
            "validation": validation,
            "test": score(y[masks["test"]], test_prediction),
            "test_samples": len(masks["test"]),
        }
        splits_by_exercise[str(exercise)] = split
        saved_models[f"exercise_{exercise}_coef"] = model.coef_.astype(np.float32)
        saved_models[f"exercise_{exercise}_intercept"] = model.intercept_.astype(
            np.float32
        )
        saved_models[f"exercise_{exercise}_mean"] = scaler.mean_.astype(np.float32)
        saved_models[f"exercise_{exercise}_scale"] = scaler.scale_.astype(np.float32)
    np.savez_compressed(args.output / "rgb-motion-logistic.npz", **saved_models)
    report = {
        "model": "per-source-exercise logistic regression over coarse RGB temporal motion descriptors",
        "split": {
            "policy": "fixed per-source-exercise subject-disjoint",
            "subjects_by_exercise": splits_by_exercise,
            "seed": args.seed,
        },
        "included": len(records),
        "excluded": excluded,
        "metrics_by_source_exercise": results,
        "limitations": [
            "Source labels are from healthy volunteers and four source exercises only.",
            "Features can be affected by lighting, camera placement, clothing, and background.",
            "Not a pose model, exercise-correctness result, range-of-motion estimate, pain/safety signal, diagnosis, or product feature.",
        ],
    }
    (args.output / "metrics.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n"
    )
    print(
        json.dumps({"included": len(records), "metrics": results}, ensure_ascii=False)
    )


if __name__ == "__main__":
    main()
