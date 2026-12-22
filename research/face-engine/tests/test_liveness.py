import pytest
import torch

from face_engine.liveness import BarkalmoPresentationAttackDetector


def test_pad_model_returns_two_class_logits():
    model = BarkalmoPresentationAttackDetector()
    logits = model(torch.randn(2, 3, 112, 112))
    assert logits.shape == (2, 2)
    assert torch.isfinite(logits).all()


def test_pad_model_rejects_wrong_input_shape():
    model = BarkalmoPresentationAttackDetector()
    with pytest.raises(ValueError):
        model(torch.randn(2, 3, 96, 96))
