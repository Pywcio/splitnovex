import uuid
from datetime import datetime

from pydantic import BaseModel, Field

from app.models.models import SplitType
from app.schemas.friends import FriendUser


class ExpenseShareInput(BaseModel):
    user_id: uuid.UUID
    weight: float = Field(default=1.0, gt=0)
    exact_amount: int | None = Field(default=None, ge=0)
    percentage: float | None = Field(default=None, ge=0, le=100)


class ExpenseCreateRequest(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    amount: int = Field(gt=0, description="Kwota w groszach (np. 1250 = 12.50)")
    split_type: SplitType = SplitType.EQUAL
    paid_by_id: uuid.UUID
    expense_date: datetime | None = None
    shares: list[ExpenseShareInput] = Field(min_length=1)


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


class GroupBalancesResponse(BaseModel):
    currency: str
    total_expenses: int
    balances: list[UserBalanceItem]
    transfers: list[SuggestedTransferResponse]
    settlements: list[SettlementResponse]