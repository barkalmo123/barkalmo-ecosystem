from __future__ import annotations

import argparse
from pathlib import Path
import torch
from torch.utils.data import DataLoader
from face_engine.data import ConsentedFaceDataset, load_manifest
from face_engine.losses import AdditiveAngularMarginLoss
from face_engine.model import BarkalmoFaceEmbedding


def main() -> None:
    parser = argparse.ArgumentParser(description="Research-only Barkalmo face model training")
    parser.add_argument("--manifest", required=True)
    parser.add_argument("--data-root", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--epochs", type=int, default=10)
    parser.add_argument("--batch-size", type=int, default=16)
    parser.add_argument("--learning-rate", type=float, default=1e-3)
    args = parser.parse_args()
    if args.epochs < 1 or args.batch_size < 2 or args.learning_rate <= 0:
        parser.error("epochs and learning rate must be positive; batch-size must be at least 2")

    frame = load_manifest(args.manifest, args.data_root)
    train_data = ConsentedFaceDataset(frame, "train")
    validation_data = ConsentedFaceDataset(frame, "validation")
    if len(train_data.classes) < 2:
        raise SystemExit("training requires at least two distinct consenting training identities")
    if len(train_data) < args.batch_size:
        raise SystemExit("training dataset must contain at least one full batch; lower --batch-size if appropriate")
    if len(validation_data.classes) < 1:
        raise SystemExit("validation split must contain at least one identity-disjoint participant")

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    loader = DataLoader(train_data, batch_size=args.batch_size, shuffle=True, num_workers=0, drop_last=True)
    model = BarkalmoFaceEmbedding().to(device)
    objective = AdditiveAngularMarginLoss(128, len(train_data.classes)).to(device)
    optimizer = torch.optim.AdamW(
        list(model.parameters()) + list(objective.parameters()),
        lr=args.learning_rate,
        weight_decay=1e-4,
    )

    for epoch in range(args.epochs):
        model.train()
        objective.train()
        total_loss = 0.0
        seen = 0
        for images, labels in loader:
            images, labels = images.to(device), labels.to(device)
            optimizer.zero_grad(set_to_none=True)
            loss = objective(model(images), labels)
            loss.backward()
            optimizer.step()
            total_loss += loss.item() * images.size(0)
            seen += images.size(0)
        print(f"epoch={epoch + 1} train_loss={total_loss / max(seen, 1):.4f}")

    output = Path(args.output)
    output.parent.mkdir(parents=True, exist_ok=True)
    torch.save({
        "model_state_dict": model.cpu().state_dict(),
        "embedding_dim": 128,
        "input_shape": [1, 3, 112, 112],
        "research_only": True,
        "training_identities": len(train_data.classes),
    }, output)
    print(f"Saved research checkpoint: {output}")


if __name__ == "__main__":
    main()
