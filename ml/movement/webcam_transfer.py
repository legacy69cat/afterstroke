"""Experimental common-joint transfer. Trained on IRDS, webcam accuracy unknown."""

import argparse
import copy
import io
import json
import zipfile
from pathlib import Path

import numpy as np
import torch
from torch import nn
from torch.utils.data import DataLoader, TensorDataset

from .data import LABELS, LABELS_RU
from .download import DATA, ROOT, checksum
from .train import predict_neural, scores, write_json

VERSION = "common-eight-joints-body-frame-v1"
KINECT = [4, 5, 6, 8, 9, 10, 12, 16]
MEDIAPIPE = [11, 13, 15, 12, 14, 16, 23, 24]
SCHEMA = "mediapipe-world-33x4-v1"


def canonical(points):
    """Body-oriented coordinates of eight homologous joints, not imputed joints."""
    p = np.asarray(points, dtype=np.float32)
    if p.ndim != 3 or p.shape[1:] != (8, 3) or not 13 <= len(p) <= 600:
        raise ValueError("Нужно 13–600 кадров с восемью точками тела.")
    if not np.isfinite(p).all():
        raise ValueError("Некорректные координаты.")
    center = (p[:, 0] + p[:, 3]) / 2
    across = p[:, 3] - p[:, 0]
    width = np.linalg.norm(across, axis=1)
    if (width < 0.05).any() or (width > 1).any():
        raise ValueError("Плечи плохо различимы. Поправьте положение камеры.")
    x = across / width[:, None]
    up = center - (p[:, 6] + p[:, 7]) / 2
    up -= (up * x).sum(1)[:, None] * x
    height = np.linalg.norm(up, axis=1)
    if (height < 0.08).any():
        raise ValueError("Плечи и таз должны быть видны.")
    y = up / height[:, None]
    z = np.cross(x, y)
    basis = np.stack([x, y, z], axis=2)
    local = np.einsum("tjc,tck->tjk", p - center[:, None], basis) / np.median(width)
    if abs(local).max() > 8:
        raise ValueError("Поза выходит за допустимые границы.")
    flat = local.reshape(len(p), 24)
    positions = np.stack(
        [
            np.interp(np.linspace(0, 1, 64), np.linspace(0, 1, len(p)), col)
            for col in flat.T
        ]
    ).astype(np.float32)
    return np.concatenate(
        [positions, np.diff(positions, axis=1, prepend=positions[:, :1])]
    )


def webcam_features(body):
    if not isinstance(body, dict) or body.get("schema") != SCHEMA:
        raise ValueError("Неподдерживаемый формат записи.")
    if body.get("segmented_repetition") is not True:
        raise ValueError("Запишите один полный повтор.")
    frames = np.asarray(body.get("frames"), dtype=np.float32)
    timestamps = np.asarray(body.get("timestamps_ms"), dtype=np.float64)
    if frames.ndim != 3 or frames.shape[1:] != (33, 4) or not 13 <= len(frames) <= 300:
        raise ValueError("Недостаточно устойчивых кадров. Запишите повтор заново.")
    if not np.isfinite(frames).all() or not np.isfinite(timestamps).all():
        raise ValueError("Некорректные координаты.")
    if timestamps.shape != (len(frames),) or (np.diff(timestamps) <= 0).any():
        raise ValueError("Некорректное время кадров.")
    gaps = np.diff(timestamps)
    if gaps.max() > 600 or not 1500 <= timestamps[-1] - timestamps[0] <= 30000:
        raise ValueError("Поза терялась или запись слишком короткая. Повторите запись.")
    visibility = frames[:, MEDIAPIPE, 3]
    if ((visibility < 0) | (visibility > 1)).any() or (visibility < 0.6).any():
        raise ValueError("Плечи, локти, запястья и таз должны быть хорошо видны.")
    selected = frames[:, MEDIAPIPE, :3]
    if np.linalg.norm(np.ptp(selected[:, [2, 5]], axis=0), axis=1).max() < 0.04:
        raise ValueError("Заметного движения не было. Запишите один повтор.")
    return canonical(selected)


class CommonJointNet(nn.Module):
    def __init__(self):
        super().__init__()
        self.encoder = nn.Sequential(
            nn.Conv1d(48, 64, 7, padding=3),
            nn.BatchNorm1d(64),
            nn.ReLU(),
            nn.Dropout(0.15),
            nn.Conv1d(64, 96, 5, padding=2),
            nn.BatchNorm1d(96),
            nn.ReLU(),
            nn.Dropout(0.15),
            nn.Conv1d(96, 128, 3, padding=1),
            nn.BatchNorm1d(128),
            nn.ReLU(),
        )
        self.head = nn.Sequential(nn.Linear(256, 64), nn.ReLU(), nn.Linear(64, 7))

    def forward(self, value):
        encoded = self.encoder(value)
        return self.head(torch.cat([encoded.mean(2), encoded.amax(2)], dim=1))


class WebcamRecognizer:
    def __init__(self, run):
        self.model = None
        self.metadata = None
        run = Path(run)
        if not (run / "model.json").exists():
            return
        meta = json.loads((run / "model.json").read_text())
        if meta["preprocessing"] != VERSION or meta["labels"] != LABELS:
            raise ValueError("Unsupported transfer model")
        artifact = run / "common-joint.pt"
        if checksum(artifact) != meta["sha256"]:
            raise ValueError("Transfer weights failed integrity check")
        payload = torch.load(artifact, weights_only=True, map_location="cpu")
        if payload["preprocessing"] != VERSION or payload["labels"] != LABELS:
            raise ValueError("Checkpoint mismatch")
        self.model = CommonJointNet()
        self.model.load_state_dict(payload["state_dict"])
        self.model.eval()
        self.metadata = meta

    def predict(self, body):
        if self.model is None:
            return {"status": "model_unavailable", "prediction": None, "scores": None}
        try:
            features = webcam_features(body)
        except (ValueError, TypeError):
            return {
                "status": "inconclusive",
                "prediction": None,
                "scores": None,
                "message": "Не удалось разобрать движение. Плечи, кисти и таз должны быть видны; запишите один повтор без пропадания позы.",
            }
        values = predict_neural(self.model, features[None])[0]
        best = int(values.argmax())
        accepted = float(values[best]) >= 0.7
        return {
            "status": "experimental_prediction" if accepted else "inconclusive",
            "prediction": LABELS_RU[best] if accepted else None,
            "scores": values.tolist(),
            "labels": LABELS_RU,
            "model_version": VERSION,
            "webcam_accuracy": None,
            "message": "Экспериментальный перенос с Kinect. Точность на веб-камере пока не измерена.",
        }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-run", type=Path, default=ROOT / "runs/movement-v1")
    parser.add_argument("--archive", type=Path, default=DATA / "SkeletonData.zip")
    parser.add_argument("--output", type=Path, default=ROOT / "runs/webcam-transfer-v1")
    args = parser.parse_args()
    if args.output.exists():
        parser.error("Choose a new output; existing runs are preserved")
    reference = json.loads((args.source_run / "metrics.json").read_text())
    if checksum(args.archive) != reference["dataset"]["sha256"]:
        raise ValueError("Dataset changed")
    manifest = json.loads((args.source_run / "split-manifest.json").read_text())
    for key in ("subject", "sha256"):
        groups = [
            {item[key] for item in manifest["samples"][name]}
            for name in ("train", "validation", "test")
        ]
        if any(groups[a] & groups[b] for a, b in ((0, 1), (0, 2), (1, 2))):
            raise ValueError("Split leakage")
    torch.manual_seed(42)
    torch.set_num_threads(4)
    torch.use_deterministic_algorithms(True)
    data, rejected = {}, []
    with zipfile.ZipFile(args.archive) as archive:
        for split, rows in manifest["samples"].items():
            x, y, kept = [], [], []
            for item in rows:
                raw = np.loadtxt(
                    io.BytesIO(archive.read(item["file"])), delimiter=","
                ).reshape(-1, 25, 3)
                try:
                    value = canonical(raw[:, KINECT])
                except ValueError as error:
                    rejected.append({"file": item["file"], "reason": str(error)})
                    continue
                x.append(value)
                y.append(item["label"])
                kept.append(item)
            if set(y) != set(range(7)):
                raise ValueError("Split lacks classes")
            data[split] = (np.stack(x), np.asarray(y), kept)
    args.output.mkdir(parents=True)
    write_json(
        args.output / "split-manifest.json",
        {
            "subjects": manifest["subjects"],
            "samples": {key: value[2] for key, value in data.items()},
            "excluded": rejected,
        },
    )
    model = CommonJointNet()
    x, y, _ = data["train"]
    loader = DataLoader(
        TensorDataset(torch.from_numpy(x), torch.from_numpy(y)),
        batch_size=64,
        shuffle=True,
        generator=torch.Generator().manual_seed(42),
    )
    weights = torch.tensor(len(y) / (7 * np.bincount(y)), dtype=torch.float32)
    criterion = nn.CrossEntropyLoss(weight=weights)
    optimizer = torch.optim.AdamW(model.parameters(), lr=0.001, weight_decay=0.001)
    best, best_epoch, best_state, history = -1, 0, None, []
    for epoch in range(1, 51):
        model.train()
        for batch, target in loader:
            # Train-only mild coordinate noise; this is not webcam training data.
            batch = batch + torch.randn_like(batch) * 0.01
            optimizer.zero_grad(set_to_none=True)
            loss = criterion(model(batch), target)
            loss.backward()
            optimizer.step()
        metrics = scores(
            data["validation"][1],
            predict_neural(model, data["validation"][0]).argmax(1),
        )
        history.append({"epoch": epoch, **metrics})
        print(json.dumps(history[-1]), flush=True)
        if metrics["macro_f1"] > best + 1e-6:
            best, best_epoch, best_state = (
                metrics["macro_f1"],
                epoch,
                copy.deepcopy(model.state_dict()),
            )
        if epoch - best_epoch >= 10:
            break
    model.load_state_dict(best_state)
    result = predict_neural(model, data["test"][0])
    torch.save(
        {"state_dict": best_state, "preprocessing": VERSION, "labels": LABELS},
        args.output / "common-joint.pt",
    )
    write_json(
        args.output / "model.json",
        {
            "preprocessing": VERSION,
            "labels": LABELS,
            "sha256": checksum(args.output / "common-joint.pt"),
            "trained_on": "IntelliRehabDS Kinect",
            "webcam_validated": False,
        },
    )
    patient = np.array([item["subject"] // 100 == 2 for item in data["test"][2]])
    report = {
        "source_test": scores(data["test"][1], result.argmax(1)),
        "source_patient_test": scores(
            data["test"][1][patient], result.argmax(1)[patient]
        ),
        "counts": {key: len(value[1]) for key, value in data.items()},
        "webcam_test": None,
        "selected_epoch": best_epoch,
        "seed": 42,
        "train_noise_std": 0.01,
        "dataset": reference["dataset"],
        "warning": "Kinect-only training and evaluation. Webcam domain transfer is unvalidated.",
    }
    write_json(args.output / "metrics.json", report)
    write_json(args.output / "training-history.json", history)
    reloaded = WebcamRecognizer(args.output)
    np.testing.assert_allclose(
        predict_neural(reloaded.model, data["test"][0]), result, atol=1e-6
    )
    print(json.dumps(report), flush=True)


if __name__ == "__main__":
    main()
