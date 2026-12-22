"""Consent-gated image manifest validation and loading."""
from __future__ import annotations

from pathlib import Path
import pandas as pd
from PIL import Image
import torch
from torch.utils.data import Dataset
from torchvision.transforms import Compose, Resize, ToTensor, Normalize

REQUIRED_COLUMNS = {"image_path", "subject_id", "consent", "split", "aligned_face_crop"}
VALID_SPLITS = {"train", "validation", "test"}


def load_manifest(manifest_path: str | Path, data_root: str | Path) -> pd.DataFrame:
    manifest_path = Path(manifest_path).resolve()
    root = Path(data_root).resolve()
    frame = pd.read_csv(manifest_path, dtype=str).fillna("")
    missing = REQUIRED_COLUMNS - set(frame.columns)
    if missing:
        raise ValueError(f"manifest is missing columns: {sorted(missing)}")
    if frame.empty:
        raise ValueError("manifest contains no images")
    if (frame["consent"].str.lower() != "true").any():
        raise ValueError("every image row must have explicit consent=true")
    if (frame["aligned_face_crop"].str.lower() != "true").any():
        raise ValueError("every image must be an explicitly verified aligned_face_crop=true")
    if (frame["subject_id"].str.strip() == "").any():
        raise ValueError("subject_id must be a non-empty pseudonymous identifier")
    if not set(frame["split"]).issubset(VALID_SPLITS):
        raise ValueError("split must be train, validation, or test")
    if frame["image_path"].str.strip().eq("").any():
        raise ValueError("image_path cannot be empty")

    # Identity-disjoint split prevents same-person leakage across partitions.
    split_counts = frame.groupby("subject_id")["split"].nunique()
    if (split_counts > 1).any():
        raise ValueError("identity leakage: each subject_id must belong to exactly one split")

    resolved = []
    for raw in frame["image_path"]:
        candidate = (root / raw).resolve()
        if candidate == root or root not in candidate.parents:
            raise ValueError("image_path must remain beneath data_root")
        if not candidate.is_file():
            raise ValueError(f"image file does not exist: {raw}")
        try:
            with Image.open(candidate) as image:
                dimensions = image.size
                image.verify()
            with Image.open(candidate) as image:
                image.convert("RGB").load()
        except Exception as exc:
            raise ValueError(f"image is not a readable RGB image: {raw}") from exc
        if dimensions != (112, 112):
            raise ValueError(f"aligned face crops must be exactly 112x112 pixels: {raw}")
        resolved.append(candidate)
    frame = frame.copy()
    frame["resolved_path"] = resolved
    return frame


class ConsentedFaceDataset(Dataset):
    def __init__(self, frame: pd.DataFrame, split: str) -> None:
        if split not in VALID_SPLITS:
            raise ValueError(f"unsupported split: {split}")
        self.frame = frame.loc[frame["split"] == split].reset_index(drop=True)
        self.transform = Compose([
            Resize((112, 112)),
            ToTensor(),
            Normalize(mean=(0.5, 0.5, 0.5), std=(0.5, 0.5, 0.5)),
        ])
        self.classes = sorted(self.frame["subject_id"].unique())
        self.class_to_index = {name: index for index, name in enumerate(self.classes)}

    def __len__(self) -> int:
        return len(self.frame)

    def __getitem__(self, index: int):
        row = self.frame.iloc[index]
        with Image.open(row["resolved_path"]) as image:
            image = image.convert("RGB")
            tensor = self.transform(image)
        return tensor, self.class_to_index[row["subject_id"]]
