"""
Akcje na grupie (wydatki, spłaty, członkowie, zaproszenia) wydzielone z endpointów.

Każda akcja ma dwie fazy:
  validate_*  -> sprawdza, czy akcję da się wykonać (rzuca HTTPException, jeśli nie),
  apply_*     -> wykonuje ją (bez commita — commit robi wywołujący).

Dzięki temu ta sama logika działa:
  - od razu, gdy akcję wykonuje admin (albo grupa nie wymaga akceptacji),
  - przy tworzeniu prośby (tylko validate, żeby admin nie dostawał bezsensownych próśb),
  - przy zatwierdzaniu prośby (validate + apply jeszcze raz, bo grupa mogła się zmienić).
"""

import uuid
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.models.models import (
    Expense,
    ExpenseShare,
    Friendship,
    FriendshipStatus,
    GroupMember,
    GroupRole,
    Invitation,
    InvitationStatus,
    InvitationType,
    Settlement,
    User,
)
from app.schemas.expenses import ExpenseCreateRequest, SettlementCreateRequest
from app.services.split_engine import CalculatedShare, ShareSpec, calculate_expense_shares

INVITATION_TTL_DAYS = 7


def _bad_request(detail: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=detail)


def get_group_member_ids(db: Session, group_id: uuid.UUID) -> set[uuid.UUID]:
    return set(db.scalars(select(GroupMember.user_id).where(GroupMember.group_id == group_id)).all())


def get_accepted_friend_ids(db: Session, user_id: uuid.UUID) -> set[uuid.UUID]:
    rows = db.scalars(
        select(Friendship).where(
            Friendship.status == FriendshipStatus.ACCEPTED,
            or_(Friendship.sender_id == user_id, Friendship.receiver_id == user_id),
        )
    ).all()
    return {r.receiver_id if r.sender_id == user_id else r.sender_id for r in rows}


# --------------------------------------------------------------------------- wydatki


def get_expense(db: Session, group_id: uuid.UUID, expense_id: uuid.UUID) -> Expense:
    expense = db.scalar(select(Expense).where(Expense.id == expense_id, Expense.group_id == group_id))
    if not expense:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Expense not found")
    return expense


def validate_expense(
    db: Session,
    group_id: uuid.UUID,
    payload: ExpenseCreateRequest,
    existing: Expense | None = None,
) -> list[CalculatedShare]:
    allowed = get_group_member_ids(db, group_id)
    if existing is not None:
        # Przy edycji dopuszczamy osoby, które już były w wydatku (nawet jeśli opuściły grupę)
        allowed |= {s.user_id for s in existing.shares} | {existing.paid_by_id}

    if payload.paid_by_id not in allowed:
        raise _bad_request("Payer must be a member of this group")
    if any(s.user_id not in allowed for s in payload.shares):
        raise _bad_request("All participants must be members of this group")

    try:
        return calculate_expense_shares(
            total_amount=payload.amount,
            split_type=payload.split_type,
            specs=[
                ShareSpec(
                    user_id=s.user_id,
                    weight=s.weight,
                    exact_amount=s.exact_amount,
                    percentage=s.percentage,
                )
                for s in payload.shares
            ],
        )
    except ValueError as exc:
        raise _bad_request(str(exc))


def _add_shares(db: Session, expense_id: uuid.UUID, calculated: list[CalculatedShare]) -> None:
    for item in calculated:
        db.add(
            ExpenseShare(
                expense_id=expense_id,
                user_id=item.user_id,
                weight=item.weight,
                owed_amount=item.owed_amount,
            )
        )


def apply_expense_create(db: Session, group_id: uuid.UUID, payload: ExpenseCreateRequest) -> uuid.UUID:
    calculated = validate_expense(db, group_id, payload)
    expense = Expense(
        group_id=group_id,
        title=payload.title.strip(),
        amount=payload.amount,
        split_type=payload.split_type,
        paid_by_id=payload.paid_by_id,
        expense_date=payload.expense_date or datetime.now(timezone.utc),
        refund_account=payload.refund.account if payload.refund else None,
        refund_blik_phone=payload.refund.blik_phone if payload.refund else None,
    )
    db.add(expense)
    db.flush()
    _add_shares(db, expense.id, calculated)
    return expense.id


def apply_expense_update(
    db: Session, group_id: uuid.UUID, expense_id: uuid.UUID, payload: ExpenseCreateRequest
) -> uuid.UUID:
    expense = get_expense(db, group_id, expense_id)
    calculated = validate_expense(db, group_id, payload, existing=expense)

    expense.title = payload.title.strip()
    expense.amount = payload.amount
    expense.split_type = payload.split_type
    expense.paid_by_id = payload.paid_by_id
    expense.refund_account = payload.refund.account if payload.refund else None
    expense.refund_blik_phone = payload.refund.blik_phone if payload.refund else None
    if payload.expense_date is not None:
        expense.expense_date = payload.expense_date

    # Usuwamy stare udziały i flushujemy przed wstawieniem nowych (unikalność expense_id + user_id)
    expense.shares.clear()
    db.flush()
    _add_shares(db, expense.id, calculated)
    return expense.id


def apply_expense_delete(db: Session, group_id: uuid.UUID, expense_id: uuid.UUID) -> None:
    db.delete(get_expense(db, group_id, expense_id))


# --------------------------------------------------------------------------- spłaty


def get_settlement(db: Session, group_id: uuid.UUID, settlement_id: uuid.UUID) -> Settlement:
    settlement = db.scalar(
        select(Settlement).where(Settlement.id == settlement_id, Settlement.group_id == group_id)
    )
    if not settlement:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Settlement not found")
    return settlement


def validate_settlement(db: Session, group_id: uuid.UUID, payload: SettlementCreateRequest) -> None:
    if payload.from_user_id == payload.to_user_id:
        raise _bad_request("Cannot record a settlement with yourself")
    member_ids = get_group_member_ids(db, group_id)
    if payload.from_user_id not in member_ids or payload.to_user_id not in member_ids:
        raise _bad_request("Both users must be group members")


def apply_settlement_create(db: Session, group_id: uuid.UUID, payload: SettlementCreateRequest) -> uuid.UUID:
    validate_settlement(db, group_id, payload)
    settlement = Settlement(
        group_id=group_id,
        from_user_id=payload.from_user_id,
        to_user_id=payload.to_user_id,
        amount=payload.amount,
    )
    db.add(settlement)
    db.flush()
    return settlement.id


def apply_settlement_delete(db: Session, group_id: uuid.UUID, settlement_id: uuid.UUID) -> None:
    db.delete(get_settlement(db, group_id, settlement_id))


# --------------------------------------------------------------------------- członkowie


def validate_member_add(
    db: Session, group_id: uuid.UUID, user_id: uuid.UUID, inviter_id: uuid.UUID
) -> None:
    if user_id not in get_accepted_friend_ids(db, inviter_id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only add accepted friends directly",
        )
    exists = db.scalar(
        select(GroupMember).where(GroupMember.group_id == group_id, GroupMember.user_id == user_id)
    )
    if exists:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="User is already in this group")


def apply_member_add(db: Session, group_id: uuid.UUID, user_id: uuid.UUID, inviter_id: uuid.UUID) -> None:
    validate_member_add(db, group_id, user_id, inviter_id)
    db.add(GroupMember(group_id=group_id, user_id=user_id, role=GroupRole.MEMBER))


def validate_invite(db: Session, group_id: uuid.UUID, email: str) -> None:
    existing_member = db.scalar(
        select(GroupMember)
        .join(User, GroupMember.user_id == User.id)
        .where(GroupMember.group_id == group_id, User.email == email)
    )
    if existing_member:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="User with this email is already a member",
        )
    existing_invite = db.scalar(
        select(Invitation).where(
            Invitation.group_id == group_id,
            Invitation.email == email,
            Invitation.status == InvitationStatus.PENDING,
            Invitation.expires_at > datetime.now(timezone.utc),
        )
    )
    if existing_invite:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Pending invitation already exists for this email",
        )


def apply_invite(db: Session, group_id: uuid.UUID, email: str, inviter_id: uuid.UUID) -> Invitation:
    validate_invite(db, group_id, email)
    inv = Invitation(
        email=email,
        type=InvitationType.GROUP,
        group_id=group_id,
        inviter_id=inviter_id,
        expires_at=datetime.now(timezone.utc) + timedelta(days=INVITATION_TTL_DAYS),
    )
    db.add(inv)
    db.flush()
    return inv
