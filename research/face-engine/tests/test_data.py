from pathlib import Path

import pandas as pd
import pytest
from PIL import Image

from face_engine.data import load_manifest


def _write_manifest(tmp_path: Path, rows):
    root = tmp_path / "dataset"
    root.mkdir(exist_ok=True)
    Image.new("RGB", (8, 8)).save(root / "sample.png")
    manifest = tmp_path / "manifest.csv"
    pd.DataFrame(rows, columns=["image_path", "subject_id", "consent", "split"]).to_csv(manifest, index=False)
    return manifest, root


def test_manifest_accepts_explicitly_consented_identity_disjoint_rows(tmp_path):
    manifest, root = _write_manifest(tmp_path, [
        ["sample.png", "pseudonym-a", "true", "train"],
    ])
    frame = load_manifest(manifest, root)
    assert len(frame) == 1
    assert Path(frame.iloc[0]["resolved_path"]).is_file()


def test_manifest_rejects_missing_consent(tmp_path):
    manifest, root = _write_manifest(tmp_path, [
        ["sample.png", "pseudonym-a", "false", "train"],
    ])
    with pytest.raises(ValueError, match="consent"):
        load_manifest(manifest, root)


def test_manifest_rejects_identity_leakage(tmp_path):
    manifest, root = _write_manifest(tmp_path, [
        ["sample.png", "pseudonym-a", "true", "train"],
        ["sample.png", "pseudonym-a", "true", "test"],
    ])
    with pytest.raises(ValueError, match="identity leakage"):
        load_manifest(manifest, root)


def test_manifest_rejects_path_traversal(tmp_path):
    manifest, root = _write_manifest(tmp_path, [
        ["../outside.png", "pseudonym-a", "true", "train"],
    ])
    with pytest.raises(ValueError, match="beneath data_root"):
        load_manifest(manifest, root)


def test_manifest_rejects_corrupt_image_during_preflight(tmp_path):
    manifest, root = _write_manifest(tmp_path, [
        ["sample.png", "pseudonym-a", "true", "train"],
    ])
    (root / "sample.png").write_bytes(b"not an image")
    with pytest.raises(ValueError, match="not a readable RGB image"):
        load_manifest(manifest, root)
