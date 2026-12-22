from pathlib import Path

import pandas as pd
import pytest
from PIL import Image

from face_engine.data import load_manifest


def _write_manifest(tmp_path: Path, rows):
    root = tmp_path / "dataset"
    root.mkdir(exist_ok=True)
    Image.new("RGB", (112, 112)).save(root / "sample.png")
    manifest = tmp_path / "manifest.csv"
    pd.DataFrame(rows, columns=["image_path", "subject_id", "consent", "split", "aligned_face_crop"]).to_csv(manifest, index=False)
    return manifest, root


def test_manifest_accepts_explicitly_consented_identity_disjoint_rows(tmp_path):
    manifest, root = _write_manifest(tmp_path, [
        ["sample.png", "pseudonym-a", "true", "train", "true"],
    ])
    frame = load_manifest(manifest, root)
    assert len(frame) == 1
    assert Path(frame.iloc[0]["resolved_path"]).is_file()


def test_manifest_rejects_missing_consent(tmp_path):
    manifest, root = _write_manifest(tmp_path, [
        ["sample.png", "pseudonym-a", "false", "train", "true"],
    ])
    with pytest.raises(ValueError, match="consent"):
        load_manifest(manifest, root)


def test_manifest_rejects_identity_leakage(tmp_path):
    manifest, root = _write_manifest(tmp_path, [
        ["sample.png", "pseudonym-a", "true", "train", "true"],
        ["sample.png", "pseudonym-a", "true", "test", "true"],
    ])
    with pytest.raises(ValueError, match="identity leakage"):
        load_manifest(manifest, root)


def test_manifest_rejects_path_traversal(tmp_path):
    manifest, root = _write_manifest(tmp_path, [
        ["../outside.png", "pseudonym-a", "true", "train", "true"],
    ])
    with pytest.raises(ValueError, match="beneath data_root"):
        load_manifest(manifest, root)


def test_manifest_rejects_corrupt_image_during_preflight(tmp_path):
    manifest, root = _write_manifest(tmp_path, [
        ["sample.png", "pseudonym-a", "true", "train", "true"],
    ])
    (root / "sample.png").write_bytes(b"not an image")
    with pytest.raises(ValueError, match="not a readable RGB image"):
        load_manifest(manifest, root)


def test_manifest_rejects_unverified_face_crop(tmp_path):
    manifest, root = _write_manifest(tmp_path, [
        ["sample.png", "pseudonym-a", "true", "train", "false"],
    ])
    with pytest.raises(ValueError, match="aligned_face_crop"):
        load_manifest(manifest, root)


def test_manifest_rejects_wrong_crop_dimensions(tmp_path):
    manifest, root = _write_manifest(tmp_path, [
        ["sample.png", "pseudonym-a", "true", "train", "true"],
    ])
    Image.new("RGB", (90, 90)).save(root / "sample.png")
    with pytest.raises(ValueError, match="112x112"):
        load_manifest(manifest, root)
