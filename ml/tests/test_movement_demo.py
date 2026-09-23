"""Contract tests for the local research viewer; no synthetic training."""

from unittest.mock import Mock

import numpy as np
import pytest

from ml.movement.data import LABELS, SCHEMA
from ml.movement.demo import ResearchDemo


@pytest.fixture
def demo():
    service = ResearchDemo.__new__(ResearchDemo)
    service.samples = [{"label": 0, "subject": 103, "file": "test-fixture.txt"}]
    raw = np.zeros((24, 25, 3), dtype=np.float32)
    raw[:, 4, 0], raw[:, 8, 0] = -0.2, 0.2
    service.raw = [raw]
    service.model = Mock()
    service.model.predict.return_value = {
        "scores": dict(zip(LABELS, [0.1, 0.4, 0.1, 0.1, 0.1, 0.1, 0.1], strict=True)),
        "exercise": None,
        "status": "inconclusive",
        "model_version": "unit-test-fixture",
    }
    return service


@pytest.mark.parametrize("index", [-1, 1, True, "0", None, 0.0])
def test_demo_rejects_non_test_ids(demo, index):
    with pytest.raises(ValueError, match="Unknown test"):
        demo.predict(index)
    demo.model.predict.assert_not_called()


def test_every_click_recomputes_and_never_passes_ground_truth_to_model(demo):
    first = demo.predict(0)
    second = demo.predict(0)
    assert demo.model.predict.call_count == 2
    args, kwargs = demo.model.predict.call_args
    assert len(args) == 1 and args[0] is demo.raw[0]
    assert kwargs == {"schema": SCHEMA, "segmented_repetition": True}
    assert first["status"] == second["status"] == "inconclusive"
    assert first["prediction"] is None
    assert first["top_index"] == 1


def test_playback_uses_normalized_input_frames(demo):
    preview = demo.sample(0)
    assert np.asarray(preview["frames"]).shape == (64, 10, 3)
    assert preview["subject"] == 103
    demo.model.predict.assert_not_called()
