import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_verified_user
from app.api.v1.groups import _queue_invitation_emails, _require_admin, _require_group_membership
from app.core.database import get_db
from app.models.models import (
    Group,
    GroupRequest,
    GroupRole,
    RequestStatus,
    RequestType,
    User,
)
from app.schemas.expenses import ExpenseCreateRequest, SettlementCreateRequest
from app.schemas.friends import FriendUser
from app.schemas.groups import GroupRequestResponse
from app.services import group_actions as actions
from app.services.group_requests import describe_request, target_snapshot

router = APIRouter(prefix="/groups/{group_id}/requests", tags=["Group requests"])


def _serialize(db: Session, req: GroupRequest) -> GroupRequestResponse:
    return GroupRequestResponse(
        id=req.id,
        type=req.type,
        status=req.status,
        requester=FriendUser.model_validate(req.requester),
        target_id=req.target_id,
        payload=req.payload,
        details=describe_request(db, req),
        created_at=req.created_at,
        resolved_at=req.resolved_at,
        resolved_by=FriendUser.model_validate(req.resolved_by) if req.resolved_by else None,
    )


def _get_request(db: Session, group_id: uuid.UUID, request_id: uuid.UUID) -> GroupRequest:
    req = db.scalar(
        select(GroupRequest)
        .options(joinedload(GroupRequest.requester), joinedload(GroupRequest.resolved_by))
        .where(GroupRequest.id == request_id, GroupRequest.group_id == group_id)
    )
    if not req:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Request not found")
    if req.status != RequestStatus.PENDING:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": "REQUEST_ALREADY_RESOLVED", "status": req.status.value},
        )
    return req


def _resolve(db: Session, req: GroupRequest, new_status: RequestStatus, user: User, snapshot=None) -> None:
    # Zamrażamy stan obiektu z chwili decyzji, żeby historia pokazywała, co było przed zmianą.
    # (Jeśli obiektu już nie ma, zostaje migawka z chwili wysłania prośby.)
    if snapshot is None:
        snapshot = target_snapshot(db, req.group_id, req.type, req.target_id)
    if snapshot is not None:
        req.before_snapshot = snapshot
    req.status = new_status
    req.resolved_at = datetime.now(timezone.utc)
    req.resolved_by_id = user.id


@router.get("", response_model=list[GroupRequestResponse])
def list_requests(
    group_id: uuid.UUID,
    only_pending: bool = Query(default=False),
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    """Admin widzi wszystkie prośby w grupie, zwykły członek tylko swoje."""
    membership = _require_group_membership(db, group_id, current_user.id)
    stmt = (
        select(GroupRequest)
        .options(joinedload(GroupRequest.requester), joinedload(GroupRequest.resolved_by))
        .where(GroupRequest.group_id == group_id)
        .order_by(GroupRequest.created_at.desc())
        .limit(100)
    )
    if membership.role != GroupRole.ADMIN:
        stmt = stmt.where(GroupRequest.requester_id == current_user.id)
    if only_pending:
        stmt = stmt.where(GroupRequest.status == RequestStatus.PENDING)
    return [_serialize(db, r) for r in db.scalars(stmt).all()]


@router.post("/{request_id}/approve", response_model=GroupRequestResponse)
def approve_request(
    group_id: uuid.UUID,
    request_id: uuid.UUID,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    _require_admin(_require_group_membership(db, group_id, current_user.id))
    req = _get_request(db, group_id, request_id)
    p = req.payload or {}
    # Stan sprzed zmiany trzeba złapać PRZED wykonaniem akcji
    snapshot = target_snapshot(db, group_id, req.type, req.target_id)

    # Wykonujemy akcję tą samą logiką co zwykłe endpointy. Walidacja leci od nowa,
    # bo od wysłania prośby grupa mogła się zmienić (ktoś odszedł, wydatek usunięto...).
    try:
        if req.type == RequestType.EXPENSE_CREATE:
            actions.apply_expense_create(db, group_id, ExpenseCreateRequest.model_validate(p))
        elif req.type == RequestType.EXPENSE_UPDATE:
            actions.apply_expense_update(db, group_id, req.target_id, ExpenseCreateRequest.model_validate(p))
        elif req.type == RequestType.EXPENSE_DELETE:
            actions.apply_expense_delete(db, group_id, req.target_id)
        elif req.type == RequestType.SETTLEMENT_CREATE:
            actions.apply_settlement_create(db, group_id, SettlementCreateRequest.model_validate(p))
        elif req.type == RequestType.SETTLEMENT_DELETE:
            actions.apply_settlement_delete(db, group_id, req.target_id)
        elif req.type == RequestType.MEMBER_ADD:
            actions.apply_member_add(db, group_id, req.target_id, req.requester_id)
        elif req.type == RequestType.MEMBER_INVITE:
            inv = actions.apply_invite(db, group_id, p["email"], req.requester_id)
            group = db.get(Group, group_id)
            # Mail z zaproszeniem wychodzi w imieniu osoby, która zaproponowała zaproszenie
            _queue_invitation_emails(db, background_tasks, [inv], req.requester, group.name)
    except HTTPException as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": "REQUEST_NO_LONGER_VALID", "reason": exc.detail},
        )

    _resolve(db, req, RequestStatus.APPROVED, current_user, snapshot)
    db.commit()
    return _serialize(db, _get_request_any(db, req.id))


@router.post("/{request_id}/reject", response_model=GroupRequestResponse)
def reject_request(
    group_id: uuid.UUID,
    request_id: uuid.UUID,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    _require_admin(_require_group_membership(db, group_id, current_user.id))
    req = _get_request(db, group_id, request_id)
    _resolve(db, req, RequestStatus.REJECTED, current_user)
    db.commit()
    return _serialize(db, _get_request_any(db, req.id))


@router.post("/{request_id}/cancel", response_model=GroupRequestResponse)
def cancel_request(
    group_id: uuid.UUID,
    request_id: uuid.UUID,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    """Autor może wycofać swoją oczekującą prośbę."""
    _require_group_membership(db, group_id, current_user.id)
    req = _get_request(db, group_id, request_id)
    if req.requester_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not your request")
    _resolve(db, req, RequestStatus.CANCELLED, current_user)
    db.commit()
    return _serialize(db, _get_request_any(db, req.id))


def _get_request_any(db: Session, request_id: uuid.UUID) -> GroupRequest:
    return db.scalar(
        select(GroupRequest)
        .options(joinedload(GroupRequest.requester), joinedload(GroupRequest.resolved_by))
        .where(GroupRequest.id == request_id)
    )
