import numpy as np

from ml.webcam_quality.rgb_baseline import score


def test_score_has_bounded_metrics():
    result = score(np.array([0, 1, 1]), np.array([0, 1, 0]))
    assert 0 <= result["accuracy"] <= 1
    assert 0 <= result["macro_f1"] <= 1
