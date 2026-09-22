"""Small temporal convolutional network trained from scratch, no external weights."""

import torch
from torch import nn

from .data import JOINTS, LABELS


class TemporalConvNet(nn.Module):
    def __init__(self):
        super().__init__()
        self.encoder = nn.Sequential(
            nn.Conv1d(len(JOINTS) * 6, 64, 7, padding=3),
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
        self.head = nn.Sequential(
            nn.Linear(256, 64), nn.ReLU(), nn.Dropout(0.25), nn.Linear(64, len(LABELS))
        )

    def forward(self, x):
        encoded = self.encoder(x)
        return self.head(torch.cat([encoded.mean(2), encoded.amax(2)], dim=1))
