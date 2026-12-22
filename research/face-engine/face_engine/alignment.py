"""Five-landmark geometric face alignment; landmarks must come from a reviewed detector."""
from __future__ import annotations

import numpy as np
from PIL import Image


# Order: left eye, right eye, nose tip, left mouth corner, right mouth corner.
CANONICAL_112 = np.asarray(
    [[38.0, 52.0], [74.0, 52.0], [56.0, 72.0], [42.0, 90.0], [70.0, 90.0]],
    dtype=np.float64,
)


def align_face(image: Image.Image, landmarks: np.ndarray) -> Image.Image:
    """Return a 112x112 RGB crop aligned from five source landmarks.

    This is geometric normalization only. It does not find faces, validate landmark
    provenance, detect presentation attacks, or establish a person's identity.
    """
    if not isinstance(image, Image.Image):
        raise TypeError("image must be a PIL Image")
    if image.width < 2 or image.height < 2:
        raise ValueError("source image is too small for face alignment")
    points = np.asarray(landmarks, dtype=np.float64)
    if points.shape != (5, 2) or not np.isfinite(points).all():
        raise ValueError("landmarks must be five finite (x, y) points")
    if (
        np.any(points[:, 0] < 0)
        or np.any(points[:, 1] < 0)
        or np.any(points[:, 0] >= image.width)
        or np.any(points[:, 1] >= image.height)
    ):
        raise ValueError("landmarks must lie within the source image bounds")

    design = np.column_stack((points, np.ones(5, dtype=np.float64)))
    if np.linalg.matrix_rank(design) < 3:
        raise ValueError("landmarks are degenerate and cannot define an affine transform")

    # Least-squares source -> canonical affine mapping.
    coefficients, _, _, _ = np.linalg.lstsq(design, CANONICAL_112, rcond=None)
    forward = coefficients.T
    linear = forward[:, :2]
    determinant = float(np.linalg.det(linear))
    if not np.isfinite(determinant) or abs(determinant) < 1e-8:
        raise ValueError("landmarks produce a singular alignment transform")

    # PIL requires output -> input coordinates.
    inverse_linear = np.linalg.inv(linear)
    inverse_offset = -inverse_linear @ forward[:, 2]
    transform = (
        float(inverse_linear[0, 0]), float(inverse_linear[0, 1]), float(inverse_offset[0]),
        float(inverse_linear[1, 0]), float(inverse_linear[1, 1]), float(inverse_offset[1]),
    )
    return image.convert("RGB").transform(
        (112, 112),
        Image.Transform.AFFINE,
        transform,
        resample=Image.Resampling.BICUBIC,
    )
