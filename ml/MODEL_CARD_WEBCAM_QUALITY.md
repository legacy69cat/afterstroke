# Webcam completeness classifier — research protocol

This is a separate, **research-only** pipeline for RGB videos and MediaPipe
pose landmarks. It is not bundled into RehabBridge and must not produce
user-facing correctness, range-of-motion, safety, diagnosis, or treatment
feedback.

## Intended experiment

The planned source is the CC BY 4.0 [upper-limb exercise video dataset on
Mendeley Data](https://data.mendeley.com/datasets/49h9dcwx5v/1), DOI
`10.17632/49h9dcwx5v.1`: 491 conventional RGB webcam/mobile videos with
complete/incomplete labels for four exercises and ten healthy volunteers.

The recorded source exercises do not exactly match RehabBridge exercises.
The classifier therefore has no product integration. It can only be evaluated
for an explicitly matched source exercise and with a participant-disjoint
split. Labels describe the source video annotation, not a person's ability,
technique, pain, safety, or rehabilitation outcome.

## Safeguards

- The downloader records file SHA-256 values and derives each label from the
  source's published folder hierarchy; it rejects incomplete manifests.
- Extraction keeps raw video in ignored `ml/data/`; exported training inputs are
  MediaPipe pose sequences and provenance.
- Training needs at least five people and rejects any split missing either label.
- Test participants are never used to choose an epoch or model.
- A model must also pass a separately documented validation using consented,
  ordinary webcam captures before any consideration of product use.

## Run when the source manifest is available

```bash
ml/.venv/bin/python -m pip install -r ml/requirements-webcam.txt
ml/.venv/bin/python -m ml.webcam_quality.source --download
ml/.venv/bin/python -m ml.webcam_quality.extract --manifest ml/data/mendeley-upper-limb-rgb-2026/source-manifest.json --videos ml/data/mendeley-upper-limb-rgb-2026/videos --output ml/data/mendeley-upper-limb-rgb-2026/poses.npz
ml/.venv/bin/python -m ml.webcam_quality.train --input ml/data/mendeley-upper-limb-rgb-2026/poses.npz --exercise 2 --output ml/runs/webcam-quality-elbow-v1
```

The manifest follows the source's `Exercise / Complete|Incomplete / Train|Test`
hierarchy, rather than guessing status-code meanings from filenames.

## Temporary technical baseline

`rgb_baseline.py` can train a separate, per-source-exercise logistic-regression
baseline over coarse temporal RGB-motion descriptors. It is useful only as a
reproducible lower bound while native headless MediaPipe pose extraction is
unavailable on this macOS host. It is even less suitable for product use than
the planned pose pipeline: camera background and lighting can affect it.

```bash
ml/.venv/bin/python -m ml.webcam_quality.rgb_baseline \
  --manifest ml/data/mendeley-upper-limb-rgb-2026/source-manifest.json \
  --videos ml/data/mendeley-upper-limb-rgb-2026/videos \
  --output ml/runs/webcam-rgb-motion-v1
```

### First compact smoke run — rejected for product use

`webcam-rgb-motion-smoke-v1` was trained locally on 48 deterministic examples
(one available video for each `person × source exercise × source label`). The
hold-out split is by person, but each source exercise has only 2 test videos.
Test macro-F1 was 0.333 for exercises 1, 3 and 4, and 1.0 for exercise 2. This
is far too small and unstable to support any product decision; the apparent
1.0 result is **not** evidence of usefulness. The run is kept locally under
ignored `ml/runs/` with coefficients and a full split manifest. It is not
loaded by Electron, FastAPI, or the rule-based movement guide.

Before a pose model can be considered for any technical experiment, compare the
existing local repetition counter against manually annotated, consented desktop
captures using `ml.webcam_quality.validate_captures`. The resulting count error
is only a technical validation signal, not a clinical validation.
