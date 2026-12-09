import uuid
from datetime import datetime

import re

from pydantic import BaseModel, Field, field_validator, model_validator

from app.models.models import SplitType
from app.schemas.friends import FriendUser


class ExpenseShareInput(BaseModel):
    user_id: uuid.UUID
    weight: float = Field(default=1.0, gt=0)
    exact_amount: int | None = Field(default=None, ge=0)
    percentage: float | None = Field(default=None, ge=0, le=100)


def normalize_pl_account(value: str) -> str:
    """
    Polski numer rachunku (NRB/IBAN) -> 26 cyfr. Akceptuje spacje, myślniki i prefiks PL.
    Sprawdza sumę kontrolną IBAN (mod 97), więc literówka w numerze nie przejdzie.
    """
    digits = re.sub(r"[\s-]", "", value).upper()
    if digits.startswith("PL"):
        digits = digits[2:]
    if not re.fullmatch(r"\d{26}", digits):
        raise ValueError("ACCOUNT_INVALID")
    # IBAN: 4 pierwsze znaki (PL + suma kontrolna) na koniec, litery -> liczby (P=25, L=21)
    if int(digits[2:] + "2521" + digits[:2]) % 97 != 1:
        raise ValueError("ACCOUNT_INVALID")
    return digits


def normalize_pl_phone(value: str) -> str:
    """Polski numer komórkowy do BLIK -> 9 cyfr (bez +48). Akceptuje spacje, myślniki, +48 i 0048."""
    digits = re.sub(r"[\s\-()]", "", value)
    for prefix in ("+48", "0048"):
        if digits.startswith(prefix):
            digits = digits[len(prefix):]
            break
    if not re.fullmatch(r"[4-8]\d{8}", digits):
        raise ValueError("PHONE_INVALID")
    return digits


class RefundDetails(BaseModel):
    """Jak oddać pieniądze osobie, która zapłaciła: przelew (kod QR) i/lub BLIK na telefon."""

    account: str | None = Field(default=None, max_length=40)
    blik_phone: str | None = Field(default=None, max_length=20)

    @field_validator("account")
    @classmethod
    def _account(cls, v: str | None) -> str | None:
        return normalize_pl_account(v) if v and v.strip() else None

    @field_validator("blik_phone")
    @classmethod
    def _phone(cls, v: str | None) -> str | None:
        return normalize_pl_phone(v) if v and v.strip() else None

    @model_validator(mode="after")
    def _at_least_one(self) -> "RefundDetails":
        if not self.account and not self.blik_phone:
            raise ValueError("REFUND_EMPTY")
        return self


class ExpenseCreateRequest(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    amount: int = Field(gt=0, description="Kwota w groszach (np. 1250 = 12.50)")
    split_type: SplitType = SplitType.EQUAL
    paid_by_id: uuid.UUID
    expense_date: datetime | None = None
    shares: list[ExpenseShareInput] = Field(min_length=1)
    # Dane do zwrotu — może je podać WYŁĄCZNIE osoba, która zapłaciła (sprawdza endpoint)
    refund: RefundDetails | None = None


class ExpenseShareResponse(BaseModel):
    user: FriendUser
    weight: float
    owed_amount: int


class ExpenseResponse(BaseModel):
    id: uuid.UUID
    group_id: uuid.UUID
    title: str
    amount: int
    split_type: SplitType
    paid_by: FriendUser
    expense_date: datetime
    created_at: datetime
    shares: list[ExpenseShareResponse]
    refund_account: str | None = None
    refund_blik_phone: str | None = None


class SettlementCreateRequest(BaseModel):
    from_user_id: uuid.UUID
    to_user_id: uuid.UUID
    amount: int = Field(gt=0, description="Kwota spłaty w groszach")


class SettlementResponse(BaseModel):
    id: uuid.UUID
    from_user: FriendUser
    to_user: FriendUser
    amount: int
    created_at: datetime


class UserBalanceItem(BaseModel):
    user: FriendUser
    paid_total: int
    owed_total: int
    net_balance: int  # >0 należy się zwrot, <0 do oddania


class SuggestedTransferResponse(BaseModel):
    from_user: FriendUser
    to_user: FriendUser
    amount: int


class RefundMethods(BaseModel):
    qr: bool = False
    blik: bool = False


class RefundRequestCreate(BaseModel):
    to_user_id: uuid.UUID
    methods: RefundMethods

    @model_validator(mode="after")
    def _any_method(self) -> "RefundRequestCreate":
        if not self.methods.qr and not self.methods.blik:
            raise ValueError("METHOD_REQUIRED")
        return self


class RefundRequestItem(BaseModel):
    requester: FriendUser
    recipient: FriendUser
    wants_qr: bool
    wants_blik: bool
    created_at: datetime


class GroupBalancesResponse(BaseModel):
    currency: str
    total_expenses: int
    balances: list[UserBalanceItem]
    transfers: list[SuggestedTransferResponse]
    settlements: list[SettlementResponse]
    # Otwarte prośby o dane do zwrotu, w których biorę udział (jako proszący albo proszony)
    refund_requests: list[RefundRequestItem] = []