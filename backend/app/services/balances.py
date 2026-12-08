import uuid

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.models import Expense, ExpenseShare, Settlement


def user_net_balance(db: Session, group_id: uuid.UUID, user_id: uuid.UUID) -> int:
    """
    Saldo netto osoby w grupie (w groszach), liczone tak samo jak w /balances:
      + zapłacone wydatki  - swoje udziały  + wysłane spłaty  - otrzymane spłaty
    > 0 -> grupa jest jej winna, < 0 -> ona jest winna grupie, 0 -> rozliczona.
    Liczone agregatami SQL (SUM), bez ładowania wszystkich wydatków do pamięci.
    """
    paid = db.scalar(
        select(func.coalesce(func.sum(Expense.amount), 0)).where(
            Expense.group_id == group_id, Expense.paid_by_id == user_id
        )
    )
    owed = db.scalar(
        select(func.coalesce(func.sum(ExpenseShare.owed_amount), 0))
        .join(Expense, ExpenseShare.expense_id == Expense.id)
        .where(Expense.group_id == group_id, ExpenseShare.user_id == user_id)
    )
    sent = db.scalar(
        select(func.coalesce(func.sum(Settlement.amount), 0)).where(
            Settlement.group_id == group_id, Settlement.from_user_id == user_id
        )
    )
    received = db.scalar(
        select(func.coalesce(func.sum(Settlement.amount), 0)).where(
            Settlement.group_id == group_id, Settlement.to_user_id == user_id
        )
    )
    return int(paid) - int(owed) + int(sent) - int(received)
