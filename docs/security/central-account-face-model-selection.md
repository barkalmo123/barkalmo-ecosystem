# Face model selection and licensing gate

## Current decision

Do not ship a face-recognition model or enable biometric enrollment yet. The model source code, pretrained weights, training-data rights, presentation-attack performance, and production deployment constraints must be reviewed separately.

The first-pass review found the following:

| Candidate | What is promising | Blocking issue |
|---|---|---|
| InsightFace | Maintained Python/ONNX stack; optional RGB liveness; CPU and GPU runtime paths | Its code is MIT, but its public pretrained recognition weights are restricted to non-commercial research. Commercial model licensing is separate. Do not download or bundle the default model zoo weights for Barkalmo production without a signed commercial grant. |
| OpenCV Zoo SFace | The SFace ONNX artifact is presented under Apache-2.0 in its model directory | Training-data provenance and downstream commercial redistribution questions remain publicly unresolved in OpenCV Zoo discussions. Do not treat the repository license alone as sufficient clearance. |
| Silent-Face-Anti-Spoofing / MiniFASNet | Apache-2.0 code/weights are reported by current model manifests and may be a low-cost passive PAD candidate | No independent ISO/IEC 30107-3 or iBeta laboratory result was found in the reviewed model record; APCER/BPCER performance is not established for Barkalmo's threat model. A permissive license is not evidence of anti-spoofing effectiveness. |
| TinyFaceMatch / TinyLiveness | Publicly presented as MIT-licensed ONNX recognition/liveness candidates | These are newer community projects; claimed metrics and licensing must be independently reproduced and the training-data chain documented before a production decision. |\n| Intel Open Model Zoo `face-reidentification-retail-0095` (2023.0) | Apache-2.0 model/code licence; a small MobileNetV2-style 256-value face embedding model is available in TFLite conversion form | The Intel model card does not name its training data. A third-party model audit infers VGGFace2 from the 9,131-class checkpoint and notes that Oxford has withdrawn the dataset and its current licence is unclear. Do not use for biometric sign-in until Intel/rightsholder confirms training-data and trained-weight commercial rights in writing. |\n| Faceplugin Open-Source Face Liveness Detection SDK | Repository declares MIT-0 and includes a downloadable MobileNetV2 `.hdf5` weight file; claims CPU-only single-image spoof classification | The project has only one commit and four stars in the reviewed snapshot, gives no training-data provenance or independent PAD certification, and evaluates a single still image rather than a randomized multi-frame server challenge. Treat as an unverified research candidate only; not acceptable as the sole liveness gate. |\n| Google MediaPipe Face Landmarker / Face Mesh | Official model cards and source identify Apache-2.0 models; useful for face localization, landmarks, blendshapes, and camera UX | It is not an identity-recognition embedding model. Google model-card scope explicitly excludes surveillance/identity recognition. It may support non-authentication camera guidance, but cannot establish identity or liveness on its own. |

## Required clearance before adoption

For every exact model artifact (not just its repository):

1. Record source repository, immutable release/tag/commit, exact filename, SHA-256, code license, weight license, model card, training-data provenance, and redistribution terms.
2. Obtain written rights-holder clarification where training-data provenance or model-weight rights are ambiguous.
3. Run a documented evaluation on consented, representative participants and attack presentations. Measure false-accept and false-reject rates, APCER/BPCER, demographic and device/lighting performance, and failure/recovery rates.
4. Test photo, screen replay, printed-photo, video replay, mask, virtual-camera, and camera-injection attacks. A passive RGB score alone is not sufficient for a high-assurance login.
5. Pin model files by digest, verify signatures/manifests at startup, disable automatic model downloads in production, and maintain a model update/rollback process.
6. Review hosting CPU/RAM, latency, concurrency, image processing, and data-residency costs before selecting a Render service size.

## Architecture direction

Keep recognition inference behind the existing server-side `recognitionProvider` interface. Do not load recognition models in the browser and do not return embeddings or similarity scores to the browser. Store only encrypted opaque credential references in the application database; keep encryption keys outside the database.

The browser camera should capture a short, randomized challenge over HTTPS, but the server must independently validate challenge freshness, liveness, image quality, and identity match. Camera capture and browser-side face detection are user-experience aids only, never authentication decisions.

## Sources reviewed

- InsightFace Python package licensing and liveness: https://github.com/deepinsight/insightface/blob/master/python-package/README.md
- InsightFace commercial model licensing: https://www.insightface.ai/solutions/face-recognition-licensing
- OpenCV Zoo SFace commercial-use / training-data clarification: https://github.com/opencv/opencv_zoo/issues/318
- Silent-Face-Anti-Spoofing model manifest and evaluation caveats: https://pkg.go.dev/github.com/hyz-is/arandu-liveness
- TinyFaceMatch project and claimed metrics: https://github.com/yuvrajraina/tinyfacematch
- TinyLiveness project and stated limitations: https://tinyliveness.yuvrajraina.com/\n- Intel Open Model Zoo face re-identification model and model card: https://github.com/openvinotoolkit/open_model_zoo/tree/master/models/face-reidentification-retail-0095\n- Third-party exact-artifact audit for Intel TFLite conversion, including its disclosed training-data uncertainty: https://github.com/hugocornellier/face_detection_tflite\n- Faceplugin single-image liveness project and included weights: https://github.com/Faceplugin-ltd/Open-Source-Face-Liveness-Detection-SDK\n- Google MediaPipe Face Mesh model card: https://storage.googleapis.com/mediapipe-assets/Model%20Card%20MediaPipe%20Face%20Mesh%20V2.pdf

This is a technical screening note, not legal advice or a certification. No candidate is approved for production use by this document.
