# Face model selection and licensing gate

## Current decision

Do not ship a face-recognition model or enable biometric enrollment yet. The model source code, pretrained weights, training-data rights, presentation-attack performance, and production deployment constraints must be reviewed separately.

The first-pass review found the following:

| Candidate | What is promising | Blocking issue |
|---|---|---|
| InsightFace | Maintained Python/ONNX stack; optional RGB liveness; CPU and GPU runtime paths | Its code is MIT, but its public pretrained recognition weights are restricted to non-commercial research. Commercial model licensing is separate. Do not download or bundle the default model zoo weights for Barkalmo production without a signed commercial grant. |
| OpenCV Zoo SFace | The SFace ONNX artifact is presented under Apache-2.0 in its model directory | Training-data provenance and downstream commercial redistribution questions remain publicly unresolved in OpenCV Zoo discussions. Do not treat the repository license alone as sufficient clearance. |
| AdaFace | Research publication and publicly available pretrained implementations provide a candidate architecture | The official project states non-commercial research use is free and commercial use requires a licence from Michigan State University. Reject under Barkalmo's zero-additional-spend rule unless an explicit no-cost commercial grant is obtained. |
| Silent-Face-Anti-Spoofing / MiniFASNet | Apache-2.0 code/weights are reported by current model manifests and may be a low-cost passive PAD candidate | No independent ISO/IEC 30107-3 or iBeta laboratory result was found in the reviewed model record; APCER/BPCER performance is not established for Barkalmo's threat model. A permissive license is not evidence of anti-spoofing effectiveness. |
| TinyFaceMatch / TinyLiveness | Publicly presented as MIT-licensed ONNX recognition/liveness candidates | These are newer community projects; claimed metrics and licensing must be independently reproduced and the training-data chain documented before a production decision. |
| Intel Open Model Zoo `face-reidentification-retail-0095` (2023.0) | Apache-2.0 model/code licence; a small MobileNetV2-style 256-value face embedding model is available | The Intel model card documents the model and LFW benchmark but does not name its training dataset. Intel support has stated that the training dataset is not publicly disclosed and that it cannot provide rights clearance or attestations about training data. A third-party audit infers VGGFace2 from the 9,131-class checkpoint, but that inference is not Intel confirmation. Do not use for biometric sign-in without written rights-holder confirmation that covers the training data and commercial use of the trained weights. |
| Faceplugin Open-Source Face Liveness Detection SDK | Repository declares MIT-0 and includes a downloadable MobileNetV2 `.hdf5` weight file; claims CPU-only single-image spoof classification | The project has only one commit and four stars in the reviewed snapshot, gives no training-data provenance or independent PAD certification, and evaluates a single still image rather than a randomized multi-frame server challenge. Treat as an unverified research candidate only; not acceptable as the sole liveness gate. |
| Google MediaPipe Face Landmarker / Face Mesh | Official model cards and source identify Apache-2.0 models; useful for face localization, landmarks, blendshapes, and camera UX | It is not an identity-recognition embedding model. Google model-card scope explicitly excludes surveillance/identity recognition. It may support non-authentication camera guidance, but cannot establish identity or liveness on its own. |

| OpenCV Zoo YuNet (face detector with five-point landmarks) | Lightweight detector; the OpenCV Zoo model directory states that all files in that directory, including the model artifact, are MIT-licensed. The upstream YuNet training framework is BSD-3-Clause. It can potentially supply face boxes and landmark coordinates for crop alignment; it is not an identity embedding or liveness detector. | **Not cleared for commercial use yet.** The model was trained on WIDER FACE. The dataset's downstream licence/provenance is not consistently documented across mirrors; one dataset registry identifies CC BY-NC-ND 4.0, which is not a safe basis for commercial deployment. Require written clarification from the dataset/model rights holders covering commercial use of the trained weights, plus immutable artifact version and SHA-256 verification. Do not bundle or run in production until cleared. |

## Barkalmo-owned model: preferred research path

A model can be implemented and trained in Python without buying a pretrained commercial model. This avoids inheriting an unknown third-party weight licence only if Barkalmo trains the weights itself from data it has the documented right to use. Python, PyTorch, NumPy, OpenCV, and ONNX Runtime are available as open-source tools; their individual licences and pinned versions must still be recorded. This does **not** make the project automatically free to operate: training requires suitable compute, storage, engineering time, and a sufficiently large, representative, consented dataset. No training job should be started on Render production or paid cloud compute under the zero-spend requirement.

### Proposed staged research implementation

1. **Data governance first.** Obtain explicit, informed, revocable biometric consent from each volunteer; explain purpose, retention, deletion, access, cross-border processing, and fallback sign-in. Do not scrape social media, public photos, staff/customer records, or other people's images. Keep a data-subject register and documented deletion process. Do not begin collection until a privacy/legal review approves the protocol.
2. **Build a data pipeline, not a login feature.** Use a segregated, access-controlled research dataset. Store original captures only for the approved training period, encrypted at rest and in transit, with least-privilege access and audit logs. Split train/validation/test by person so images of the same person never leak across splits. Remove data on consent withdrawal and propagate deletion to derived artifacts where technically and legally required.
3. **Train recognition from scratch.** Prototype a compact CNN in Python/PyTorch using a documented metric-learning objective (for example, an ArcFace-style angular-margin loss implemented from the paper, not downloaded pretrained weights). Train only on the consented dataset. Export a pinned ONNX artifact after validation. Keep the model and dataset separate from production accounts.
4. **Treat liveness as a separate model and security problem.** Train/evaluate a separate presentation-attack detector using consented bona fide and attack samples across print, display replay, video replay, masks and camera injection. Randomized challenge actions can raise attack difficulty but do not prove liveness by themselves. A face-embedding model must never be treated as a liveness detector.
5. **Evaluate before any authentication integration.** Use identity-disjoint holdout participants and unseen devices/lighting. Report false-accept rate, false-reject rate, ROC/DET, APCER/BPCER by attack species, subgroup/device performance, confidence intervals, latency and failure-to-acquire. Set thresholds from a documented threat model; do not tune on the final test set. Obtain independent security testing before production consideration.
6. **Only then consider a sandbox pilot.** Run inference server-side behind the existing provider interface, with no raw images or embeddings in logs, no client-supplied match score, encrypted templates, revocation, rate limits, replay-resistant challenges and step-up authentication for sensitive actions. Preserve password and recovery flows. Production stays disabled until security, privacy, capacity and end-to-end gates pass.

### Hard stop conditions

- No consented and sufficiently representative training dataset: do not train or claim identity recognition works.
- No separately validated liveness/PAD: do not permit face-only sign-in.
- No verified spare compute/storage on existing infrastructure: do not train or deploy there; do not upgrade or incur charges.
- No measured performance and independent attack testing: keep the feature as research only.
- Do not describe a prototype, demo, or high training accuracy as production-grade identity verification.

## Zero-additional-cost rule

The feature must not introduce paid APIs, per-scan fees, commercial model licences, paid SDKs, paid monitoring, hosting/database tier upgrades, or unexpected usage charges. Only exact artifacts whose licences and provenance permit the intended commercial use at no charge may be considered. A free code licence does not automatically grant rights to pretrained weights or their training data. Use existing infrastructure only if measured spare capacity is sufficient; otherwise keep the feature disabled and report the constraint.

## Required clearance before adoption

For every exact model artifact (not just its repository):

1. Record source repository, immutable release/tag/commit, exact filename, SHA-256, code license, weight license, model card, training-data provenance, and redistribution terms.
2. Obtain written rights-holder clarification where training-data provenance or model-weight rights are ambiguous. For the Intel candidate, the current official response explicitly leaves training-data provenance undisclosed; the Apache-2.0 repository licence does not resolve that open question.
3. Run a documented evaluation on consented, representative participants and attack presentations. Measure false-accept and false-reject rates, APCER/BPCER, demographic and device/lighting performance, and failure/recovery rates.
4. Test photo, screen replay, printed-photo, video replay, mask, virtual-camera, and camera-injection attacks. A passive RGB score alone is not sufficient for a high-assurance login.
5. Pin model files by digest, verify signatures/manifests at startup, disable automatic model downloads in production, and maintain a model update/rollback process.
6. Review hosting CPU/RAM, latency, concurrency, image processing, and data-residency costs before selecting a Render service size.

## Architecture direction

Keep recognition inference behind the existing server-side `recognitionProvider` interface. Do not load recognition models in the browser and do not return embeddings or similarity scores to the browser. Store only encrypted opaque credential references in the application database; keep encryption keys outside the database.

The browser camera should capture a short, randomized challenge over HTTPS, but the server must independently validate challenge freshness, liveness, image quality, and identity match. Camera capture and browser-side face detection are user-experience aids only, never authentication decisions.

## Sources reviewed

- AdaFace official repository and licence statement: https://github.com/mk-minchul/AdaFace
- InsightFace Python package licensing and liveness: https://github.com/deepinsight/insightface/blob/master/python-package/README.md
- InsightFace commercial model licensing: https://www.insightface.ai/solutions/face-recognition-licensing
- OpenCV Zoo SFace commercial-use / training-data clarification: https://github.com/opencv/opencv_zoo/issues/318
- Silent-Face-Anti-Spoofing model manifest and evaluation caveats: https://pkg.go.dev/github.com/hyz-is/arandu-liveness
- TinyFaceMatch project and claimed metrics: https://github.com/yuvrajraina/tinyfacematch
- TinyLiveness project and stated limitations: https://tinyliveness.yuvrajraina.com/
- Intel Open Model Zoo face re-identification model card: https://github.com/openvinotoolkit/open_model_zoo/tree/master/models/intel/face-reidentification-retail-0095
- Intel support response on model training-data disclosure and licensing: https://community.intel.com/t/commercial-use-of-open-model-zoo-intel-models-weights-licence-and-training-data/144990
- Third-party exact-artifact audit for Intel TFLite conversion, including its disclosed training-data uncertainty: https://github.com/hugocornellier/face_detection_tflite
- Faceplugin single-image liveness project and included weights: https://github.com/Faceplugin-ltd/Open-Source-Face-Liveness-Detection-SDK
- Google MediaPipe Face Mesh model card: https://storage.googleapis.com/mediapipe-assets/Model%20Card%20MediaPipe%20Face%20Mesh%20V2.pdf
- OpenCV Zoo YuNet model directory and its MIT licence statement: https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet
- YuNet upstream training framework (BSD-3-Clause): https://github.com/ShiqiYu/YuNet.train
- WIDER FACE dataset registry record (CC BY-NC-ND 4.0 metadata; not a substitute for upstream rights-holder confirmation): https://huggingface.co/datasets/CUHK-CSE/wider_face

This is a technical screening note, not legal advice or a certification. No candidate is approved for production use by this document.
