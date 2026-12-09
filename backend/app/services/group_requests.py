"""Prośby o akceptację admina: tworzenie, opis do wyświetlenia i powiadomienia."""

import uuid

from fastapi import BackgroundTasks, HTTPException, status
from fastapi.responses import JSONResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.models import (
    Expense,
    Group,
    GroupMember,
    GroupRequest,
    GroupRole,
    RequestStatus,
    RequestType,
    Settlement,
    User,
)
from app.schemas.expenses import ExpenseCreateRequest
from app.services.email_service import frontend_link, send_group_request_email
from app.services.notifications import ADMIN_REQUEST_KEYS, wants_email
from app.services.split_engine import ShareSpec, calculate_expense_shares

EXPENSE_REQUEST_TYPES = {
    RequestType.EXPENSE_CREATE,
    RequestType.EXPENSE_UPDATE,
    RequestType.EXPENSE_DELETE,
    RequestType.SETTLEMENT_CREATE,
    RequestType.SETTLEMENT_DELETE,
}
INVITE_REQUEST_TYPES = {RequestType.MEMBER_ADD, RequestType.MEMBER_INVITE}


def needs_approval(group: Group, membership: GroupMember, request_type: RequestType) -> bool:
    """Admin zawsze działa od razu. Zwykły członek potrzebuje akceptacji, gdy grupa ma włączoną flagę."""
    if membership.role == GroupRole.ADMIN:
        return False
    if request_type in EXPENSE_REQUEST_TYPES:
        return group.only_admin_can_edit_expenses
    if request_type in INVITE_REQUEST_TYPES:
        return group.only_admin_can_invite
    return False


def pending_count(db: Session, group_id: uuid.UUID, user_id: uuid.UUID | None = None) -> int:
    """Liczba oczekujących próśb w grupie (opcjonalnie tylko danej osoby)."""
    stmt = select(func.count(GroupRequest.id)).where(
        GroupRequest.group_id == group_id, GroupRequest.status == RequestStatus.PENDING
    )
    if user_id is not None:
        stmt = stmt.where(GroupRequest.requester_id == user_id)
    return int(db.scalar(stmt) or 0)


def _names(db: Session, ids: list[uuid.UUID]) -> dict[uuid.UUID, str]:
    if not ids:
        return {}
    return dict(db.execute(select(User.id, User.name).where(User.id.in_(ids))).all())


# ----------------------------------------------------------------- migawki stanu


def expense_snapshot(db: Session, exp: Expense) -> dict:
    """Pełny stan wydatku w formie JSON: kto płacił, jak podzielono, ile kto jest winien."""
    names = _names(db, [s.user_id for s in exp.shares] + [exp.paid_by_id])
    shares = [
        {
            "user_id": str(s.user_id),
            "name": names.get(s.user_id),
            "weight": s.weight,
            "owed_amount": s.owed_amount,
        }
        for s in exp.shares
    ]
    return {
        "title": exp.title,
        "amount": exp.amount,
        "split_type": exp.split_type.value,
        "paid_by_id": str(exp.paid_by_id),
        "paid_by_name": names.get(exp.paid_by_id),
        "expense_date": exp.expense_date.isoformat() if exp.expense_date else None,
        "shares": sorted(shares, key=lambda x: (x["name"] or "").lower()),
    }


def payload_snapshot(db: Session, payload: dict, fallback_date: str | None = None) -> dict:
    """
    Stan wydatku, jaki powstanie po zatwierdzeniu prośby. Udziały liczymy tym samym
    silnikiem co przy zapisie, więc admin widzi dokładne kwoty, a nie tylko wagi.
    """
    req = ExpenseCreateRequest.model_validate(payload)
    names = _names(db, [s.user_id for s in req.shares] + [req.paid_by_id])
    try:
        calculated = {
            c.user_id: c
            for c in calculate_expense_shares(
                total_amount=req.amount,
                split_type=req.split_type,
                specs=[
                    ShareSpec(
                        user_id=s.user_id,
                        weight=s.weight,
                        exact_amount=s.exact_amount,
                        percentage=s.percentage,
                    )
                    for s in req.shares
                ],
            )
        }
        valid = True
    except ValueError:
        calculated, valid = {}, False

    shares = []
    for s in req.shares:
        c = calculated.get(s.user_id)
        shares.append(
            {
                "user_id": str(s.user_id),
                "name": names.get(s.user_id),
                "weight": c.weight if c else s.weight,
                "owed_amount": c.owed_amount if c else None,
            }
        )
    return {
        "title": req.title.strip(),
        "amount": req.amount,
        "split_type": req.split_type.value,
        "paid_by_id": str(req.paid_by_id),
        "paid_by_name": names.get(req.paid_by_id),
        "expense_date": req.expense_date.isoformat() if req.expense_date else fallback_date,
        "shares": sorted(shares, key=lambda x: (x["name"] or "").lower()),
        "valid": valid,
    }


def settlement_snapshot(db: Session, s: Settlement) -> dict:
    names = _names(db, [s.from_user_id, s.to_user_id])
    return {
        "from_user_id": str(s.from_user_id),
        "from_name": names.get(s.from_user_id),
        "to_user_id": str(s.to_user_id),
        "to_name": names.get(s.to_user_id),
        "amount": s.amount,
        "created_at": s.created_at.isoformat() if s.created_at else None,
    }


def target_snapshot(db: Session, req_group_id: uuid.UUID, request_type: RequestType, target_id) -> dict | None:
    """Obecny stan obiektu, którego dotyczy prośba (None, jeśli nie istnieje)."""
    if target_id is None:
        return None
    if request_type in (RequestType.EXPENSE_UPDATE, RequestType.EXPENSE_DELETE):
        exp = db.get(Expense, target_id)
        if exp is not None and exp.group_id == req_group_id:
            return expense_snapshot(db, exp)
    if request_type == RequestType.SETTLEMENT_DELETE:
        s = db.get(Settlement, target_id)
        if s is not None and s.group_id == req_group_id:
            return settlement_snapshot(db, s)
    return None


def _comparable(snap: dict | None) -> dict | None:
    """Migawka bez imion (imię może się zmienić, a to nie jest zmiana wydatku)."""
    if snap is None:
        return None
    out = {k: v for k, v in snap.items() if k not in ("paid_by_name", "from_name", "to_name", "valid")}
    if "shares" in out:
        out["shares"] = sorted((x["user_id"], x["weight"], x["owed_amount"]) for x in out["shares"])
    return out


def expense_changes(before: dict | None, after: dict | None) -> list[dict]:
    """
    Lista różnic „było → będzie” (pola wydatku i udział każdej osoby).
    Używana w mailu; UI rysuje własną tabelę z before/after.
    """
    if not before or not after:
        return []
    changes: list[dict] = []
    for field in ("title", "amount", "paid_by_name", "split_type"):
        if before.get(field) != after.get(field):
            changes.append({"field": field, "before": before.get(field), "after": after.get(field)})
    if (before.get("expense_date") or "")[:10] != (after.get("expense_date") or "")[:10]:
        changes.append(
            {"field": "expense_date", "before": before.get("expense_date"), "after": after.get("expense_date")}
        )
    old = {x["user_id"]: x for x in before.get("shares", [])}
    new = {x["user_id"]: x for x in after.get("shares", [])}
    for uid in sorted(old.keys() | new.keys(), key=lambda u: ((old.get(u) or new.get(u))["name"] or "").lower()):
        o, n = old.get(uid), new.get(uid)
        if o and n and o["owed_amount"] == n["owed_amount"] and o["weight"] == n["weight"]:
            continue
        changes.append(
            {
                "field": "share",
                "name": (o or n)["name"],
                "before": o["owed_amount"] if o else None,
                "after": n["owed_amount"] if n else None,
            }
        )
    return changes


def describe_request(db: Session, req: GroupRequest) -> dict:
    """
    Dane do wyświetlenia prośby (w UI i w mailu).

    - before: stan przed zmianą. Dla oczekującej prośby to stan BIEŻĄCY (dokładnie to
      zostanie nadpisane po akceptacji), dla rozpatrzonej — migawka z chwili decyzji.
    - after: stan po zmianie (z payloadu, z przeliczonymi udziałami).
    - changed_since_request: obiekt zmienił się od wysłania prośby — admin powinien uważać.
    """
    p = req.payload or {}
    pending = req.status == RequestStatus.PENDING
    d: dict = {"missing": False}

    before = None
    if req.type in (RequestType.EXPENSE_UPDATE, RequestType.EXPENSE_DELETE, RequestType.SETTLEMENT_DELETE):
        if pending:
            before = target_snapshot(db, req.group_id, req.type, req.target_id)
            if before is None:
                d["missing"] = True
            elif req.before_snapshot and _comparable(before) != _comparable(req.before_snapshot):
                d["changed_since_request"] = True
        else:
            before = req.before_snapshot
        d["before"] = before

    if req.type in (RequestType.EXPENSE_CREATE, RequestType.EXPENSE_UPDATE):
        fallback = (before or {}).get("expense_date") if req.type == RequestType.EXPENSE_UPDATE else None
        d["after"] = payload_snapshot(db, p, fallback)

    # Krótkie pola (nagłówek prośby i temat maila)
    if req.type in (RequestType.EXPENSE_CREATE, RequestType.EXPENSE_UPDATE):
        a = d["after"]
        d.update(title=a["title"], amount=a["amount"], paid_by_name=a["paid_by_name"], participants=len(a["shares"]))
    if req.type == RequestType.EXPENSE_UPDATE:
        if before:
            d.update(old_title=before["title"], old_amount=before["amount"])
        d["changes"] = expense_changes(before, d["after"])
    if req.type == RequestType.EXPENSE_DELETE and before:
        d.update(title=before["title"], amount=before["amount"])

    if req.type == RequestType.SETTLEMENT_CREATE:
        ids = [uuid.UUID(p["from_user_id"]), uuid.UUID(p["to_user_id"])]
        names = _names(db, ids)
        d["from_name"], d["to_name"] = names.get(ids[0]), names.get(ids[1])
        d["amount"] = p.get("amount")

    if req.type == RequestType.SETTLEMENT_DELETE and before:
        d.update(from_name=before["from_name"], to_name=before["to_name"], amount=before["amount"])

    if req.type == RequestType.MEMBER_ADD and req.target_id:
        u = db.get(User, req.target_id)
        d["name"] = u.name if u else None
        d["email"] = u.email if u else None

    if req.type == RequestType.MEMBER_INVITE:
        d["email"] = p.get("email")

    return d


def create_request(
    db: Session,
    background_tasks: BackgroundTasks,
    group: Group,
    requester: User,
    request_type: RequestType,
    target_id: uuid.UUID | None = None,
    payload: dict | None = None,
) -> JSONResponse:
    """Zapisuje prośbę, kolejkuje maile do adminów i zwraca 202 Accepted."""
    # Nie dublujemy identycznych oczekujących próśb (np. dwa razy „usuń ten sam wydatek”)
    duplicate_stmt = select(GroupRequest).where(
        GroupRequest.group_id == group.id,
        GroupRequest.requester_id == requester.id,
        GroupRequest.type == request_type,
        GroupRequest.status == RequestStatus.PENDING,
    )
    if target_id is not None:
        duplicate_stmt = duplicate_stmt.where(GroupRequest.target_id == target_id)
    for existing in db.scalars(duplicate_stmt).all():
        if target_id is not None or existing.payload == payload:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={"code": "REQUEST_EXISTS"},
            )

    req = GroupRequest(
        group_id=group.id,
        requester_id=requester.id,
        type=request_type,
        target_id=target_id,
        payload=payload,
        before_snapshot=target_snapshot(db, group.id, request_type, target_id),
    )
    db.add(req)
    db.commit()
    db.refresh(req)

    details = describe_request(db, req)
    admins = db.scalars(
        select(User)
        .join(GroupMember, GroupMember.user_id == User.id)
        .where(GroupMember.group_id == group.id, GroupMember.role == GroupRole.ADMIN)
    ).all()
    for admin in admins:
        if not wants_email(admin, ADMIN_REQUEST_KEYS[request_type]):
            continue  # admin wyłączył maile o tym typie próśb (prośbę i tak widzi w grupie)
        background_tasks.add_task(
            send_group_request_email,
            admin.email,
            requester.name,
            group.name,
            group.currency,
            request_type.value,
            details,
            frontend_link(f"/groups/{group.id}?tab=requests", admin.locale),
            admin.locale,
        )

    return JSONResponse(
        status_code=status.HTTP_202_ACCEPTED,
        content={"status": "pending_approval", "request_id": str(req.id)},
    )
