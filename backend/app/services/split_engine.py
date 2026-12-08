import uuid
from dataclasses import dataclass
from decimal import Decimal

from app.models.models import SplitType


@dataclass
class ShareSpec:
    user_id: uuid.UUID
    weight: float = 1.0
    exact_amount: int | None = None
    percentage: float | None = None


@dataclass
class CalculatedShare:
    user_id: uuid.UUID
    weight: float
    owed_amount: int  # w groszach


@dataclass
class TransferSuggestion:
    from_user_id: uuid.UUID
    to_user_id: uuid.UUID
    amount: int  # w groszach


def _distribute_by_weights(
    total_amount: int, items: list[tuple[uuid.UUID, Decimal, float]]
) -> list[CalculatedShare]:
    """
    Metoda największej reszty (Hamiltona):
    Dzieli kwotę w groszach proporcjonalnie do wag, gwarantując że
    suma owed_amount == total_amount co do 1 grosza.
    """
    total_weight = sum(w for _, w, _ in items)
    if total_weight <= 0:
        raise ValueError("Sum of weights must be greater than zero")

    raw_rows: list[tuple[uuid.UUID, float, int, Decimal]] = []
    allocated = 0

    for uid, dec_weight, stored_weight in items:
        exact = (Decimal(total_amount) * dec_weight) / total_weight
        floor_val = int(exact)  # dla liczb dodatnich int() to podłoga
        frac = exact - floor_val
        raw_rows.append((uid, stored_weight, floor_val, frac))
        allocated += floor_val

    remainder = total_amount - allocated

    # Sortujemy po największej części ułamkowej (stabilny tie-break po UUID)
    indices_by_frac = sorted(
        range(len(raw_rows)),
        key=lambda i: (raw_rows[i][3], str(raw_rows[i][0])),
        reverse=True,
    )

    bonus = {idx: 1 for idx in indices_by_frac[:remainder]}

    return [
        CalculatedShare(
            user_id=uid,
            weight=stored_weight,
            owed_amount=floor_val + bonus.get(i, 0),
        )
        for i, (uid, stored_weight, floor_val, _) in enumerate(raw_rows)
    ]


def calculate_expense_shares(
    total_amount: int, split_type: SplitType, specs: list[ShareSpec]
) -> list[CalculatedShare]:
    if total_amount <= 0:
        raise ValueError("Expense amount must be positive")
    if not specs:
        raise ValueError("At least one participant is required")

    seen: set[uuid.UUID] = set()
    for s in specs:
        if s.user_id in seen:
            raise ValueError("Duplicate participant in expense shares")
        seen.add(s.user_id)

    if split_type == SplitType.EQUAL:
        items = [(s.user_id, Decimal("1"), 1.0) for s in specs]
        return _distribute_by_weights(total_amount, items)

    if split_type == SplitType.WEIGHT:
        items = []
        for s in specs:
            if s.weight is None or s.weight <= 0:
                raise ValueError("Every participant weight must be greater than 0")
            items.append((s.user_id, Decimal(str(s.weight)), float(s.weight)))
        return _distribute_by_weights(total_amount, items)

    if split_type == SplitType.PERCENTAGE:
        items = []
        total_pct = Decimal("0")
        for s in specs:
            if s.percentage is None or s.percentage < 0:
                raise ValueError("Every participant percentage must be >= 0")
            dec_pct = Decimal(str(s.percentage))
            total_pct += dec_pct
            items.append((s.user_id, dec_pct, float(s.percentage)))
        if abs(total_pct - Decimal("100")) > Decimal("0.01"):
            raise ValueError("Percentages must sum to 100%")
        return _distribute_by_weights(total_amount, items)

    if split_type == SplitType.EXACT:
        results: list[CalculatedShare] = []
        total_exact = 0
        for s in specs:
            if s.exact_amount is None or s.exact_amount < 0:
                raise ValueError("Every participant exact amount must be >= 0")
            total_exact += s.exact_amount
            results.append(
                CalculatedShare(
                    user_id=s.user_id,
                    weight=1.0,
                    owed_amount=s.exact_amount,
                )
            )
        if total_exact != total_amount:
            raise ValueError(
                f"Exact shares sum ({total_exact}) does not match expense total ({total_amount})"
            )
        return results

    raise ValueError(f"Unsupported split type: {split_type}")


def simplify_debts(net_balances: dict[uuid.UUID, int]) -> list[TransferSuggestion]:
    """
    Przyjmuje bilans netto każdej osoby w groszach:
      > 0 -> osoba ma dostać pieniądze (wierzyciel)
      < 0 -> osoba ma oddać pieniądze (dłużnik)
    Zwraca zminimalizowaną listę przelewów.
    """
    debtors: list[list] = [
        [uid, -bal] for uid, bal in net_balances.items() if bal < 0
    ]
    creditors: list[list] = [
        [uid, bal] for uid, bal in net_balances.items() if bal > 0
    ]

    debtors.sort(key=lambda x: x[1], reverse=True)
    creditors.sort(key=lambda x: x[1], reverse=True)

    transfers: list[TransferSuggestion] = []
    i = 0
    j = 0

    while i < len(debtors) and j < len(creditors):
        debtor_id, debt_amt = debtors[i]
        creditor_id, cred_amt = creditors[j]

        transfer_amt = min(debt_amt, cred_amt)
        if transfer_amt > 0:
            transfers.append(
                TransferSuggestion(
                    from_user_id=debtor_id,
                    to_user_id=creditor_id,
                    amount=transfer_amt,
                )
            )

        debtors[i][1] -= transfer_amt
        creditors[j][1] -= transfer_amt

        if debtors[i][1] == 0:
            i += 1
        if creditors[j][1] == 0:
            j += 1

    return transfers