import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.models.models import (
    GroupRole,
    InvitationStatus,
    InvitationType,
    RequestStatus,
    RequestType,
)
from app.schemas.friends import FriendUser


class GroupMemberResponse(BaseModel):
    user: FriendUser
    role: GroupRole
    joined_at: datetime


class GroupCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=500)
    currency: Literal["PLN", "EUR", "USD", "GBP"] = "PLN"
    friend_ids: list[uuid.UUID] = Field(default_factory=list)
    invite_emails: list[EmailStr] = Field(default_factory=list)
    only_admin_can_invite: bool = False
    only_admin_can_edit_expenses: bool = False


class GroupAddMemberRequest(BaseModel):
    user_id: uuid.UUID


class GroupInviteEmailRequest(BaseModel):
    email: EmailStr


class InvitationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    token: str
    email: EmailStr
    type: InvitationType
    status: InvitationStatus
    group_id: uuid.UUID | None
    group_name: str | None = None
    inviter_name: str
    inviter_email: EmailStr
    invite_url: str
    expires_at: datetime
    created_at: datetime


class GroupListItem(BaseModel):
    id: uuid.UUID
    name: str
    description: str | None
    currency: str
    member_count: int
    my_role: GroupRole
    created_at: datetime
    pending_requests_count: int = 0


class GroupDetailResponse(BaseModel):
    id: uuid.UUID
    name: str
    description: str | None
    currency: str
    created_at: datetime
    only_admin_can_invite: bool
    only_admin_can_edit_expenses: bool
    my_role: GroupRole
    pending_requests_count: int = 0
    members: list[GroupMemberResponse]
    pending_invitations: list[InvitationResponse]


class GroupSettingsUpdateRequest(BaseModel):
    """PATCH: wysyłamy tylko pola, które zmieniamy (None = bez zmian)."""

    name: str | None = Field(default=None, min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=500)
    only_admin_can_invite: bool | None = None
    only_admin_can_edit_expenses: bool | None = None


class GroupMemberRoleUpdateRequest(BaseModel):
    role: GroupRole


class GroupRequestResponse(BaseModel):
    id: uuid.UUID
    type: RequestType
    status: RequestStatus
    requester: FriendUser
    target_id: uuid.UUID | None
    payload: dict | None
    # Gotowe do wyświetlenia: tytuły, kwoty, imiona (patrz services/group_requests.describe_request)
    details: dict
    created_at: datetime
    resolved_at: datetime | None
    resolved_by: FriendUser | None