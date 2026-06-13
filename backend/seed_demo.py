"""
Seed realistic demo data for an electrical & civil road contractor.
Run:  python seed_demo.py
"""

import os
from datetime import date, timedelta
import database as db

T = date.today()


def d(offset):
    return (T + timedelta(days=offset)).isoformat()


PROJECTS = [
    {
        "name": "NH-48 Road Widening Phase 2", "project_type": "civil_road",
        "client_name": "NHAI", "location": "Gwalior, MP",
        "start_date": d(-60), "end_date": d(90), "budget": 48000000,
        "priority": "high", "status": "active", "completion": 55,
        "description": "4-lane to 6-lane widening, 12 km stretch with new culverts.",
        "tasks": [
            ("Site survey & marking", "Amit Patel", -60, -52, "completed", 100),
            ("Earthwork & embankment", "Manoj Singh", -50, -20, "completed", 100),
            ("Sub-base (GSB) laying", "Amit Patel", -22, -2, "in_progress", 70),
            ("Bituminous concrete layer", "Suresh Yadav", 0, 25, "pending", 0),
            ("Culvert construction km 4-7", "Amit Patel", -10, 18, "in_progress", 40),
            ("Road marking & signage", "Manoj Singh", 26, 45, "pending", 0),
        ],
        "resources": [
            ("Bitumen VG-30", "material", 480, "tonne", 52000, -5),
            ("Excavator JCB", "equipment", 3, "unit", 18000, -2),
            ("Labour crew A", "labour", 40, "person-day", 650, 0),
        ],
    },
    {
        "name": "33kV Substation - Industrial Area", "project_type": "electrical",
        "client_name": "MP Power Transco", "location": "Malanpur, MP",
        "start_date": d(-30), "end_date": d(60), "budget": 27500000,
        "priority": "critical", "status": "active", "completion": 35,
        "description": "New 33/11kV substation with 2x10 MVA transformers.",
        "tasks": [
            ("Foundation & civil works", "Amit Patel", -30, -10, "completed", 100),
            ("Transformer procurement", "Priya Sharma", -28, -4, "completed", 100),
            ("Transformer installation", "Priya Sharma", -3, 12, "in_progress", 50),
            ("33kV switchgear wiring", "Priya Sharma", 8, 30, "pending", 0),
            ("Protection & relay testing", "Priya Sharma", 28, 45, "pending", 0),
            ("Commissioning & handover", "Priya Sharma", 46, 58, "pending", 0),
        ],
        "resources": [
            ("10 MVA Transformer", "material", 2, "unit", 6500000, -10),
            ("33kV VCB Panel", "material", 4, "unit", 450000, -3),
            ("Electrical crew", "labour", 18, "person-day", 850, 0),
        ],
    },
    {
        "name": "Rural Road PMGSY Package 7", "project_type": "civil_road",
        "client_name": "PWD Madhya Pradesh", "location": "Shivpuri District",
        "start_date": d(-90), "end_date": d(-5), "budget": 15200000,
        "priority": "medium", "status": "completed", "completion": 100,
        "description": "8.5 km village connectivity road under PMGSY.",
        "tasks": [
            ("Land clearing", "Manoj Singh", -90, -82, "completed", 100),
            ("WBM layer", "Amit Patel", -80, -55, "completed", 100),
            ("Premix carpet", "Suresh Yadav", -50, -20, "completed", 100),
            ("Final inspection", "Deepak Gupta", -15, -5, "completed", 100),
        ],
        "resources": [
            ("Aggregate 20mm", "material", 1200, "cum", 1400, -60),
            ("Road roller", "equipment", 2, "unit", 12000, -55),
        ],
    },
    {
        "name": "Street Lighting - Smart City Zone", "project_type": "electrical",
        "client_name": "Gwalior Smart City Ltd", "location": "Gwalior, MP",
        "start_date": d(-15), "end_date": d(75), "budget": 8900000,
        "priority": "medium", "status": "active", "completion": 20,
        "description": "1,200 LED smart poles with central monitoring.",
        "tasks": [
            ("Pole foundation casting", "Amit Patel", -15, 5, "in_progress", 60),
            ("Cable trenching & laying", "Manoj Singh", -8, 20, "in_progress", 30),
            ("LED fixture installation", "Priya Sharma", 18, 50, "pending", 0),
            ("Smart controller setup", "Priya Sharma", 45, 70, "pending", 0),
        ],
        "resources": [
            ("LED Smart Pole 9m", "material", 1200, "unit", 4200, -5),
            ("XLPE Cable 4-core", "material", 18000, "metre", 180, -3),
        ],
    },
    {
        "name": "Bridge Approach Roads - Chambal", "project_type": "mixed",
        "client_name": "NHAI", "location": "Morena, MP",
        "start_date": d(-20), "end_date": d(120), "budget": 36000000,
        "priority": "high", "status": "planning", "completion": 5,
        "description": "Approach roads + electrical works for new Chambal bridge.",
        "tasks": [
            ("Soil testing & DPR", "Vikram Joshi", -20, 0, "in_progress", 50),
            ("Mobilization", "Manoj Singh", 2, 15, "pending", 0),
            ("Approach embankment", "Amit Patel", 16, 60, "pending", 0),
        ],
        "resources": [
            ("Survey equipment", "equipment", 1, "set", 25000, -18),
        ],
    },
]


def run():
    db.init_db()

    existing = db.get_all_projects()
    if existing:
        print(f"DB already has {len(existing)} projects. Skipping seed.")
        print("To re-seed, delete the data/contractor.db file first.")
        return

    for p in PROJECTS:
        proj = db.create_project({
            "name": p["name"], "project_type": p["project_type"],
            "client_name": p["client_name"], "location": p["location"],
            "start_date": p["start_date"], "end_date": p["end_date"],
            "budget": p["budget"], "description": p["description"],
            "priority": p["priority"],
        })
        pid = proj["id"]
        db.update_project_status(pid, p["status"], p["completion"])

        for title, who, s_off, e_off, status, comp in p["tasks"]:
            task = db.create_task({
                "project_id": pid, "title": title, "description": None,
                "assigned_to": who, "start_date": d(s_off), "due_date": d(e_off),
                "priority": "medium", "estimated_hours": None,
            }, [])
            db.update_task(task["id"], {"status": status, "completion_percentage": comp})

        for name, rtype, qty, unit, cost, sched_off in p.get("resources", []):
            db.create_resource({
                "project_id": pid, "resource_name": name, "resource_type": rtype,
                "quantity": qty, "unit": unit, "cost_per_unit": cost,
                "scheduled_date": d(sched_off),
            })

        print(f"  + {p['name']} ({len(p['tasks'])} tasks)")

    print(f"\nSeeded {len(PROJECTS)} demo projects successfully.")


if __name__ == "__main__":
    run()
