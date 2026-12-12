# syntax=docker/dockerfile:1

FROM python:3.13-slim AS builder

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    HF_HOME=/opt/hf_cache

WORKDIR /build

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    libpq-dev \
    && rm -rf /var/lib/apt/lists/*

COPY pyproject.toml ./
COPY app ./app
COPY alembic.ini ./
COPY migrations ./migrations

RUN python -m pip install --upgrade pip \
    && python -m pip install --prefix=/install \
       --index-url https://download.pytorch.org/whl/cpu \
       "torch>=2.5,<2.8" \
    && python -m pip install --prefix=/install \
       --extra-index-url https://download.pytorch.org/whl/cpu \
       ".[embeddings]"

# Pre-download the multilingual-e5-base embedding model into /opt/hf_cache at build time
RUN PYTHONPATH=/install/lib/python3.13/site-packages \
    python -c "from sentence_transformers import SentenceTransformer; SentenceTransformer('intfloat/multilingual-e5-base', device='cpu')"


FROM python:3.13-slim AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HF_HOME=/opt/hf_cache \
    HF_HUB_OFFLINE=1 \
    TRANSFORMERS_OFFLINE=1

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    libgomp1 \
    libpq5 \
    curl \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --system --gid 1001 float \
    && useradd --system --uid 1001 --gid float --create-home float

COPY --from=builder /install /usr/local
COPY --from=builder --chown=float:float /opt/hf_cache /opt/hf_cache
COPY --chown=float:float pyproject.toml alembic.ini ./
COPY --chown=float:float migrations ./migrations
COPY --chown=float:float app ./app

USER float

EXPOSE 8000

HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
    CMD ["curl", "-fsS", "http://127.0.0.1:8000/ready"]

CMD ["python", "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]


FROM runtime AS test

USER root
RUN python -m pip install --no-cache-dir ".[dev]"
COPY --chown=float:float tests ./tests
USER float

