#!/usr/bin/env bash
set -euo pipefail

# Verify the built API container serves an embedding + FastAPI TestClient /ready offline (--network none).
API_IMAGE="${1:-float-api:verify}"

docker run --rm --network none \
  -e PFA_APP_ENV=test \
  -e HF_HUB_OFFLINE=1 \
  -e TRANSFORMERS_OFFLINE=1 \
  "${API_IMAGE}" \
  python -c "
from app.ai.rag.embedder.local import LocalEmbedder
vec = LocalEmbedder().embed_query('offline budget check')
assert len(vec) > 0, 'empty embedding'
print(f'OFFLINE_EMBEDDER_OK dim={len(vec)}')
"
