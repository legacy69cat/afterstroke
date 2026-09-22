"""Reload saved weights and replay the untouched test inputs, without fitting."""

import argparse
import io
import json
import zipfile
from pathlib import Path

import numpy as np
import torch

from .data import SCHEMA
from .download import DATA, ROOT, checksum
from .infer import MovementRecognizer
from .train import scores, write_json


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--run", type=Path, default=ROOT / "runs" / "movement-v1")
    parser.add_argument("--archive", type=Path, default=DATA / "SkeletonData.zip")
    parser.add_argument(
        "--compare-run", type=Path, help="Verify a second unchanged-seed training run"
    )
    args = parser.parse_args()
    torch.set_num_threads(4)
    model = MovementRecognizer(args.run)
    metrics = json.loads((args.run / "metrics.json").read_text())
    manifest = json.loads((args.run / "split-manifest.json").read_text())
    reference = json.loads((args.run / "test-predictions.json").read_text())
    assert checksum(args.archive) == metrics["dataset"]["sha256"], "Dataset changed"
    groups = [set(group) for group in manifest["subjects"].values()]
    assert sum(map(len, groups)) == len(set.union(*groups)), "Subject leakage"
    hashes = [
        {row["sha256"] for row in group} for group in manifest["samples"].values()
    ]
    assert sum(map(len, hashes)) == len(set.union(*hashes)), "Duplicate leakage"
    reference_by_file = {row["file"]: row for row in reference}
    truth, predictions, accepted, subjects = [], [], [], []
    with zipfile.ZipFile(args.archive) as archive:
        for sample in manifest["samples"]["test"]:
            raw = np.loadtxt(io.BytesIO(archive.read(sample["file"])), delimiter=",")
            result = model.predict(raw, schema=SCHEMA, segmented_repetition=True)
            values = list(result["scores"].values())
            reference_row = reference_by_file[sample["file"]]
            np.testing.assert_allclose(values, reference_row["scores"], atol=2e-6)
            assert np.argmax(values) == reference_row["predicted"]
            truth.append(sample["label"])
            subjects.append(sample["subject"])
            predictions.append(int(np.argmax(values)))
            accepted.append(result["status"] == "research_prediction")
    truth, predictions, subjects, accepted = map(
        np.array, (truth, predictions, subjects, accepted)
    )
    measured = scores(truth, predictions)
    assert measured == metrics["test"]
    cohorts = {}
    for name, mask in [
        ("patient_cohort", subjects // 100 == 2),
        ("control_cohort", subjects // 100 != 2),
    ]:
        cohorts[name] = {
            "samples": int(mask.sum()),
            **scores(truth[mask], predictions[mask]),
        }
    report = {
        "checkpoint_reload_matches_training_evaluation": True,
        "subject_disjoint": True,
        "duplicate_disjoint": True,
        "test": measured,
        "cohorts": cohorts,
        "fixed_threshold_policy": {
            "threshold": model.metadata["experimental_abstention_threshold"],
            "accepted": int(accepted.sum()),
            "inconclusive": int((~accepted).sum()),
            "coverage": float(accepted.mean()),
            "accepted_accuracy": float(
                (truth[accepted] == predictions[accepted]).mean()
            )
            if accepted.any()
            else None,
            "warning": "Uncalibrated and not a safety/OOD guarantee; does not replace all-sample accuracy",
        },
    }
    write_json(args.run / "reload-verification.json", report)
    if args.compare_run:
        original = torch.load(
            args.run / "temporal-cnn.pt", weights_only=True, map_location="cpu"
        )
        repeated = torch.load(
            args.compare_run / "temporal-cnn.pt", weights_only=True, map_location="cpu"
        )
        assert original["state_dict"].keys() == repeated["state_dict"].keys()
        assert all(
            torch.equal(value, repeated["state_dict"][key])
            for key, value in original["state_dict"].items()
        )
        for name in (
            "config.json",
            "split-manifest.json",
            "training-history.json",
            "test-predictions.json",
        ):
            assert json.loads((args.run / name).read_text()) == json.loads(
                (args.compare_run / name).read_text()
            )
        write_json(
            args.run / "reproducibility.json",
            {
                "same_machine_same_dependencies_same_seed": True,
                "neural_tensors_bitwise_equal": True,
                "config_split_history_test_predictions_identical": True,
                "note": "Not a guarantee of bitwise identity across operating systems or library versions",
            },
        )
        report["retraining_reproducible"] = True
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
