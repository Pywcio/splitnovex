import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_verified_user
from app.api.v1.groups import _require_group_membership
from app.core.database import get_db
from app.models.models import (
    Expense,
    ExpenseShare,
    Group,
    GroupMember,
    RequestType,
    Settlement,
    User,
)
from app.schemas.expenses import (
    ExpenseCreateRequest,
    ExpenseResponse,
    ExpenseShareResponse,
    GroupBalancesResponse,
    SettlementCreateRequest,
    SettlementResponse,
    SuggestedTransferResponse,
    UserBalanceItem,
)
from app.schemas.friends import FriendUser
from app.services import group_actions as actions
from app.services.group_requests import create_request, needs_approval
from app.services.split_engine import simplify_debts

router = APIRouter(prefix="/groups/{group_id}", tags=["Expenses & Balances"])


def _serialize_expense(exp: Expense) -> ExpenseResponse:
    return ExpenseResponse(
        id=exp.id,
        group_id=exp.group_id,
        title=exp.title,
        amount=exp.amount,
        split_type=exp.split_type,
        paid_by=FriendUser.model_validate(exp.paid_by),
        expense_date=exp.expense_date,
        created_at=exp.created_at,
        shares=[
            ExpenseShareResponse(
                user=FriendUser.model_validate(s.user),
                weight=s.weight,
                owed_amount=s.owed_amount,
            )
            for s in exp.shares
        ],
    )


def _load_expense(db: Session, expense_id: uuid.UUID) -> ExpenseResponse:
    loaded = db.scalar(
        select(Expense)
        .options(
            joinedload(Expense.paid_by),
            joinedload(Expense.shares).joinedload(ExpenseShare.user),
        )
        .where(Expense.id == expense_id)
    )
    return _serialize_expense(loaded)


def _group_and_membership(
    db: Session, group_id: uuid.UUID, user_id: uuid.UUID
) -> tuple[Group, GroupMember]:
    membership = _require_group_membership(db, group_id, user_id)
    return db.get(Group, group_id), membership


@router.get("/expenses", response_model=list[ExpenseResponse])
def list_group_expenses(
    group_id: uuid.UUID,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    _require_group_membership(db, group_id, current_user.id)

    stmt = (
        select(Expense)
        .options(
            joinedload(Expense.paid_by),
            joinedload(Expense.shares).joinedload(ExpenseShare.user),
        )
        .where(Expense.group_id == group_id)
        .order_by(Expense.expense_date.desc(), Expense.created_at.desc())
    )
    expenses = db.scalars(stmt).unique().all()
    return [_serialize_expense(e) for e in expenses]


@router.post(
    "/expenses",
    response_model=ExpenseResponse,
    status_code=status.HTTP_201_CREATED,
    responses={202: {"description": "Wysłano prośbę do akceptacji admina"}},
)
def create_expense(
    group_id: uuid.UUID,
    payload: ExpenseCreateRequest,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    group, membership = _group_and_membership(db, group_id, current_user.id)
    if needs_approval(group, membership, RequestType.EXPENSE_CREATE):
        actions.validate_expense(db, group_id, payload)
        return create_request(
            db, background_tasks, group, current_user, RequestType.EXPENSE_CREATE,
            payload=payload.model_dump(mode="json"),
        )

    expense_id = actions.apply_expense_create(db, group_id, payload)
    db.commit()
    return _load_expense(db, expense_id)


@router.put(
    "/expenses/{expense_id}",
    response_model=ExpenseResponse,
    responses={202: {"description": "Wysłano prośbę do akceptacji admina"}},
)
def update_expense(
    group_id: uuid.UUID,
    expense_id: uuid.UUID,
    payload: ExpenseCreateRequest,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    group, membership = _group_and_membership(db, group_id, current_user.id)
    if needs_approval(group, membership, RequestType.EXPENSE_UPDATE):
        existing = actions.get_expense(db, group_id, expense_id)
        actions.validate_expense(db, group_id, payload, existing=existing)
        return create_request(
            db, background_tasks, group, current_user, RequestType.EXPENSE_UPDATE,
            target_id=expense_id, payload=payload.model_dump(mode="json"),
        )

    actions.apply_expense_update(db, group_id, expense_id, payload)
    db.commit()
    return _load_expense(db, expense_id)


@router.delete("/expenses/{expense_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_expense(
    group_id: uuid.UUID,
    expense_id: uuid.UUID,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    group, membership = _group_and_membership(db, group_id, current_user.id)
    if needs_approval(group, membership, RequestType.EXPENSE_DELETE):
        actions.get_expense(db, group_id, expense_id)
        return create_request(
            db, background_tasks, group, current_user, RequestType.EXPENSE_DELETE,
            target_id=expense_id,
        )

    actions.apply_expense_delete(db, group_id, expense_id)
    db.commit()


@router.get("/balances", response_model=GroupBalancesResponse)
def get_group_balances(
    group_id: uuid.UUID,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    _require_group_membership(db, group_id, current_user.id)

    group = db.scalar(
        select(Group)
        .options(joinedload(Group.members).joinedload(GroupMember.user))
        .where(Group.id == group_id)
    )
    if not group:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Group not found")

    expenses = (
        db.scalars(
            select(Expense)
            .options(
                joinedload(Expense.paid_by),
                joinedload(Expense.shares).joinedload(ExpenseShare.user),
            )
            .where(Expense.group_id == group_id)
        )
        .unique()
        .all()
    )

    settlements = (
        db.scalars(
            select(Settlement)
            .options(joinedload(Settlement.from_user), joinedload(Settlement.to_user))
            .where(Settlement.group_id == group_id)
            .order_by(Settlement.created_at.desc())
        )
        .unique()
        .all()
    )

    users_map: dict[uuid.UUID, User] = {m.user.id: m.user for m in group.members}
    paid_totals: dict[uuid.UUID, int] = {uid: 0 for uid in users_map}
    owed_totals: dict[uuid.UUID, int] = {uid: 0 for uid in users_map}
    net_balances: dict[uuid.UUID, int] = {uid: 0 for uid in users_map}

    total_expenses = 0

    for exp in expenses:
        total_expenses += exp.amount
        users_map.setdefault(exp.paid_by.id, exp.paid_by)
        paid_totals[exp.paid_by_id] = paid_totals.get(exp.paid_by_id, 0) + exp.amount
        net_balances[exp.paid_by_id] = net_balances.get(exp.paid_by_id, 0) + exp.amount

        for share in exp.shares:
            users_map.setdefault(share.user.id, share.user)
            owed_totals[share.user_id] = owed_totals.get(share.user_id, 0) + share.owed_amount
            net_balances[share.user_id] = net_balances.get(share.user_id, 0) - share.owed_amount

    for s in settlements:
        users_map.setdefault(s.from_user.id, s.from_user)
        users_map.setdefault(s.to_user.id, s.to_user)
        net_balances[s.from_user_id] = net_balances.get(s.from_user_id, 0) + s.amount
        net_balances[s.to_user_id] = net_balances.get(s.to_user_id, 0) - s.amount

    suggestions = simplify_debts(net_balances)

    balance_items = [
        UserBalanceItem(
            user=FriendUser.model_validate(users_map[uid]),
            paid_total=paid_totals.get(uid, 0),
            owed_total=owed_totals.get(uid, 0),
            net_balance=net_balances.get(uid, 0),
        )
        for uid in users_map
    ]
    balance_items.sort(key=lambda b: b.net_balance, reverse=True)

    return GroupBalancesResponse(
        currency=group.currency,
        total_expenses=total_expenses,
        balances=balance_items,
        transfers=[
            SuggestedTransferResponse(
                from_user=FriendUser.model_validate(users_map[t.from_user_id]),
                to_user=FriendUser.model_validate(users_map[t.to_user_id]),
                amount=t.amount,
            )
            for t in suggestions
        ],
        settlements=[
            SettlementResponse(
                id=s.id,
                from_user=FriendUser.model_validate(s.from_user),
                to_user=FriendUser.model_validate(s.to_user),
                amount=s.amount,
                created_at=s.created_at,
            )
            for s in settlements
        ],
    )


@router.post(
    "/settlements",
    response_model=SettlementResponse,
    status_code=status.HTTP_201_CREATED,
    responses={202: {"description": "Wysłano prośbę do akceptacji admina"}},
)
def record_settlement(
    group_id: uuid.UUID,
    payload: SettlementCreateRequest,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    group, membership = _group_and_membership(db, group_id, current_user.id)
    if needs_approval(group, membership, RequestType.SETTLEMENT_CREATE):
        actions.validate_settlement(db, group_id, payload)
        return create_request(
            db, background_tasks, group, current_user, RequestType.SETTLEMENT_CREATE,
            payload=payload.model_dump(mode="json"),
        )

    settlement_id = actions.apply_settlement_create(db, group_id, payload)
    db.commit()

    loaded = db.scalar(
        select(Settlement)
        .options(joinedload(Settlement.from_user), joinedload(Settlement.to_user))
        .where(Settlement.id == settlement_id)
    )
    return SettlementResponse(
        id=loaded.id,
        from_user=FriendUser.model_validate(loaded.from_user),
        to_user=FriendUser.model_validate(loaded.to_user),
        amount=loaded.amount,
        created_at=loaded.created_at,
    )


@router.delete("/settlements/{settlement_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_settlement(
    group_id: uuid.UUID,
    settlement_id: uuid.UUID,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    group, membership = _group_and_membership(db, group_id, current_user.id)
    if needs_approval(group, membership, RequestType.SETTLEMENT_DELETE):
        actions.get_settlement(db, group_id, settlement_id)
        return create_request(
            db, background_tasks, group, current_user, RequestType.SETTLEMENT_DELETE,
            target_id=settlement_id,
        )

    actions.apply_settlement_delete(db, group_id, settlement_id)
    db.commit()
