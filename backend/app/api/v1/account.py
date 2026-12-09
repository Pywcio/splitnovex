"""
Ustawienia konta: zmiana e-maila i hasła (z potwierdzeniem kodem z maila),
powiadomienia e-mail oraz trwałe usunięcie konta (anonimizacja).

Nazwę i język zmienia PATCH /auth/me.
"""

import logging
import secrets
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Response, status
from sqlalchemy import delete, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_verified_user
from app.api.v1.auth import RESEND_COOLDOWN_SECONDS, _create_verification_code, _verify_user_code
from app.core.config import settings
from app.core.rate_limit import limit_by_ip
from app.core.database import get_db
from app.core.security import create_access_token, create_refresh_token, hash_password, verify_password
from app.models.models import (
    CodePurpose,
    Expense,
    Friendship,
    Group,
    GroupMember,
    GroupRequest,
    GroupRole,
    Invitation,
    InvitationStatus,
    RefundRequest,
    RequestStatus,
    User,
    VerificationCode,
)
from app.schemas.account import (
    CodeConfirmRequest,
    DeletionCheckResponse,
    EmailChangeStartRequest,
    NotificationPrefs,
    NotificationPrefsUpdate,
    PasswordChangeStartRequest,
    PendingChangeResponse,
    UnsettledGroup,
)
from app.schemas.auth import AuthResponse, UserResponse
from app.services.balances import user_net_balance
from app.services.email_service import (
    DELETED_EMAIL_PREFIX,
    is_deleted_address,
    send_account_delete_code_email,
    send_account_deleted_email,
    send_email_change_code_email,
    send_email_changed_notice_email,
    send_password_change_code_email,
)
from app.services.notifications import effective_prefs

router = APIRouter(prefix="/account", tags=["Account"])
audit = logging.getLogger("splitvex.account")

DELETED_NAME = "Usunięte konto"


# ---------------------------------------------------------------------------
# Pomocnicze
# ---------------------------------------------------------------------------


def _error(status_code: int, code: str, **extra) -> HTTPException:
    return HTTPException(status_code=status_code, detail={"code": code, **extra})


def _require_current_password(user: User, password: str | None) -> None:
    """Konto z hasłem musi je podać (ktoś z przejętą sesją nie zmieni danych logowania)."""
    if not user.has_password:
        return
    if not password or not verify_password(password, user.password_hash):
        raise _error(status.HTTP_400_BAD_REQUEST, "WRONG_PASSWORD")


def _enforce_cooldown(db: Session, user: User, purpose: CodePurpose) -> None:
    last = db.scalar(
        select(VerificationCode)
        .where(VerificationCode.user_id == user.id, VerificationCode.purpose == purpose)
        .order_by(VerificationCode.created_at.desc())
    )
    if last is None:
        return
    elapsed = (datetime.now(timezone.utc) - last.created_at).total_seconds()
    if elapsed < RESEND_COOLDOWN_SECONDS:
        raise _error(
            status.HTTP_429_TOO_MANY_REQUESTS, "COOLDOWN", retry_after=int(RESEND_COOLDOWN_SECONDS - elapsed) + 1
        )


def _email_taken(db: Session, email: str, except_user_id: uuid.UUID) -> bool:
    return db.scalar(select(User.id).where(User.email == email, User.id != except_user_id)) is not None


# ---------------------------------------------------------------------------
# Zmiana e-maila: kod na NOWY adres, informacja na STARY
# ---------------------------------------------------------------------------


@router.post("/email/start", response_model=PendingChangeResponse, dependencies=[Depends(limit_by_ip("mail", 10, 3600))])
def start_email_change(
    payload: EmailChangeStartRequest,
    background_tasks: BackgroundTasks,
    user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    new_email = payload.new_email.strip().lower()
    if new_email == user.email:
        raise _error(status.HTTP_400_BAD_REQUEST, "SAME_EMAIL")
    if is_deleted_address(new_email):
        raise _error(status.HTTP_400_BAD_REQUEST, "INVALID_EMAIL")
    _require_current_password(user, payload.current_password)
    if _email_taken(db, new_email, user.id):
        raise _error(status.HTTP_409_CONFLICT, "EMAIL_TAKEN")
    _enforce_cooldown(db, user, CodePurpose.EMAIL_CHANGE)

    user.pending_email = new_email
    raw_code = _create_verification_code(db, user.id, CodePurpose.EMAIL_CHANGE)
    db.commit()
    background_tasks.add_task(send_email_change_code_email, new_email, user.name, raw_code, user.locale)
    return PendingChangeResponse(sent_to=new_email)


@router.post("/terms/accept", response_model=UserResponse)
def accept_terms(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Akceptacja aktualnej wersji Regulaminu (ekran w aplikacji: konto z Google lub nowa wersja)."""
    if not user.terms_accepted:
        user.accept_terms()
        db.commit()
        db.refresh(user)
    return UserResponse.model_validate(user)


@router.post("/email/confirm", response_model=UserResponse, dependencies=[Depends(limit_by_ip("codes", 30, 900))])
def confirm_email_change(
    payload: CodeConfirmRequest,
    background_tasks: BackgroundTasks,
    user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    if not user.pending_email:
        raise _error(status.HTTP_400_BAD_REQUEST, "NO_PENDING_CHANGE")
    _verify_user_code(db, user.id, CodePurpose.EMAIL_CHANGE, payload.code)

    new_email = user.pending_email
    if _email_taken(db, new_email, user.id):
        # Ktoś zajął adres między wysłaniem kodu a potwierdzeniem
        user.pending_email = None
        db.commit()
        raise _error(status.HTTP_409_CONFLICT, "EMAIL_TAKEN")

    old_email = user.email
    user.email = new_email
    user.pending_email = None
    user.is_email_verified = True
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise _error(status.HTTP_409_CONFLICT, "EMAIL_TAKEN")
    db.refresh(user)

    audit.info("EMAIL_CHANGE user=%s", user.id)
    background_tasks.add_task(send_email_changed_notice_email, old_email, user.name, new_email, user.locale)
    return user


@router.delete("/email/pending", status_code=status.HTTP_204_NO_CONTENT)
def cancel_email_change(user: User = Depends(get_verified_user), db: Session = Depends(get_db)):
    user.pending_email = None
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------------------------------------------------------------------------
# Zmiana / ustawienie hasła: stare + nowe, potem kod z maila
# ---------------------------------------------------------------------------


@router.post("/password/start", response_model=PendingChangeResponse, dependencies=[Depends(limit_by_ip("mail", 10, 3600))])
def start_password_change(
    payload: PasswordChangeStartRequest,
    background_tasks: BackgroundTasks,
    user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    _require_current_password(user, payload.current_password)
    _enforce_cooldown(db, user, CodePurpose.PASSWORD_CHANGE)

    # Nowe hasło trzymamy tylko jako hash — wejdzie w życie dopiero po kodzie z maila
    user.pending_password_hash = hash_password(payload.new_password)
    raw_code = _create_verification_code(db, user.id, CodePurpose.PASSWORD_CHANGE)
    db.commit()
    background_tasks.add_task(send_password_change_code_email, user.email, user.name, raw_code, user.locale)
    return PendingChangeResponse(sent_to=user.email)


@router.post("/password/confirm", response_model=AuthResponse, dependencies=[Depends(limit_by_ip("codes", 30, 900))])
def confirm_password_change(
    payload: CodeConfirmRequest,
    user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    if not user.pending_password_hash:
        raise _error(status.HTTP_400_BAD_REQUEST, "NO_PENDING_CHANGE")
    _verify_user_code(db, user.id, CodePurpose.PASSWORD_CHANGE, payload.code)

    user.password_hash = user.pending_password_hash
    user.pending_password_hash = None
    user.has_password = True
    user.must_change_password = False
    # Wylogowanie pozostałych urządzeń; to urządzenie dostaje świeże tokeny poniżej
    user.tokens_valid_after = datetime.now(timezone.utc)
    db.commit()
    db.refresh(user)

    audit.info("PASSWORD_CHANGE user=%s", user.id)
    return AuthResponse(
        access_token=create_access_token(user.id),
        refresh_token=create_refresh_token(user.id),
        user=UserResponse.model_validate(user),
    )


# ---------------------------------------------------------------------------
# Powiadomienia e-mail
# ---------------------------------------------------------------------------


@router.get("/notifications", response_model=NotificationPrefs)
def get_notifications(user: User = Depends(get_verified_user)):
    return NotificationPrefs(**effective_prefs(user))


@router.patch("/notifications", response_model=NotificationPrefs)
def update_notifications(
    payload: NotificationPrefsUpdate,
    user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    prefs = effective_prefs(user)
    prefs.update({k: v for k, v in payload.model_dump(exclude_unset=True).items() if v is not None})
    # Nowy słownik (a nie mutacja starego), żeby SQLAlchemy wykrył zmianę w kolumnie JSONB
    user.notification_prefs = dict(prefs)
    db.commit()
    db.refresh(user)
    return NotificationPrefs(**effective_prefs(user))


# ---------------------------------------------------------------------------
# Usunięcie konta (anonimizacja)
# ---------------------------------------------------------------------------


def _unsettled_groups(db: Session, user: User) -> list[UnsettledGroup]:
    groups = db.scalars(
        select(Group).join(GroupMember, GroupMember.group_id == Group.id).where(GroupMember.user_id == user.id)
    ).all()
    result = []
    for g in groups:
        balance = user_net_balance(db, g.id, user.id)
        if balance != 0:
            result.append(UnsettledGroup(id=g.id, name=g.name, currency=g.currency, balance=balance))
    return sorted(result, key=lambda x: x.name.lower())


def _require_all_settled(db: Session, user: User) -> None:
    unsettled = _unsettled_groups(db, user)
    if unsettled:
        raise _error(
            status.HTTP_409_CONFLICT,
            "UNSETTLED_BALANCES",
            groups=[g.model_dump(mode="json") for g in unsettled],
        )


@router.get("/deletion-check", response_model=DeletionCheckResponse)
def deletion_check(user: User = Depends(get_verified_user), db: Session = Depends(get_db)):
    unsettled = _unsettled_groups(db, user)
    return DeletionCheckResponse(can_delete=not unsettled, unsettled=unsettled)


@router.post("/delete/start", response_model=PendingChangeResponse, dependencies=[Depends(limit_by_ip("mail", 10, 3600))])
def start_account_deletion(
    background_tasks: BackgroundTasks,
    user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    _require_all_settled(db, user)
    _enforce_cooldown(db, user, CodePurpose.ACCOUNT_DELETE)
    raw_code = _create_verification_code(db, user.id, CodePurpose.ACCOUNT_DELETE)
    db.commit()
    background_tasks.add_task(send_account_delete_code_email, user.email, user.name, raw_code, user.locale)
    return PendingChangeResponse(sent_to=user.email)


def _leave_all_groups(db: Session, user: User) -> None:
    """Jak wyjście z grupy: przekaż admina, a grupę, w której zostaje sam, usuń."""
    memberships = db.scalars(select(GroupMember).where(GroupMember.user_id == user.id)).all()
    for membership in memberships:
        others = db.scalars(
            select(GroupMember)
            .where(GroupMember.group_id == membership.group_id, GroupMember.user_id != user.id)
            .order_by(GroupMember.joined_at)
        ).all()
        if not others:
            group = db.get(Group, membership.group_id)
            if group is not None:
                db.delete(group)  # kaskadowo: członkowie, wydatki, spłaty, prośby
            continue
        if membership.role == GroupRole.ADMIN and not any(o.role == GroupRole.ADMIN for o in others):
            others[0].role = GroupRole.ADMIN
        db.delete(membership)


def anonymize_user(db: Session, user: User) -> None:
    """
    Trwale usuwa dane osobowe, ale zostawia wiersz użytkownika jako „Usunięte konto”,
    żeby wydatki i spłaty w grupach (i salda pozostałych osób) zostały spójne.
    """
    now = datetime.now(timezone.utc)
    original_email = user.email

    _leave_all_groups(db, user)
    db.execute(delete(Friendship).where(or_(Friendship.sender_id == user.id, Friendship.receiver_id == user.id)))
    # Oczekujące zaproszenia od tej osoby i do jej adresu
    db.execute(
        delete(Invitation).where(
            Invitation.status == InvitationStatus.PENDING,
            or_(Invitation.inviter_id == user.id, Invitation.email == original_email),
        )
    )
    db.execute(
        update(GroupRequest)
        .where(GroupRequest.requester_id == user.id, GroupRequest.status == RequestStatus.PENDING)
        .values(status=RequestStatus.CANCELLED, resolved_at=now)
    )
    db.execute(delete(VerificationCode).where(VerificationCode.user_id == user.id))
    # Numer konta i telefon BLIK podane przy wydatkach — to dane osobowe, usuwamy je
    db.execute(
        update(Expense)
        .where(Expense.paid_by_id == user.id)
        .values(refund_account=None, refund_blik_phone=None)
    )
    db.execute(
        delete(RefundRequest).where(or_(RefundRequest.requester_id == user.id, RefundRequest.recipient_id == user.id))
    )
    for req in db.scalars(select(GroupRequest).where(GroupRequest.requester_id == user.id)).all():
        if isinstance(req.payload, dict) and req.payload.get("refund"):
            req.payload = {**req.payload, "refund": None}

    domain = settings.FRONTEND_URL.split("://", 1)[-1].split("/", 1)[0].split(":", 1)[0] or "localhost"
    user.email = f"{DELETED_EMAIL_PREFIX}{user.id.hex}@{domain}"
    user.name = DELETED_NAME
    user.password_hash = hash_password(secrets.token_urlsafe(32))
    user.has_password = False
    user.google_sub = None
    user.pending_email = None
    user.pending_password_hash = None
    user.is_email_verified = False
    user.must_change_password = False
    user.notification_prefs = {}
    user.tokens_valid_after = now
    user.deleted_at = now


@router.post("/delete/confirm", status_code=status.HTTP_204_NO_CONTENT, dependencies=[Depends(limit_by_ip("codes", 30, 900))])
def confirm_account_deletion(
    payload: CodeConfirmRequest,
    background_tasks: BackgroundTasks,
    user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    _verify_user_code(db, user.id, CodePurpose.ACCOUNT_DELETE, payload.code)
    db.commit()  # zużyty kod zostaje zużyty, nawet gdy poniżej odmówimy
    _require_all_settled(db, user)

    email, name, locale, user_id = user.email, user.name, user.locale, user.id
    anonymize_user(db, user)
    db.commit()

    audit.info("ACCOUNT_DELETE user=%s", user_id)
    background_tasks.add_task(send_account_deleted_email, email, name, locale)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
