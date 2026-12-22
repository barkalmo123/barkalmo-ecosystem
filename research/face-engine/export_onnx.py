from __future__ import annotations

import argparse
from pathlib import Path
import torch
from face_engine.model import BarkalmoFaceEmbedding


def main() -> None:
    parser = argparse.ArgumentParser(description="Export a research checkpoint to ONNX")
    parser.add_argument("--checkpoint", required=True)
    parser.add_argument("--output", required=True)
    args = parser.parse_args()
    device = torch.device("cpu")
    checkpoint = torch.load(args.checkpoint, map_location=device, weights_only=True)
    model = BarkalmoFaceEmbedding(embedding_dim=int(checkpoint["embedding_dim"]))
    model.load_state_dict(checkpoint["model_state_dict"])
    model.eval()
    output = Path(args.output)
    output.parent.mkdir(parents=True, exist_ok=True)
    torch.onnx.export(
        model,
        torch.zeros(1, 3, 112, 112),
        str(output),
        input_names=["rgb_face"],
        output_names=["embedding"],
        dynamic_axes={"rgb_face": {0: "batch"}, "embedding": {0: "batch"}},
        opset_version=17,
    )
    print(f"Exported research-only ONNX model: {output}")


if __name__ == "__main__":
    main()
