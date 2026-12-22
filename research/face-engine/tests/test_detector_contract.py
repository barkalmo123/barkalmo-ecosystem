import numpy as np
import pytest

from face_engine.detector_contract import validate_detection


def valid_result():
    return {
        "box_xyxy": [20, 20, 100, 110],
        "landmarks_xy": [[40, 45], [80, 45], [60, 65], [45, 90], [75, 90]],
        "confidence": 0.92,
    }


def test_valid_detection_is_normalized_and_landmarks_are_immutable():
    result = validate_detection(valid_result(), image_width=120, image_height=120)
    assert result.box_xyxy == (20.0, 20.0, 100.0, 110.0)
    assert result.landmarks_xy.shape == (5, 2)
    assert result.detector_confidence == pytest.approx(0.92)
    with pytest.raises(ValueError):
        result.landmarks_xy[0, 0] = 1


@pytest.mark.parametrize("bad_box", [
    [20, 20, 20, 100], [-1, 10, 90, 100], [10, 10, 121, 100],
    [10, 10, float("nan"), 100], [10, 10, 90],
])
def test_rejects_invalid_boxes(bad_box):
    value = valid_result()
    value["box_xyxy"] = bad_box
    with pytest.raises(ValueError):
        validate_detection(value, image_width=120, image_height=120)


@pytest.mark.parametrize("bad_points", [
    [[1, 1]] * 4,
    [[float("nan"), 1]] * 5,
    [[10, 30], [80, 45], [60, 65], [45, 90], [75, 90]],
    [[40, 45], [80, 45], [60, 65], [45, 90], [75, 120]],
])
def test_rejects_invalid_or_out_of_box_landmarks(bad_points):
    value = valid_result()
    value["landmarks_xy"] = bad_points
    with pytest.raises(ValueError):
        validate_detection(value, image_width=120, image_height=120)


@pytest.mark.parametrize("confidence", [-0.01, 1.01, float("nan"), "not-a-score"])
def test_rejects_invalid_detector_confidence(confidence):
    value = valid_result()
    value["confidence"] = confidence
    with pytest.raises(ValueError):
        validate_detection(value, image_width=120, image_height=120)


def test_rejects_extra_or_missing_fields():
    value = valid_result()
    value["identity"] = "must-not-be-present"
    with pytest.raises(ValueError, match="exactly"):
        validate_detection(value, image_width=120, image_height=120)


@pytest.mark.parametrize("width,height", [(1, 100), (100, 1), (True, 100), (100.5, 100)])
def test_rejects_invalid_image_dimensions(width, height):
    with pytest.raises(ValueError):
        validate_detection(valid_result(), image_width=width, image_height=height)
