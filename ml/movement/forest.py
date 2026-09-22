"""Portable, non-pickle RandomForest export; NumPy is sufficient for inference."""

import numpy as np


def save_forest(model, path):
    values = {"classes": model.classes_, "tree_count": np.array(len(model.estimators_))}
    for index, estimator in enumerate(model.estimators_):
        tree = estimator.tree_
        for name in (
            "children_left",
            "children_right",
            "feature",
            "threshold",
            "value",
        ):
            values[f"{index}_{name}"] = getattr(tree, name)
    np.savez_compressed(path, **values)


def predict_forest(path, features):
    features = np.asarray(features, dtype=np.float32)
    with np.load(path, allow_pickle=False) as model:
        count = int(model["tree_count"])
        probabilities = np.zeros((len(features), len(model["classes"])))
        for index in range(count):
            left = model[f"{index}_children_left"]
            right = model[f"{index}_children_right"]
            feature = model[f"{index}_feature"]
            threshold = model[f"{index}_threshold"]
            value = model[f"{index}_value"][:, 0]
            nodes = np.zeros(len(features), dtype=np.int64)
            while (active := left[nodes] != -1).any():
                rows = np.flatnonzero(active)
                current = nodes[rows]
                go_left = features[rows, feature[current]] <= threshold[current]
                nodes[rows] = np.where(go_left, left[current], right[current])
            votes = value[nodes]
            probabilities += votes / votes.sum(axis=1, keepdims=True)
        return probabilities / count
