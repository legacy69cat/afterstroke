"""Reproducible bounded local training. Test data never choose model or epoch."""

import argparse
import copy
import json
import platform
import random
import subprocess
import sys
import time
from collections import Counter
from datetime import UTC, datetime
from pathlib import Path

import numpy as np
import sklearn
import torch
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    f1_score,
)
from torch import nn
from torch.utils.data import DataLoader, TensorDataset

from .data import (
    LABELS,
    LABELS_RU,
    PREPROCESS_VERSION,
    SCHEMA,
    load_archive,
    statistical_features,
    subject_split,
)
from .download import ARCHIVE_MD5, DATA, ROOT, checksum
from .forest import predict_forest, save_forest
from .model import TemporalConvNet


def write_json(path, value):
    path.write_text(
        json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False) + "\n"
    )


def scores(labels, predictions):
    return {
        "accuracy": float(accuracy_score(labels, predictions)),
        "macro_f1": float(
            f1_score(
                labels,
                predictions,
                labels=range(len(LABELS)),
                average="macro",
                zero_division=0,
            )
        ),
    }


def predict_neural(model, x):
    model.eval()
    with torch.inference_mode():
        return torch.cat(
            [model(batch).softmax(1) for batch in torch.from_numpy(x).split(128)]
        ).numpy()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive", type=Path, default=DATA / "SkeletonData.zip")
    parser.add_argument("--output", type=Path, default=ROOT / "runs" / "movement-v1")
    parser.add_argument("--epochs", type=int, default=80)
    parser.add_argument("--patience", type=int, default=15)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()
    if not 1 <= args.epochs <= 300 or args.patience < 1:
        parser.error("epochs must be 1..300, patience positive")
    if args.output.exists():
        parser.error(
            "Output already exists. Choose a new directory; no overwriting experiments."
        )
    if checksum(args.archive, "md5") != ARCHIVE_MD5:
        raise ValueError("Not the verified IRDS 2.0.1 skeleton archive")
    started = time.monotonic()
    args.output.mkdir(parents=True)
    random.seed(args.seed)
    np.random.seed(args.seed)
    torch.manual_seed(args.seed)
    torch.set_num_threads(4)
    torch.use_deterministic_algorithms(True)
    x, y, samples, audit = load_archive(args.archive)
    subjects = np.array([s["subject"] for s in samples])
    splits = subject_split(subjects.tolist(), args.seed)
    indices = {
        name: np.flatnonzero(np.isin(subjects, ids)) for name, ids in splits.items()
    }
    for name, ids in indices.items():
        if set(y[ids]) != set(range(len(LABELS))):
            raise ValueError(
                f"{name} lacks classes; cannot claim seven-class validation"
            )
    write_json(args.output / "data-audit.json", audit)
    write_json(
        args.output / "split-manifest.json",
        {
            "seed": args.seed,
            "subjects": splits,
            "samples": {
                name: [samples[i] for i in ids] for name, ids in indices.items()
            },
        },
    )
    config = {
        "seed": args.seed,
        "max_epochs": args.epochs,
        "patience": args.patience,
        "batch_size": 64,
        "learning_rate": 0.001,
        "weight_decay": 0.001,
        "rf_estimators": 300,
        "rf_min_samples_leaf": 2,
        "selection": "highest validation macro-F1; never test metrics",
        "split_policy": "cohort-stratified subject-disjoint; fixed seed; 20% validation/20% test",
        "device": "cpu",
        "threads": 4,
        "augmentation": "none",
        "preprocessing": PREPROCESS_VERSION,
        "architecture": "Conv1D 60→64(k7)→96(k5)→128(k3), mean+max pool, MLP 256→64→7",
    }
    write_json(args.output / "config.json", config)
    print(
        json.dumps(
            {
                "included": len(y),
                "exclusions": audit["exclusions"],
                "subjects": splits,
                "counts": {n: len(i) for n, i in indices.items()},
            }
        ),
        flush=True,
    )
    train, val, test = (indices[n] for n in ("train", "validation", "test"))

    # Statistical-feature reference fitted on TRAIN ONLY.
    features = statistical_features(x)
    forest = RandomForestClassifier(
        n_estimators=config["rf_estimators"],
        min_samples_leaf=config["rf_min_samples_leaf"],
        class_weight="balanced_subsample",
        random_state=args.seed,
        n_jobs=4,
    ).fit(features[train], y[train])
    forest_val = scores(y[val], forest.predict(features[val]))
    save_forest(forest, args.output / "random-forest.npz")
    np.testing.assert_allclose(
        predict_forest(args.output / "random-forest.npz", features[val]),
        forest.predict_proba(features[val]),
        atol=1e-8,
    )
    print(f"RandomForest validation: {forest_val}", flush=True)

    # Temporal network is trained from random initialization.
    model = TemporalConvNet()
    class_counts = np.bincount(y[train], minlength=len(LABELS))
    weights = torch.tensor(
        len(train) / (len(LABELS) * class_counts), dtype=torch.float32
    )
    criterion = nn.CrossEntropyLoss(weight=weights)
    optimizer = torch.optim.AdamW(
        model.parameters(),
        lr=config["learning_rate"],
        weight_decay=config["weight_decay"],
    )
    loader = DataLoader(
        TensorDataset(torch.from_numpy(x[train]), torch.from_numpy(y[train])),
        batch_size=config["batch_size"],
        shuffle=True,
        num_workers=0,
        generator=torch.Generator().manual_seed(args.seed),
    )
    best_score, best_epoch, best_state, history = -1.0, 0, None, []
    for epoch in range(1, args.epochs + 1):
        model.train()
        losses = []
        for batch_x, batch_y in loader:
            optimizer.zero_grad(set_to_none=True)
            loss = criterion(model(batch_x), batch_y)
            loss.backward()
            nn.utils.clip_grad_norm_(model.parameters(), 2.0)
            optimizer.step()
            losses.append(float(loss.detach()))
        val_scores = scores(y[val], predict_neural(model, x[val]).argmax(1))
        entry = {"epoch": epoch, "train_loss": float(np.mean(losses)), **val_scores}
        history.append(entry)
        print(json.dumps(entry), flush=True)
        if val_scores["macro_f1"] > best_score + 1e-6:
            best_score, best_epoch, best_state = (
                val_scores["macro_f1"],
                epoch,
                copy.deepcopy(model.state_dict()),
            )
        if epoch - best_epoch >= args.patience:
            break
    model.load_state_dict(best_state)
    torch.save(
        {
            "state_dict": best_state,
            "schema": SCHEMA,
            "labels": LABELS,
            "preprocessing": PREPROCESS_VERSION,
        },
        args.output / "temporal-cnn.pt",
    )
    write_json(args.output / "training-history.json", history)
    neural_val = scores(y[val], predict_neural(model, x[val]).argmax(1))
    selected = (
        "temporal_cnn"
        if neural_val["macro_f1"] > forest_val["macro_f1"]
        else "random_forest"
    )
    # Lock selection before the first and only final held-out evaluation.
    write_json(
        args.output / "selection.json",
        {
            "selected": selected,
            "validation": {"temporal_cnn": neural_val, "random_forest": forest_val},
            "best_epoch": best_epoch,
        },
    )
    probabilities = (
        predict_neural(model, x[test])
        if selected == "temporal_cnn"
        else predict_forest(args.output / "random-forest.npz", features[test])
    )
    prediction = probabilities.argmax(1)
    per_subject = []
    for subject in splits["test"]:
        mask = subjects[test] == subject
        per_subject.append(
            {
                "subject": subject,
                "samples": int(mask.sum()),
                **scores(y[test][mask], prediction[mask]),
            }
        )
    # Cluster bootstrap samples people, not correlated repetitions. Very small n: descriptive only.
    rng = np.random.default_rng(args.seed)
    bootstrapped = []
    for _ in range(1000):
        sampled = rng.choice(splits["test"], size=len(splits["test"]), replace=True)
        rows = np.concatenate(
            [np.flatnonzero(subjects[test] == subject) for subject in sampled]
        )
        bootstrapped.append(scores(y[test][rows], prediction[rows])["accuracy"])
    report = {
        "created_at": datetime.now(UTC).isoformat(),
        "model_selected_before_test": selected,
        "dataset": {
            "name": "IntelliRehabDS",
            "version": "2.0.1",
            "license": "CC-BY-4.0",
            "url": "https://zenodo.org/records/4610859",
            "sha256": checksum(args.archive),
        },
        "task": "seven-class segmented upper-limb repetition recognition; NOT correctness scoring",
        "counts": {
            name: {
                "samples": len(ids),
                "subjects": len(splits[name]),
                "labels": dict(Counter(str(int(label)) for label in y[ids])),
            }
            for name, ids in indices.items()
        },
        "exclusions": audit["exclusions"],
        "test": scores(y[test], prediction),
        "test_confusion_matrix": confusion_matrix(
            y[test], prediction, labels=range(len(LABELS))
        ).tolist(),
        "test_per_class": classification_report(
            y[test],
            prediction,
            labels=range(len(LABELS)),
            target_names=LABELS,
            output_dict=True,
            zero_division=0,
        ),
        "test_per_subject": per_subject,
        "test_subject_mean_accuracy": float(
            np.mean([r["accuracy"] for r in per_subject])
        ),
        "accuracy_cluster_bootstrap_95_percentile": np.quantile(
            bootstrapped, [0.025, 0.975]
        ).tolist(),
        "test_majority_baseline_accuracy": float(
            (y[test] == class_counts.argmax()).mean()
        ),
        "validation": {"temporal_cnn": neural_val, "random_forest": forest_val},
        "best_neural_epoch": best_epoch,
        "epochs_run": len(history),
        "neural_parameters": sum(p.numel() for p in model.parameters()),
        "elapsed_seconds": time.monotonic() - started,
        "environment": {
            "python": platform.python_version(),
            "platform": platform.platform(),
            "torch": torch.__version__,
            "numpy": np.__version__,
            "sklearn": sklearn.__version__,
        },
        "limitations": [
            "Kinect 3D, not webcam; no validated camera adapter",
            "Segmented repetitions only; no automatic counting or segmentation",
            "No clinical, safety, pain, compensation or correctness prediction",
            "Small single-dataset test; not an independent external validation",
            "Softmax/forest scores are uncalibrated; no out-of-distribution guarantee",
        ],
    }
    write_json(args.output / "metrics.json", report)
    write_json(
        args.output / "test-predictions.json",
        [
            {
                "file": samples[i]["file"],
                "subject": int(subjects[i]),
                "truth": int(y[i]),
                "predicted": int(prediction[row]),
                "scores": probabilities[row].tolist(),
            }
            for row, i in enumerate(test)
        ],
    )
    artifact = "temporal-cnn.pt" if selected == "temporal_cnn" else "random-forest.npz"
    write_json(
        args.output / "model.json",
        {
            "version": "irds-upper-limb-research-v1",
            "selected": selected,
            "artifact": artifact,
            "sha256": checksum(args.output / artifact),
            "schema": SCHEMA,
            "labels": LABELS,
            "labels_ru": LABELS_RU,
            "preprocessing": PREPROCESS_VERSION,
            "experimental_abstention_threshold": 0.7,
            "status": "research_only",
            "webcam_ready": False,
            "medical_feedback": False,
        },
    )
    (args.output / "environment.txt").write_text(
        subprocess.check_output([sys.executable, "-m", "pip", "freeze"], text=True)
    )
    print(
        json.dumps(
            {
                "selected": selected,
                "test": report["test"],
                "elapsed_seconds": report["elapsed_seconds"],
                "output": str(args.output),
            },
            indent=2,
        ),
        flush=True,
    )


if __name__ == "__main__":
    main()
