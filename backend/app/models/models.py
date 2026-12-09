import enum
import secrets
import uuid
from datetime import datetime

from sqlalchemy import (
    Boolean,
    DateTime,
    Enum,
    Float,
    ForeignKey,
    Integer,
    String,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class FriendshipStatus(str, enum.Enum):
    PENDING = "PENDING"
    ACCEPTED = "ACCEPTED"
    DECLINED = "DECLINED"


class GroupRole(str, enum.Enum):
    ADMIN = "ADMIN"
    MEMBER = "MEMBER"


class InvitationType(str, enum.Enum):
    FRIEND = "FRIEND"
    GROUP = "GROUP"


class InvitationStatus(str, enum.Enum):
    PENDING = "PENDING"
    ACCEPTED = "ACCEPTED"
    DECLINED = "DECLINED"
    EXPIRED = "EXPIRED"


class SplitType(str, enum.Enum):
    EQUAL = "EQUAL"
    WEIGHT = "WEIGHT"
    EXACT = "EXACT"
    PERCENTAGE = "PERCENTAGE"

class RequestType(str, enum.Enum):
    EXPENSE_CREATE = "EXPENSE_CREATE"
    EXPENSE_UPDATE = "EXPENSE_UPDATE"
    EXPENSE_DELETE = "EXPENSE_DELETE"
    SETTLEMENT_CREATE = "SETTLEMENT_CREATE"
    SETTLEMENT_DELETE = "SETTLEMENT_DELETE"
    MEMBER_ADD = "MEMBER_ADD"
    MEMBER_INVITE = "MEMBER_INVITE"


class RequestStatus(str, enum.Enum):
    PENDING = "PENDING"
    APPROVED = "APPROVED"
    REJECTED = "REJECTED"
    CANCELLED = "CANCELLED"


class CodePurpose(str, enum.Enum):
    EMAIL_VERIFY = "EMAIL_VERIFY"
    PASSWORD_RESET = "PASSWORD_RESET"
    EMAIL_CHANGE = "EMAIL_CHANGE"  # kod wysłany na NOWY adres
    PASSWORD_CHANGE = "PASSWORD_CHANGE"  # potwierdzenie zmiany hasła z ustawień
    ACCOUNT_DELETE = "ACCOUNT_DELETE"  # potwierdzenie trwałego usunięcia konta


class User(Base):
    __tablename__ = "users"

    is_email_verified: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default="false", nullable=False
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    locale: Mapped[str] = mapped_column(String(5), default="pl", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    # Stały identyfikator konta Google („sub” z ID tokenu) — nie zmienia się, w przeciwieństwie do e-maila
    google_sub: Mapped[str | None] = mapped_column(String(255), unique=True, index=True, nullable=True)

    # Zarządzane z panelu głównego admina
    is_blocked: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false", nullable=False)
    must_change_password: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default="false", nullable=False
    )
    # Tokeny JWT wydane przed tą chwilą są nieważne (blokada, wymuszona zmiana hasła, reset)
    tokens_valid_after: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    # Czy użytkownik zna swoje hasło (konto założone przez Google ma losowe, nieznane nikomu)
    has_password: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true", nullable=False)
    # Zmiany czekające na potwierdzenie kodem z maila
    pending_email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    pending_password_hash: Mapped[str | None] = mapped_column(String(255), nullable=True)
    # Ustawienia powiadomień e-mail: {klucz: bool}; brak klucza = włączone
    notification_prefs: Mapped[dict] = mapped_column(JSONB, default=dict, server_default="{}", nullable=False)
    # Akceptacja Regulaminu: kiedy i którą wersję (dowód zawarcia umowy). NULL = jeszcze nie zaakceptował
    terms_accepted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    terms_version: Mapped[str | None] = mapped_column(String(20), nullable=True)
    # Konto usunięte (zanonimizowane) — zostaje tylko jako „Usunięte konto” w historii grup
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    group_memberships: Mapped[list["GroupMember"]] = relationship(back_populates="user")

    @property
    def google_linked(self) -> bool:
        return self.google_sub is not None

    @property
    def terms_accepted(self) -> bool:
        """Czy zaakceptował AKTUALNĄ wersję Regulaminu (po zmianie wersji — znowu False)."""
        from app.core.legal import TERMS_VERSION

        return self.terms_version == TERMS_VERSION

    def accept_terms(self) -> None:
        from datetime import timezone as _tz

        from app.core.legal import TERMS_VERSION

        self.terms_accepted_at = datetime.now(_tz.utc)
        self.terms_version = TERMS_VERSION

    @property
    def is_superadmin(self) -> bool:
        from app.core.config import settings

        return self.is_email_verified and self.email.lower() in settings.superadmin_emails


class Friendship(Base):
    __tablename__ = "friendships"
    __table_args__ = (UniqueConstraint("sender_id", "receiver_id", name="uq_friendship_pair"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    sender_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    receiver_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    status: Mapped[FriendshipStatus] = mapped_column(Enum(FriendshipStatus), default=FriendshipStatus.PENDING, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    sender: Mapped["User"] = relationship(foreign_keys=[sender_id])
    receiver: Mapped["User"] = relationship(foreign_keys=[receiver_id])


class Group(Base):
    __tablename__ = "groups"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str | None] = mapped_column(String(500), nullable=True)
    currency: Mapped[str] = mapped_column(String(3), default="PLN", nullable=False)
    # Uprawnienia ustawiane przez adminów grupy
    only_admin_can_invite: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default="false", nullable=False
    )
    only_admin_can_edit_expenses: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default="false", nullable=False
    )
    created_by_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    members: Mapped[list["GroupMember"]] = relationship(back_populates="group", cascade="all, delete-orphan")
    expenses: Mapped[list["Expense"]] = relationship(back_populates="group", cascade="all, delete-orphan")
    settlements: Mapped[list["Settlement"]] = relationship(back_populates="group", cascade="all, delete-orphan")


class GroupMember(Base):
    __tablename__ = "group_members"
    __table_args__ = (UniqueConstraint("group_id", "user_id", name="uq_group_member"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    group_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("groups.id", ondelete="CASCADE"), nullable=False)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    role: Mapped[GroupRole] = mapped_column(Enum(GroupRole), default=GroupRole.MEMBER, nullable=False)
    joined_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    group: Mapped["Group"] = relationship(back_populates="members")
    user: Mapped["User"] = relationship(back_populates="group_memberships")


class Invitation(Base):
    __tablename__ = "invitations"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    token: Mapped[str] = mapped_column(String(64), unique=True, index=True, default=lambda: secrets.token_urlsafe(32))
    email: Mapped[str] = mapped_column(String(255), index=True, nullable=False)
    type: Mapped[InvitationType] = mapped_column(Enum(InvitationType), nullable=False)
    status: Mapped[InvitationStatus] = mapped_column(Enum(InvitationStatus), default=InvitationStatus.PENDING, nullable=False)
    group_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("groups.id", ondelete="CASCADE"), nullable=True)
    inviter_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    inviter: Mapped["User"] = relationship(foreign_keys=[inviter_id])
    group: Mapped["Group | None"] = relationship()


class Expense(Base):
    __tablename__ = "expenses"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    group_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("groups.id", ondelete="CASCADE"), index=True, nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    amount: Mapped[int] = mapped_column(Integer, nullable=False)  # w groszach
    split_type: Mapped[SplitType] = mapped_column(Enum(SplitType), default=SplitType.EQUAL, nullable=False)
    paid_by_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), nullable=False)
    expense_date: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # Dane do zwrotu podane przez płacącego: rachunek (26 cyfr, kod QR) i/lub telefon BLIK (9 cyfr)
    refund_account: Mapped[str | None] = mapped_column(String(26), nullable=True)
    refund_blik_phone: Mapped[str | None] = mapped_column(String(9), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    group: Mapped["Group"] = relationship(back_populates="expenses")
    paid_by: Mapped["User"] = relationship(foreign_keys=[paid_by_id])
    shares: Mapped[list["ExpenseShare"]] = relationship(back_populates="expense", cascade="all, delete-orphan")


class ExpenseShare(Base):
    __tablename__ = "expense_shares"
    __table_args__ = (UniqueConstraint("expense_id", "user_id", name="uq_expense_share"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    expense_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("expenses.id", ondelete="CASCADE"), nullable=False)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    weight: Mapped[float] = mapped_column(Float, default=1.0, nullable=False)
    owed_amount: Mapped[int] = mapped_column(Integer, nullable=False)  # w groszach

    expense: Mapped["Expense"] = relationship(back_populates="shares")
    user: Mapped["User"] = relationship()


class Settlement(Base):
    __tablename__ = "settlements"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    group_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("groups.id", ondelete="CASCADE"), index=True, nullable=False)
    from_user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), nullable=False)
    to_user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), nullable=False)
    amount: Mapped[int] = mapped_column(Integer, nullable=False)  # w groszach
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    group: Mapped["Group"] = relationship(back_populates="settlements")
    from_user: Mapped["User"] = relationship(foreign_keys=[from_user_id])
    to_user: Mapped["User"] = relationship(foreign_keys=[to_user_id])

class RefundRequest(Base):
    """
    Prośba dłużnika o dane do zwrotu (numer rachunku / telefon BLIK), gdy wierzyciel ich nie podał.
    „Otwarta”, dopóki wierzyciel nie poda danych w tej grupie. created_at służy też do limitu (1 / 24 h).
    """

    __tablename__ = "refund_requests"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    group_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("groups.id", ondelete="CASCADE"), index=True, nullable=False)
    requester_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    recipient_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    wants_qr: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    wants_blik: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    requester: Mapped["User"] = relationship(foreign_keys=[requester_id])
    recipient: Mapped["User"] = relationship(foreign_keys=[recipient_id])


class LoginEvent(Base):
    """
    Historia logowań: kiedy, skąd (IP) i z jakiego urządzenia. Do wykrywania nadużyć,
    ochrony kont i ewentualnych żądań uprawnionych organów. Wpisy starsze niż
    LOGIN_EVENTS_RETENTION_DAYS są usuwane automatycznie (app/services/login_log.py).
    """

    __tablename__ = "login_events"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False)
    # REGISTER, REGISTER_GOOGLE, LOGIN, LOGIN_GOOGLE, LOGIN_FAILED (złe hasło), LOGIN_DENIED (blokada itp.)
    event: Mapped[str] = mapped_column(String(20), nullable=False)
    ip: Mapped[str | None] = mapped_column(String(45), nullable=True)
    user_agent: Mapped[str | None] = mapped_column(String(300), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)


class VerificationCode(Base):
    __tablename__ = "verification_codes"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False)
    purpose: Mapped[CodePurpose] = mapped_column(Enum(CodePurpose), nullable=False)
    code_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    attempts: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    user: Mapped["User"] = relationship()

class GroupRequest(Base):
    """Prośba zwykłego członka o wykonanie akcji, którą w tej grupie zatwierdza admin."""

    __tablename__ = "group_requests"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    group_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("groups.id", ondelete="CASCADE"), index=True, nullable=False)
    requester_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    type: Mapped[RequestType] = mapped_column(Enum(RequestType), nullable=False)
    status: Mapped[RequestStatus] = mapped_column(
        Enum(RequestStatus), default=RequestStatus.PENDING, nullable=False, index=True
    )
    # Wydatek / spłata / użytkownik, którego dotyczy prośba (bez FK: obiekt mógł zniknąć)
    target_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    # Dane akcji, np. treść wydatku albo e-mail zapraszanej osoby
    payload: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    # Stan wydatku/spłaty przed zmianą: zapisany przy tworzeniu prośby i nadpisany
    # w chwili decyzji admina — dzięki temu historia pokazuje, co dokładnie zmieniono.
    before_snapshot: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    resolved_by_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )

    requester: Mapped["User"] = relationship(foreign_keys=[requester_id])
    resolved_by: Mapped["User | None"] = relationship(foreign_keys=[resolved_by_id])
