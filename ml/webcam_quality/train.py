"""Train a subject-disjoint, research-only completeness classifier."""

from __future__ import annotations

import argparse
import copy
import json
import random
from pathlib import Path

import numpy as np
import torch
from sklearn.metrics import accuracy_score, f1_score
from torch import nn
from torch.utils.data import DataLoader, TensorDataset

from .data import PREPROCESS_VERSION, SCHEMA, load_extracted, subject_split
from .model import WebcamQualityTCN


def metrics(y, predicted):
    return {
        "accuracy": float(accuracy_score(y, predicted)),
        "macro_f1": float(f1_score(y, predicted, average="macro", zero_division=0)),
    }


def probabilities(model, x):
    model.eval()
    with torch.inference_mode():
        return torch.cat(
            [model(batch).softmax(1) for batch in torch.from_numpy(x).split(64)]
        ).numpy()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--epochs", type=int, default=60)
    parser.add_argument("--patience", type=int, default=12)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument(
        "--exercise",
        type=int,
        choices=(1, 2, 3, 4),
        required=True,
        help="Train only one source exercise; never merge different movement labels",
    )
    args = parser.parse_args()
    if args.output.exists() or not 1 <= args.epochs <= 200:
        parser.error("Choose a new output directory and 1..200 epochs")
    random.seed(args.seed)
    np.random.seed(args.seed)
    torch.manual_seed(args.seed)
    torch.use_deterministic_algorithms(True)
    torch.set_num_threads(4)
    x, y, samples, audit = load_extracted(args.input)
    selected = np.asarray(
        [
            index
            for index, sample in enumerate(samples)
            if sample["exercise"] == args.exercise
        ]
    )
    if not len(selected):
        raise ValueError(f"No extracted samples for source exercise {args.exercise}")
    x, y = x[selected], y[selected]
    samples = [samples[index] for index in selected]
    subjects = np.asarray([row["subject"] for row in samples])
    labels_by_subject = {}
    for subject, label in zip(subjects, y, strict=True):
        labels_by_subject.setdefault(int(subject), set()).add(int(label))
    eligible = sorted(
        subject for subject, labels in labels_by_subject.items() if labels == {0, 1}
    )
    eligible_mask = np.isin(subjects, eligible)
    x, y, subjects = x[eligible_mask], y[eligible_mask], subjects[eligible_mask]
    samples = [
        sample for sample, use in zip(samples, eligible_mask, strict=True) if use
    ]
    splits = subject_split(subjects.tolist(), args.seed)
    indices = {
        name: np.flatnonzero(np.isin(subjects, members))
        for name, members in splits.items()
    }
    for name, ids in indices.items():
        if set(y[ids]) != {0, 1}:
            raise ValueError(
                f"{name} split lacks a complete/incomplete label; do not train"
            )
    args.output.mkdir(parents=True)
    (args.output / "data-audit.json").write_text(
        json.dumps(audit, ensure_ascii=False, indent=2) + "\n"
    )
    (args.output / "split-manifest.json").write_text(
        json.dumps(
            {
                "source_exercise": args.exercise,
                "subjects": splits,
                "samples": {
                    name: [samples[i] for i in ids] for name, ids in indices.items()
                },
            },
            ensure_ascii=False,
            indent=2,
        )
        + "\n"
    )
    train, validation, test = (
        indices[name] for name in ("train", "validation", "test")
    )
    model = WebcamQualityTCN(x.shape[1])
    counts = np.bincount(y[train], minlength=2)
    criterion = nn.CrossEntropyLoss(
        weight=torch.tensor(len(train) / (2 * counts), dtype=torch.float32)
    )
    optimizer = torch.optim.AdamW(model.parameters(), lr=0.001, weight_decay=0.001)
    loader = DataLoader(
        TensorDataset(torch.from_numpy(x[train]), torch.from_numpy(y[train])),
        batch_size=32,
        shuffle=True,
        generator=torch.Generator().manual_seed(args.seed),
    )
    best, best_epoch, best_state, history = -1.0, 0, None, []
    for epoch in range(1, args.epochs + 1):
        model.train()
        losses = []
        for features, labels in loader:
            optimizer.zero_grad(set_to_none=True)
            loss = criterion(model(features), labels)
            loss.backward()
            optimizer.step()
            losses.append(float(loss.detach()))
        score = metrics(y[validation], probabilities(model, x[validation]).argmax(1))
        history.append({"epoch": epoch, "loss": float(np.mean(losses)), **score})
        if score["macro_f1"] > best + 1e-6:
            best, best_epoch, best_state = (
                score["macro_f1"],
                epoch,
                copy.deepcopy(model.state_dict()),
            )
        if epoch - best_epoch >= args.patience:
            break
    model.load_state_dict(best_state)
    test_scores = metrics(y[test], probabilities(model, x[test]).argmax(1))
    torch.save(
        {
            "state_dict": best_state,
            "schema": SCHEMA,
            "preprocessing": PREPROCESS_VERSION,
            "labels": {"0": "incomplete", "1": "complete"},
        },
        args.output / "webcam-quality-tcn.pt",
    )
    (args.output / "metrics.json").write_text(
        json.dumps(
            {
                "source_exercise": args.exercise,
                "validation_selection": "highest macro-F1; test untouched",
                "test": test_scores,
                "warning": "Research-only labels from healthy volunteers; not exercise correctness, ROM, safety, or a clinical result.",
            },
            ensure_ascii=False,
            indent=2,
        )
        + "\n"
    )
    (args.output / "training-history.json").write_text(
        json.dumps(history, ensure_ascii=False, indent=2) + "\n"
    )
    print(json.dumps({"test": test_scores, "epochs": len(history)}, ensure_ascii=False))


if __name__ == "__main__":
    main()
