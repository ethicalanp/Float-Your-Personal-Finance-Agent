#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p mlruns
export MLFLOW_TRACKING_URI="sqlite:///mlflow.db"
echo "Starting local MLflow UI on http://127.0.0.1:5000 (SQLite: mlflow.db, Artifacts: ./mlruns)"
python -m mlflow ui --backend-store-uri sqlite:///mlflow.db --default-artifact-root ./mlruns --host 127.0.0.1 --port 5000
