"""Research-only inference on complete Kinect repetitions. Refuse webcam input."""

import argparse
import io
import json
import zipfile
from pathlib import Path

import numpy as np

from .data import LABELS, PREPROCESS_VERSION, SCHEMA, preprocess, statistical_features
from .download import ROOT, checksum
from .forest import predict_forest


class MovementRecognizer:
    """Not AnalysisProvider: exercise recognition is not movement quality feedback."""

    def __init__(self, model_dir: Path):
        self.directory = Path(model_dir)
        manifest = self.directory / "model.json"
        self.metadata = json.loads(manifest.read_text()) if manifest.exists() else None
        self.neural_model = None
        if self.metadata:
            m = self.metadata
            if (
                m["schema"] != SCHEMA
                or m["preprocessing"] != PREPROCESS_VERSION
                or m["labels"] != LABELS
            ):
                raise ValueError("Unsupported model schema/labels/preprocessing")
            expected_artifact = {
                "temporal_cnn": "temporal-cnn.pt",
                "random_forest": "random-forest.npz",
            }
            if (
                m["selected"] not in expected_artifact
                or m["artifact"] != expected_artifact[m["selected"]]
            ):
                raise ValueError("Unsupported model artifact")
            artifact = self.directory / m["artifact"]
            if not artifact.is_file() or checksum(artifact) != m["sha256"]:
                raise ValueError("Model artifact missing or integrity check failed")
            if m["selected"] == "temporal_cnn":
                import torch

                from .model import TemporalConvNet

                payload = torch.load(artifact, map_location="cpu", weights_only=True)
                if (
                    payload["schema"] != SCHEMA
                    or payload["labels"] != LABELS
                    or payload["preprocessing"] != PREPROCESS_VERSION
                ):
                    raise ValueError("Checkpoint does not match manifest")
                self.neural_model = TemporalConvNet()
                self.neural_model.load_state_dict(payload["state_dict"])
                self.neural_model.eval()

    def predict(self, frames, *, schema: str, segmented_repetition: bool):
        empty = {
            "exercise": None,
            "scores": None,
            "medical_feedback": None,
            "model_version": self.metadata["version"] if self.metadata else None,
        }
        if self.metadata is None:
            return {**empty, "status": "model_unavailable"}
        if schema != SCHEMA or not segmented_repetition:
            return {
                **empty,
                "status": "unsupported_input",
                "reason": "Requires a complete Kinect-v2 repetition; webcam not validated",
            }
        try:
            x = preprocess(frames)[None]
        except (ValueError, TypeError) as error:
            return {**empty, "status": "inconclusive", "reason": str(error)}
        if self.neural_model is not None:
            import torch

            with torch.inference_mode():
                probabilities = (
                    self.neural_model(torch.from_numpy(x)).softmax(1).numpy()[0]
                )
        else:
            probabilities = predict_forest(
                self.directory / self.metadata["artifact"], statistical_features(x)
            )[0]
        index = int(probabilities.argmax())
        # Fixed experimental abstention policy, not a calibrated reliability estimate.
        accepted = (
            probabilities[index] >= self.metadata["experimental_abstention_threshold"]
        )
        return {
            **empty,
            "status": "research_prediction" if accepted else "inconclusive",
            "exercise": LABELS[index] if accepted else None,
            "scores": dict(zip(LABELS, probabilities.tolist(), strict=True)),
            "score_interpretation": "uncalibrated_classifier_scores_not_medical_probabilities",
            "disclaimer": "Experimental exercise recognition; not correctness, safety or a diagnosis.",
        }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", type=Path, default=ROOT / "runs" / "movement-v1")
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--input", type=Path, help="Official IRDS Simplified CSV/TXT")
    source.add_argument(
        "--archive", type=Path, help="Read a member in place, no extraction"
    )
    parser.add_argument("--member")
    parser.add_argument("--schema", required=True)
    parser.add_argument("--segmented-repetition", action="store_true")
    args = parser.parse_args()
    if args.archive:
        if not args.member:
            parser.error("--archive requires --member")
        with zipfile.ZipFile(args.archive) as archive:
            if archive.getinfo(args.member).file_size > 10_000_000:
                parser.error("Input member too large")
            raw = np.loadtxt(io.BytesIO(archive.read(args.member)), delimiter=",")
    else:
        if args.input.stat().st_size > 10_000_000:
            parser.error("Input too large")
        raw = np.loadtxt(args.input, delimiter=",")
    result = MovementRecognizer(args.model).predict(
        raw, schema=args.schema, segmented_repetition=args.segmented_repetition
    )
    print(json.dumps(result, ensure_ascii=False, indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
