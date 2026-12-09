"""
Eksport wszystkich danych o jednym użytkowniku do JSON — dla głównego admina
(np. na żądanie organów ścigania albo prośbę użytkownika o kopię danych, art. 15 RODO).

Zasady:
- bierzemy WSZYSTKIE kolumny wierszy powiązanych z użytkownikiem (przez inspekcję modelu),
  więc nowe kolumny same trafią do eksportu;
- pomijamy sekrety, które nic nie mówią o osobie, a są niebezpieczne po wycieku pliku
  (hashe haseł, hashe kodów, tokeny zaproszeń);
- o innych osobach podajemy tylko id, imię i e-mail (żeby dało się ustalić, z kim był kontakt).
"""

from datetime import date, datetime, timezone
import enum
import uuid

from sqlalchemy import inspect, or_, select
from sqlalchemy.orm import Session

from app.models.models import (
    Expense,
    ExpenseShare,
    Friendship,
    Group,
    GroupMember,
    GroupRequest,
    Invitation,
    LoginEvent,
    RefundRequest,
    Settlement,
    User,
    VerificationCode,
)

# Kolumny, których nie eksportujemy (sekrety)
SECRET_COLUMNS = {"password_hash", "pending_password_hash", "code_hash", "token"}


def _value(v):
    if isinstance(v, (datetime, date)):
        return v.isoformat()
    if isinstance(v, uuid.UUID):
        return str(v)
    if isinstance(v, enum.Enum):
        return v.value
    return v


def _row(obj) -> dict:
    return {
        c.key: _value(getattr(obj, c.key))
        for c in inspect(obj).mapper.column_attrs
        if c.key not in SECRET_COLUMNS
    }


def build_user_export(db: Session, user: User, exported_by: str) -> dict:
    uid = user.id
    people: dict[uuid.UUID, User] = {}

    def person(user_id: uuid.UUID | None) -> dict | None:
        if user_id is None:
            return None
        if user_id not in people:
            people[user_id] = db.get(User, user_id)
        p = people[user_id]
        return {"id": str(user_id), "name": p.name if p else None, "email": p.email if p else None}

    account = _row(user)
    account["has_google_login"] = user.google_sub is not None
    account["is_superadmin"] = user.is_superadmin

    # Grupy (także te, w których kiedyś zakładał / ma wydatki — członkostwo mogło wygasnąć)
    memberships = db.scalars(select(GroupMember).where(GroupMember.user_id == uid)).all()
    group_ids = {m.group_id for m in memberships}
    paid = db.scalars(select(Expense).where(Expense.paid_by_id == uid).order_by(Expense.created_at)).all()
    shares = db.scalars(select(ExpenseShare).where(ExpenseShare.user_id == uid)).all()
    settlements = db.scalars(
        select(Settlement)
        .where(or_(Settlement.from_user_id == uid, Settlement.to_user_id == uid))
        .order_by(Settlement.created_at)
    ).all()
    group_ids |= {e.group_id for e in paid} | {s.group_id for s in settlements}
    group_ids |= set(db.scalars(select(Group.id).where(Group.created_by_id == uid)).all())

    groups = []
    for g in db.scalars(select(Group).where(Group.id.in_(group_ids)).order_by(Group.created_at)).all() if group_ids else []:
        mine = next((m for m in memberships if m.group_id == g.id), None)
        members = db.scalars(select(GroupMember).where(GroupMember.group_id == g.id)).all()
        groups.append(
            {
                **_row(g),
                "created_by": person(g.created_by_id),
                "my_role": mine.role.value if mine else None,
                "my_joined_at": _value(mine.joined_at) if mine else None,
                "is_member_now": mine is not None,
                "members": [{**person(m.user_id), "role": m.role.value, "joined_at": _value(m.joined_at)} for m in members],
            }
        )

    expenses_paid = [
        {**_row(e), "shares": [{**person(s.user_id), "weight": s.weight, "owed_amount": s.owed_amount} for s in e.shares]}
        for e in paid
    ]
    expense_shares = []
    for s in shares:
        e = db.get(Expense, s.expense_id)
        expense_shares.append(
            {
                "expense_id": str(s.expense_id),
                "group_id": str(e.group_id) if e else None,
                "title": e.title if e else None,
                "expense_amount": e.amount if e else None,
                "paid_by": person(e.paid_by_id) if e else None,
                "my_weight": s.weight,
                "my_owed_amount": s.owed_amount,
                "expense_date": _value(e.expense_date) if e else None,
            }
        )

    friendships = [
        {**_row(f), "sender": person(f.sender_id), "receiver": person(f.receiver_id)}
        for f in db.scalars(
            select(Friendship).where(or_(Friendship.sender_id == uid, Friendship.receiver_id == uid))
        ).all()
    ]
    invitations_sent = [
        _row(i) for i in db.scalars(select(Invitation).where(Invitation.inviter_id == uid).order_by(Invitation.created_at)).all()
    ]
    invitations_received = [
        {**_row(i), "inviter": person(i.inviter_id)}
        for i in db.scalars(select(Invitation).where(Invitation.email == user.email).order_by(Invitation.created_at)).all()
    ]
    group_requests = [
        _row(r)
        for r in db.scalars(
            select(GroupRequest)
            .where(or_(GroupRequest.requester_id == uid, GroupRequest.resolved_by_id == uid))
            .order_by(GroupRequest.created_at)
        ).all()
    ]
    refund_requests = [
        {**_row(r), "requester": person(r.requester_id), "recipient": person(r.recipient_id)}
        for r in db.scalars(
            select(RefundRequest).where(or_(RefundRequest.requester_id == uid, RefundRequest.recipient_id == uid))
        ).all()
    ]
    # Kody: tylko metadane (kiedy, w jakim celu, czy użyty) — bez hashy
    codes = [_row(c) for c in db.scalars(select(VerificationCode).where(VerificationCode.user_id == uid).order_by(VerificationCode.created_at)).all()]

    # Dane do zwrotu, które ta osoba kiedykolwiek podała (zbiorczo, dla wygody)
    refund_accounts = sorted({e.refund_account for e in paid if e.refund_account})
    refund_phones = sorted({e.refund_blik_phone for e in paid if e.refund_blik_phone})

    return {
        "export": {
            "app": "SplitNoVEX",
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "generated_by": exported_by,
            "user_id": str(uid),
            "notes": [
                "Kwoty są w groszach (najmniejszej jednostce waluty grupy).",
                "Daty w UTC (ISO 8601).",
                "Pominięto hashe haseł i kodów oraz tokeny zaproszeń.",
                "Historia logowań (IP, przeglądarka) jest przechowywana 90 dni — starsze wpisy są usuwane.",
                "Po usunięciu konta dane osobowe są anonimizowane — eksport zawiera wtedy tylko to, co zostało.",
            ],
        },
        "account": account,
        "refund_details_provided": {"bank_accounts": refund_accounts, "blik_phones": refund_phones},
        "groups": groups,
        "expenses_paid": expenses_paid,
        "expense_shares": expense_shares,
        "settlements": [
            {**_row(s), "from_user": person(s.from_user_id), "to_user": person(s.to_user_id)} for s in settlements
        ],
        "friendships": friendships,
        "invitations_sent": invitations_sent,
        "invitations_received": invitations_received,
        "group_requests": group_requests,
        "refund_requests": refund_requests,
        "verification_codes": codes,
        "login_events": [
            _row(e)
            for e in db.scalars(select(LoginEvent).where(LoginEvent.user_id == uid).order_by(LoginEvent.created_at)).all()
        ],
    }
