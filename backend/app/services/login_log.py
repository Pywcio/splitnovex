"""
Zapis logowań i rejestracji (IP + przeglądarka) — przechowywany 90 dni.

IP: backend jest dostępny tylko przez Caddy (port związany z 127.0.0.1), a Caddy
nadpisuje X-Forwarded-For prawdziwym adresem klienta. Uvicorn (--proxy-headers)
wstawia go do request.client.host — klient nie może go podrobić.
"""

from datetime import datetime, timedelta, timezone

from fastapi import Request
from sqlalchemy import delete
from sqlalchemy.orm import Session

from app.models.models import LoginEvent, User

LOGIN_EVENTS_RETENTION_DAYS = 90


def client_ip(request: Request) -> str | None:
    return request.client.host if request.client else None


def record_login(db: Session, request: Request, user: User, event: str) -> None:
    """Zapisuje zdarzenie i przy okazji usuwa wpisy starsze niż okres przechowywania."""
    cutoff = datetime.now(timezone.utc) - timedelta(days=LOGIN_EVENTS_RETENTION_DAYS)
    db.execute(delete(LoginEvent).where(LoginEvent.created_at < cutoff))
    db.add(
        LoginEvent(
            user_id=user.id,
            event=event,
            ip=(client_ip(request) or "")[:45] or None,
            user_agent=(request.headers.get("user-agent") or "")[:300] or None,
        )
    )
    db.commit()
