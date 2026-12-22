import pytest
import torch
from face_engine.model import BarkalmoFaceEmbedding
from face_engine.losses import AdditiveAngularMarginLoss


def test_embedding_shape_and_normalization():
    model = BarkalmoFaceEmbedding()
    output = model(torch.randn(2, 3, 112, 112))
    assert output.shape == (2, 128)
    assert torch.allclose(output.norm(dim=1), torch.ones(2), atol=1e-5)


def test_rejects_wrong_image_shape():
    model = BarkalmoFaceEmbedding()
    with pytest.raises(ValueError):
        model(torch.randn(2, 1, 112, 112))


def test_angular_margin_loss_is_finite():
    model = BarkalmoFaceEmbedding()
    embeddings = model(torch.randn(4, 3, 112, 112))
    objective = AdditiveAngularMarginLoss(128, 3)
    loss = objective(embeddings, torch.tensor([0, 1, 2, 0]))
    assert torch.isfinite(loss)
