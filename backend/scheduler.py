"""
Project scheduling and timeline management for civil/electrical contractor.
Handles critical path detection, delay alerts, and Gantt data generation.
"""

from datetime import date, datetime, timedelta
from typing import List, Dict, Optional
import database as db


def calculate_project_health(project_id: int) -> dict:
    """Return a health score and status for a project based on task completion and delays."""
    tasks = db.get_tasks_for_project(project_id)
    project = db.get_project(project_id)
    if not project or not tasks:
        return {"score": 100, "status": "on_track", "issues": []}

    today = date.today().isoformat()
    total = len(tasks)
    completed = sum(1 for t in tasks if t["status"] == "completed")
    delayed = [t for t in tasks if t["due_date"] < today and t["status"] != "completed"]
    in_progress = [t for t in tasks if t["status"] == "in_progress"]

    completion_rate = (completed / total) * 100 if total else 0

    # Expected completion based on timeline
    start = datetime.fromisoformat(project["start_date"])
    end = datetime.fromisoformat(project["end_date"])
    now = datetime.now()
    total_days = (end - start).days or 1
    elapsed_days = (now - start).days
    expected_completion = min((elapsed_days / total_days) * 100, 100)

    gap = expected_completion - completion_rate
    score = max(0, 100 - (len(delayed) * 10) - max(0, gap))

    issues = []
    for t in delayed:
        issues.append(f"Task '{t['title']}' was due {t['due_date']} — still {t['status']}")

    if gap > 20:
        issues.append(f"Project is {gap:.0f}% behind expected schedule")

    status = "on_track"
    if score < 40:
        status = "critical"
    elif score < 70:
        status = "at_risk"

    return {
        "score": round(score),
        "status": status,
        "completion_rate": round(completion_rate, 1),
        "expected_rate": round(expected_completion, 1),
        "total_tasks": total,
        "completed_tasks": completed,
        "delayed_tasks": len(delayed),
        "issues": issues
    }


def get_gantt_data(project_id: int) -> dict:
    """Return Gantt chart data for rendering in frontend."""
    tasks = db.get_tasks_for_project(project_id)
    project = db.get_project(project_id)
    if not project:
        return {}

    gantt_tasks = []
    for t in tasks:
        start_dt = datetime.fromisoformat(t["start_date"])
        due_dt = datetime.fromisoformat(t["due_date"])
        duration = max((due_dt - start_dt).days, 1)

        gantt_tasks.append({
            "id": t["id"],
            "title": t["title"],
            "assigned_to": t["assigned_to"] or "Unassigned",
            "start": t["start_date"],
            "end": t["due_date"],
            "duration_days": duration,
            "status": t["status"],
            "priority": t["priority"],
            "completion": t["completion_percentage"],
        })

    return {
        "project_id": project_id,
        "project_name": project["name"],
        "project_start": project["start_date"],
        "project_end": project["end_date"],
        "tasks": gantt_tasks
    }


def get_weekly_schedule(project_id: int) -> List[dict]:
    """Return tasks scheduled for the current week."""
    today = date.today()
    week_start = today - timedelta(days=today.weekday())
    week_end = week_start + timedelta(days=6)

    tasks = db.get_tasks_for_project(project_id)
    weekly = []
    for t in tasks:
        task_start = datetime.fromisoformat(t["start_date"]).date()
        task_end = datetime.fromisoformat(t["due_date"]).date()
        if task_start <= week_end and task_end >= week_start:
            weekly.append(t)

    return weekly


def detect_scheduling_conflicts(project_id: int) -> List[dict]:
    """Detect tasks assigned to the same person with overlapping dates."""
    tasks = db.get_tasks_for_project(project_id)
    by_assignee: Dict[str, list] = {}
    for t in tasks:
        if t["assigned_to"]:
            by_assignee.setdefault(t["assigned_to"], []).append(t)

    conflicts = []
    for assignee, assignee_tasks in by_assignee.items():
        for i, t1 in enumerate(assignee_tasks):
            for t2 in assignee_tasks[i+1:]:
                s1, e1 = t1["start_date"], t1["due_date"]
                s2, e2 = t2["start_date"], t2["due_date"]
                if s1 <= e2 and s2 <= e1:
                    conflicts.append({
                        "assignee": assignee,
                        "task1": t1["title"],
                        "task2": t2["title"],
                        "overlap_start": max(s1, s2),
                        "overlap_end": min(e1, e2)
                    })

    return conflicts


def generate_schedule_summary(project_id: int) -> str:
    """Generate a human-readable schedule summary for the AI agent."""
    project = db.get_project(project_id)
    if not project:
        return "Project not found."

    tasks = db.get_tasks_for_project(project_id)
    health = calculate_project_health(project_id)
    conflicts = detect_scheduling_conflicts(project_id)
    upcoming = db.get_upcoming_deadlines(7)

    lines = [
        f"Project: {project['name']} ({project['project_type']})",
        f"Client: {project['client_name']} | Location: {project['location']}",
        f"Timeline: {project['start_date']} to {project['end_date']}",
        f"Budget: ₹{project['budget']:,.0f}",
        f"Status: {project['status'].upper()} | Health Score: {health['score']}/100 ({health['status']})",
        f"Completion: {health['completion_rate']}% (Expected: {health['expected_rate']}%)",
        f"Tasks: {health['completed_tasks']}/{health['total_tasks']} done, {health['delayed_tasks']} delayed",
        "",
    ]

    if health["issues"]:
        lines.append("Issues:")
        for issue in health["issues"]:
            lines.append(f"  - {issue}")
        lines.append("")

    if conflicts:
        lines.append("Scheduling Conflicts:")
        for c in conflicts:
            lines.append(f"  - {c['assignee']}: '{c['task1']}' overlaps '{c['task2']}'")
        lines.append("")

    upcoming_proj = [u for u in upcoming if u["project_id"] == project_id]
    if upcoming_proj:
        lines.append("Upcoming Deadlines (7 days):")
        for u in upcoming_proj:
            lines.append(f"  - {u['title']} due {u['due_date']} ({u['status']})")

    return "\n".join(lines)


def get_all_projects_summary() -> str:
    """Summarize all projects for the AI agent context."""
    projects = db.get_all_projects()
    if not projects:
        return "No projects found in the system."

    lines = [f"=== All Projects Summary ({date.today().isoformat()}) ===\n"]
    for p in projects:
        tasks = db.get_tasks_for_project(p["id"])
        today = date.today().isoformat()
        delayed = sum(1 for t in tasks if t["due_date"] < today and t["status"] != "completed")
        lines.append(
            f"[{p['id']}] {p['name']} | {p['project_type']} | {p['status'].upper()} | "
            f"{p['completion_percentage']}% complete | {len(tasks)} tasks | {delayed} delayed"
        )

    stats = db.get_dashboard_stats()
    lines += [
        "",
        f"Total: {stats['total_projects']} projects, {stats['active_projects']} active, "
        f"{stats['completed_projects']} completed",
        f"Delayed tasks across all projects: {stats['delayed_tasks']}",
        f"Budget utilization: ₹{stats['resource_utilization']['budget_used']:,.0f} / "
        f"₹{stats['resource_utilization']['total_budget']:,.0f} "
        f"({stats['resource_utilization']['utilization_pct']}%)"
    ]

    return "\n".join(lines)
