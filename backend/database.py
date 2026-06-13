import sqlite3
import os
from datetime import date, datetime

DB_PATH = os.getenv("DB_PATH", "../data/contractor.db")


def get_connection():
    os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_db():
    conn = get_connection()
    cur = conn.cursor()

    cur.executescript("""
        CREATE TABLE IF NOT EXISTS projects (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            project_type TEXT NOT NULL,
            client_name TEXT NOT NULL,
            location TEXT NOT NULL,
            start_date TEXT NOT NULL,
            end_date TEXT NOT NULL,
            budget REAL NOT NULL,
            status TEXT DEFAULT 'planning',
            priority TEXT DEFAULT 'medium',
            description TEXT,
            completion_percentage INTEGER DEFAULT 0,
            created_at TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS tasks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            title TEXT NOT NULL,
            description TEXT,
            assigned_to TEXT,
            start_date TEXT NOT NULL,
            due_date TEXT NOT NULL,
            status TEXT DEFAULT 'pending',
            priority TEXT DEFAULT 'medium',
            completion_percentage INTEGER DEFAULT 0,
            estimated_hours REAL,
            actual_hours REAL,
            notes TEXT,
            created_at TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS task_dependencies (
            task_id INTEGER REFERENCES tasks(id) ON DELETE CASCADE,
            depends_on INTEGER REFERENCES tasks(id) ON DELETE CASCADE,
            PRIMARY KEY (task_id, depends_on)
        );

        CREATE TABLE IF NOT EXISTS resources (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            resource_name TEXT NOT NULL,
            resource_type TEXT NOT NULL,
            quantity REAL NOT NULL,
            unit TEXT NOT NULL,
            cost_per_unit REAL NOT NULL,
            scheduled_date TEXT NOT NULL,
            is_allocated INTEGER DEFAULT 0,
            created_at TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS timeline_events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            event_type TEXT NOT NULL,
            description TEXT NOT NULL,
            event_date TEXT NOT NULL,
            created_at TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS chat_memory (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            session_id TEXT NOT NULL,
            role TEXT NOT NULL,
            content TEXT NOT NULL,
            created_at TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS workers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            role TEXT NOT NULL,
            phone TEXT,
            status TEXT DEFAULT 'active',
            assigned_project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
            created_at TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS equipment (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            equipment_type TEXT NOT NULL,
            status TEXT DEFAULT 'idle',
            assigned_project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
            location TEXT,
            next_service TEXT,
            created_at TEXT DEFAULT (datetime('now'))
        );
    """)

    conn.commit()
    conn.close()
    print(f"Database initialized at {DB_PATH}")


# --- Project CRUD ---

def create_project(data: dict) -> dict:
    conn = get_connection()
    cur = conn.cursor()
    cur.execute("""
        INSERT INTO projects (name, project_type, client_name, location, start_date, end_date,
                              budget, description, priority)
        VALUES (:name, :project_type, :client_name, :location, :start_date, :end_date,
                :budget, :description, :priority)
    """, data)
    conn.commit()
    row = cur.execute("SELECT * FROM projects WHERE id = ?", (cur.lastrowid,)).fetchone()
    conn.close()
    return dict(row)


def get_all_projects() -> list:
    conn = get_connection()
    rows = conn.execute("SELECT * FROM projects ORDER BY created_at DESC").fetchall()
    conn.close()
    return [dict(r) for r in rows]


def get_project(project_id: int) -> dict | None:
    conn = get_connection()
    row = conn.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
    conn.close()
    return dict(row) if row else None


def update_project_status(project_id: int, status: str, completion: int):
    conn = get_connection()
    conn.execute(
        "UPDATE projects SET status = ?, completion_percentage = ? WHERE id = ?",
        (status, completion, project_id)
    )
    conn.commit()
    conn.close()


# --- Task CRUD ---

def create_task(data: dict, dependencies: list) -> dict:
    conn = get_connection()
    cur = conn.cursor()
    cur.execute("""
        INSERT INTO tasks (project_id, title, description, assigned_to, start_date, due_date,
                           priority, estimated_hours)
        VALUES (:project_id, :title, :description, :assigned_to, :start_date, :due_date,
                :priority, :estimated_hours)
    """, data)
    task_id = cur.lastrowid
    for dep_id in dependencies:
        cur.execute("INSERT INTO task_dependencies VALUES (?, ?)", (task_id, dep_id))
    conn.commit()
    row = cur.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone()
    conn.close()
    return dict(row)


def get_tasks_for_project(project_id: int) -> list:
    conn = get_connection()
    rows = conn.execute(
        "SELECT * FROM tasks WHERE project_id = ? ORDER BY due_date ASC", (project_id,)
    ).fetchall()
    conn.close()
    return [dict(r) for r in rows]


def update_task(task_id: int, updates: dict) -> dict | None:
    if not updates:
        return None
    fields = ", ".join(f"{k} = ?" for k in updates)
    values = list(updates.values()) + [task_id]
    conn = get_connection()
    conn.execute(f"UPDATE tasks SET {fields} WHERE id = ?", values)
    conn.commit()
    row = conn.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone()
    conn.close()
    return dict(row) if row else None


def get_delayed_tasks() -> list:
    today = date.today().isoformat()
    conn = get_connection()
    rows = conn.execute("""
        SELECT t.*, p.name as project_name FROM tasks t
        JOIN projects p ON t.project_id = p.id
        WHERE t.due_date < ? AND t.status NOT IN ('completed')
    """, (today,)).fetchall()
    conn.close()
    return [dict(r) for r in rows]


def get_upcoming_deadlines(days: int = 7) -> list:
    from datetime import timedelta
    today = date.today().isoformat()
    future = (date.today() + timedelta(days=days)).isoformat()
    conn = get_connection()
    rows = conn.execute("""
        SELECT t.*, p.name as project_name FROM tasks t
        JOIN projects p ON t.project_id = p.id
        WHERE t.due_date BETWEEN ? AND ? AND t.status NOT IN ('completed')
        ORDER BY t.due_date ASC
    """, (today, future)).fetchall()
    conn.close()
    return [dict(r) for r in rows]


# --- Resources ---

def create_resource(data: dict) -> dict:
    conn = get_connection()
    cur = conn.cursor()
    cur.execute("""
        INSERT INTO resources (project_id, resource_name, resource_type, quantity, unit,
                               cost_per_unit, scheduled_date)
        VALUES (:project_id, :resource_name, :resource_type, :quantity, :unit,
                :cost_per_unit, :scheduled_date)
    """, data)
    conn.commit()
    row = cur.execute("SELECT * FROM resources WHERE id = ?", (cur.lastrowid,)).fetchone()
    conn.close()
    return dict(row)


def get_resources_for_project(project_id: int) -> list:
    conn = get_connection()
    rows = conn.execute(
        "SELECT * FROM resources WHERE project_id = ? ORDER BY scheduled_date ASC", (project_id,)
    ).fetchall()
    conn.close()
    return [dict(r) for r in rows]


# --- Chat Memory ---

def save_chat_message(session_id: str, role: str, content: str):
    conn = get_connection()
    conn.execute(
        "INSERT INTO chat_memory (session_id, role, content) VALUES (?, ?, ?)",
        (session_id, role, content)
    )
    conn.commit()
    conn.close()


def get_chat_history(session_id: str, limit: int = 20) -> list:
    conn = get_connection()
    rows = conn.execute("""
        SELECT role, content FROM chat_memory
        WHERE session_id = ?
        ORDER BY created_at DESC LIMIT ?
    """, (session_id, limit)).fetchall()
    conn.close()
    return [dict(r) for r in reversed(rows)]


# --- Dashboard Stats ---

def get_dashboard_stats() -> dict:
    conn = get_connection()
    total = conn.execute("SELECT COUNT(*) as c FROM projects").fetchone()["c"]
    active = conn.execute("SELECT COUNT(*) as c FROM projects WHERE status = 'active'").fetchone()["c"]
    completed = conn.execute("SELECT COUNT(*) as c FROM projects WHERE status = 'completed'").fetchone()["c"]
    today = date.today().isoformat()
    delayed = conn.execute(
        "SELECT COUNT(*) as c FROM tasks WHERE due_date < ? AND status != 'completed'", (today,)
    ).fetchone()["c"]

    budget_used = conn.execute("""
        SELECT COALESCE(SUM(quantity * cost_per_unit), 0) as total FROM resources
    """).fetchone()["total"]
    total_budget = conn.execute("SELECT COALESCE(SUM(budget), 0) as total FROM projects").fetchone()["total"]

    conn.close()
    return {
        "total_projects": total,
        "active_projects": active,
        "completed_projects": completed,
        "delayed_tasks": delayed,
        "resource_utilization": {
            "budget_used": round(budget_used, 2),
            "total_budget": round(total_budget, 2),
            "utilization_pct": round((budget_used / total_budget * 100) if total_budget else 0, 1)
        }
    }


# --- Workers ---

def create_worker(data: dict) -> dict:
    conn = get_connection()
    cur = conn.cursor()
    cur.execute("""
        INSERT INTO workers (name, role, phone, status, assigned_project_id)
        VALUES (:name, :role, :phone, :status, :assigned_project_id)
    """, data)
    conn.commit()
    row = cur.execute("SELECT * FROM workers WHERE id = ?", (cur.lastrowid,)).fetchone()
    conn.close()
    return dict(row)


def get_all_workers() -> list:
    conn = get_connection()
    rows = conn.execute("""
        SELECT w.*, p.name AS assigned_project
        FROM workers w
        LEFT JOIN projects p ON w.assigned_project_id = p.id
        ORDER BY w.name ASC
    """).fetchall()
    conn.close()
    return [dict(r) for r in rows]


def delete_worker(worker_id: int):
    conn = get_connection()
    conn.execute("DELETE FROM workers WHERE id = ?", (worker_id,))
    conn.commit()
    conn.close()


# --- Equipment ---

def create_equipment(data: dict) -> dict:
    conn = get_connection()
    cur = conn.cursor()
    cur.execute("""
        INSERT INTO equipment (name, equipment_type, status, assigned_project_id, location, next_service)
        VALUES (:name, :equipment_type, :status, :assigned_project_id, :location, :next_service)
    """, data)
    conn.commit()
    row = cur.execute("SELECT * FROM equipment WHERE id = ?", (cur.lastrowid,)).fetchone()
    conn.close()
    return dict(row)


def get_all_equipment() -> list:
    conn = get_connection()
    rows = conn.execute("""
        SELECT e.*, p.name AS assigned_project
        FROM equipment e
        LEFT JOIN projects p ON e.assigned_project_id = p.id
        ORDER BY e.name ASC
    """).fetchall()
    conn.close()
    return [dict(r) for r in rows]


def delete_equipment(equipment_id: int):
    conn = get_connection()
    conn.execute("DELETE FROM equipment WHERE id = ?", (equipment_id,))
    conn.commit()
    conn.close()
