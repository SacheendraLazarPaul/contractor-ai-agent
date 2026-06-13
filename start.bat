@echo off
echo ============================================================
echo  Contractor AI Agent - Startup Script
echo ============================================================
echo.

:: Check if .env exists, copy from example if not
if not exist ".env" (
  echo Creating .env from .env.example...
  copy .env.example .env
)

:: Pull Ollama models
echo Pulling Ollama models (first time only)...
ollama pull llama3
ollama pull nomic-embed-text

echo.
echo Installing Python dependencies...
cd backend
pip install -r requirements.txt

echo.
echo Starting server...
echo Open browser at: http://localhost:8000/app
echo API docs at:     http://localhost:8000/docs
echo.
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
