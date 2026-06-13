"""
Contractor AI Agent — FastAPI Backend
Electrical & Civil Road Project Management with Local LLM (Ollama) support
"""

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
import os
import database as db
import scheduler
import agent
import settings_store
import weather as weather_mod
from pydantic import BaseModel
from typing import Optional
from models import (
    ProjectCreate, TaskCreate, TaskUpdate, ResourceCreate,
    ChatMessage, ProjectResponse, TaskResponse, AgentResponse,
    WorkerCreate, EquipmentCreate
)

app = FastAPI(
    title="Contractor AI Agent",
    description="AI-powered project timeline and scheduling automation for electrical & civil road contractors",
    version="1.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def startup():
    db.init_db()
    print(f"LLM Backend: {agent.get_llm_info()}")


# ─── Health & Info ──────────────────────────────────────────────

@app.get("/", tags=["Info"])
def root():
    return {
        "app": "Contractor AI Agent",
        "status": "running",
        "llm": agent.get_llm_info()
    }


@app.get("/api/llm/info", tags=["Info"])
def llm_info():
    return agent.get_llm_info()


@app.get("/api/llm/models", tags=["Info"])
def available_models():
    """List locally available Ollama models."""
    models = agent.list_ollama_models()
    return {"models": models, "current": os.getenv("OLLAMA_MODEL", "llama3")}


# ─── Dashboard ──────────────────────────────────────────────────

@app.get("/api/dashboard", tags=["Dashboard"])
def dashboard():
    stats = db.get_dashboard_stats()
    upcoming = db.get_upcoming_deadlines(7)
    delayed = db.get_delayed_tasks()
    return {
        **stats,
        "upcoming_deadlines": upcoming[:10],
        "delayed_tasks": delayed[:10]
    }


# ─── Projects ───────────────────────────────────────────────────

@app.get("/api/projects", tags=["Projects"])
def list_projects():
    return db.get_all_projects()


@app.post("/api/projects", status_code=201, tags=["Projects"])
def create_project(body: ProjectCreate):
    data = body.model_dump()
    data["start_date"] = data["start_date"].isoformat()
    data["end_date"] = data["end_date"].isoformat()
    return db.create_project(data)


@app.get("/api/projects/{project_id}", tags=["Projects"])
def get_project(project_id: int):
    p = db.get_project(project_id)
    if not p:
        raise HTTPException(404, "Project not found")
    return p


@app.get("/api/projects/{project_id}/health", tags=["Projects"])
def project_health(project_id: int):
    _ensure_project(project_id)
    return scheduler.calculate_project_health(project_id)


@app.get("/api/projects/{project_id}/gantt", tags=["Projects"])
def project_gantt(project_id: int):
    _ensure_project(project_id)
    return scheduler.get_gantt_data(project_id)


@app.get("/api/projects/{project_id}/schedule/weekly", tags=["Projects"])
def weekly_schedule(project_id: int):
    _ensure_project(project_id)
    return scheduler.get_weekly_schedule(project_id)


@app.get("/api/projects/{project_id}/conflicts", tags=["Projects"])
def scheduling_conflicts(project_id: int):
    _ensure_project(project_id)
    return scheduler.detect_scheduling_conflicts(project_id)


@app.get("/api/projects/{project_id}/ai-analysis", tags=["Projects"])
def ai_project_analysis(project_id: int):
    _ensure_project(project_id)
    analysis = agent.analyze_project_with_ai(project_id)
    return {"project_id": project_id, "analysis": analysis}


@app.patch("/api/projects/{project_id}/status", tags=["Projects"])
def update_project_status(project_id: int, status: str, completion: int = 0):
    _ensure_project(project_id)
    db.update_project_status(project_id, status, completion)
    return {"message": "Updated", "project_id": project_id}


# ─── Tasks ──────────────────────────────────────────────────────

@app.get("/api/projects/{project_id}/tasks", tags=["Tasks"])
def list_tasks(project_id: int):
    _ensure_project(project_id)
    return db.get_tasks_for_project(project_id)


@app.post("/api/projects/{project_id}/tasks", status_code=201, tags=["Tasks"])
def create_task(project_id: int, body: TaskCreate):
    _ensure_project(project_id)
    data = body.model_dump()
    deps = data.pop("dependencies", [])
    data["start_date"] = data["start_date"].isoformat()
    data["due_date"] = data["due_date"].isoformat()
    data["project_id"] = project_id
    return db.create_task(data, deps)


@app.patch("/api/tasks/{task_id}", tags=["Tasks"])
def update_task(task_id: int, body: TaskUpdate):
    updates = {k: v for k, v in body.model_dump().items() if v is not None}
    if "due_date" in updates:
        updates["due_date"] = updates["due_date"].isoformat()
    result = db.update_task(task_id, updates)
    if not result:
        raise HTTPException(404, "Task not found")
    return result


@app.get("/api/tasks/delayed", tags=["Tasks"])
def delayed_tasks():
    return db.get_delayed_tasks()


@app.get("/api/tasks/upcoming", tags=["Tasks"])
def upcoming_tasks(days: int = Query(7, ge=1, le=90)):
    return db.get_upcoming_deadlines(days)


# ─── Resources ──────────────────────────────────────────────────

@app.get("/api/projects/{project_id}/resources", tags=["Resources"])
def list_resources(project_id: int):
    _ensure_project(project_id)
    return db.get_resources_for_project(project_id)


@app.post("/api/projects/{project_id}/resources", status_code=201, tags=["Resources"])
def create_resource(project_id: int, body: ResourceCreate):
    _ensure_project(project_id)
    data = body.model_dump()
    data["scheduled_date"] = data["scheduled_date"].isoformat()
    data["project_id"] = project_id
    return db.create_resource(data)


# ─── AI Chat Agent ──────────────────────────────────────────────

@app.post("/api/chat", response_model=AgentResponse, tags=["AI Agent"])
def chat(body: ChatMessage):
    result = agent.chat(body.session_id, body.message)
    return result


@app.get("/api/chat/history/{session_id}", tags=["AI Agent"])
def chat_history(session_id: str, limit: int = Query(20, ge=1, le=100)):
    return db.get_chat_history(session_id, limit)


# ─── Workers (Team) ─────────────────────────────────────────────

@app.get("/api/workers", tags=["Team"])
def list_workers():
    return db.get_all_workers()


@app.post("/api/workers", status_code=201, tags=["Team"])
def create_worker(body: WorkerCreate):
    return db.create_worker(body.model_dump())


@app.delete("/api/workers/{worker_id}", tags=["Team"])
def remove_worker(worker_id: int):
    db.delete_worker(worker_id)
    return {"message": "deleted", "id": worker_id}


# ─── Equipment ──────────────────────────────────────────────────

@app.get("/api/equipment", tags=["Team"])
def list_equipment():
    return db.get_all_equipment()


@app.post("/api/equipment", status_code=201, tags=["Team"])
def create_equipment(body: EquipmentCreate):
    return db.create_equipment(body.model_dump())


@app.delete("/api/equipment/{equipment_id}", tags=["Team"])
def remove_equipment(equipment_id: int):
    db.delete_equipment(equipment_id)
    return {"message": "deleted", "id": equipment_id}


# ─── Settings (internet toggle + company/owner branding) ────────

class SettingsUpdate(BaseModel):
    online_mode: Optional[bool] = None
    company_name: Optional[str] = None
    owner_name: Optional[str] = None
    owner_role: Optional[str] = None
    tagline: Optional[str] = None
    experience_years: Optional[int] = None
    default_location: Optional[str] = None


@app.get("/api/settings", tags=["Settings"])
def get_settings():
    return settings_store.get_settings()


@app.patch("/api/settings", tags=["Settings"])
def update_settings(body: SettingsUpdate):
    return settings_store.update_settings(body.model_dump())


@app.get("/api/weather", tags=["Settings"])
def get_weather(location: str = Query(None)):
    return weather_mod.get_weather(location)


# ─── Helpers ────────────────────────────────────────────────────

def _ensure_project(project_id: int):
    if not db.get_project(project_id):
        raise HTTPException(404, f"Project {project_id} not found")


# ─── Static Frontend (mounted LAST so API routes take priority) ──
# Mount the frontend at root with html=True so index.html is served at "/"
# and relative assets (style.css, app.js) resolve correctly.

frontend_path = os.path.join(os.path.dirname(__file__), "..", "frontend")
if os.path.exists(frontend_path):
    # keep /app working as an alias for backwards compatibility
    @app.get("/app", include_in_schema=False)
    def serve_app():
        return FileResponse(os.path.join(frontend_path, "index.html"))

    app.mount("/", StaticFiles(directory=frontend_path, html=True), name="frontend")
