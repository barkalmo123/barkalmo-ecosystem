"""Angular-margin classification objective for identity-disjoint research."""
from __future__ import annotations

import math
import torch
from torch import nn
from torch.nn import functional as F


class AdditiveAngularMarginLoss(nn.Module):
    """ArcFace-style classification head; labels are training-only class indices."""

    def __init__(self, embedding_dim: int, num_classes: int, scale: float = 32.0, margin: float = 0.35) -> None:
        super().__init__()
        if num_classes < 2:
            raise ValueError("at least two training identities are required")
        if scale <= 0 or not 0 < margin < math.pi / 2:
            raise ValueError("invalid scale or angular margin")
        self.weight = nn.Parameter(torch.empty(num_classes, embedding_dim))
        nn.init.xavier_uniform_(self.weight)
        self.scale = scale
        self.margin = margin

    def forward(self, embeddings: torch.Tensor, labels: torch.Tensor) -> torch.Tensor:
        cosine = F.linear(F.normalize(embeddings), F.normalize(self.weight)).clamp(-1 + 1e-7, 1 - 1e-7)
        sine = torch.sqrt((1.0 - cosine.square()).clamp_min(1e-7))
        phi = cosine * math.cos(self.margin) - sine * math.sin(self.margin)
        one_hot = F.one_hot(labels, num_classes=self.weight.shape[0]).to(dtype=cosine.dtype)
        logits = (one_hot * phi + (1.0 - one_hot) * cosine) * self.scale
        return F.cross_entropy(logits, labels)
