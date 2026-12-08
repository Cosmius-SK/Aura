# AURA speaker-recognition service

A small, independently deployable CPU inference service using SpeechBrain's
ECAPA-TDNN VoxCeleb speaker-verification model
(`speechbrain/spkrec-ecapa-voxceleb`, Apache-2.0 model card).

## Scope

- Converts an explicitly submitted speech sample into a normalized speaker embedding.
- Compares two embeddings using cosine similarity.
- Does not store uploaded audio, embeddings, identities, or request bodies.
- Requires a bearer service key for inference endpoints.
- Returns `uncertain` unless an operator explicitly configures a threshold.

This is a model-inference component, not a complete identity/authentication system.
The default threshold is deliberately unset: a production threshold must be
calibrated against representative family voices, devices, rooms, languages,
and impostor/replay samples before enabling automatic decisions.

## Run locally

Requires Python 3.11 and a CPU with enough memory for PyTorch and the model.

```bash
python -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
export AURA_SPEAKER_SERVICE_KEY="$(python -c 'import secrets; print(secrets.token_urlsafe(32))')"
uvicorn app:app --host 127.0.0.1 --port 8080
```

The first inference downloads the model from Hugging Face. Pin
`AURA_SPEAKER_MODEL_REVISION` to a reviewed immutable model revision before
production use.

## API

- `GET /health`: liveness only; no model load.
- `POST /v1/embedding`: multipart field `audio`; returns the embedding.
- `POST /v1/compare`: JSON with `reference_embedding` and `probe_embedding`.

Inference endpoints require `Authorization: Bearer <AURA_SPEAKER_SERVICE_KEY>`.
Audio is limited to 8 MB and 1–30 seconds. Uploads are decoded in memory only.

## Important deployment boundary

The Next.js application runs on Vercel. PyTorch/SpeechBrain inference is kept
outside Vercel functions. AURA must call this service only through a server-side
adapter using a private service URL and key; never call it directly from the
browser or expose the key in a `NEXT_PUBLIC_*` variable.

Do not expose this service to the public internet without TLS, network-level
access controls, request limits, and a rotated high-entropy service key.
Do not use a voice match alone to authorize sensitive actions. Similarity is
not liveness detection; replay and synthetic speech need separate controls.
