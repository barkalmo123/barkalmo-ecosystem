from __future__ import annotations

import argparse
import itertools
import torch
from torch.nn import functional as F
from torch.utils.data import DataLoader
from face_engine.data import ConsentedFaceDataset, load_manifest
from face_engine.model import BarkalmoFaceEmbedding


def main() -> None:
    parser = argparse.ArgumentParser(description="Research-only embedding evaluation")
    parser.add_argument("--manifest", required=True)
    parser.add_argument("--data-root", required=True)
    parser.add_argument("--checkpoint", required=True)
    parser.add_argument("--max-pairs", type=int, default=20000)
    args = parser.parse_args()

    frame = load_manifest(args.manifest, args.data_root)
    test_data = ConsentedFaceDataset(frame, "test")
    if len(test_data.classes) < 2:
        raise SystemExit("test split needs at least two identity-disjoint participants")
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    model = BarkalmoFaceEmbedding().to(device)
    checkpoint = torch.load(args.checkpoint, map_location=device, weights_only=True)
    model.load_state_dict(checkpoint["model_state_dict"])
    model.eval()

    loader = DataLoader(test_data, batch_size=32, shuffle=False, num_workers=0)
    embeddings, labels = [], []
    with torch.no_grad():
        for images, targets in loader:
            embeddings.append(model(images.to(device)).cpu())
            labels.extend(targets.tolist())
    vectors = torch.cat(embeddings)
    scores, same = [], []
    for i, j in itertools.islice(itertools.combinations(range(len(labels)), 2), args.max_pairs):
        scores.append(F.cosine_similarity(vectors[i:i+1], vectors[j:j+1]).item())
        same.append(labels[i] == labels[j])
    if not scores or not any(same) or all(same):
        raise SystemExit("test set must provide both genuine and impostor pairs")
    score_tensor = torch.tensor(scores)
    same_tensor = torch.tensor(same)
    print("Research metrics only; do not use these scores for authentication.")
    print(f"pairs={len(scores)} genuine={int(same_tensor.sum())} impostor={int((~same_tensor).sum())}")
    for threshold in (0.3, 0.4, 0.5, 0.6, 0.7, 0.8):
        accepted = score_tensor >= threshold
        far = (accepted & ~same_tensor).sum().item() / (~same_tensor).sum().item()
        frr = ((~accepted) & same_tensor).sum().item() / same_tensor.sum().item()
        print(f"threshold={threshold:.2f} FAR={far:.6f} FRR={frr:.6f}")


if __name__ == "__main__":
    main()
