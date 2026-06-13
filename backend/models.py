from pydantic import BaseModel, Field
from typing import Optional, List
from datetime import date, datetime
from enum import Enum


class ProjectStatus(str, Enum):
    PLANNING = "planning"
    ACTIVE = "active"
    ON_HOLD = "on_hold"
    COMPLETED = "completed"
    CANCELLED = "cancelled"


class TaskStatus(str, Enum):
    PENDING = "pending"
    IN_PROGRESS = "in_progress"
    COMPLETED = "completed"
    DELAYED = "delayed"
    BLOCKED = "blocked"


class Priority(str, Enum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"


class ProjectType(str, Enum):
    ELECTRICAL = "electrical"
    CIVIL_ROAD = "civil_road"
    MIXED = "mixed"


# --- Request Models ---

class ProjectCreate(BaseModel):
    name: str
    project_type: ProjectType
    client_name: str
    location: str
    start_date: date
    end_date: date
    budget: float
    description: Optional[str] = None
    priority: Priority = Priority.MEDIUM


class TaskCreate(BaseModel):
    project_id: Optional[int] = None  # taken from the URL path; body value is ignored
    title: str
    description: Optional[str] = None
    assigned_to: Optional[str] = None
    start_date: date
    due_date: date
    priority: Priority = Priority.MEDIUM
    dependencies: Optional[List[int]] = []
    estimated_hours: Optional[float] = None


class TaskUpdate(BaseModel):
    title: Optional[str] = None
    status: Optional[TaskStatus] = None
    assigned_to: Optional[str] = None
    due_date: Optional[date] = None
    completion_percentage: Optional[int] = None
    notes: Optional[str] = None


class ResourceCreate(BaseModel):
    project_id: int
    resource_name: str
    resource_type: str
    quantity: float
    unit: str
    cost_per_unit: float
    scheduled_date: date


class ChatMessage(BaseModel):
    message: str
    session_id: Optional[str] = "default"


class WorkerCreate(BaseModel):
    name: str
    role: str
    phone: Optional[str] = None
    status: str = "active"
    assigned_project_id: Optional[int] = None


class EquipmentCreate(BaseModel):
    name: str
    equipment_type: str
    status: str = "idle"
    assigned_project_id: Optional[int] = None
    location: Optional[str] = None
    next_service: Optional[str] = None


# --- Response Models ---

class ProjectResponse(BaseModel):
    id: int
    name: str
    project_type: str
    client_name: str
    location: str
    start_date: str
    end_date: str
    budget: float
    status: str
    priority: str
    description: Optional[str]
    completion_percentage: int
    created_at: str

    class Config:
        from_attributes = True


class TaskResponse(BaseModel):
    id: int
    project_id: int
    title: str
    description: Optional[str]
    assigned_to: Optional[str]
    start_date: str
    due_date: str
    status: str
    priority: str
    completion_percentage: int
    estimated_hours: Optional[float]
    actual_hours: Optional[float]
    notes: Optional[str]
    created_at: str

    class Config:
        from_attributes = True


class AgentResponse(BaseModel):
    reply: str
    session_id: str
    suggestions: Optional[List[str]] = []


class DashboardStats(BaseModel):
    total_projects: int
    active_projects: int
    completed_projects: int
    delayed_tasks: int
    upcoming_deadlines: List[dict]
    resource_utilization: dict
