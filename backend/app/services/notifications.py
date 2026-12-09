"""
Ustawienia powiadomień e-mail.

Każdą kategorię użytkownik włącza/wyłącza osobno w Ustawieniach. Brak klucza w
user.notification_prefs = włączone (nowe kategorie domyślnie działają u wszystkich).
Maile bezpieczeństwa (kody, zmiana hasła/e-maila, usunięcie konta, wiadomość od
administratora platformy) NIE podlegają tym ustawieniom — zawsze dochodzą.
"""

from app.models.models import RequestType, User

FRIEND_REQUESTS = "friend_requests"
GROUP_INVITATIONS = "group_invitations"
# Ktoś prosi o numer rachunku / telefon BLIK, żeby oddać pieniądze
REFUND_REQUESTS = "refund_requests"

# Powiadomienia dla admina grupy — osobno dla każdego typu prośby
ADMIN_REQUEST_KEYS: dict[RequestType, str] = {
    RequestType.EXPENSE_CREATE: "admin_expense_create",
    RequestType.EXPENSE_UPDATE: "admin_expense_update",
    RequestType.EXPENSE_DELETE: "admin_expense_delete",
    RequestType.SETTLEMENT_CREATE: "admin_settlement_create",
    RequestType.SETTLEMENT_DELETE: "admin_settlement_delete",
    RequestType.MEMBER_ADD: "admin_member_add",
    RequestType.MEMBER_INVITE: "admin_member_invite",
}

NOTIFICATION_KEYS: tuple[str, ...] = (
    FRIEND_REQUESTS,
    GROUP_INVITATIONS,
    REFUND_REQUESTS,
    *ADMIN_REQUEST_KEYS.values(),
)


def effective_prefs(user: User) -> dict[str, bool]:
    stored = user.notification_prefs or {}
    return {key: bool(stored.get(key, True)) for key in NOTIFICATION_KEYS}


def wants_email(user: User, key: str) -> bool:
    if user.deleted_at is not None:
        return False
    return effective_prefs(user).get(key, True)
