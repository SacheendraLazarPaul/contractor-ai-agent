# BuildCon — AI Construction Project Management

An AI-powered project management and scheduling platform for electrical & civil road contractors. It tracks project timelines, manages tasks and teams, monitors site progress, and includes an AI assistant that answers questions about schedules, delays, budgets and resources — running on a **local LLM** with optional internet access.

> Built by **[Sacheendra Lazar Paul](https://github.com/SacheendraLazarPaul)** — full-stack + AI developer.

---

## Features

- **Dashboard** — KPI cards, Gantt-style project timeline, alerts, budget utilization
- **Projects** — create & track projects with status, progress, budget, client
- **Tasks** — per-project task breakdown with assignments, priorities, completion tracking
- **AI Scheduler** — chat assistant for scheduling, delay recovery, critical-path and risk analysis
- **Team & Resources** — real worker records with role, status and project assignment
- **Equipment** — machinery tracking with status, location and servicing dates
- **Reports & Analytics** — charts for completion, progress trends and budget
- **Weather (project sites)** — live weather for site planning
- **Internet on/off toggle** — when ON the AI can search the web and fetch live weather; when OFF it runs **fully local and private**
- **Persistent AI memory** — Mem0 (local vector store) with optional Zep / Letta backends

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Backend | Python, FastAPI, SQLite |
| AI / LLM | Ollama (local, free) — optional Claude API |
| AI Memory | Mem0 + Chroma (local), optional Zep / Letta |
| Frontend | Vanilla HTML / CSS / JS, Chart.js |
| Deployment | Docker + Docker Compose |

## Quick Start

**Prerequisites:** Python 3.10+, [Ollama](https://ollama.com/download)

```bash
# 1. Pull a local model (one-time)
ollama pull dolphin-llama3:8b-v2.9
ollama pull nomic-embed-text

# 2. Install dependencies
cd backend
pip install -r requirements.txt

# 3. Run
uvicorn main:app --host 0.0.0.0 --port 8000
```

Open **http://localhost:8000/**

### Docker

```bash
docker-compose up -d
docker-compose exec ollama ollama pull dolphin-llama3:8b-v2.9
docker-compose exec ollama ollama pull nomic-embed-text
```

## Configuration

All settings (company branding, internet toggle, default weather location) are editable in-app under **Settings**, and via `GET`/`PATCH /api/settings`. LLM and memory providers are configured through environment variables — see [`.env.example`](.env.example) and [`SETUP.md`](SETUP.md).

## API

Interactive API docs are available at **http://localhost:8000/docs** when the server is running.

## License

[MIT](LICENSE) © 2026 Sacheendra Lazar Paul
