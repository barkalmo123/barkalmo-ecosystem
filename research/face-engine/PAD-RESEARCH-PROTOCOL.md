# Barkalmo PAD research protocol — not production-ready

## Purpose and hard boundary

This protocol and the adjacent randomly initialized CNN are an experimental starting point for a separately trained presentation-attack-detection (PAD) model. They do not establish liveness, do not identify a person, and must never authorize or deny a Central Account login. The model is not trained, calibrated, independently tested, or connected to the authentication broker.

No paid datasets, cloud GPUs, SDKs, APIs, or hosting are authorized. Do not run training on production infrastructure. No dataset collection or training may begin until the privacy owner approves a written collection notice, retention/deletion plan, lawful basis, participant consent, and restricted storage. A participant must be able to use ordinary sign-in instead.

## Data governance and manifest contract

Use only purpose-collected, explicitly consented recordings from participants who understand the PAD research purpose. Never scrape public/social photos or reuse employee, customer, applicant, or account profile images. Do not record bystanders. Keep raw video out of Git, logs, analytics, issue trackers, and general-purpose storage. Use random subject identifiers; store the identity-to-pseudonym key separately with restricted access.

A future PAD manifest should contain: `sample_path,subject_id,consent,label,attack_type,session_id,device_id,split`.
- `label` is `bona_fide` or `attack`.
- Attack classes must be explicitly annotated (for example print, display replay, mask, or virtual-camera injection); unknown attacks must not be silently relabelled.
- Split by capture session, and maintain separate held-out device and unseen-attack evaluations. Never put adjacent frames from one recording into different partitions.
- Every sample must have documented provenance, consent, capture conditions, and annotation review.
- Exclude samples with uncertain consent or uncertain labels.

## Attack coverage and evaluation

A blink, smile, head turn, randomized prompt, or motion check alone is not proof of liveness. A future layered system must separately assess physical presentation attacks and digital injection (virtual camera, replayed stream, modified frames, synthetic media). Browser camera permission does not prove a trusted sensor path.

Pre-register evaluation thresholds before the final test. Report APCER and BPCER by attack species, ACER, confidence intervals, failure-to-acquire, device/lighting/distance variation, subgroup performance, and latency. Evaluate on unseen sessions, devices, and attack instruments; commission independent testing. A low aggregate error rate must not hide a weak attack category. No production decision may rely on this prototype or on a single classifier score.

## Implementation status

- Randomly initialized PyTorch PAD network: scaffold only.
- PAD dataset loader, training pipeline, calibration, threshold policy, and evaluation report: not implemented.
- No PAD samples collected; no training or model weights produced.
- No camera integration, server endpoint, biometric storage, OIDC issuer, Supabase setting, or deployment.
- Production remains disabled until legal/privacy review, model/data provenance review, independent PAD assessment, security review, and end-to-end recovery/abuse testing all pass.
