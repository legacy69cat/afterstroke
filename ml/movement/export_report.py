"""Export small auditable reports, never dataset coordinates or model weights."""

import argparse
import json
import shutil
from pathlib import Path

from .download import ROOT, checksum
from .train import write_json


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--run", type=Path, default=ROOT / "runs" / "movement-v1")
    parser.add_argument("--output", type=Path, default=ROOT / "reports" / "movement-v1")
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    files = [
        "metrics.json",
        "model.json",
        "config.json",
        "selection.json",
        "data-audit.json",
        "training-history.json",
        "reload-verification.json",
        "reproducibility.json",
        "environment.txt",
    ]
    for name in files:
        shutil.copyfile(args.run / name, args.output / name)
    manifest = json.loads((args.run / "split-manifest.json").read_text())
    write_json(
        args.output / "subjects.json",
        {"seed": manifest["seed"], "subjects": manifest["subjects"]},
    )
    write_json(
        args.output / "artifact-checksums.json",
        {
            name: {
                "sha256": checksum(args.run / name),
                "bytes": (args.run / name).stat().st_size,
            }
            for name in [
                "temporal-cnn.pt",
                "random-forest.npz",
                "split-manifest.json",
                "test-predictions.json",
            ]
        },
    )
    print(f"Reports exported to {args.output}; no recordings or weights copied")


if __name__ == "__main__":
    main()
