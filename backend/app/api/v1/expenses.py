import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from sqlalchemy import or_, select, update
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_verified_user
from app.api.v1.groups import _require_group_membership
from app.core.database import get_db
from app.models.models import (
    Expense,
    ExpenseShare,
    Group,
    GroupMember,
    RefundRequest,
    RequestType,
    Settlement,
    User,
)
from app.schemas.expenses import (
    ExpenseCreateRequest,
    ExpenseResponse,
    ExpenseShareResponse,
    GroupBalancesResponse,
    RefundDetails,
    RefundRequestCreate,
    RefundRequestItem,
    SettlementCreateRequest,
    SettlementResponse,
    SuggestedTransferResponse,
    UserBalanceItem,
)
from app.schemas.friends import FriendUser
from app.services import group_actions as actions
from app.services.group_requests import create_request, needs_approval
from app.services.email_service import frontend_link, send_refund_request_email
from app.services.notifications import REFUND_REQUESTS, wants_email
from app.services.split_engine import simplify_debts

# Jedna prośba o dane do zwrotu do tej samej osoby na dobę — żeby nie dało się spamować mailami
REFUND_REQUEST_COOLDOWN = timedelta(hours=24)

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
        refund_account=exp.refund_account,
        refund_blik_phone=exp.refund_blik_phone,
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


def _guard_refund(
    group: Group,
    payload: ExpenseCreateRequest,
    current_user: User,
    existing: Expense | None = None,
) -> ExpenseCreateRequest:
    """
    Dane do zwrotu (numer konta / telefon BLIK) ustala WYŁĄCZNIE osoba, która zapłaciła.
    Inaczej ktoś mógłby dodać wydatek „zapłacony przez Annę” ze SWOIM numerem konta
    i przechwycić przelewy przeznaczone dla niej.

    Gdy wydatek edytuje ktoś inny: zostawiamy dotychczasowe dane, o ile płacący się nie
    zmienił (zmiana płacącego = stare dane przestają pasować, więc je czyścimy).
    """
    is_payer = payload.paid_by_id == current_user.id
    if payload.refund is not None:
        if group.currency != "PLN":
            raise HTTPException(status_code=422, detail={"code": "REFUND_PLN_ONLY"})
        if not is_payer and (existing is None or payload.paid_by_id != existing.paid_by_id):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail={"code": "REFUND_ONLY_PAYER"})
    if not is_payer and existing is not None:
        keep = existing.paid_by_id == payload.paid_by_id and (existing.refund_account or existing.refund_blik_phone)
        refund = (
            RefundDetails(account=existing.refund_account, blik_phone=existing.refund_blik_phone) if keep else None
        )
        payload = payload.model_copy(update={"refund": refund})
    return payload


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
    payload = _guard_refund(group, payload, current_user)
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
    payload = _guard_refund(group, payload, current_user, existing=actions.get_expense(db, group_id, expense_id))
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

    # Otwarte prośby o dane do zwrotu z moim udziałem. „Otwarta” = proszony wciąż nie podał danych.
    with_details = _users_with_refund_details(db, group_id)
    open_requests: dict[tuple[uuid.UUID, uuid.UUID], RefundRequest] = {}
    for rr in db.scalars(
        select(RefundRequest)
        .options(joinedload(RefundRequest.requester), joinedload(RefundRequest.recipient))
        .where(
            RefundRequest.group_id == group_id,
            or_(RefundRequest.requester_id == current_user.id, RefundRequest.recipient_id == current_user.id),
        )
        .order_by(RefundRequest.created_at)
    ).all():
        if rr.recipient_id not in with_details:
            open_requests[(rr.requester_id, rr.recipient_id)] = rr  # najnowsza na parę wygrywa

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
        refund_requests=[
            RefundRequestItem(
                requester=FriendUser.model_validate(rr.requester),
                recipient=FriendUser.model_validate(rr.recipient),
                wants_qr=rr.wants_qr,
                wants_blik=rr.wants_blik,
                created_at=rr.created_at,
            )
            for rr in open_requests.values()
        ],
    )


def _users_with_refund_details(db: Session, group_id: uuid.UUID) -> set[uuid.UUID]:
    """Kto w tej grupie podał przy jakimś swoim wydatku numer rachunku albo telefon BLIK."""
    return set(
        db.scalars(
            select(Expense.paid_by_id).where(
                Expense.group_id == group_id,
                or_(Expense.refund_account.isnot(None), Expense.refund_blik_phone.isnot(None)),
            )
        ).all()
    )


@router.post("/refund-requests", status_code=status.HTTP_201_CREATED)
def request_refund_details(
    group_id: uuid.UUID,
    payload: RefundRequestCreate,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    """
    Dłużnik prosi wierzyciela o dane do zwrotu i wskazuje preferowaną formę (QR / BLIK).
    Tylko gdy RZECZYWIŚCIE jest mu winien (wg „kto komu ma przelać”) i ten nie podał danych.
    """
    group, _ = _group_and_membership(db, group_id, current_user.id)
    if group.currency != "PLN":
        raise HTTPException(status_code=422, detail={"code": "REFUND_PLN_ONLY"})

    balances = get_group_balances(group_id, current_user, db)
    transfer = next(
        (t for t in balances.transfers if t.from_user.id == current_user.id and t.to_user.id == payload.to_user_id),
        None,
    )
    if transfer is None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail={"code": "NO_DEBT"})
    if payload.to_user_id in _users_with_refund_details(db, group_id):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail={"code": "DETAILS_AVAILABLE"})

    now = datetime.now(timezone.utc)
    last = db.scalar(
        select(RefundRequest.created_at)
        .where(
            RefundRequest.group_id == group_id,
            RefundRequest.requester_id == current_user.id,
            RefundRequest.recipient_id == payload.to_user_id,
        )
        .order_by(RefundRequest.created_at.desc())
        .limit(1)
    )
    if last is not None and now - last < REFUND_REQUEST_COOLDOWN:
        retry = int((last + REFUND_REQUEST_COOLDOWN - now).total_seconds())
        raise HTTPException(status_code=429, detail={"code": "COOLDOWN", "retry_after": retry})

    db.add(
        RefundRequest(
            group_id=group_id,
            requester_id=current_user.id,
            recipient_id=payload.to_user_id,
            wants_qr=payload.methods.qr,
            wants_blik=payload.methods.blik,
        )
    )
    db.commit()

    recipient = db.get(User, payload.to_user_id)
    if recipient and wants_email(recipient, REFUND_REQUESTS):
        background_tasks.add_task(
            send_refund_request_email,
            recipient.email,
            current_user.name,
            group.name,
            transfer.amount,
            group.currency,
            payload.methods.qr,
            payload.methods.blik,
            frontend_link(f"/groups/{group.id}?tab=balances", recipient.locale),
            recipient.locale,
        )
    return {"status": "sent"}


@router.put("/refund-details")
def set_refund_details(
    group_id: uuid.UUID,
    payload: RefundDetails,
    current_user: User = Depends(get_verified_user),
    db: Session = Depends(get_db),
):
    """
    Wierzyciel podaje dane do zwrotu dla całej grupy (np. po prośbie). Zapisujemy je przy
    WSZYSTKICH jego wydatkach w tej grupie — tylko jego własnych, więc nie podmieni cudzych.
    """
    group, _ = _group_and_membership(db, group_id, current_user.id)
    if group.currency != "PLN":
        raise HTTPException(status_code=422, detail={"code": "REFUND_PLN_ONLY"})
    result = db.execute(
        update(Expense)
        .where(Expense.group_id == group_id, Expense.paid_by_id == current_user.id)
        .values(refund_account=payload.account, refund_blik_phone=payload.blik_phone)
    )
    if result.rowcount == 0:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail={"code": "NO_OWN_EXPENSE"})
    db.commit()
    return {"status": "saved", "expenses_updated": result.rowcount}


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
