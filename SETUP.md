# Contractor AI Agent — Setup Guide

AI-powered project timeline and scheduling automation for electrical & civil road contractors.

---

## What's included

| Component | Tech | Notes |
|---|---|---|
| Backend API | FastAPI (Python) | REST API + auto Swagger docs |
| AI Agent LLM | **Ollama** (local, free) | No API key. Also supports Claude API. |
| Agent Memory | **Mem0** (local vector DB) | Also supports Zep and Letta |
| Database | SQLite | Zero config, file-based |
| Frontend | HTML / CSS / JS | Dark-mode dashboard, chat UI |
| Deployment | Docker Compose | One command startup |

---

## Quick Start (Local — No Docker)

### Prerequisites
- Python 3.10+
- [Ollama](https://ollama.com/download) installed and running

### Step 1 — Install Ollama & pull models

```bash
# Install from https://ollama.com/download
ollama serve                          # start in background

ollama pull llama3                    # main chat model (~4GB)
ollama pull nomic-embed-text          # embeddings for Mem0 (~270MB)
```

### Step 2 — Run the app

**Windows:**
```
double-click start.bat
```

**Linux/Mac:**
```bash
chmod +x start.sh && ./start.sh
```

**Manual:**
```bash
cd backend
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

Open: **http://localhost:8000/app**
API docs: **http://localhost:8000/docs**

---

## Docker Compose (Recommended for Server Deployment)

```bash
cp .env.example .env
docker-compose up -d

# Pull Ollama models inside container (first time only)
docker-compose exec ollama ollama pull llama3
docker-compose exec ollama ollama pull nomic-embed-text
```

---

## LLM Options

Edit `.env` to choose your LLM:

| Provider | Setting | Cost | Notes |
|---|---|---|---|
| **Ollama llama3** | `LLM_PROVIDER=ollama` | Free | Default. Runs on your machine. |
| Ollama mistral | `OLLAMA_MODEL=mistral` | Free | Lighter, faster |
| Ollama gemma2 | `OLLAMA_MODEL=gemma2` | Free | Good quality |
| Claude Haiku | `LLM_PROVIDER=claude` | ~$0.001/msg | Fast, cheap |

---

## Memory Options

Edit `.env` to choose your memory provider:

| Provider | Setting | Notes |
|---|---|---|
| **Mem0** (default) | `MEMORY_PROVIDER=mem0` | Local Chroma vector DB. No extra setup. |
| Zep | `MEMORY_PROVIDER=zep` | Run `docker run -p 8000:8000 ghcr.io/getzep/zep:latest` |
| Letta (MemGPT) | `MEMORY_PROVIDER=letta` | Run `docker run -p 8283:8283 letta/letta` |
| SQLite (simple) | `MEMORY_PROVIDER=sqlite` | Just chat history, no semantic search |

---

## Features

- **Dashboard** — stats, upcoming deadlines, delayed tasks, budget utilization
- **Project Management** — create/track electrical & civil road projects
- **Task Scheduling** — assign tasks, set priorities, track completion
- **Health Scoring** — automatic 0-100 health score per project
- **AI Chat** — ask anything about your projects in plain English
- **Scheduling Conflicts** — auto-detect workers assigned to overlapping tasks
- **Gantt Data** — API endpoint for timeline visualization

---

## API Endpoints

| Method | Path | Description |
|---|---|---|
| GET | `/api/dashboard` | Overall stats |
| GET/POST | `/api/projects` | List / create projects |
| GET | `/api/projects/{id}/health` | Health score |
| GET | `/api/projects/{id}/gantt` | Gantt chart data |
| GET | `/api/projects/{id}/conflicts` | Scheduling conflicts |
| GET | `/api/projects/{id}/ai-analysis` | AI project analysis |
| GET/POST | `/api/projects/{id}/tasks` | Tasks |
| PATCH | `/api/tasks/{id}` | Update task |
| POST | `/api/chat` | Chat with AI agent |
| GET | `/api/llm/info` | Current LLM/memory info |
| GET | `/api/llm/models` | Available Ollama models |
