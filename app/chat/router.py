from __future__ import annotations
import os, smtplib, uuid, sqlite3, json as _json
from datetime import datetime, timezone, timedelta
from pathlib import Path
from typing import Any
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from fastapi import APIRouter, Query
from pydantic import BaseModel
from app.chat.llm_chat import chat
from app.konfigurator.state_machine import nova_seja, naslednji_korak, konf_v_besedilo

router = APIRouter(prefix="/chat", tags=["chat"])
admin_router = APIRouter(tags=["admin"])

_sessions: dict[str, dict] = {}
_conversations: list[dict] = []
_inquiries: list[dict] = []
_MAX_STORED = 5000

ADMIN_EMAIL = os.getenv("ADMIN_EMAIL", "")
SMTP_HOST = os.getenv("SMTP_HOST", "")
SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
SMTP_USER = os.getenv("SMTP_USER", "")
SMTP_PASS = os.getenv("SMTP_PASS", "")
FROM_EMAIL = os.getenv("FROM_EMAIL", SMTP_USER)


class ChatRequest(BaseModel):
    message: str
    session_id: str | None = None

class ChatResponse(BaseModel):
    reply: str
    session_id: str

class InquiryRequest(BaseModel):
    ime: str
    telefon: str
    email: str
    sporocilo: str | None = None
    tip: str | None = None


def _send_email(to: str, subject: str, html: str) -> bool:
    if not SMTP_HOST or not SMTP_USER or not to:
        print(f"[email] SMTP ni konfiguriran — preskočeno")
        return False
    try:
        msg = MIMEMultipart("alternative")
        msg["Subject"] = subject
        msg["From"] = FROM_EMAIL
        msg["To"] = to
        msg.attach(MIMEText(html, "html", "utf-8"))
        with smtplib.SMTP(SMTP_HOST, SMTP_PORT) as s:
            s.starttls()
            s.login(SMTP_USER, SMTP_PASS)
            s.sendmail(FROM_EMAIL, to, msg.as_string())
        return True
    except Exception as e:
        print(f"[email] Napaka: {e}")
        return False


_DB_PATH = Path(__file__).parent.parent.parent / "marles.db"

def _get_session(session_id: str | None) -> tuple[str, dict]:
    if session_id and session_id in _sessions:
        return session_id, _sessions[session_id]
    new_id = session_id or str(uuid.uuid4())
    _sessions[new_id] = {"history": [], "started": datetime.now(timezone.utc).isoformat(), "konf": None}
    return new_id, _sessions[new_id]

def _log_konf_event(session_id: str, event_type: str, korak: int, odgovor: str) -> None:
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
    try:
        with sqlite3.connect(_DB_PATH) as conn:
            conn.execute(
                "INSERT INTO konf_events (session_id,event_type,korak,odgovor,created_at) VALUES (?,?,?,?,?)",
                (session_id, event_type, korak, odgovor, ts)
            )
            conn.commit()
    except Exception:
        pass


def _log_conversation(session_id: str, user_msg: str, bot_reply: str) -> None:
    global _conversations
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
    _conversations.append({"session_id": session_id, "user_message": user_msg, "bot_response": bot_reply, "created_at": ts})
    if len(_conversations) > _MAX_STORED:
        _conversations = _conversations[-_MAX_STORED:]


@router.post("", response_model=ChatResponse)
async def chat_endpoint(payload: ChatRequest) -> ChatResponse:
    session_id, session = _get_session(payload.session_id)
    message = payload.message.strip()
    konf = session.get("konf")
    konf_ctx = konf_v_besedilo(konf) if konf else ""
    result = chat(message=message, history=session["history"], konf_context=konf_ctx)
    session["history"].append({"role": "user", "content": message})
    session["history"].append({"role": "assistant", "content": result["reply"]})
    if len(session["history"]) > 20:
        session["history"] = session["history"][-20:]
    _log_conversation(session_id, message, result["reply"])
    return ChatResponse(reply=result["reply"], session_id=session_id)


@router.post("/inquiry")
async def submit_inquiry(payload: InquiryRequest):
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
    _inquiries.append({"ime": payload.ime, "telefon": payload.telefon, "email": payload.email,
                        "tip": payload.tip or "-", "sporocilo": payload.sporocilo or "-", "created_at": ts})

    admin_html = f"""
    <html><body style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
    <div style="background:#F7941D;padding:24px;border-radius:8px 8px 0 0;">
      <h2 style="color:#fff;margin:0;">Novo povprasevanje — Marles Hise</h2>
      <p style="color:rgba(255,255,255,0.9);margin:4px 0 0;">{ts} UTC</p>
    </div>
    <div style="background:#f8f9fa;padding:24px;border:1px solid #e0e0e0;border-radius:0 0 8px 8px;">
      <table style="width:100%;border-collapse:collapse;">
        <tr><td style="padding:8px 0;color:#666;width:140px;"><b>Ime</b></td><td>{payload.ime}</td></tr>
        <tr><td style="padding:8px 0;color:#666;"><b>Telefon</b></td><td><a href="tel:{payload.telefon}" style="color:#F7941D;">{payload.telefon}</a></td></tr>
        <tr><td style="padding:8px 0;color:#666;"><b>Email</b></td><td><a href="mailto:{payload.email}" style="color:#F7941D;">{payload.email}</a></td></tr>
        <tr><td style="padding:8px 0;color:#666;"><b>Tip</b></td><td>{payload.tip or "-"}</td></tr>
        <tr><td style="padding:8px 0;color:#666;vertical-align:top;"><b>Sporocilo</b></td><td>{payload.sporocilo or "-"}</td></tr>
      </table>
    </div>
    </body></html>"""
    _send_email(ADMIN_EMAIL, f"Povprasevanje Marles Hise: {payload.ime}", admin_html)

    confirm_html = f"""
    <html><body style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
    <div style="background:#F7941D;padding:24px;border-radius:8px 8px 0 0;">
      <h2 style="color:#fff;margin:0;">Hvala za povprasevanje, {payload.ime}!</h2>
      <p style="color:rgba(255,255,255,0.9);margin:4px 0 0;">Marles Hise — Vas dom, vasa zgodba</p>
    </div>
    <div style="background:#f8f9fa;padding:24px;border:1px solid #e0e0e0;border-radius:0 0 8px 8px;">
      <p>Prejeli smo vase povprasevanje. Nasa ekipa vas bo kontaktirala v najkrajsem moznem casu.</p>
      <div style="background:#F7941D;color:#fff;padding:16px;border-radius:8px;margin:20px 0;">
        <b>Nasi kontakti:</b><br>
        Maribor: 02 429 45 00 (pon do pet 7:30 do 15:30)<br>
        Ljubljana: 08 205 28 51 (pon do pet 9:00 do 17:00)<br>
        Email: info@marles.com<br>
        Povprasevanje: marles.com/povprasevanje
      </div>
      <p style="color:#999;font-size:12px;">Marles Hiše Maribor d.o.o. · Limbuška cesta 2, 2341 Limbuš</p>
    </div>
    </body></html>"""
    _send_email(payload.email, "Potrditev povprasevanja — Marles Hise", confirm_html)
    return {"ok": True}


class KonfiguratorKorakRequest(BaseModel):
    session_id: str | None = None
    korak_stevilka: int
    korak_odgovor: Any


@router.post("/konfigurator/start")
async def start_konfigurator(payload: ChatRequest):
    session_id, session = _get_session(payload.session_id)
    session["konf"] = nova_seja()
    _log_konf_event(session_id, "start", 1, "")
    return {"ok": True, "konf": session["konf"], "session_id": session_id}


@router.post("/konfigurator/korak")
async def konfigurator_korak(payload: KonfiguratorKorakRequest):
    session_id, session = _get_session(payload.session_id)
    konf = session.get("konf") or nova_seja()
    konf = naslednji_korak(konf, payload.korak_odgovor)
    session["konf"] = konf
    _log_konf_event(session_id, "korak", payload.korak_stevilka, str(payload.korak_odgovor))
    return {"ok": True, "konf": konf, "session_id": session_id}


class LeadRequest(BaseModel):
    session_id: str | None = None
    ime: str
    priimek: str
    telefon: str
    email: str
    tip_osebe: str = "fizicna"
    odgovori: dict = {}
    modeli: list = []
    pot: str = "tipska"


@router.post("/lead")
async def submit_lead(payload: LeadRequest):
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")

    with sqlite3.connect(_DB_PATH) as conn:
        conn.execute(
            """INSERT INTO konf_leads (session_id,ime,priimek,telefon,email,tip_osebe,odgovori,modeli,created_at)
            VALUES (?,?,?,?,?,?,?,?,?)""",
            (payload.session_id or "", payload.ime, payload.priimek, payload.telefon, payload.email,
             payload.tip_osebe, _json.dumps(payload.odgovori, ensure_ascii=False),
             _json.dumps(payload.modeli), ts)
        )
        conn.commit()

    # Email z briefom
    od = payload.odgovori
    modeli_str = " · ".join(payload.modeli) if payload.modeli else "(ni ujemanja)"
    brief = f"""
<html><body style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
<div style="background:#F7941D;padding:20px;border-radius:8px 8px 0 0;">
  <h2 style="color:#fff;margin:0;">Konfigurator — Povpraševanje</h2>
  <p style="color:rgba(255,255,255,0.9);margin:4px 0 0;">{ts} UTC</p>
</div>
<div style="background:#f8f9fa;padding:20px;border:1px solid #e0e0e0;border-radius:0 0 8px 8px;">
  <table style="width:100%;border-collapse:collapse;">
    <tr><td style="padding:6px 0;color:#666;width:160px;"><b>Ime in priimek</b></td><td>{payload.ime} {payload.priimek}</td></tr>
    <tr><td style="padding:6px 0;color:#666;"><b>Telefon</b></td><td><a href="tel:{payload.telefon}" style="color:#F7941D;">{payload.telefon}</a></td></tr>
    <tr><td style="padding:6px 0;color:#666;"><b>E-pošta</b></td><td><a href="mailto:{payload.email}" style="color:#F7941D;">{payload.email}</a></td></tr>
    <tr><td style="padding:6px 0;color:#666;"><b>Tip osebe</b></td><td>{payload.tip_osebe}</td></tr>
    <tr><td style="padding:6px 0;color:#666;"><b>Namen</b></td><td>{od.get(1, "-")}</td></tr>
    <tr><td style="padding:6px 0;color:#666;"><b>Spalnice</b></td><td>{od.get(2, "-")}</td></tr>
    <tr><td style="padding:6px 0;color:#666;"><b>Velikost</b></td><td>{od.get(3, "-")}</td></tr>
    <tr><td style="padding:6px 0;color:#666;"><b>Streha</b></td><td>{od.get(4, "-")}</td></tr>
    <tr><td style="padding:6px 0;color:#666;"><b>Želje</b></td><td>{", ".join(od.get(5, [])) if od.get(5) else "-"}</td></tr>
    <tr><td style="padding:6px 0;color:#666;"><b>Paket</b></td><td>{od.get(6, "-")}</td></tr>
    <tr><td style="padding:6px 0;color:#666;"><b>Stanje projekta</b></td><td>{od.get(7, "-")}</td></tr>
    <tr><td style="padding:6px 0;color:#666;vertical-align:top;"><b>Priporočeni modeli</b></td><td><b>{modeli_str}</b></td></tr>
  </table>
</div>
</body></html>"""

    lead_email = os.getenv("LEAD_EMAIL", "") or ADMIN_EMAIL
    _send_email(lead_email, f"Konfigurator povpraševanje: {payload.ime} {payload.priimek} · {modeli_str}", brief)

    return {"ok": True}


@admin_router.get("/api/admin/conversations")
def get_conversations(hours: int = Query(default=24)):
    cutoff = (datetime.now(timezone.utc) - timedelta(hours=hours)).strftime("%Y-%m-%d %H:%M:%S")
    filtered = [c for c in _conversations if c.get("created_at", "") >= cutoff]
    return {"conversations": filtered, "total": len(filtered)}

@admin_router.get("/api/admin/inquiries")
def get_inquiries():
    return {"inquiries": _inquiries, "total": len(_inquiries)}
