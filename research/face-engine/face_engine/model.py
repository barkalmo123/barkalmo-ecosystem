"""Small face-embedding network initialized from random weights.

This is a research baseline, not a production biometric model. It deliberately
contains no pretrained weights or automatic model downloads.
"""
from __future__ import annotations

import torch
from torch import nn
from torch.nn import functional as F


class ConvBlock(nn.Module):
    def __init__(self, in_channels: int, out_channels: int, stride: int = 1) -> None:
        super().__init__()
        self.layers = nn.Sequential(
            nn.Conv2d(in_channels, out_channels, 3, stride=stride, padding=1, bias=False),
            nn.BatchNorm2d(out_channels),
            nn.PReLU(out_channels),
            nn.Conv2d(out_channels, out_channels, 3, padding=1, groups=out_channels, bias=False),
            nn.BatchNorm2d(out_channels),
            nn.Conv2d(out_channels, out_channels, 1, bias=False),
            nn.BatchNorm2d(out_channels),
            nn.PReLU(out_channels),
        )
        self.residual = (
            nn.Identity()
            if stride == 1 and in_channels == out_channels
            else nn.Sequential(
                nn.Conv2d(in_channels, out_channels, 1, stride=stride, bias=False),
                nn.BatchNorm2d(out_channels),
            )
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.layers(x) + self.residual(x)


class BarkalmoFaceEmbedding(nn.Module):
    """Produces L2-normalized embeddings from aligned 112x112 RGB face crops."""

    def __init__(self, embedding_dim: int = 128) -> None:
        super().__init__()
        if embedding_dim < 32:
            raise ValueError("embedding_dim must be at least 32")
        self.features = nn.Sequential(
            nn.Conv2d(3, 32, 3, stride=2, padding=1, bias=False),
            nn.BatchNorm2d(32),
            nn.PReLU(32),
            ConvBlock(32, 32),
            ConvBlock(32, 64, stride=2),
            ConvBlock(64, 64),
            ConvBlock(64, 96, stride=2),
            ConvBlock(96, 96),
            ConvBlock(96, 128, stride=2),
            ConvBlock(128, 128),
            nn.AdaptiveAvgPool2d(1),
        )
        self.projection = nn.Linear(128, embedding_dim, bias=False)
        self.embedding_norm = nn.BatchNorm1d(embedding_dim)

    def forward(self, images: torch.Tensor) -> torch.Tensor:
        if images.ndim != 4 or images.shape[1] != 3:
            raise ValueError("expected a BCHW tensor with three RGB channels")
        if images.shape[-2:] != (112, 112):
            raise ValueError("expected 112x112 aligned face crops")
        features = self.features(images).flatten(1)
        embeddings = self.embedding_norm(self.projection(features))
        return F.normalize(embeddings, p=2, dim=1)
