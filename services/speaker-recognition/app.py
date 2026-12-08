from __future__ import annotations

import io
import os
import secrets
from functools import lru_cache
from typing import Literal

import torch
import torch.nn.functional as F
import torchaudio
from fastapi import Depends, FastAPI, File, Header, HTTPException, UploadFile
from pydantic import BaseModel, Field
from speechbrain.inference.speaker import EncoderClassifier

MODEL_ID = os.getenv("AURA_SPEAKER_MODEL", "speechbrain/spkrec-ecapa-voxceleb")
MODEL_REVISION = os.getenv("AURA_SPEAKER_MODEL_REVISION", "")
SAMPLE_RATE = 16_000
MAX_AUDIO_BYTES = 8 * 1024 * 1024
MAX_AUDIO_SECONDS = 30
MATCH_THRESHOLD = os.getenv("AURA_SPEAKER_MATCH_THRESHOLD", "")

app = FastAPI(title="AURA Speaker Recognition", version="0.1.0")


def require_service_key(authorization: str | None = Header(default=None)) -> None:
    expected = os.getenv("AURA_SPEAKER_SERVICE_KEY", "")
    if not expected:
        raise HTTPException(status_code=503, detail="Speaker service is not configured")
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Unauthorized")
    supplied = authorization.removeprefix("Bearer ").strip()
    if not supplied or not secrets.compare_digest(supplied, expected):
        raise HTTPException(status_code=401, detail="Unauthorized")


@lru_cache(maxsize=1)
def load_encoder() -> EncoderClassifier:
    kwargs = {"source": MODEL_ID, "savedir": "/opt/aura-model"}
    if MODEL_REVISION:
        kwargs["revision"] = MODEL_REVISION
    return EncoderClassifier.from_hparams(**kwargs, run_opts={"device": "cpu"})


async def decode_audio(upload: UploadFile) -> torch.Tensor:
    raw = await upload.read(MAX_AUDIO_BYTES + 1)
    if not raw or len(raw) > MAX_AUDIO_BYTES:
        raise HTTPException(status_code=413, detail="Audio must be between 1 byte and 8 MB")
    try:
        waveform, sample_rate = torchaudio.load(io.BytesIO(raw))
    except Exception as exc:
        raise HTTPException(status_code=415, detail="Unsupported or unreadable audio format") from exc

    if waveform.ndim != 2 or waveform.numel() == 0:
        raise HTTPException(status_code=422, detail="Audio contains no usable samples")
    waveform = waveform.mean(dim=0, keepdim=True)
    if sample_rate != SAMPLE_RATE:
        waveform = torchaudio.functional.resample(waveform, sample_rate, SAMPLE_RATE)
    duration = waveform.shape[1] / SAMPLE_RATE
    if duration < 1.0 or duration > MAX_AUDIO_SECONDS:
        raise HTTPException(status_code=422, detail="Speech sample must be 1–30 seconds")
    if not torch.isfinite(waveform).all():
        raise HTTPException(status_code=422, detail="Audio contains invalid samples")
    return waveform


def validate_embedding(values: list[float]) -> torch.Tensor:
    if not 64 <= len(values) <= 4096:
        raise HTTPException(status_code=422, detail="Invalid speaker template dimensions")
    vector = torch.tensor(values, dtype=torch.float32)
    if not torch.isfinite(vector).all() or torch.linalg.vector_norm(vector) < 1e-8:
        raise HTTPException(status_code=422, detail="Invalid speaker template")
    return F.normalize(vector, dim=0)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "model": MODEL_ID, "runtime": "cpu"}


@app.post("/v1/embedding", dependencies=[Depends(require_service_key)])
async def create_embedding(audio: UploadFile = File(...)) -> dict:
    waveform = await decode_audio(audio)
    with torch.inference_mode():
        embedding = load_encoder().encode_batch(waveform).squeeze().cpu().float()
        embedding = F.normalize(embedding, dim=0)
    return {
        "model": MODEL_ID,
        "model_revision": MODEL_REVISION or "unverified",
        "dimensions": int(embedding.numel()),
        "embedding": embedding.tolist(),
        "raw_audio_retained": False,
    }


class CompareRequest(BaseModel):
    reference_embedding: list[float] = Field(min_length=64, max_length=4096)
    probe_embedding: list[float] = Field(min_length=64, max_length=4096)


@app.post("/v1/compare", dependencies=[Depends(require_service_key)])
def compare_embeddings(body: CompareRequest) -> dict:
    reference = validate_embedding(body.reference_embedding)
    probe = validate_embedding(body.probe_embedding)
    if reference.shape != probe.shape:
        raise HTTPException(status_code=422, detail="Speaker templates use different model dimensions")
    similarity = float(torch.dot(reference, probe).clamp(-1, 1).item())
    threshold: float | None = None
    if MATCH_THRESHOLD:
        try:
            threshold = float(MATCH_THRESHOLD)
            if not 0.0 < threshold < 1.0:
                raise ValueError
        except ValueError as exc:
            raise HTTPException(status_code=503, detail="Invalid speaker threshold configuration") from exc
    decision: Literal["matched", "not_matched", "uncertain"] = "uncertain"
    if threshold is not None:
        decision = "matched" if similarity >= threshold else "not_matched"
    return {
        "model": MODEL_ID,
        "similarity": similarity,
        "threshold": threshold,
        "decision": decision,
        "threshold_calibrated": threshold is not None,
        "note": "A similarity score is not liveness detection or authorization.",
    }
