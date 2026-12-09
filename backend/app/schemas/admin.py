import uuid
from datetime import datetime

from pydantic import BaseModel, EmailStr, Field

from app.models.models import GroupRole


class AdminUserItem(BaseModel):
    id: uuid.UUID
    email: EmailStr
    name: str
    locale: str
    is_email_verified: bool
    is_blocked: bool
    must_change_password: bool
    is_superadmin: bool
    created_at: datetime
    groups_count: int


class AdminUserList(BaseModel):
    total: int
    items: list[AdminUserItem]


class AdminUserGroup(BaseModel):
    id: uuid.UUID
    name: str
    currency: str
    role: GroupRole
    members_count: int
    balance: int  # saldo tej osoby w grupie, w groszach


class AdminUserDetail(AdminUserItem):
    groups: list[AdminUserGroup]


class AdminGroupMember(BaseModel):
    id: uuid.UUID
    email: EmailStr
    name: str
    role: GroupRole
    balance: int
    is_blocked: bool
    joined_at: datetime


class AdminGroupDetail(BaseModel):
    id: uuid.UUID
    name: str
    description: str | None
    currency: str
    created_at: datetime
    expenses_count: int
    only_admin_can_invite: bool
    only_admin_can_edit_expenses: bool
    members: list[AdminGroupMember]


class AdminEmailRequest(BaseModel):
    subject: str = Field(min_length=1, max_length=150)
    message: str = Field(min_length=1, max_length=5000)
