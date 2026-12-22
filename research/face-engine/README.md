# Barkalmo Face Engine — research only

This folder is an isolated, **non-production research prototype** for investigating a Barkalmo-owned face embedding model. It is not connected to Central Account, does not enroll people, and must not be used to authenticate users.

## Safety and cost boundaries

- No pretrained face weights or downloaded face datasets are used.
- Training starts only with a separately approved, consented dataset and local compute the operator already has permission to use.
- Do not scrape social media, public photos, staff/customer records, or images of people who have not explicitly consented.
- Keep research data outside the repository. Never commit images, biometric templates, model weights, subject identities, or secrets.
- The separate PAD CNN in face_engine/liveness.py is only a randomly initialized research scaffold; it is not trained or validated and cannot stop photo, screen replay, mask, video, virtual-camera, or camera-injection attacks. See PAD-RESEARCH-PROTOCOL.md.
- Do not run training on production Render services or provision paid compute/storage.
- Do not connect this prototype to login, issue sessions, or make account decisions.

## Environment

Python 3.11 is recommended. Create an isolated environment and install the compatible dependencies listed in `requirements.txt`. Install a PyTorch build appropriate for the existing machine; do not use a paid cloud accelerator.

## Dataset contract

The CSV manifest must be created only after privacy approval and informed consent. Required columns:

`image_path,subject_id,consent,split,aligned_face_crop`

- `image_path`: relative path beneath the dataset root; absolute paths and path traversal are rejected.
- `subject_id`: random pseudonymous identifier, never a name, email, phone, account ID, or national ID.
- `consent`: literal `true` for every row.
- `split`: one of `train`, `validation`, or `test`.
- `aligned_face_crop`: literal `true` only after the crop has been reviewed and aligned to the model's required 112x112 input. The loader rejects other sizes.
- Every identity must occur in exactly one split. The split is by person, not by image.
- Images must be RGB-readable, exactly 112x112, and contain one consented participant's face crop under an approved collection protocol.

The repository includes `face_engine/detector_contract.py`, a strict provider-response validator, and `face_engine/alignment.py`, a geometric five-landmark affine alignment helper. The validator accepts exactly one detection record with a bounded face box, five finite landmarks inside that box, and a detector confidence value in [0,1]. It rejects malformed/out-of-frame results and makes returned landmarks immutable. The required landmark order is left eye, right eye, nose tip, left mouth corner, right mouth corner. The validator does not run a detector, choose among multiple faces, prove detector authenticity, or establish identity/liveness; its confidence is not an authentication score. The alignment helper does **not** detect faces or landmarks or validate where coordinates came from. A separately reviewed detector/landmark provider is still absent; do not claim a camera-to-crop pipeline exists.

The loader checks manifest structure and split leakage. It cannot verify that consent is genuine; that remains a governance responsibility. Keep the manifest and dataset in restricted storage.

## Research workflow

1. Obtain documented privacy/legal approval and participant consent before collection.
2. Prepare and independently review the dataset manifest and landmark source.
3. Run the unit tests: `pytest -q`.
4. Train a small embedding network from random initialization:
   `python train.py --manifest /secure/dataset/manifest.csv --data-root /secure/dataset --output ./artifacts/face-engine.pt`
5. Evaluate only on identity-disjoint holdout identities:
   `python evaluate.py --manifest /secure/dataset/manifest.csv --data-root /secure/dataset --checkpoint ./artifacts/face-engine.pt`
6. Export only after evaluation:
   `python export_onnx.py --checkpoint ./artifacts/face-engine.pt --output ./artifacts/face-engine.onnx`

Training requires enough distinct consenting identities and images. The loader preflights image decoding and fails closed on missing consent, unverified alignment, wrong crop dimensions, malformed manifests, split leakage, unsafe paths, and unreadable images. Small datasets can overfit badly; a successful training run is not evidence of secure identity verification.

## What is deliberately missing

There is no camera UI, face/landmark detector, enrollment flow, biometric template database, trained or validated liveness/PAD model, PAD dataset pipeline, threshold approval, server endpoint, OIDC issuer, Supabase configuration, production key management, or deployment. The PAD CNN is an untrained scaffold only. Those must be designed and independently validated separately. The model's embedding similarity is a research signal only, never a login decision.

## Research acceptance metrics

Record identity-disjoint ROC/DET curves, false-accept and false-reject rates at predeclared thresholds, confidence intervals, failure-to-acquire, device/lighting variation, subgroup performance, latency, and model/data hashes. Liveness must be evaluated separately using bona fide and attack presentations with APCER/BPCER by attack type. Do not tune thresholds on the final test set. Independent attack testing and privacy review are required before any pilot is considered.
