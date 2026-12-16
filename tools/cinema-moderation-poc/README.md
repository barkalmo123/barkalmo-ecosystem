# Cinema moderation proof of concept (local only)

This folder is an **isolated evaluation harness** for OpenModerate. It is not part of the production API, is not deployed to Render, does not receive customer uploads, and does not change Cinema's fail-closed moderation behavior.

## Why this POC is isolated

- The existing Barkalmo API is Node.js; this POC adds a separate Python toolchain only for local evaluation.
- The model downloads weights on first use (roughly 600 MB for the default fast preset; larger presets need more). Keep the model cache on a developer machine during evaluation.
- No HTTP server is started. The container runs the OpenModerate CLI and exits.
- Do not place private customer media, biometric material, or unlicensed content in the evaluation set.
- A moderation result is a risk signal, not proof of legality, age, identity, consent, ownership, or authenticity.

## Requirements

- Docker with enough available disk, RAM and CPU for the Python/CLIP model.
- A local directory containing only synthetic, public-domain, or otherwise properly licensed test media.
- No production secrets are required.

## Build

From the repository root:

```bash
docker build -t barkalmo-cinema-moderation-poc ./tools/cinema-moderation-poc
```

## Scan images

Place test images in a local folder such as `./moderation-samples`, then run:

```bash
docker run --rm \
  -v "$PWD/moderation-samples:/samples:ro" \
  barkalmo-cinema-moderation-poc \
  scan /samples --json
```

To make a flagged result fail the command:

```bash
docker run --rm \
  -v "$PWD/moderation-samples:/samples:ro" \
  barkalmo-cinema-moderation-poc \
  scan /samples --json --fail-on-violation
```

## Scan video

Video scanning uses frame sampling. Start with a low sampling rate and compare the results against a manually labelled set; sparse sampling can miss short events.

```bash
docker run --rm \
  -v "$PWD/moderation-samples:/samples:ro" \
  barkalmo-cinema-moderation-poc \
  scan /samples/example.mp4 --json --fps 1
```

For a more demanding local comparison, try `--fps 2 --preset accurate`. The accurate preset is heavier and should not be used on a constrained machine without checking memory and runtime first.

## Evaluation protocol before any integration

1. Assemble a balanced, licensed test set with benign look-alikes as well as policy-violating examples. Include different lighting, skin tones, animation/CGI, film effects, low resolution, and short-lived video events.
2. Have trained human reviewers label each item against Barkalmo's written policy before running the model.
3. Record per-category true positives, false positives, false negatives, precision, recall, and confusion cases. Do not report only an overall accuracy score.
4. For video, record sampling FPS, duration, missed short events, timestamp quality, processing time and peak RAM.
5. Test malformed, oversized and corrupt files. Confirm failures are treated as **unknown / not cleared**, never as safe.
6. Review false positives and provide a human appeal/review path.
7. Repeat tests with the exact thresholds and model preset intended for deployment.

## Acceptance gates

Do not connect this candidate to Cinema until all of the following are independently reviewed:

- Category-level precision/recall meets a documented Barkalmo threshold on a representative held-out set.
- Video sampling and duration limits are documented and validated.
- CPU, RAM, temporary disk and latency are measured on the actual target runtime.
- Unavailable model, timeout, decode error and scanner error all fail closed.
- Privacy, retention, model licence, package provenance and operational ownership are reviewed.
- Human review and appeal handling are available.

## Explicitly out of scope

- No Render service, deployment, public URL, API key, production environment variable, database migration or Supabase change.
- No change to the existing Cinema moderation adapter.
- No paid fal generation or external moderation request.
- No claim that this candidate is production-approved.

OpenModerate package: https://pypi.org/project/openmoderate/

## Run the GitHub build check manually

The repository includes `.github/workflows/cinema-moderation-poc.yml`, which is intentionally manual-trigger only.

1. Open the repository's **Actions** tab.
2. Select **Cinema moderation POC build**.
3. Select **Run workflow**, choose `feature/barkalmo-cinema-studio`, and confirm.
4. Wait for the Docker build and CLI help smoke test to complete.

This workflow builds the image and checks the CLI entrypoint only. It does **not** download model weights or run image/video inference, and it does not establish moderation accuracy. The model benchmark remains a separate local test using licensed samples.
