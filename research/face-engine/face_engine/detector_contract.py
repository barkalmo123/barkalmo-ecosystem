"""Strict schema validation for a future reviewed face/landmark detector.

This module does not detect faces, trust a detector, score liveness, or authenticate.
It validates a provider response before handing its landmarks to geometric alignment.
"""
from __future__ import annotations

from dataclasses import dataclass
from collections.abc import Mapping

import numpy as np


@dataclass(frozen=True)
class FaceDetection:
    """Validated, image-relative detection metadata; confidence is not identity proof."""

    box_xyxy: tuple[float, float, float, float]
    landmarks_xy: np.ndarray
    detector_confidence: float


def validate_detection(
    result: Mapping[str, object],
    *,
    image_width: int,
    image_height: int,
) -> FaceDetection:
    """Validate exactly one provider detection and five ordered landmarks.

    Landmark order: left eye, right eye, nose tip, left mouth corner,
    right mouth corner. Multiple/ambiguous faces must be rejected by the caller
    before invoking this function. The returned score must never be used as a
    recognition or liveness score.
    """
    if not isinstance(result, Mapping):
        raise TypeError("detector result must be a mapping")
    if isinstance(image_width, bool) or isinstance(image_height, bool):
        raise ValueError("image dimensions must be positive integers")
    if not isinstance(image_width, int) or not isinstance(image_height, int):
        raise ValueError("image dimensions must be positive integers")
    if image_width < 2 or image_height < 2:
        raise ValueError("image dimensions are too small")

    required = {"box_xyxy", "landmarks_xy", "confidence"}
    if set(result) != required:
        raise ValueError("detector result must contain exactly box_xyxy, landmarks_xy, confidence")

    try:
        box = np.asarray(result["box_xyxy"], dtype=np.float64)
        points = np.asarray(result["landmarks_xy"], dtype=np.float64)
        confidence = float(result["confidence"])
    except (TypeError, ValueError, OverflowError) as exc:
        raise ValueError("detector output contains invalid numeric values") from exc

    if box.shape != (4,) or not np.isfinite(box).all():
        raise ValueError("face box must contain four finite coordinates")
    x1, y1, x2, y2 = (float(v) for v in box)
    if not (0 <= x1 < x2 <= image_width and 0 <= y1 < y2 <= image_height):
        raise ValueError("face box must be ordered and inside image bounds")

    if points.shape != (5, 2) or not np.isfinite(points).all():
        raise ValueError("detector must provide five finite ordered landmarks")
    if (
        np.any(points[:, 0] < x1)
        or np.any(points[:, 0] > x2)
        or np.any(points[:, 1] < y1)
        or np.any(points[:, 1] > y2)
    ):
        raise ValueError("landmarks must lie inside the detected face box")

    if not np.isfinite(confidence) or not 0.0 <= confidence <= 1.0:
        raise ValueError("detector confidence must be finite and between zero and one")

    points = points.copy()
    points.setflags(write=False)
    return FaceDetection(
        box_xyxy=(x1, y1, x2, y2),
        landmarks_xy=points,
        detector_confidence=confidence,
    )
