"""
AI Agent with Mem0 persistent memory + pluggable LLM backend.

Memory providers (all local, no API key needed by default):
  - Mem0  : long-term agent memory (vector store via Chroma + Ollama embeddings)
  - Zep   : optional drop-in (set MEMORY_PROVIDER=zep + ZEP_API_URL)
  - Letta : optional drop-in (set MEMORY_PROVIDER=letta + LETTA_BASE_URL)

LLM providers:
  - Ollama (default, local, free) — set OLLAMA_MODEL to llama3/mistral/gemma2/etc.
  - Claude API                   — set LLM_PROVIDER=claude + ANTHROPIC_API_KEY
"""

import os
import json
import httpx
from typing import List, Dict, Optional
import database as db
import scheduler
import settings_store


def web_search(query: str, max_results: int = 4) -> str:
    """Free web search via DuckDuckGo Instant Answer API (no key). Returns short context."""
    try:
        r = httpx.get("https://api.duckduckgo.com/", params={
            "q": query, "format": "json", "no_html": 1, "skip_disambig": 1
        }, timeout=8.0, headers={"User-Agent": "BuildTrack/1.0"})
        r.raise_for_status()
        j = r.json()
        bits = []
        if j.get("AbstractText"):
            bits.append(j["AbstractText"])
        for topic in j.get("RelatedTopics", [])[:max_results]:
            if isinstance(topic, dict) and topic.get("Text"):
                bits.append(topic["Text"])
        return "\n".join(f"- {b}" for b in bits[:max_results]) if bits else ""
    except Exception:
        return ""

# ─── Config ─────────────────────────────────────────────────────

LLM_PROVIDER = os.getenv("LLM_PROVIDER", "ollama")       # "ollama" | "claude"
MEMORY_PROVIDER = os.getenv("MEMORY_PROVIDER", "mem0")   # "mem0" | "zep" | "letta" | "sqlite"

OLLAMA_BASE_URL = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "llama3")
OLLAMA_EMBED_MODEL = os.getenv("OLLAMA_EMBED_MODEL", "nomic-embed-text")

CLAUDE_API_KEY = os.getenv("ANTHROPIC_API_KEY", "")
CLAUDE_MODEL = os.getenv("CLAUDE_MODEL", "claude-haiku-4-5-20251001")

ZEP_API_URL = os.getenv("ZEP_API_URL", "http://localhost:8000")
ZEP_API_KEY = os.getenv("ZEP_API_KEY", "")

LETTA_BASE_URL = os.getenv("LETTA_BASE_URL", "http://localhost:8283")

DATA_DIR = os.getenv("DATA_DIR", os.path.join(os.path.dirname(__file__), "..", "data"))

SYSTEM_PROMPT = """You are an expert AI project manager for a 25-year-old electrical and civil road contracting company in India.

Your responsibilities:
- Track project timelines and schedules
- Identify delayed tasks and recommend corrective actions
- Answer questions about project status, resources, and deadlines
- Help schedule workers and equipment efficiently
- Alert on upcoming deadlines and budget overruns
- Factor in Indian construction context (monsoon delays, labour availability, material lead times)

Always be concise and practical. Use ₹ for currency. Respond in clear English."""


# ─── Memory Layer ───────────────────────────────────────────────

_mem0_instance = None

def _get_mem0():
    global _mem0_instance
    if _mem0_instance is not None:
        return _mem0_instance
    try:
        from mem0 import Memory
        config = {
            "llm": {
                "provider": "ollama",
                "config": {
                    "model": OLLAMA_MODEL,
                    "ollama_base_url": OLLAMA_BASE_URL,
                    "temperature": 0.1,
                }
            },
            "embedder": {
                "provider": "ollama",
                "config": {
                    "model": OLLAMA_EMBED_MODEL,
                    "ollama_base_url": OLLAMA_BASE_URL,
                }
            },
            "vector_store": {
                "provider": "chroma",
                "config": {
                    "collection_name": "contractor_agent_memory",
                    "path": os.path.join(DATA_DIR, "mem0_chroma"),
                }
            },
        }
        if LLM_PROVIDER == "claude" and CLAUDE_API_KEY:
            config["llm"] = {
                "provider": "anthropic",
                "config": {
                    "model": CLAUDE_MODEL,
                    "api_key": CLAUDE_API_KEY,
                }
            }
            config["embedder"] = {
                "provider": "openai",
                "config": {"model": "text-embedding-3-small"}
            }
        _mem0_instance = Memory.from_config(config)
        return _mem0_instance
    except Exception as e:
        print(f"[Mem0] Init failed ({e}), falling back to SQLite memory")
        return None


def _mem0_add(session_id: str, messages: List[Dict]):
    m = _get_mem0()
    if m:
        try:
            m.add(messages, user_id=session_id)
        except Exception as e:
            print(f"[Mem0] add error: {e}")


def _mem0_search(session_id: str, query: str) -> str:
    m = _get_mem0()
    if not m:
        return ""
    try:
        results = m.search(query, user_id=session_id, limit=5)
        if not results:
            return ""
        memories = [r.get("memory", "") for r in results if r.get("memory")]
        return "\n".join(f"- {mem}" for mem in memories)
    except Exception as e:
        print(f"[Mem0] search error: {e}")
        return ""


def _mem0_get_all(session_id: str) -> List[dict]:
    m = _get_mem0()
    if not m:
        return []
    try:
        return m.get_all(user_id=session_id)
    except Exception:
        return []


def _zep_add(session_id: str, role: str, content: str):
    """Add message to Zep memory."""
    try:
        headers = {"Authorization": f"Bearer {ZEP_API_KEY}"} if ZEP_API_KEY else {}
        httpx.post(
            f"{ZEP_API_URL}/api/v1/session/{session_id}/memory",
            json={"messages": [{"role": role, "content": content}]},
            headers=headers,
            timeout=10.0
        )
    except Exception as e:
        print(f"[Zep] add error: {e}")


def _zep_search(session_id: str, query: str) -> str:
    """Search Zep memory for relevant context."""
    try:
        headers = {"Authorization": f"Bearer {ZEP_API_KEY}"} if ZEP_API_KEY else {}
        resp = httpx.post(
            f"{ZEP_API_URL}/api/v1/session/{session_id}/memory/search",
            json={"text": query, "limit": 5},
            headers=headers,
            timeout=10.0
        )
        resp.raise_for_status()
        results = resp.json().get("results", [])
        return "\n".join(r.get("message", {}).get("content", "") for r in results)
    except Exception as e:
        print(f"[Zep] search error: {e}")
        return ""


def memory_add(session_id: str, messages: List[Dict]):
    if MEMORY_PROVIDER == "mem0":
        _mem0_add(session_id, messages)
    elif MEMORY_PROVIDER == "zep":
        for m in messages:
            _zep_add(session_id, m["role"], m["content"])
    # sqlite fallback — already handled in db.save_chat_message


def memory_search(session_id: str, query: str) -> str:
    if MEMORY_PROVIDER == "mem0":
        return _mem0_search(session_id, query)
    elif MEMORY_PROVIDER == "zep":
        return _zep_search(session_id, query)
    return ""


def memory_get_all(session_id: str) -> List[dict]:
    if MEMORY_PROVIDER == "mem0":
        return _mem0_get_all(session_id)
    return []


# ─── LLM Calls ──────────────────────────────────────────────────

def _call_ollama(messages: List[Dict], system: str) -> str:
    payload = {
        "model": OLLAMA_MODEL,
        "messages": [{"role": "system", "content": system}] + messages,
        "stream": False,
        "options": {"temperature": 0.7, "num_predict": 1024}
    }
    try:
        resp = httpx.post(f"{OLLAMA_BASE_URL}/api/chat", json=payload, timeout=120.0)
        resp.raise_for_status()
        return resp.json()["message"]["content"].strip()
    except httpx.ConnectError:
        return (
            "⚠ Ollama is not running.\n\n"
            "Start it: `ollama serve`\n"
            f"Pull model: `ollama pull {OLLAMA_MODEL}`\n"
            f"Pull embedder: `ollama pull {OLLAMA_EMBED_MODEL}`\n\n"
            "Alternatively set LLM_PROVIDER=claude in .env and add your ANTHROPIC_API_KEY."
        )
    except Exception as e:
        return f"Ollama error: {e}"


def _call_claude(messages: List[Dict], system: str) -> str:
    if not CLAUDE_API_KEY:
        return "ANTHROPIC_API_KEY not set. Add it to .env or use LLM_PROVIDER=ollama."
    try:
        resp = httpx.post(
            "https://api.anthropic.com/v1/messages",
            headers={
                "x-api-key": CLAUDE_API_KEY,
                "anthropic-version": "2023-06-01",
                "content-type": "application/json",
            },
            json={"model": CLAUDE_MODEL, "max_tokens": 1024, "system": system, "messages": messages},
            timeout=60.0
        )
        resp.raise_for_status()
        return resp.json()["content"][0]["text"].strip()
    except Exception as e:
        return f"Claude API error: {e}"


def _call_letta(session_id: str, user_message: str) -> str:
    """Send message to a Letta (MemGPT) agent."""
    try:
        resp = httpx.post(
            f"{LETTA_BASE_URL}/v1/agents/{session_id}/messages",
            json={"messages": [{"role": "user", "content": user_message}]},
            timeout=60.0
        )
        resp.raise_for_status()
        data = resp.json()
        messages = data.get("messages", [])
        for m in reversed(messages):
            if m.get("message_type") == "assistant_message":
                return m.get("content", "")
        return str(data)
    except httpx.ConnectError:
        return (
            "⚠ Letta server not running.\n"
            "Start it: `letta server` or `docker run -p 8283:8283 letta/letta`\n"
            "Docs: https://docs.letta.com"
        )
    except Exception as e:
        return f"Letta error: {e}"


def _call_llm(messages: List[Dict], system: str, session_id: str = "") -> str:
    if MEMORY_PROVIDER == "letta":
        user_msg = next((m["content"] for m in reversed(messages) if m["role"] == "user"), "")
        return _call_letta(session_id, user_msg)
    if LLM_PROVIDER == "claude":
        return _call_claude(messages, system)
    return _call_ollama(messages, system)


# ─── Context Builder ────────────────────────────────────────────

def build_context(session_id: str, user_message: str) -> str:
    try:
        project_data = scheduler.get_all_projects_summary()
        delayed = db.get_delayed_tasks()
        upcoming = db.get_upcoming_deadlines(7)

        relevant_memories = memory_search(session_id, user_message)

        parts = [SYSTEM_PROMPT]

        if relevant_memories:
            parts += ["", "=== REMEMBERED CONTEXT ===", relevant_memories]

        parts += ["", "=== LIVE PROJECT DATA ===", project_data]

        if delayed:
            parts.append(f"\n⚠ DELAYED TASKS ({len(delayed)}):")
            for t in delayed[:5]:
                parts.append(f"  - [{t['project_name']}] {t['title']} — due {t['due_date']}")

        if upcoming:
            parts.append(f"\n📅 DEADLINES IN 7 DAYS ({len(upcoming)}):")
            for t in upcoming[:5]:
                parts.append(f"  - [{t['project_name']}] {t['title']} — due {t['due_date']}")

        # When online mode is enabled, augment with a live web search for queries
        # that look like they need current/external information.
        if settings_store.is_online():
            ml = user_message.lower()
            if any(k in ml for k in ["price", "rate", "cost of", "weather", "news", "latest",
                                     "current", "today", "gst", "regulation", "supplier", "market"]):
                results = web_search(user_message)
                if results:
                    parts += ["", "=== LIVE WEB RESULTS (internet on) ===", results]

        return "\n".join(parts)
    except Exception:
        return SYSTEM_PROMPT


# ─── Main Chat Interface ─────────────────────────────────────────

def chat(session_id: str, user_message: str) -> Dict:
    db.save_chat_message(session_id, "user", user_message)

    history = db.get_chat_history(session_id, limit=10)
    messages = [{"role": m["role"], "content": m["content"]} for m in history]

    system = build_context(session_id, user_message)
    reply = _call_llm(messages, system, session_id)

    db.save_chat_message(session_id, "assistant", reply)

    # Store this exchange in the memory provider
    memory_add(session_id, [
        {"role": "user", "content": user_message},
        {"role": "assistant", "content": reply},
    ])

    return {
        "reply": reply,
        "session_id": session_id,
        "suggestions": _suggestions(user_message),
        "memory_provider": MEMORY_PROVIDER,
        "llm_provider": LLM_PROVIDER,
    }


def _suggestions(msg: str) -> List[str]:
    m = msg.lower()
    if any(w in m for w in ["delay", "late", "behind", "overdue"]):
        return ["Show all delayed tasks", "Which project needs urgent attention?", "Suggest recovery plan"]
    if any(w in m for w in ["budget", "cost", "money", "resource", "spend"]):
        return ["Show budget utilization", "Which project is over budget?", "Resource allocation report"]
    if any(w in m for w in ["schedule", "timeline", "gantt", "plan"]):
        return ["This week's schedule", "Critical path analysis", "Upcoming deadlines"]
    if any(w in m for w in ["worker", "labour", "labor", "assign", "team"]):
        return ["Check scheduling conflicts", "Who is free this week?", "Worker allocation report"]
    return [
        "Show project health summary",
        "What tasks are delayed?",
        "Upcoming deadlines this week",
        "Budget utilization report",
    ]


def analyze_project_with_ai(project_id: int) -> str:
    summary = scheduler.generate_schedule_summary(project_id)
    health = scheduler.calculate_project_health(project_id)
    messages = [{
        "role": "user",
        "content": (
            f"Analyze this construction project and give a 5-point action plan:\n\n{summary}\n\n"
            f"Health Score: {health['score']}/100 — Status: {health['status']}"
        )
    }]
    return _call_llm(messages, SYSTEM_PROMPT)


# ─── Info Endpoints ──────────────────────────────────────────────

def get_llm_info() -> dict:
    info = {
        "llm_provider": LLM_PROVIDER,
        "memory_provider": MEMORY_PROVIDER,
        "online": settings_store.is_online(),
    }
    if LLM_PROVIDER == "ollama":
        info.update({"model": OLLAMA_MODEL, "base_url": OLLAMA_BASE_URL, "cost": "Free (local)"})
    else:
        info.update({"model": CLAUDE_MODEL, "cost": "Paid per token"})

    if MEMORY_PROVIDER == "mem0":
        info["memory_details"] = {"backend": "Chroma (local vector DB)", "embedder": OLLAMA_EMBED_MODEL}
    elif MEMORY_PROVIDER == "zep":
        info["memory_details"] = {"backend": "Zep", "url": ZEP_API_URL}
    elif MEMORY_PROVIDER == "letta":
        info["memory_details"] = {"backend": "Letta (MemGPT)", "url": LETTA_BASE_URL}
    else:
        info["memory_details"] = {"backend": "SQLite (simple history)"}

    return info


def list_ollama_models() -> List[str]:
    try:
        resp = httpx.get(f"{OLLAMA_BASE_URL}/api/tags", timeout=5.0)
        resp.raise_for_status()
        return [m["name"] for m in resp.json().get("models", [])]
    except Exception:
        return []
