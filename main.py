from pathlib import Path
import os
import sqlite3
from dotenv import load_dotenv
load_dotenv(dotenv_path=Path(__file__).resolve().parent / ".env")

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles
from app.chat.router import router as chat_router, admin_router
from app.rag.search import load_knowledge
from app.konfigurator.state_machine import nova_seja, naslednji_korak, KORAKI, konf_v_besedilo

app = FastAPI(title="Marles Hiše AI", version="1.0.0")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_credentials=True, allow_methods=["*"], allow_headers=["*"])

static_dir = Path(__file__).parent / "static"
if static_dir.exists():
    app.mount("/static", StaticFiles(directory=str(static_dir)), name="static")

_DB_PATH = Path(__file__).parent / "marles.db"

def _init_db():
    with sqlite3.connect(_DB_PATH) as conn:
        conn.execute("""CREATE TABLE IF NOT EXISTS konf_events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            session_id TEXT, event_type TEXT, korak INTEGER,
            odgovor TEXT, created_at TEXT
        )""")
        conn.execute("""CREATE TABLE IF NOT EXISTS konf_leads (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            session_id TEXT, ime TEXT, priimek TEXT,
            telefon TEXT, email TEXT, tip_osebe TEXT,
            odgovori TEXT, modeli TEXT, created_at TEXT
        )""")
        conn.commit()

@app.on_event("startup")
def startup():
    kb_path = Path(__file__).parent / "knowledge.jsonl"
    count = load_knowledge(kb_path)
    print(f"[startup] Marles Hiše AI — {count} knowledge chunks loaded")
    _init_db()
    print(f"[startup] SQLite DB inicializiran: {_DB_PATH}")

@app.get("/health")
def health():
    return {"status": "ok", "version": "v1"}

@app.get("/", response_class=HTMLResponse)
def home():
    widget_html = static_dir / "widget.html"
    if widget_html.exists():
        return widget_html.read_text(encoding="utf-8")
    return "<h1>Marles Hiše AI</h1>"

app.include_router(chat_router)
app.include_router(admin_router)

@app.get("/api/admin/konf-events")
def get_konf_events(limit: int = 100):
    try:
        with sqlite3.connect(_DB_PATH) as conn:
            conn.row_factory = sqlite3.Row
            rows = conn.execute(
                "SELECT * FROM konf_events ORDER BY id DESC LIMIT ?", (limit,)
            ).fetchall()
        return {"events": [dict(r) for r in rows], "total": len(rows)}
    except Exception as e:
        return {"events": [], "total": 0, "error": str(e)}

@app.get("/api/admin/konf-leads")
def get_konf_leads(limit: int = 100):
    try:
        with sqlite3.connect(_DB_PATH) as conn:
            conn.row_factory = sqlite3.Row
            rows = conn.execute(
                "SELECT * FROM konf_leads ORDER BY id DESC LIMIT ?", (limit,)
            ).fetchall()
        return {"leads": [dict(r) for r in rows], "total": len(rows)}
    except Exception as e:
        return {"leads": [], "total": 0, "error": str(e)}

if __name__ == "__main__":
    import uvicorn
    port = int(os.environ.get("PORT", 8001))
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=True)
