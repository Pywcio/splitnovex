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
from app.services.email_service import frontend_link, send_group_request_email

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


def describe_request(db: Session, req: GroupRequest) -> dict:
    """
    Dane do wyświetlenia prośby (w UI i w mailu): tytuły, kwoty, imiona.
    Dla zmian/usunięć pokazujemy też obecny stan obiektu, żeby admin widział różnicę.
    """
    p = req.payload or {}
    d: dict = {"missing": False}

    if req.type in (RequestType.EXPENSE_CREATE, RequestType.EXPENSE_UPDATE):
        d["title"] = p.get("title")
        d["amount"] = p.get("amount")
        payer = p.get("paid_by_id")
        names = _names(db, [uuid.UUID(payer)] if payer else [])
        d["paid_by_name"] = names.get(uuid.UUID(payer)) if payer else None
        d["participants"] = len(p.get("shares") or [])

    if req.type in (RequestType.EXPENSE_UPDATE, RequestType.EXPENSE_DELETE):
        exp = db.get(Expense, req.target_id) if req.target_id else None
        if exp is None or exp.group_id != req.group_id:
            d["missing"] = True
        else:
            d["old_title"] = exp.title
            d["old_amount"] = exp.amount
            if req.type == RequestType.EXPENSE_DELETE:
                d["title"], d["amount"] = exp.title, exp.amount

    if req.type == RequestType.SETTLEMENT_CREATE:
        ids = [uuid.UUID(p["from_user_id"]), uuid.UUID(p["to_user_id"])]
        names = _names(db, ids)
        d["from_name"], d["to_name"] = names.get(ids[0]), names.get(ids[1])
        d["amount"] = p.get("amount")

    if req.type == RequestType.SETTLEMENT_DELETE:
        s = db.get(Settlement, req.target_id) if req.target_id else None
        if s is None or s.group_id != req.group_id:
            d["missing"] = True
        else:
            names = _names(db, [s.from_user_id, s.to_user_id])
            d["from_name"], d["to_name"] = names.get(s.from_user_id), names.get(s.to_user_id)
            d["amount"] = s.amount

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
