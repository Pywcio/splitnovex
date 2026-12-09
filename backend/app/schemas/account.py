import uuid

from pydantic import BaseModel, EmailStr, Field

CODE_PATTERN = r"^\d{6}$"


class CodeConfirmRequest(BaseModel):
    code: str = Field(pattern=CODE_PATTERN)


class EmailChangeStartRequest(BaseModel):
    new_email: EmailStr
    # Wymagane, gdy konto ma hasło (konto założone przez Google go nie ma)
    current_password: str | None = Field(default=None, max_length=128)


class PasswordChangeStartRequest(BaseModel):
    current_password: str | None = Field(default=None, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)


class PendingChangeResponse(BaseModel):
    status: str = "code_sent"
    # Adres, na który poszedł kod — do komunikatu w UI
    sent_to: str


class NotificationPrefs(BaseModel):
    friend_requests: bool = True
    group_invitations: bool = True
    refund_requests: bool = True
    admin_expense_create: bool = True
    admin_expense_update: bool = True
    admin_expense_delete: bool = True
    admin_settlement_create: bool = True
    admin_settlement_delete: bool = True
    admin_member_add: bool = True
    admin_member_invite: bool = True


class NotificationPrefsUpdate(BaseModel):
    """Częściowa aktualizacja — tylko przesłane klucze się zmieniają."""

    friend_requests: bool | None = None
    group_invitations: bool | None = None
    refund_requests: bool | None = None
    admin_expense_create: bool | None = None
    admin_expense_update: bool | None = None
    admin_expense_delete: bool | None = None
    admin_settlement_create: bool | None = None
    admin_settlement_delete: bool | None = None
    admin_member_add: bool | None = None
    admin_member_invite: bool | None = None


class UnsettledGroup(BaseModel):
    id: uuid.UUID
    name: str
    currency: str
    # W groszach; > 0 = grupa jest winna tej osobie, < 0 = ta osoba jest winna grupie
    balance: int


class DeletionCheckResponse(BaseModel):
    can_delete: bool
    unsettled: list[UnsettledGroup]
