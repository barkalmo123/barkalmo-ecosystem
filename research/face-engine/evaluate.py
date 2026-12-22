from __future__ import annotations

import argparse
import itertools
import random
import torch
from torch.nn import functional as F
from torch.utils.data import DataLoader
from face_engine.data import ConsentedFaceDataset, load_manifest
from face_engine.model import BarkalmoFaceEmbedding


def select_pairs(labels: list[int], max_pairs: int, seed: int = 42):
    """Select deterministic, balanced genuine/impostor pairs across all identities."""
    if max_pairs < 2:
        raise ValueError("max_pairs must be at least 2")
    genuine, impostor = [], []
    for i, j in itertools.combinations(range(len(labels)), 2):
        (genuine if labels[i] == labels[j] else impostor).append((i, j))
    if not genuine or not impostor:
        raise ValueError("test set must provide both genuine and impostor pairs")
    rng = random.Random(seed)
    # Cap both classes to the smaller available class so the returned set is balanced.
    per_class = min(max_pairs // 2, len(genuine), len(impostor))
    genuine = rng.sample(genuine, per_class) if len(genuine) > per_class else genuine
    impostor = rng.sample(impostor, per_class) if len(impostor) > per_class else impostor
    pairs = [(i, j, True) for i, j in genuine] + [(i, j, False) for i, j in impostor]
    rng.shuffle(pairs)
    return pairs


def main() -> None:
    parser = argparse.ArgumentParser(description="Research-only embedding evaluation")
    parser.add_argument("--manifest", required=True)
    parser.add_argument("--data-root", required=True)
    parser.add_argument("--checkpoint", required=True)
    parser.add_argument("--max-pairs", type=int, default=20000)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()
    if args.max_pairs < 2:
        parser.error("--max-pairs must be at least 2")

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
    try:
        pairs = select_pairs(labels, args.max_pairs, args.seed)
    except ValueError as exc:
        raise SystemExit(str(exc)) from exc

    scores, same = [], []
    for i, j, is_genuine in pairs:
        scores.append(F.cosine_similarity(vectors[i:i+1], vectors[j:j+1]).item())
        same.append(is_genuine)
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
