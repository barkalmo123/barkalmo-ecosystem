import numpy as np
import pytest
from PIL import Image

from face_engine.alignment import CANONICAL_112, align_face


def test_alignment_returns_rgb_112_square_for_canonical_landmarks():
    image = Image.new("RGB", (160, 160), "white")
    result = align_face(image, CANONICAL_112)
    assert result.size == (112, 112)
    assert result.mode == "RGB"


def test_alignment_handles_scaled_and_translated_landmarks():
    image = Image.new("RGB", (240, 240), "white")
    source = CANONICAL_112 * 1.5 + np.array([20.0, 15.0])
    result = align_face(image, source)
    assert result.size == (112, 112)


@pytest.mark.parametrize("points", [
    np.zeros((4, 2)),
    np.full((5, 2), np.nan),
    np.zeros((5, 3)),
    np.asarray([[1, 1], [2, 2], [3, 3], [4, 4], [5, 5]], dtype=float),
])
def test_alignment_rejects_invalid_or_degenerate_landmarks(points):
    with pytest.raises(ValueError):
        align_face(Image.new("RGB", (112, 112)), points)


@pytest.mark.parametrize("point", [
    [-1.0, 20.0],
    [20.0, -1.0],
    [112.0, 20.0],
    [20.0, 112.0],
])
def test_alignment_rejects_landmarks_outside_source_image(point):
    landmarks = CANONICAL_112.copy()
    landmarks[0] = point
    with pytest.raises(ValueError, match="source image bounds"):
        align_face(Image.new("RGB", (112, 112)), landmarks)


def test_alignment_requires_pil_image():
    with pytest.raises(TypeError):
        align_face("not-an-image", CANONICAL_112)


def test_alignment_rejects_too_small_source_image():
    with pytest.raises(ValueError, match="too small"):
        align_face(Image.new("RGB", (1, 1)), CANONICAL_112)
