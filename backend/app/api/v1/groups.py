import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_verified_user
from app.core.config import settings
from app.core.database import get_db
from app.models.models import (
    Friendship,
    FriendshipStatus,
    Group,
    GroupMember,
    GroupRole,
    Invitation,
    InvitationStatus,
    InvitationType,
    RequestType,
    User,
)
from app.schemas.friends import FriendUser
from app.schemas.groups import (
    GroupAddMemberRequest,
    GroupCreateRequest,
    GroupDetailResponse,
    GroupInviteEmailRequest,
    GroupListItem,
    GroupMemberResponse,
    GroupMemberRoleUpdateRequest,
    GroupSettingsUpdateRequest,
    InvitationResponse,
)
from app.services import group_actions as actions
from app.services.balances import user_net_balance
from app.services.group_requests import create_request, needs_approval, pending_count
from app.services.email_service import frontend_link, send_group_invitation_email
from app.services.notifications import GROUP_INVITATIONS, wants_email

router = APIRouter(prefix="/groups", tags=["Groups"])


def _invite_url(token: str) -> str:
    return f"{settings.FRONTEND_URL.rstrip('/')}/invite/{token}"


def _queue_invitation_emails(
    db: Session,
    background_tasks: BackgroundTasks,
    invitations: list[Invitation],
    inviter: User,
    group_name: str,
) -> None:
    """Kolejkuje maile z zaproszeniem. Język: zaproszonego (jeśli ma konto), w p.p. zapraszającego."""
    if not invitations:
        return
    emails = {inv.email for inv in invitations}
    users = {u.email: u for u in db.scalars(select(User).where(User.email.in_(emails))).all()}
    for inv in invitations:
        invitee = users.get(inv.email)
        if invitee is not None and not wants_email(invitee, GROUP_INVITATIONS):
            continue  # ma konto i wyłączył te maile — zaproszenie zobaczy w aplikacji
        locale = invitee.locale if invitee else inviter.locale
        background_tasks.add_task(
            send_group_invitation_email,
            inv.email,
            inviter.name,
            group_name,
            frontend_link(f"/invite/{inv.token}", locale),
            locale,
        )


def _build_invite_response(inv: Invitation) -> InvitationResponse:
    return InvitationResponse(
        id=inv.id,
        token=inv.token,
        email=inv.email,
        type=inv.type,
        status=inv.status,
        group_id=inv.group_id,
        group_name=inv.group.name if inv.group else None,
        inviter_name=inv.inviter.name,
        inviter_email=inv.inviter.email,
        invite_url=_invite_url(inv.token),
        expires_at=inv.expires_at,
        created_at=inv.created_at,
    )


def _get_accepted_friend_ids(db: Session, user_id: uuid.UUID) -> set[uuid.UUID]:
    rows = db.scalars(
        select(Friendship).where(
            Friendship.status == FriendshipStatus.ACCEPTED,
            or_(Friendship.sender_id == user_id, Friendship.receiver_id == user_id),
        )
    ).all()
    return {
        row.receiver_id if row.sender_id == user_id else row.sender_id for row in rows
    }


def _require_group_membership(
    db: Session, group_id: uuid.UUID, user_id: uuid.UUID
) -> GroupMember:
    membership = db.scalar(
        select(GroupMember).where(
            GroupMember.group_id == group_id, GroupMember.user_id == user_id
        )
    )
    if not membership:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not a member of this group",
        )
    return membership


def _require_admin(membership: GroupMember) -> None:
    if membership.role != GroupRole.ADMIN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only group admins can do this",
        )




def _count_admins(db: Session, group_id: uuid.UUID) -> int:
    return len(
        db.scalars(
            select(GroupMember.id).where(
                GroupMember.group_id == group_id, GroupMember.role == GroupRole.ADMIN
            )
        ).all()
    )


def _require_settled(db: Session, group_id: uuid.UUID, user_id: uuid.UUID) -> None:
    """
    Nie pozwalamy odejść/usunąć osoby z niezerowym saldem: spłaty da się rejestrować
    tylko między członkami, więc jej dług/nadpłata wisiałyby w grupie na zawsze.
    """
    balance = user_net_balance(db, group_id, user_id)
    if balance != 0:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": "BALANCE_NOT_SETTLED", "balance": balance},
        )


@router.get("", response_model=list[GroupListItem])
def list_my_groups(
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    stmt = (
        select(GroupMember)
        .options(joinedload(GroupMember.group).joinedload(Group.members))
        .where(GroupMember.user_id == current_user.id)
        .order_by(GroupMember.joined_at.desc())
    )
    memberships = db.scalars(stmt).unique().all()

    return [
        GroupListItem(
            id=m.group.id,
            name=m.group.name,
            description=m.group.description,
            currency=m.group.currency,
            member_count=len(m.group.members),
            my_role=m.role,
            created_at=m.group.created_at,
            # Licznik na liście grup pokazujemy tylko adminom (to oni rozpatrują prośby)
            pending_requests_count=(
                pending_count(db, m.group.id) if m.role == GroupRole.ADMIN else 0
            ),
        )
        for m in memberships
    ]


@router.post("", response_model=GroupDetailResponse, status_code=status.HTTP_201_CREATED)
def create_group(
    payload: GroupCreateRequest,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    group = Group(
        name=payload.name.strip(),
        description=payload.description.strip() if payload.description else None,
        currency=payload.currency,
        only_admin_can_invite=payload.only_admin_can_invite,
        only_admin_can_edit_expenses=payload.only_admin_can_edit_expenses,
        created_by_id=current_user.id,
    )
    db.add(group)
    db.flush()

    # Twórca grupy jest jej ADMINem
    db.add(GroupMember(group_id=group.id, user_id=current_user.id, role=GroupRole.ADMIN))

    # Dodajemy wybranych znajomych z listy (weryfikując, że to nasi zaakceptowani znajomi)
    added_user_ids = {current_user.id}
    if payload.friend_ids:
        valid_friends = _get_accepted_friend_ids(db, current_user.id)
        for fid in payload.friend_ids:
            if fid in valid_friends and fid not in added_user_ids:
                db.add(GroupMember(group_id=group.id, user_id=fid, role=GroupRole.MEMBER))
                added_user_ids.add(fid)

    # Zaproszenia po mailu (dla osób spoza znajomych lub bez konta)
    existing_member_emails = set(
        db.scalars(select(User.email).where(User.id.in_(added_user_ids))).all()
    )
    expires_at = datetime.now(timezone.utc) + timedelta(days=7)
    seen_emails: set[str] = set()

    new_invitations: list[Invitation] = []

    for raw_email in payload.invite_emails:
        email = raw_email.strip().lower()
        if email in existing_member_emails or email in seen_emails:
            continue
        seen_emails.add(email)
        inv = Invitation(
            email=email,
            type=InvitationType.GROUP,
            group_id=group.id,
            inviter_id=current_user.id,
            expires_at=expires_at,
        )
        db.add(inv)
        new_invitations.append(inv)

    db.commit()
    _queue_invitation_emails(db, background_tasks, new_invitations, current_user, group.name)
    return get_group_detail(group.id, current_user=current_user, db=db)


@router.get("/{group_id}", response_model=GroupDetailResponse)
def get_group_detail(
    group_id: uuid.UUID,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    my_membership = _require_group_membership(db, group_id, current_user.id)

    group = db.scalar(
        select(Group)
        .options(joinedload(Group.members).joinedload(GroupMember.user))
        .where(Group.id == group_id)
    )
    if not group:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Group not found")

    now = datetime.now(timezone.utc)
    invitations = db.scalars(
        select(Invitation)
        .options(joinedload(Invitation.inviter), joinedload(Invitation.group))
        .where(
            Invitation.group_id == group_id,
            Invitation.status == InvitationStatus.PENDING,
            Invitation.expires_at > now,
        )
        .order_by(Invitation.created_at.desc())
    ).all()

    return GroupDetailResponse(
        id=group.id,
        name=group.name,
        description=group.description,
        currency=group.currency,
        created_at=group.created_at,
        only_admin_can_invite=group.only_admin_can_invite,
        only_admin_can_edit_expenses=group.only_admin_can_edit_expenses,
        my_role=my_membership.role,
        pending_requests_count=pending_count(
            db,
            group_id,
            None if my_membership.role == GroupRole.ADMIN else current_user.id,
        ),
        members=[
            GroupMemberResponse(
                user=FriendUser.model_validate(m.user),
                role=m.role,
                joined_at=m.joined_at,
            )
            for m in group.members
        ],
        pending_invitations=[_build_invite_response(inv) for inv in invitations],
    )


@router.post(
    "/{group_id}/members",
    status_code=status.HTTP_201_CREATED,
    responses={202: {"description": "Wysłano prośbę do akceptacji admina"}},
)
def add_friend_to_group(
    group_id: uuid.UUID,
    payload: GroupAddMemberRequest,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    membership = _require_group_membership(db, group_id, current_user.id)
    group = db.get(Group, group_id)
    if needs_approval(group, membership, RequestType.MEMBER_ADD):
        actions.validate_member_add(db, group_id, payload.user_id, current_user.id)
        return create_request(
            db, background_tasks, group, current_user, RequestType.MEMBER_ADD,
            target_id=payload.user_id,
        )

    actions.apply_member_add(db, group_id, payload.user_id, current_user.id)
    db.commit()
    return {"status": "added"}


@router.post(
    "/{group_id}/invite",
    response_model=InvitationResponse,
    status_code=status.HTTP_201_CREATED,
    responses={202: {"description": "Wysłano prośbę do akceptacji admina"}},
)
def invite_email_to_group(
    group_id: uuid.UUID,
    payload: GroupInviteEmailRequest,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    membership = _require_group_membership(db, group_id, current_user.id)
    group = db.get(Group, group_id)
    email = payload.email.strip().lower()
    if needs_approval(group, membership, RequestType.MEMBER_INVITE):
        actions.validate_invite(db, group_id, email)
        return create_request(
            db, background_tasks, group, current_user, RequestType.MEMBER_INVITE,
            payload={"email": email},
        )

    inv = actions.apply_invite(db, group_id, email, current_user.id)
    db.commit()

    inv_loaded = db.scalar(
        select(Invitation)
        .options(joinedload(Invitation.inviter), joinedload(Invitation.group))
        .where(Invitation.id == inv.id)
    )
    _queue_invitation_emails(db, background_tasks, [inv_loaded], current_user, inv_loaded.group.name)
    return _build_invite_response(inv_loaded)


@router.patch("/{group_id}/settings", response_model=GroupDetailResponse)
def update_group_settings(
    group_id: uuid.UUID,
    payload: GroupSettingsUpdateRequest,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    membership = _require_group_membership(db, group_id, current_user.id)
    _require_admin(membership)

    group = db.get(Group, group_id)
    # exclude_unset: zmieniamy tylko pola, które klient faktycznie przysłał
    changes = payload.model_dump(exclude_unset=True)
    if "name" in changes and changes["name"] is not None:
        group.name = changes["name"].strip()
    if "description" in changes:
        desc = (changes["description"] or "").strip()
        group.description = desc or None
    for flag in ("only_admin_can_invite", "only_admin_can_edit_expenses"):
        if changes.get(flag) is not None:
            setattr(group, flag, changes[flag])

    db.commit()
    return get_group_detail(group_id, current_user=current_user, db=db)


@router.patch("/{group_id}/members/{user_id}", status_code=status.HTTP_200_OK)
def update_member_role(
    group_id: uuid.UUID,
    user_id: uuid.UUID,
    payload: GroupMemberRoleUpdateRequest,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    membership = _require_group_membership(db, group_id, current_user.id)
    _require_admin(membership)

    target = db.scalar(
        select(GroupMember).where(GroupMember.group_id == group_id, GroupMember.user_id == user_id)
    )
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Member not found")

    # Grupa zawsze musi mieć co najmniej jednego admina
    if (
        target.role == GroupRole.ADMIN
        and payload.role == GroupRole.MEMBER
        and _count_admins(db, group_id) <= 1
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": "LAST_ADMIN"},
        )

    target.role = payload.role
    db.commit()
    return {"status": "updated", "role": target.role}


@router.delete("/{group_id}/members/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_member(
    group_id: uuid.UUID,
    user_id: uuid.UUID,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    membership = _require_group_membership(db, group_id, current_user.id)
    _require_admin(membership)

    if user_id == current_user.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "USE_LEAVE"},
        )

    target = db.scalar(
        select(GroupMember).where(GroupMember.group_id == group_id, GroupMember.user_id == user_id)
    )
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Member not found")

    _require_settled(db, group_id, user_id)
    db.delete(target)
    db.commit()


@router.post("/{group_id}/leave", status_code=status.HTTP_204_NO_CONTENT)
def leave_group(
    group_id: uuid.UUID,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    membership = _require_group_membership(db, group_id, current_user.id)

    member_count = len(
        db.scalars(select(GroupMember.id).where(GroupMember.group_id == group_id)).all()
    )
    if member_count <= 1:
        # Ostatnia osoba: zamiast pustej grupy-sieroty niech ją usunie
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": "LAST_MEMBER"},
        )
    if membership.role == GroupRole.ADMIN and _count_admins(db, group_id) <= 1:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": "LAST_ADMIN"},
        )

    _require_settled(db, group_id, current_user.id)
    db.delete(membership)
    db.commit()


@router.delete("/{group_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_group(
    group_id: uuid.UUID,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    membership = _require_group_membership(db, group_id, current_user.id)
    if membership.role != GroupRole.ADMIN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only group admins can delete the group",
        )

    group = db.get(Group, group_id)
    if group:
        db.delete(group)
        db.commit()