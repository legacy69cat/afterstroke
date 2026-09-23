"""Small temporal classifier for research-only complete/incomplete video labels."""

import torch
from torch import nn


class WebcamQualityTCN(nn.Module):
    def __init__(self, channels: int = 48):
        super().__init__()
        self.encoder = nn.Sequential(
            nn.Conv1d(channels, 48, 7, padding=3),
            nn.ReLU(),
            nn.Dropout(0.15),
            nn.Conv1d(48, 64, 5, padding=2),
            nn.ReLU(),
            nn.Dropout(0.15),
            nn.Conv1d(64, 80, 3, padding=1),
            nn.ReLU(),
        )
        self.head = nn.Sequential(
            nn.Linear(160, 48), nn.ReLU(), nn.Dropout(0.2), nn.Linear(48, 2)
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        encoded = self.encoder(x)
        return self.head(torch.cat((encoded.mean(2), encoded.amax(2)), dim=1))
