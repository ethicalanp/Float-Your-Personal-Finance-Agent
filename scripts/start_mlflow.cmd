@echo off
setlocal
cd /d "%~dp0.."
if not exist "mlruns" mkdir "mlruns"
set "MLFLOW_TRACKING_URI=sqlite:///mlflow.db"
echo Starting local MLflow UI on http://127.0.0.1:5000 (SQLite: mlflow.db, Artifacts: ./mlruns)
D:\PersonalFinanceAgent\venv\Scripts\python.exe -m mlflow ui --backend-store-uri sqlite:///mlflow.db --default-artifact-root ./mlruns --host 127.0.0.1 --port 5000
