#!/usr/bin/env bash
set -euo pipefail

# Verify the built API container serves an embedding + HTTP request completely offline (--network none).
API_IMAGE="${1:-float-api:verify}"

docker run --rm --network none \
  -e PFA_APP_ENV=test \
  -e HF_HUB_OFFLINE=1 \
  -e TRANSFORMERS_OFFLINE=1 \
  "${API_IMAGE}" \
  python -c "
from fastapi.testclient import TestClient
from app.ai.rag.embedder.local import LocalEmbedder
from app.core.config import Settings
from app.main import create_app

vec = LocalEmbedder().embed_query('offline budget check')
assert len(vec) > 0, 'empty embedding'

resp = TestClient(create_app(Settings(app_env='test', _env_file=None))).get('/api/v1/health')
assert resp.status_code == 200, f'unexpected status {resp.status_code}'
print(f'OFFLINE_EMBEDDER_OK dim={len(vec)} health={resp.status_code}')
"
