"""
Panel głównego administratora platformy.

Ochrona w trzech warstwach:
  1. Caddy: subdomena admina wymaga certyfikatu klienta (mTLS), a na głównej
     domenie ścieżka /api/v1/admin/* jest odcięta (403).
  2. require_admin_gateway: nagłówek z sekretem doklejany tylko przez Caddy na subdomenie admina.
  3. get_superadmin: e-mail z listy SUPERADMIN_EMAILS i potwierdzone konto.
"""

import logging
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from fastapi.responses import JSONResponse
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.api.deps import get_superadmin, require_admin_gateway
from app.api.v1.auth import _create_verification_code
from app.api.v1.groups import _require_settled
from app.core.database import get_db
from app.models.models import CodePurpose, Expense, Group, GroupMember, GroupRole, LoginEvent, User
from app.schemas.groups import GroupMemberRoleUpdateRequest, GroupSettingsUpdateRequest
from app.schemas.admin import (
    AdminLoginEvent,
    AdminEmailRequest,
    AdminRenameRequest,
    AdminGroupDetail,
    AdminGroupMember,
    AdminUserDetail,
    AdminUserGroup,
    AdminUserItem,
    AdminUserList,
)
from app.services.balances import user_net_balance
from app.services.user_export import build_user_export
from app.services.email_service import (
    send_admin_message_email,
    send_password_change_required_email,
    send_verification_code_email,
)

router = APIRouter(
    prefix="/admin",
    tags=["Admin"],
    dependencies=[Depends(require_admin_gateway)],
)

# Ślad audytowy w logach kontenera: kto, co, komu (docker compose logs backend | grep admin)
audit = logging.getLogger("splitvex.admin")
if not audit.handlers:
    _h = logging.StreamHandler()
    _h.setFormatter(logging.Formatter("%(asctime)s ADMIN %(message)s"))
    audit.addHandler(_h)
    audit.setLevel(logging.INFO)


def _get_user(db: Session, user_id: uuid.UUID) -> User:
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    return user


def _protect_superadmin(target: User) -> None:
    """Głównego admina nie da się zablokować ani wymusić mu zmiany hasła z panelu."""
    if target.is_superadmin:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail={"code": "TARGET_IS_SUPERADMIN"})


def _groups_count(db: Session, user_id: uuid.UUID) -> int:
    return int(db.scalar(select(func.count(GroupMember.id)).where(GroupMember.user_id == user_id)) or 0)


def _user_item(db: Session, u: User, groups_count: int | None = None) -> AdminUserItem:
    return AdminUserItem(
        id=u.id,
        email=u.email,
        name=u.name,
        locale=u.locale,
        is_email_verified=u.is_email_verified,
        is_blocked=u.is_blocked,
        must_change_password=u.must_change_password,
        is_superadmin=u.is_superadmin,
        is_deleted=u.deleted_at is not None,
        terms_accepted_at=u.terms_accepted_at,
        terms_version=u.terms_version,
        created_at=u.created_at,
        groups_count=_groups_count(db, u.id) if groups_count is None else groups_count,
    )


@router.get("/me")
def admin_me(admin: User = Depends(get_superadmin)):
    """Frontend sprawdza tym, czy panel jest dostępny (mTLS + sekret + superadmin)."""
    return {"status": "ok", "email": admin.email}


# ------------------------------------------------------------------ użytkownicy


@router.get("/users", response_model=AdminUserList)
def list_users(
    q: str = Query(default="", max_length=255),
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
    admin: User = Depends(get_superadmin),
    db: Session = Depends(get_db),
):
    """Lista wszystkich kont z wyszukiwaniem po e-mailu lub imieniu."""
    groups_sq = (
        select(GroupMember.user_id, func.count(GroupMember.id).label("cnt"))
        .group_by(GroupMember.user_id)
        .subquery()
    )
    base = select(User, func.coalesce(groups_sq.c.cnt, 0)).outerjoin(groups_sq, groups_sq.c.user_id == User.id)
    count_stmt = select(func.count(User.id))
    term = q.strip()
    if term:
        # ILIKE z parametrem (SQLAlchemy binduje wartość) — znaki % i _ escapujemy
        escaped = term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        cond = or_(User.email.ilike(f"%{escaped}%", escape="\\"), User.name.ilike(f"%{escaped}%", escape="\\"))
        base = base.where(cond)
        count_stmt = count_stmt.where(cond)

    rows = db.execute(base.order_by(User.created_at.desc()).offset(offset).limit(limit)).all()
    return AdminUserList(
        total=int(db.scalar(count_stmt) or 0),
        items=[_user_item(db, u, cnt) for u, cnt in rows],
    )


@router.get("/users/{user_id}", response_model=AdminUserDetail)
def get_user(user_id: uuid.UUID, admin: User = Depends(get_superadmin), db: Session = Depends(get_db)):
    user = _get_user(db, user_id)
    memberships = db.execute(
        select(GroupMember, Group).join(Group, Group.id == GroupMember.group_id).where(GroupMember.user_id == user.id)
    ).all()
    groups = []
    for m, g in memberships:
        members_count = int(db.scalar(select(func.count(GroupMember.id)).where(GroupMember.group_id == g.id)) or 0)
        groups.append(
            AdminUserGroup(
                id=g.id,
                name=g.name,
                currency=g.currency,
                role=m.role,
                members_count=members_count,
                balance=user_net_balance(db, g.id, user.id),
            )
        )
    groups.sort(key=lambda x: x.name.lower())
    events = db.scalars(
        select(LoginEvent).where(LoginEvent.user_id == user.id).order_by(LoginEvent.created_at.desc()).limit(100)
    ).all()
    return AdminUserDetail(
        **_user_item(db, user, len(groups)).model_dump(),
        groups=groups,
        login_events=[
            AdminLoginEvent(event=e.event, ip=e.ip, user_agent=e.user_agent, created_at=e.created_at) for e in events
        ],
    )


@router.get("/users/{user_id}/export")
def export_user_data(user_id: uuid.UUID, admin: User = Depends(get_superadmin), db: Session = Depends(get_db)):
    """
    Wszystkie dane o użytkowniku w JSON (do pobrania jako plik) — np. na żądanie organów
    ścigania albo prośbę użytkownika o kopię danych. Każde pobranie trafia do śladu audytowego.
    """
    user = _get_user(db, user_id)
    data = build_user_export(db, user, admin.email)
    audit.info("%s EXPORT %s (%s)", admin.email, user.email, user.id)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")
    return JSONResponse(
        content=data,
        headers={
            "Content-Disposition": f'attachment; filename="splitnovex-user-{user.id}-{stamp}.json"',
            "Cache-Control": "no-store",
        },
    )


@router.patch("/users/{user_id}/name", response_model=AdminUserItem)
def rename_user(
    user_id: uuid.UUID,
    payload: AdminRenameRequest,
    admin: User = Depends(get_superadmin),
    db: Session = Depends(get_db),
):
    """Zmiana nazwy dowolnego konta (np. obraźliwa nazwa). Usuniętego nie ruszamy — to przywróciłoby tożsamość."""
    user = _get_user(db, user_id)
    if user.deleted_at is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail={"code": "ACCOUNT_DELETED"})
    old_name = user.name
    user.name = payload.name
    db.commit()
    audit.info("%s RENAME %s %r -> %r", admin.email, user.email, old_name, user.name)
    return _user_item(db, user)


@router.post("/users/{user_id}/block", response_model=AdminUserItem)
def block_user(user_id: uuid.UUID, admin: User = Depends(get_superadmin), db: Session = Depends(get_db)):
    user = _get_user(db, user_id)
    _protect_superadmin(user)
    user.is_blocked = True
    # Natychmiastowe wylogowanie: wszystkie wydane tokeny tracą ważność
    user.tokens_valid_after = datetime.now(timezone.utc)
    db.commit()
    audit.info("%s BLOCK %s", admin.email, user.email)
    return _user_item(db, user)


@router.post("/users/{user_id}/unblock", response_model=AdminUserItem)
def unblock_user(user_id: uuid.UUID, admin: User = Depends(get_superadmin), db: Session = Depends(get_db)):
    user = _get_user(db, user_id)
    user.is_blocked = False
    db.commit()
    audit.info("%s UNBLOCK %s", admin.email, user.email)
    return _user_item(db, user)


@router.post("/users/{user_id}/force-password-change", response_model=AdminUserItem)
def force_password_change(
    user_id: uuid.UUID,
    background_tasks: BackgroundTasks,
    admin: User = Depends(get_superadmin),
    db: Session = Depends(get_db),
):
    """
    Wymusza zmianę hasła: wylogowuje wszędzie, wysyła kod mailem. Przy próbie
    logowania starym hasłem użytkownik dostaje PASSWORD_CHANGE_REQUIRED i formularz kodu.
    """
    user = _get_user(db, user_id)
    _protect_superadmin(user)
    user.must_change_password = True
    user.tokens_valid_after = datetime.now(timezone.utc)
    raw_code = _create_verification_code(db, user.id, CodePurpose.PASSWORD_RESET)
    db.commit()
    background_tasks.add_task(send_password_change_required_email, user.email, user.name, raw_code, user.locale)
    audit.info("%s FORCE_PASSWORD_CHANGE %s", admin.email, user.email)
    return _user_item(db, user)


@router.post("/users/{user_id}/cancel-password-change", response_model=AdminUserItem)
def cancel_password_change(user_id: uuid.UUID, admin: User = Depends(get_superadmin), db: Session = Depends(get_db)):
    user = _get_user(db, user_id)
    user.must_change_password = False
    db.commit()
    audit.info("%s CANCEL_PASSWORD_CHANGE %s", admin.email, user.email)
    return _user_item(db, user)


@router.post("/users/{user_id}/force-email-verification", response_model=AdminUserItem)
def force_email_verification(
    user_id: uuid.UUID,
    background_tasks: BackgroundTasks,
    admin: User = Depends(get_superadmin),
    db: Session = Depends(get_db),
):
    """
    Cofa potwierdzenie adresu e-mail i wysyła nowy kod. Sesja zostaje (żeby dało się
    wpisać kod), ale wszystkie dane są niedostępne (get_verified_user → 403), a frontend
    od razu kieruje na ekran weryfikacji. Logowanie przez Google też potwierdza adres,
    bo Google sam gwarantuje, że e-mail należy do tej osoby.
    """
    user = _get_user(db, user_id)
    _protect_superadmin(user)
    if user.deleted_at is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail={"code": "ACCOUNT_DELETED"})
    user.is_email_verified = False
    raw_code = _create_verification_code(db, user.id, CodePurpose.EMAIL_VERIFY)
    db.commit()
    background_tasks.add_task(send_verification_code_email, user.email, user.name, raw_code, user.locale)
    audit.info("%s FORCE_EMAIL_VERIFICATION %s", admin.email, user.email)
    return _user_item(db, user)


@router.post("/users/{user_id}/mark-email-verified", response_model=AdminUserItem)
def mark_email_verified(user_id: uuid.UUID, admin: User = Depends(get_superadmin), db: Session = Depends(get_db)):
    """Ręczne potwierdzenie adresu (np. anulowanie wymuszonej weryfikacji, problem z dostarczeniem maila)."""
    user = _get_user(db, user_id)
    if user.deleted_at is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail={"code": "ACCOUNT_DELETED"})
    user.is_email_verified = True
    db.commit()
    audit.info("%s MARK_EMAIL_VERIFIED %s", admin.email, user.email)
    return _user_item(db, user)


@router.post("/users/{user_id}/email", status_code=status.HTTP_202_ACCEPTED)
def email_user(
    user_id: uuid.UUID,
    payload: AdminEmailRequest,
    background_tasks: BackgroundTasks,
    admin: User = Depends(get_superadmin),
    db: Session = Depends(get_db),
):
    user = _get_user(db, user_id)
    background_tasks.add_task(
        send_admin_message_email, user.email, user.name, payload.subject.strip(), payload.message, user.locale
    )
    audit.info("%s EMAIL %s subject=%r", admin.email, user.email, payload.subject)
    return {"status": "queued"}


# ------------------------------------------------------------------ grupy


def _group_detail(db: Session, group: Group) -> AdminGroupDetail:
    rows = db.execute(
        select(GroupMember, User).join(User, User.id == GroupMember.user_id).where(GroupMember.group_id == group.id)
    ).all()
    members = [
        AdminGroupMember(
            id=u.id,
            email=u.email,
            name=u.name,
            role=m.role,
            balance=user_net_balance(db, group.id, u.id),
            is_blocked=u.is_blocked,
            joined_at=m.joined_at,
        )
        for m, u in rows
    ]
    members.sort(key=lambda x: (x.role != GroupRole.ADMIN, x.name.lower()))
    return AdminGroupDetail(
        id=group.id,
        name=group.name,
        description=group.description,
        currency=group.currency,
        created_at=group.created_at,
        expenses_count=int(db.scalar(select(func.count(Expense.id)).where(Expense.group_id == group.id)) or 0),
        only_admin_can_invite=group.only_admin_can_invite,
        only_admin_can_edit_expenses=group.only_admin_can_edit_expenses,
        members=members,
    )


def _get_group(db: Session, group_id: uuid.UUID) -> Group:
    group = db.get(Group, group_id)
    if not group:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Group not found")
    return group


@router.get("/groups/{group_id}", response_model=AdminGroupDetail)
def get_group(group_id: uuid.UUID, admin: User = Depends(get_superadmin), db: Session = Depends(get_db)):
    return _group_detail(db, _get_group(db, group_id))


@router.patch("/groups/{group_id}/settings", response_model=AdminGroupDetail)
def update_group_settings(
    group_id: uuid.UUID,
    payload: GroupSettingsUpdateRequest,
    admin: User = Depends(get_superadmin),
    db: Session = Depends(get_db),
):
    """Uprawnienia grupy (i ew. nazwa/opis) — to samo, co może admin grupy w Ustawieniach."""
    group = _get_group(db, group_id)
    changes = payload.model_dump(exclude_unset=True)
    for field, value in changes.items():
        if value is None:
            continue
        setattr(group, field, value.strip() if isinstance(value, str) else value)
    db.commit()
    audit.info("%s GROUP_SETTINGS group %s %s", admin.email, group_id, changes)
    return _group_detail(db, group)


@router.patch("/groups/{group_id}/members/{user_id}", response_model=AdminGroupDetail)
def set_member_role(
    group_id: uuid.UUID,
    user_id: uuid.UUID,
    payload: GroupMemberRoleUpdateRequest,
    admin: User = Depends(get_superadmin),
    db: Session = Depends(get_db),
):
    """Nadanie/odebranie roli admina grupy. Grupa musi zachować co najmniej jednego admina."""
    group = _get_group(db, group_id)
    membership = db.scalar(
        select(GroupMember).where(GroupMember.group_id == group_id, GroupMember.user_id == user_id)
    )
    if not membership:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Member not found")
    if membership.role == GroupRole.ADMIN and payload.role != GroupRole.ADMIN:
        admins = db.scalar(
            select(func.count(GroupMember.id)).where(
                GroupMember.group_id == group_id, GroupMember.role == GroupRole.ADMIN
            )
        )
        if (admins or 0) <= 1:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail={"code": "LAST_ADMIN"})
    old = membership.role
    membership.role = payload.role
    db.commit()
    audit.info("%s SET_ROLE %s in group %s: %s -> %s", admin.email, user_id, group_id, old.value, payload.role.value)
    return _group_detail(db, group)


@router.delete("/groups/{group_id}/members/{user_id}", response_model=AdminGroupDetail)
def remove_member(
    group_id: uuid.UUID,
    user_id: uuid.UUID,
    admin: User = Depends(get_superadmin),
    db: Session = Depends(get_db),
):
    """Te same zasady co w grupie: tylko przy saldzie 0. Grupa nie zostaje bez admina."""
    group = db.get(Group, group_id)
    if not group:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Group not found")
    membership = db.scalar(
        select(GroupMember).where(GroupMember.group_id == group_id, GroupMember.user_id == user_id)
    )
    if not membership:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Member not found")

    others = db.scalars(
        select(GroupMember)
        .where(GroupMember.group_id == group_id, GroupMember.user_id != user_id)
        .order_by(GroupMember.joined_at)
    ).all()
    if not others:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail={"code": "LAST_MEMBER"})
    _require_settled(db, group_id, user_id)

    promoted = None
    if membership.role == GroupRole.ADMIN and not any(o.role == GroupRole.ADMIN for o in others):
        # Usuwamy jedynego admina — rolę przejmuje najdłużej należąca osoba
        others[0].role = GroupRole.ADMIN
        promoted = others[0].user_id

    removed = db.get(User, user_id)
    db.delete(membership)
    db.commit()
    audit.info(
        "%s REMOVE_MEMBER %s from group %s%s",
        admin.email,
        removed.email if removed else user_id,
        group_id,
        f" (promoted {promoted} to admin)" if promoted else "",
    )
    return _group_detail(db, group)
