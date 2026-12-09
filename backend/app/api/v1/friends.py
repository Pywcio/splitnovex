import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_verified_user
from app.core.database import get_db
from app.models.models import Friendship, FriendshipStatus, User
from app.schemas.friends import (
    FriendRequestCreate,
    FriendRequestItem,
    FriendsOverviewResponse,
    FriendUser,
)
from app.services.email_service import frontend_link, send_friend_request_email
from app.services.notifications import FRIEND_REQUESTS, wants_email

router = APIRouter(prefix="/friends", tags=["Friends"])


def _queue_friend_request_email(
    background_tasks: BackgroundTasks, sender: User, receiver: User
) -> None:
    if not wants_email(receiver, FRIEND_REQUESTS):
        return  # odbiorca wyłączył te powiadomienia (zaproszenie i tak widać w aplikacji)
    background_tasks.add_task(
        send_friend_request_email,
        receiver.email,
        sender.name,
        sender.email,
        frontend_link("/friends", receiver.locale),
        receiver.locale,
    )


@router.get("", response_model=FriendsOverviewResponse)
def get_friends_overview(
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    stmt = (
        select(Friendship)
        .options(joinedload(Friendship.sender), joinedload(Friendship.receiver))
        .where(
            or_(
                Friendship.sender_id == current_user.id,
                Friendship.receiver_id == current_user.id,
            )
        )
        .order_by(Friendship.created_at.desc())
    )
    rows = db.scalars(stmt).all()

    friends: list[FriendUser] = []
    incoming: list[FriendRequestItem] = []
    outgoing: list[FriendRequestItem] = []

    for row in rows:
        if row.status == FriendshipStatus.ACCEPTED:
            other = row.receiver if row.sender_id == current_user.id else row.sender
            friends.append(FriendUser.model_validate(other))
        elif row.status == FriendshipStatus.PENDING:
            if row.receiver_id == current_user.id:
                incoming.append(
                    FriendRequestItem(
                        id=row.id,
                        user=FriendUser.model_validate(row.sender),
                        created_at=row.created_at,
                    )
                )
            else:
                outgoing.append(
                    FriendRequestItem(
                        id=row.id,
                        user=FriendUser.model_validate(row.receiver),
                        created_at=row.created_at,
                    )
                )

    return FriendsOverviewResponse(
        friends=friends,
        incoming_requests=incoming,
        outgoing_requests=outgoing,
    )


@router.post("/request", status_code=status.HTTP_201_CREATED)
def send_friend_request(
    payload: FriendRequestCreate,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    target_email = payload.email.strip().lower()
    if target_email == current_user.email:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot add yourself as a friend",
        )

    target_user = db.scalar(select(User).where(User.email == target_email))
    if not target_user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User with this email not found",
        )

    existing = db.scalar(
        select(Friendship).where(
            or_(
                and_(
                    Friendship.sender_id == current_user.id,
                    Friendship.receiver_id == target_user.id,
                ),
                and_(
                    Friendship.sender_id == target_user.id,
                    Friendship.receiver_id == current_user.id,
                ),
            )
        )
    )

    if existing:
        if existing.status == FriendshipStatus.ACCEPTED:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Already friends",
            )
        if existing.status == FriendshipStatus.PENDING:
            # Jeśli druga osoba już wysłała zaproszenie do nas -> od razu akceptujemy!
            if existing.sender_id == target_user.id:
                existing.status = FriendshipStatus.ACCEPTED
                db.commit()
                return {"status": "accepted", "friendship_id": str(existing.id)}
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Friend request already sent",
            )
        # Jeśli wcześniej było DECLINED -> odnawiamy request w nowym kierunku
        existing.sender_id = current_user.id
        existing.receiver_id = target_user.id
        existing.status = FriendshipStatus.PENDING
        db.commit()
        _queue_friend_request_email(background_tasks, current_user, target_user)
        return {"status": "pending", "friendship_id": str(existing.id)}

    friendship = Friendship(
        sender_id=current_user.id,
        receiver_id=target_user.id,
        status=FriendshipStatus.PENDING,
    )
    db.add(friendship)
    db.commit()
    db.refresh(friendship)
    _queue_friend_request_email(background_tasks, current_user, target_user)
    return {"status": "pending", "friendship_id": str(friendship.id)}


@router.post("/requests/{friendship_id}/accept")
def accept_friend_request(
    friendship_id: uuid.UUID,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    friendship = db.get(Friendship, friendship_id)
    if (
        not friendship
        or friendship.receiver_id != current_user.id
        or friendship.status != FriendshipStatus.PENDING
    ):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Pending friend request not found",
        )

    friendship.status = FriendshipStatus.ACCEPTED
    db.commit()
    return {"status": "accepted"}


@router.post("/requests/{friendship_id}/decline")
def decline_friend_request(
    friendship_id: uuid.UUID,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    friendship = db.get(Friendship, friendship_id)
    if (
        not friendship
        or friendship.receiver_id != current_user.id
        or friendship.status != FriendshipStatus.PENDING
    ):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Pending friend request not found",
        )

    friendship.status = FriendshipStatus.DECLINED
    db.commit()
    return {"status": "declined"}


@router.delete("/{friend_user_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_friend_or_cancel_request(
    friend_user_id: uuid.UUID,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    friendship = db.scalar(
        select(Friendship).where(
            or_(
                and_(
                    Friendship.sender_id == current_user.id,
                    Friendship.receiver_id == friend_user_id,
                ),
                and_(
                    Friendship.sender_id == friend_user_id,
                    Friendship.receiver_id == current_user.id,
                ),
            )
        )
    )
    if not friendship:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Friendship not found",
        )

    db.delete(friendship)
    db.commit()