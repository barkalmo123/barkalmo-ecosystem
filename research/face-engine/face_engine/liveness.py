"""Experimental presentation-attack-detection (PAD) model; never an auth gate.

This small CNN is randomly initialized and intentionally has no pretrained weights.
It expects aligned 112x112 RGB crops and returns bona-fide/attack logits.
"""
from __future__ import annotations

import torch
from torch import nn


class BarkalmoPresentationAttackDetector(nn.Module):
    """Research baseline for binary bona-fide vs presentation-attack classification."""

    def __init__(self) -> None:
        super().__init__()
        self.features = nn.Sequential(
            nn.Conv2d(3, 24, 3, stride=2, padding=1, bias=False),
            nn.BatchNorm2d(24), nn.ReLU(inplace=True),
            nn.Conv2d(24, 48, 3, stride=2, padding=1, bias=False),
            nn.BatchNorm2d(48), nn.ReLU(inplace=True),
            nn.Conv2d(48, 96, 3, stride=2, padding=1, bias=False),
            nn.BatchNorm2d(96), nn.ReLU(inplace=True),
            nn.Conv2d(96, 128, 3, stride=2, padding=1, bias=False),
            nn.BatchNorm2d(128), nn.ReLU(inplace=True),
            nn.AdaptiveAvgPool2d(1),
        )
        self.classifier = nn.Linear(128, 2)

    def forward(self, images: torch.Tensor) -> torch.Tensor:
        if images.ndim != 4 or images.shape[1:] != (3, 112, 112):
            raise ValueError("expected a BCHW tensor of aligned 112x112 RGB crops")
        return self.classifier(self.features(images).flatten(1))
