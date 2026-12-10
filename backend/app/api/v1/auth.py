import hashlib
import hmac
import secrets
import uuid
from datetime import datetime, timedelta, timezone

import jwt
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import ensure_account_usable, get_current_user, token_still_valid
from app.core.config import settings
from app.core.rate_limit import hit, limit_by_ip
from app.core.database import get_db
from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    burn_password_check,
    hash_password,
    verify_password,
)
from app.models.models import CodePurpose, User, VerificationCode
from app.services.login_log import record_login
from app.schemas.auth import (
    AuthResponse,
    EmailOnlyRequest,
    ForgotPasswordRequest,
    GoogleCodeRequest,
    GoogleLoginRequest,
    LoginRequest,
    RefreshRequest,
    RegisterRequest,
    ResetPasswordRequest,
    TokenResponse,
    UserResponse,
    UserUpdateRequest,
    VerifyEmailCodeRequest,
    VerifyEmailRequest,
)
from app.services.google_auth import (
    GoogleIdentity,
    GoogleTokenError,
    GoogleUnavailableError,
    code_flow_enabled,
    exchange_code_for_identity,
    verify_google_id_token,
)
from app.services.email_service import (
    send_account_exists_email,
    send_password_change_required_email,
    send_password_reset_email,
    send_verification_code_email,
)

router = APIRouter(prefix="/auth", tags=["Auth"])

CODE_TTL_MINUTES = 15
MAX_CODE_ATTEMPTS = 5
RESEND_COOLDOWN_SECONDS = 60


def _hash_code(code: str) -> str:
    return hashlib.sha256(f"{settings.JWT_SECRET_KEY}:{code}".encode()).hexdigest()


def _create_verification_code(
    db: Session, user_id: uuid.UUID, purpose: CodePurpose
) -> str:
    now = datetime.now(timezone.utc)
    # Unieważniamy poprzednie nieużyte kody dla tego celu
    old_codes = db.scalars(
        select(VerificationCode).where(
            VerificationCode.user_id == user_id,
            VerificationCode.purpose == purpose,
            VerificationCode.used_at.is_(None),
        )
    ).all()
    for c in old_codes:
        c.used_at = now

    raw_code = f"{secrets.randbelow(1_000_000):06d}"
    db.add(
        VerificationCode(
            user_id=user_id,
            purpose=purpose,
            code_hash=_hash_code(raw_code),
            expires_at=now + timedelta(minutes=CODE_TTL_MINUTES),
        )
    )
    return raw_code


def _verify_user_code(
    db: Session, user_id: uuid.UUID, purpose: CodePurpose, raw_code: str
) -> VerificationCode:
    now = datetime.now(timezone.utc)
    record = db.scalar(
        select(VerificationCode)
        .where(
            VerificationCode.user_id == user_id,
            VerificationCode.purpose == purpose,
            VerificationCode.used_at.is_(None),
        )
        .order_by(VerificationCode.created_at.desc())
    )

    if not record or record.expires_at <= now:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Verification code is invalid or expired",
        )

    if record.attempts >= MAX_CODE_ATTEMPTS:
        record.used_at = now
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many failed attempts. Please request a new code.",
        )

    if not hmac.compare_digest(record.code_hash, _hash_code(raw_code)):
        record.attempts += 1
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid verification code",
        )

    record.used_at = now
    return record


def _recent_code(db: Session, user_id: uuid.UUID, purpose: CodePurpose) -> bool:
    """Czy w ostatnich RESEND_COOLDOWN_SECONDS wysłaliśmy już kod w tym celu."""
    since = datetime.now(timezone.utc) - timedelta(seconds=RESEND_COOLDOWN_SECONDS)
    return db.scalar(
        select(VerificationCode.id).where(
            VerificationCode.user_id == user_id,
            VerificationCode.purpose == purpose,
            VerificationCode.created_at > since,
        )
    ) is not None


GENERIC_CODE_ERROR = "Invalid email or code"


def _check_code_public(db: Session, email: str, user: User | None, purpose: CodePurpose, raw_code: str) -> None:
    """Sprawdzenie kodu na endpointach bez logowania (reset hasła, potwierdzenie adresu).

    Odpowiedź ma być taka sama dla istniejącego i nieistniejącego adresu, dlatego:
    - limit prób liczymy na adres e-mail w pamięci (działa też dla adresów spoza bazy)
      i jest on niższy niż licznik prób w bazie, więc to on zawsze odpowiada pierwszy 429;
    - wszystkie błędy kodu (brak, wygasły, zły, wyczerpany) mają jeden komunikat.
    """
    hit(f"code-{purpose.value}", email, MAX_CODE_ATTEMPTS, CODE_TTL_MINUTES * 60)
    if not user:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=GENERIC_CODE_ERROR)
    try:
        _verify_user_code(db, user.id, purpose, raw_code)
    except HTTPException as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=GENERIC_CODE_ERROR) from e


@router.post("/register", status_code=status.HTTP_202_ACCEPTED, dependencies=[Depends(limit_by_ip("register", 5, 3600))])
def register(
    payload: RegisterRequest,
    background_tasks: BackgroundTasks,
    request: Request,
    db: Session = Depends(get_db),
):
    """Rejestracja nie zdradza, czy adres jest zajęty (enumeracja kont).

    Odpowiedź jest zawsze ta sama: „sprawdź skrzynkę”. Nowy adres dostaje kod, a zajęty —
    maila „masz już konto”. Tokenów nie wydajemy: logowanie następuje dopiero po wpisaniu
    kodu (POST /auth/verify-email-code), czyli po udowodnieniu dostępu do skrzynki.
    """
    if not payload.accept_terms:
        raise HTTPException(status_code=422, detail={"code": "TERMS_NOT_ACCEPTED"})
    normalized_email = payload.email.strip().lower()
    hit("register-email", normalized_email, 3, 3600)  # max 3 maile rejestracyjne na adres na godzinę

    # Hash liczymy w obu gałęziach, żeby czas odpowiedzi był podobny
    password_hash = hash_password(payload.password)
    existing = db.scalar(select(User).where(User.email == normalized_email))
    if existing:
        if existing.deleted_at is None:
            background_tasks.add_task(send_account_exists_email, existing.email, existing.name, existing.locale)
        return {"status": "verification_sent"}

    user = User(
        email=normalized_email,
        name=payload.name.strip(),
        password_hash=password_hash,
        locale=payload.locale,
        is_email_verified=False,
    )
    user.accept_terms()
    db.add(user)
    db.flush()

    raw_code = _create_verification_code(db, user.id, CodePurpose.EMAIL_VERIFY)
    db.commit()
    record_login(db, request, user, "REGISTER")

    background_tasks.add_task(
        send_verification_code_email, user.email, user.name, raw_code, user.locale
    )
    return {"status": "verification_sent"}


@router.post("/verify-email-code", response_model=AuthResponse, dependencies=[Depends(limit_by_ip("codes", 30, 900))])
def verify_email_code(payload: VerifyEmailCodeRequest, request: Request, db: Session = Depends(get_db)):
    """Kod z maila po rejestracji → adres potwierdzony i od razu zalogowanie."""
    normalized_email = payload.email.strip().lower()
    user = db.scalar(select(User).where(User.email == normalized_email))
    # Już potwierdzony adres traktujemy jak nieistniejący — ta ścieżka służy tylko nowym kontom
    _check_code_public(db, normalized_email, user if user and not user.is_email_verified else None, CodePurpose.EMAIL_VERIFY, payload.code)
    user.is_email_verified = True
    db.commit()
    ensure_account_usable(user)
    record_login(db, request, user, "LOGIN")
    db.refresh(user)
    return AuthResponse(
        access_token=create_access_token(user.id),
        refresh_token=create_refresh_token(user.id),
        user=UserResponse.model_validate(user),
    )


@router.post("/resend-verification-code", dependencies=[Depends(limit_by_ip("mail", 10, 3600))])
def resend_verification_code(payload: EmailOnlyRequest, background_tasks: BackgroundTasks, db: Session = Depends(get_db)):
    """Ponowna wysyłka kodu bez logowania. Zawsze 200 — nie zdradza, czy konto istnieje."""
    normalized_email = payload.email.strip().lower()
    hit("verify-resend-email", normalized_email, 3, 3600)
    user = db.scalar(select(User).where(User.email == normalized_email))
    if user and not user.is_email_verified and user.deleted_at is None and not _recent_code(db, user.id, CodePurpose.EMAIL_VERIFY):
        raw_code = _create_verification_code(db, user.id, CodePurpose.EMAIL_VERIFY)
        db.commit()
        background_tasks.add_task(send_verification_code_email, user.email, user.name, raw_code, user.locale)
    return {"status": "ok"}


@router.post("/verify-email", response_model=UserResponse, dependencies=[Depends(limit_by_ip("codes", 30, 900))])
def verify_email(
    payload: VerifyEmailRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if current_user.is_email_verified:
        return current_user

    _verify_user_code(db, current_user.id, CodePurpose.EMAIL_VERIFY, payload.code)
    current_user.is_email_verified = True
    db.commit()
    db.refresh(current_user)
    return current_user


@router.post("/resend-verification", dependencies=[Depends(limit_by_ip("mail", 10, 3600))])
def resend_verification(
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if current_user.is_email_verified:
        return {"status": "already_verified"}

    now = datetime.now(timezone.utc)
    recent = db.scalar(
        select(VerificationCode)
        .where(
            VerificationCode.user_id == current_user.id,
            VerificationCode.purpose == CodePurpose.EMAIL_VERIFY,
            VerificationCode.created_at > now - timedelta(seconds=RESEND_COOLDOWN_SECONDS),
        )
        .order_by(VerificationCode.created_at.desc())
    )
    if recent:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Please wait 60 seconds before requesting another code",
        )

    raw_code = _create_verification_code(db, current_user.id, CodePurpose.EMAIL_VERIFY)
    db.commit()

    background_tasks.add_task(
        send_verification_code_email,
        current_user.email,
        current_user.name,
        raw_code,
        current_user.locale,
    )
    return {"status": "sent"}


@router.post("/forgot-password", dependencies=[Depends(limit_by_ip("mail", 10, 3600))])
def forgot_password(
    payload: ForgotPasswordRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    normalized_email = payload.email.strip().lower()
    hit("reset-email", normalized_email, 3, 3600)  # max 3 maile z kodem na adres na godzinę
    user = db.scalar(select(User).where(User.email == normalized_email))

    # Zawsze zwracamy 200 OK, żeby nie zdradzać, czy dany email istnieje w bazie.
    # Przerwa jak przy ponownej wysyłce kodu: częstsze prośby są po cichu pomijane
    # (bez zalewania skrzynki i bez „odnawiania” kodu, żeby zgadywać dalej).
    if user and not _recent_code(db, user.id, CodePurpose.PASSWORD_RESET):
        raw_code = _create_verification_code(db, user.id, CodePurpose.PASSWORD_RESET)
        db.commit()
        background_tasks.add_task(
            send_password_reset_email, user.email, user.name, raw_code, user.locale
        )

    return {"status": "ok"}


@router.post("/reset-password", dependencies=[Depends(limit_by_ip("codes", 30, 900))])
def reset_password(payload: ResetPasswordRequest, db: Session = Depends(get_db)):
    normalized_email = payload.email.strip().lower()
    user = db.scalar(select(User).where(User.email == normalized_email))
    _check_code_public(db, normalized_email, user, CodePurpose.PASSWORD_RESET, payload.code)
    user.password_hash = hash_password(payload.new_password)
    user.has_password = True
    user.pending_password_hash = None
    user.is_email_verified = True
    user.must_change_password = False
    # Nowe hasło = wylogowanie wszystkich starych sesji (np. gdy ktoś przejął konto)
    user.tokens_valid_after = datetime.now(timezone.utc)
    db.commit()
    return {"status": "password_reset"}


def _send_forced_change_code(db: Session, background_tasks: BackgroundTasks, user: User) -> None:
    """Kod do wymuszonej zmiany hasła (z limitem jak przy ponownym wysyłaniu kodu)."""
    last = db.scalar(
        select(VerificationCode)
        .where(
            VerificationCode.user_id == user.id,
            VerificationCode.purpose == CodePurpose.PASSWORD_RESET,
            VerificationCode.used_at.is_(None),
        )
        .order_by(VerificationCode.created_at.desc())
    )
    now = datetime.now(timezone.utc)
    if last and (now - last.created_at).total_seconds() < RESEND_COOLDOWN_SECONDS:
        return  # świeży kod już poszedł — nie spamujemy przy kolejnych próbach logowania
    raw_code = _create_verification_code(db, user.id, CodePurpose.PASSWORD_RESET)
    db.commit()
    background_tasks.add_task(
        send_password_change_required_email, user.email, user.name, raw_code, user.locale
    )


@router.post("/login", response_model=AuthResponse, dependencies=[Depends(limit_by_ip("login-ip", 30, 900))])
def login(
    payload: LoginRequest, background_tasks: BackgroundTasks, request: Request, db: Session = Depends(get_db)
):
    normalized_email = payload.email.strip().lower()
    # Zgadywanie hasła do jednego konta z wielu IP — limit także na adres e-mail
    hit("login-email", normalized_email, 10, 900)
    user = db.scalar(select(User).where(User.email == normalized_email))

    if user is None:
        burn_password_check(payload.password)  # ten sam koszt czasu co przy istniejącym koncie
    if not user or not verify_password(payload.password, user.password_hash):
        if user and user.deleted_at is None:
            record_login(db, request, user, "LOGIN_FAILED")  # nieudana próba na istniejące konto
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    # Stan konta zdradzamy dopiero po poprawnym haśle (brak enumeracji kont)
    if user.must_change_password and not user.is_blocked:
        _send_forced_change_code(db, background_tasks, user)
    try:
        ensure_account_usable(user)
    except HTTPException:
        record_login(db, request, user, "LOGIN_DENIED")
        raise
    record_login(db, request, user, "LOGIN")

    return AuthResponse(
        access_token=create_access_token(user.id),
        refresh_token=create_refresh_token(user.id),
        user=UserResponse.model_validate(user),
    )


@router.get("/google/config")
def google_config():
    """Client ID jest publiczny (widać go w kodzie strony) — frontend pobiera go stąd w runtime."""
    # code_flow = jest też Client Secret → frontend pokazuje własny przycisk zamiast gotowego
    return {"client_id": settings.GOOGLE_CLIENT_ID or None, "code_flow": code_flow_enabled()}


@router.post("/google", response_model=AuthResponse, dependencies=[Depends(limit_by_ip("google", 30, 900))])
def google_login(
    payload: GoogleLoginRequest, background_tasks: BackgroundTasks, request: Request, db: Session = Depends(get_db)
):
    """Logowanie ID tokenem z gotowego przycisku Google (zapasowo, gdy nie ma Client Secret)."""
    try:
        identity = verify_google_id_token(payload.credential)
    except GoogleTokenError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail={"code": "GOOGLE_TOKEN_INVALID"})
    return _login_with_google_identity(identity, payload.locale, payload.accept_terms, background_tasks, request, db)


@router.post("/google/code", response_model=AuthResponse, dependencies=[Depends(limit_by_ip("google", 30, 900))])
def google_code_login(
    payload: GoogleCodeRequest, background_tasks: BackgroundTasks, request: Request, db: Session = Depends(get_db)
):
    """Logowanie kodem autoryzacyjnym z własnego przycisku (backend wymienia kod w Google)."""
    try:
        identity = exchange_code_for_identity(payload.code)
    except GoogleTokenError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail={"code": "GOOGLE_CODE_INVALID"})
    except GoogleUnavailableError:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail={"code": "GOOGLE_UNAVAILABLE"})
    return _login_with_google_identity(identity, payload.locale, payload.accept_terms, background_tasks, request, db)


def _login_with_google_identity(
    identity: GoogleIdentity,
    locale: str,
    accept_terms: bool,
    background_tasks: BackgroundTasks,
    request: Request,
    db: Session,
) -> AuthResponse:
    now = datetime.now(timezone.utc)
    created = False
    user = db.scalar(select(User).where(User.google_sub == identity.sub))
    if user is None:
        user = db.scalar(select(User).where(User.email == identity.email))
        if user is not None:
            # Konto z tym e-mailem już istnieje — łączymy je z Google
            if not user.is_email_verified:
                # Ochrona przed „pre-hijackingiem”: ktoś mógł założyć konto na cudzy e-mail
                # i czekać, aż właściciel zaloguje się przez Google. Unieważniamy jego hasło
                # i sesje — właściciel może ustawić własne hasło przez „Nie pamiętasz hasła?”.
                user.password_hash = hash_password(secrets.token_urlsafe(32))
                user.has_password = False
                user.tokens_valid_after = now
                user.is_email_verified = True
            user.google_sub = identity.sub
        else:
            # Nowe konto: e-mail potwierdzony przez Google, hasło losowe (nieznane nikomu)
            name = identity.name[:100]
            if len(name) < 2:
                name = identity.email.split("@")[0][:100].ljust(2, "_")
            user = User(
                email=identity.email,
                name=name,
                password_hash=hash_password(secrets.token_urlsafe(32)),
                locale=locale,
                is_email_verified=True,
                google_sub=identity.sub,
                has_password=False,
            )
            db.add(user)
            created = True
        db.commit()
        db.refresh(user)

    # Checkbox zaznaczony na ekranie rejestracji — zapisujemy akceptację (także przy istniejącym koncie)
    if accept_terms and not user.terms_accepted and user.deleted_at is None:
        user.accept_terms()
        db.commit()
        db.refresh(user)

    # Te same zasady co przy haśle: blokada / wymuszona zmiana hasła
    if user.must_change_password and not user.is_blocked:
        _send_forced_change_code(db, background_tasks, user)
    try:
        ensure_account_usable(user)
    except HTTPException as exc:
        record_login(db, request, user, "LOGIN_DENIED")
        if isinstance(exc.detail, dict) and exc.detail.get("code") == "PASSWORD_CHANGE_REQUIRED":
            # Przy logowaniu kodem frontend nie zna e-maila, a potrzebuje go do formularza zmiany
            # hasła. Użytkownik właśnie udowodnił przez Google, że to jego konto — można go podać.
            raise HTTPException(
                status_code=exc.status_code, detail={"code": "PASSWORD_CHANGE_REQUIRED", "email": user.email}
            ) from None
        raise
    record_login(db, request, user, "REGISTER_GOOGLE" if created else "LOGIN_GOOGLE")

    return AuthResponse(
        access_token=create_access_token(user.id),
        refresh_token=create_refresh_token(user.id),
        user=UserResponse.model_validate(user),
    )


@router.post("/refresh", response_model=TokenResponse, dependencies=[Depends(limit_by_ip("refresh", 120, 900))])
def refresh_tokens(payload: RefreshRequest, db: Session = Depends(get_db)):
    try:
        decoded = decode_token(payload.refresh_token)
        if decoded.get("type") != "refresh":
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token type")
        user_id = uuid.UUID(decoded["sub"])
    except (jwt.InvalidTokenError, KeyError, ValueError):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired refresh token")

    user = db.get(User, user_id)
    if not user or not token_still_valid(user, decoded):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired refresh token")
    ensure_account_usable(user)

    return TokenResponse(
        access_token=create_access_token(user.id),
        refresh_token=create_refresh_token(user.id),
    )


@router.get("/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)):
    return current_user


@router.patch("/me", response_model=UserResponse)
def update_me(
    payload: UserUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    # Celowo get_current_user (nie get_verified_user): język można zmienić
    # także na ekranie weryfikacji, żeby kolejny kod przyszedł w nowym języku.
    for field, value in payload.model_dump(exclude_unset=True).items():
        if value is not None:
            setattr(current_user, field, value)
    db.commit()
    db.refresh(current_user)
    return current_user