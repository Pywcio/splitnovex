from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_verified_user
from app.api.v1.groups import _build_invite_response
from app.core.database import get_db
from app.models.models import (
    GroupMember,
    GroupRole,
    Invitation,
    InvitationStatus,
    InvitationType,
    User,
)
from app.schemas.groups import InvitationResponse

router = APIRouter(prefix="/invitations", tags=["Invitations"])


@router.get("/incoming", response_model=list[InvitationResponse])
def list_incoming_invitations(
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    rows = db.scalars(
        select(Invitation)
        .options(joinedload(Invitation.inviter), joinedload(Invitation.group))
        .where(
            Invitation.email == current_user.email,
            Invitation.status == InvitationStatus.PENDING,
            Invitation.expires_at > now,
        )
        .order_by(Invitation.created_at.desc())
    ).all()
    return [_build_invite_response(inv) for inv in rows]


@router.get("/{token}", response_model=InvitationResponse)
def preview_invitation(token: str, db: Session = Depends(get_db)):
    inv = db.scalar(
        select(Invitation)
        .options(joinedload(Invitation.inviter), joinedload(Invitation.group))
        .where(Invitation.token == token)
    )
    if not inv:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Invitation not found",
        )
    if inv.status == InvitationStatus.PENDING and inv.expires_at <= datetime.now(timezone.utc):
        inv.status = InvitationStatus.EXPIRED
        db.commit()
    return _build_invite_response(inv)


@router.post("/{token}/accept")
def accept_invitation(
    token: str,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    inv = db.scalar(select(Invitation).where(Invitation.token == token))
    if not inv:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Invitation not found")

    if inv.status != InvitationStatus.PENDING:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invitation is no longer active")

    if inv.expires_at <= datetime.now(timezone.utc):
        inv.status = InvitationStatus.EXPIRED
        db.commit()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invitation has expired")

    if inv.email != current_user.email:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This invitation was sent to a different email address",
        )

    if inv.type == InvitationType.GROUP and inv.group_id:
        already_member = db.scalar(
            select(GroupMember).where(
                GroupMember.group_id == inv.group_id,
                GroupMember.user_id == current_user.id,
            )
        )
        if not already_member:
            db.add(
                GroupMember(
                    group_id=inv.group_id,
                    user_id=current_user.id,
                    role=GroupRole.MEMBER,
                )
            )

    inv.status = InvitationStatus.ACCEPTED
    db.commit()
    return {"status": "accepted", "group_id": str(inv.group_id) if inv.group_id else None}


@router.post("/{token}/decline")
def decline_invitation(
    token: str,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    inv = db.scalar(select(Invitation).where(Invitation.token == token))
    if not inv or inv.status != InvitationStatus.PENDING:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pending invitation not found")

    if inv.email != current_user.email:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This invitation was sent to a different email address",
        )

    inv.status = InvitationStatus.DECLINED
    db.commit()
    return {"status": "declined"}