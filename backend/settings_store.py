"""
Simple persisted app settings: internet on/off toggle + company/owner branding.
Stored as JSON next to the database.
"""

import os
import json

DATA_DIR = os.getenv("DATA_DIR", os.path.join(os.path.dirname(__file__), "..", "data"))
SETTINGS_PATH = os.path.join(DATA_DIR, "settings.json")

DEFAULTS = {
    "online_mode": True,                       # AI/weather may use the internet
    "company_name": "BuildCon Constructions",  # generic — the contractor edits this in Settings
    "owner_name": "Site Manager",              # generic — set by the contractor
    "owner_role": "Project Manager",
    "tagline": "Electrical & Civil Road Contractor",
    "experience_years": 25,
    "default_location": "Gwalior",             # used for weather
    "created_by": "Sacheendra Lazar Paul",     # app developer credit (not company owner)
}


def _load() -> dict:
    try:
        with open(SETTINGS_PATH, "r", encoding="utf-8") as f:
            data = json.load(f)
        return {**DEFAULTS, **data}
    except Exception:
        return dict(DEFAULTS)


def _save(data: dict):
    os.makedirs(DATA_DIR, exist_ok=True)
    with open(SETTINGS_PATH, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2)


def get_settings() -> dict:
    return _load()


def update_settings(patch: dict) -> dict:
    data = _load()
    for k, v in patch.items():
        if v is not None and k in DEFAULTS:
            data[k] = v
    _save(data)
    return data


def is_online() -> bool:
    return bool(_load().get("online_mode", True))
