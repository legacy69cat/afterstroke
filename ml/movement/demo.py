"""Local competition demo: real inference from saved weights on held-out Kinect data."""

import argparse
import io
import json
import time
import zipfile
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.parse import urlsplit

import numpy as np
import torch

from .data import JOINTS, LABELS, LABELS_RU, SCHEMA, preprocess
from .download import DATA, ROOT, checksum
from .infer import MovementRecognizer
from .train import scores
from .webcam_transfer import WebcamRecognizer

ASSETS = Path(__file__).with_name("demo_assets")
FRONTEND = ROOT.parent / "frontend"


class ResearchDemo:
    def __init__(self, run: Path, archive: Path):
        self.model = MovementRecognizer(run)
        if self.model.neural_model is None:
            raise ValueError("Demo requires the trained Temporal CNN checkpoint")
        self.archive = archive
        self.webcam = WebcamRecognizer(ROOT / "runs/webcam-transfer-v1")
        reference = json.loads((run / "metrics.json").read_text())
        manifest = json.loads((run / "split-manifest.json").read_text())
        if checksum(archive) != reference["dataset"]["sha256"]:
            raise ValueError("Dataset checksum mismatch")
        for key in ("subject", "sha256"):
            groups = [
                {row[key] for row in manifest["samples"][name]}
                for name in ("train", "validation", "test")
            ]
            if any(groups[a] & groups[b] for a, b in ((0, 1), (0, 2), (1, 2))):
                raise ValueError("Split leakage detected")
        self.samples = manifest["samples"]["test"]
        self.raw = []
        with zipfile.ZipFile(archive) as source:
            for sample in self.samples:
                self.raw.append(
                    np.loadtxt(io.BytesIO(source.read(sample["file"])), delimiter=",")
                )
        # Recompute every test prediction; never select only successful examples.
        results = [self.predict(index) for index in range(len(self.samples))]
        truth = np.array([sample["label"] for sample in self.samples])
        predicted = np.array([result["top_index"] for result in results])
        measured = scores(truth, predicted)
        if measured != reference["test"]:
            raise ValueError(
                "Replayed test metrics differ from the recorded experiment"
            )
        patient = np.array([sample["subject"] // 100 == 2 for sample in self.samples])
        self.info = {
            "version": self.model.metadata["version"],
            "weights_sha256": self.model.metadata["sha256"],
            "parameters": sum(p.numel() for p in self.model.neural_model.parameters()),
            "labels": LABELS_RU,
            "counts": reference["counts"],
            "test": measured,
            "patient_test": scores(truth[patient], predicted[patient]),
            "patient_samples": int(patient.sum()),
            "abstentions": sum(
                result["status"] == "inconclusive" for result in results
            ),
            "verified_at_startup": True,
            "dataset": reference["dataset"],
            "schema": SCHEMA,
            "samples": [
                {
                    "id": index,
                    "label": item["label"],
                    "subject": item["subject"],
                    "top_correct": results[index]["top_index"] == item["label"],
                    "status": results[index]["status"],
                }
                for index, item in enumerate(self.samples)
            ],
        }

    def _check_index(self, index):
        if type(index) is not int or not 0 <= index < len(self.samples):
            raise ValueError("Unknown test sample")

    def sample(self, index):
        self._check_index(index)
        item = self.samples[index]
        # Same spatial/temporal normalization as the model, XYZ only for playback.
        points = preprocess(self.raw[index])[: len(JOINTS) * 3].T.reshape(
            64, len(JOINTS), 3
        )
        return {
            "id": index,
            "subject": item["subject"],
            "label": LABELS_RU[item["label"]],
            "frames": points.round(4).tolist(),
            "file": item["file"],
        }

    def predict(self, index):
        self._check_index(index)
        started = time.perf_counter()
        result = self.model.predict(
            self.raw[index], schema=SCHEMA, segmented_repetition=True
        )
        values = [result["scores"][label] for label in LABELS]
        top = int(np.argmax(values))
        return {
            "id": index,
            "status": result["status"],
            "prediction": LABELS_RU[top] if result["exercise"] else None,
            "top_label": LABELS_RU[top],
            "top_index": top,
            "scores": values,
            "elapsed_ms": round((time.perf_counter() - started) * 1000, 2),
            "model_version": result["model_version"],
        }


def handler_for(demo):
    class Handler(BaseHTTPRequestHandler):
        def send(self, status, data, mime="application/json; charset=utf-8"):
            payload = (
                data
                if isinstance(data, bytes)
                else json.dumps(data, ensure_ascii=False).encode()
            )
            self.send_response(status)
            self.send_header("Content-Type", mime)
            self.send_header("Content-Length", str(len(payload)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header(
                "Content-Security-Policy",
                "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; frame-ancestors 'none'; object-src 'none'",
            )
            self.end_headers()
            self.wfile.write(payload)

        def valid_origin(self):
            expected = f"127.0.0.1:{self.server.server_port}"
            return self.headers.get("Host") == expected and self.headers.get(
                "Origin"
            ) in (
                None,
                f"http://{expected}",
            )

        def do_GET(self):
            if not self.valid_origin():
                return self.send(403, {"error": "Откройте локальный адрес демо."})
            path = urlsplit(self.path).path
            assets = {
                "/": ("index.html", "text/html; charset=utf-8"),
                "/demo.js": ("demo.js", "text/javascript; charset=utf-8"),
                "/demo.css": ("demo.css", "text/css; charset=utf-8"),
                "/webcam": ("webcam.html", "text/html; charset=utf-8"),
                "/webcam.js": ("webcam.js", "text/javascript; charset=utf-8"),
            }
            if path in assets:
                filename, mime = assets[path]
                return self.send(200, (ASSETS / filename).read_bytes(), mime)
            local_assets = {
                "/vision.mjs": (
                    FRONTEND / "node_modules/@mediapipe/tasks-vision/vision_bundle.mjs",
                    "text/javascript",
                ),
                "/pose.task": (
                    FRONTEND / "desktop/public/models/pose_landmarker_lite.task",
                    "application/octet-stream",
                ),
            }
            for asset in (FRONTEND / "desktop/public/mediapipe/wasm").glob("*"):
                if asset.suffix in {".js", ".wasm"}:
                    local_assets["/wasm/" + asset.name] = (
                        asset,
                        "application/wasm"
                        if asset.suffix == ".wasm"
                        else "text/javascript",
                    )
            if path in local_assets:
                filename, mime = local_assets[path]
                if not filename.is_file():
                    return self.send(
                        404, {"error": "Локальная модель позы не установлена."}
                    )
                return self.send(200, filename.read_bytes(), mime)
            if path == "/api/webcam/status":
                return self.send(
                    200,
                    {
                        "available": demo.webcam.model is not None,
                        "webcam_validated": False,
                    },
                )
            if path == "/api/model":
                return self.send(200, demo.info)
            if path.startswith("/api/sample/"):
                try:
                    return self.send(200, demo.sample(int(path.rsplit("/", 1)[1])))
                except ValueError:
                    return self.send(404, {"error": "Запись не найдена."})
            return self.send(404, {"error": "Страница не найдена."})

        def do_POST(self):
            if not self.valid_origin():
                return self.send(403, {"error": "Откройте локальный адрес демо."})
            if self.path not in {"/api/predict", "/api/webcam/predict"}:
                return self.send(404, {"error": "Страница не найдена."})
            try:
                length = int(self.headers.get("Content-Length", "0"))
                limit = 1_500_000 if self.path == "/api/webcam/predict" else 1024
                if not 0 < length <= limit:
                    return self.send(400, {"error": "Некорректный запрос."})
                body = json.loads(self.rfile.read(length))
                if not isinstance(body, dict):
                    raise TypeError("Object required")
                if self.path == "/api/webcam/predict":
                    return self.send(200, demo.webcam.predict(body))
                return self.send(200, demo.predict(body.get("id")))
            except (ValueError, TypeError):
                return self.send(400, {"error": "Выберите запись из тестового набора."})

    return Handler


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--run", type=Path, default=ROOT / "runs" / "movement-v1")
    parser.add_argument("--archive", type=Path, default=DATA / "SkeletonData.zip")
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    torch.set_num_threads(4)
    demo = ResearchDemo(args.run, args.archive)
    server = HTTPServer(("127.0.0.1", args.port), handler_for(demo))
    print(
        f"Verified {len(demo.samples)} test samples. Open http://127.0.0.1:{server.server_port}",
        flush=True,
    )
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
