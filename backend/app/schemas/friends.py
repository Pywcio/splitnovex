import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr


class FriendUser(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: EmailStr
    name: str


class FriendRequestCreate(BaseModel):
    email: EmailStr


class FriendRequestItem(BaseModel):
    id: uuid.UUID
    user: FriendUser
    created_at: datetime


class FriendsOverviewResponse(BaseModel):
    friends: list[FriendUser]
    incoming_requests: list[FriendRequestItem]
    outgoing_requests: list[FriendRequestItem]