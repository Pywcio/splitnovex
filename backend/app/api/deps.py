import hmac
import uuid

import jwt
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.security import decode_token
from app.models import User

bearer_scheme = HTTPBearer()


def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or expired token",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = decode_token(credentials.credentials)
        if payload.get("type") != "access":
            raise credentials_exception
        user_id = uuid.UUID(payload["sub"])
    except (jwt.InvalidTokenError, KeyError, ValueError):
        raise credentials_exception

    user = db.get(User, user_id)
    if user is None or not token_still_valid(user, payload):
        raise credentials_exception
    ensure_account_usable(user)

    return user


def token_still_valid(user: User, payload: dict) -> bool:
    """
    JWT jest bezstanowy, więc „wylogowanie wszędzie” robimy znacznikiem czasu:
    token wydany (iat) przed user.tokens_valid_after jest odrzucany.
    """
    if user.deleted_at is not None:
        return False  # usunięte konto — żaden token już nie działa
    if user.tokens_valid_after is None:
        return True
    iat = payload.get("iat")
    if iat is None:
        return False
    # iat ma rozdzielczość sekund — porównujemy z obciętym znacznikiem
    return int(iat) >= int(user.tokens_valid_after.timestamp())


def ensure_account_usable(user: User) -> None:
    """Zablokowane konto / wymuszona zmiana hasła — kod błędu czyta frontend."""
    if user.is_blocked:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail={"code": "ACCOUNT_BLOCKED"})
    if user.must_change_password:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail={"code": "PASSWORD_CHANGE_REQUIRED"}
        )


def get_verified_user(current_user: User = Depends(get_current_user)) -> User:
    """Jak get_current_user, ale wymaga potwierdzonego adresu e-mail (403 w p.p.)."""
    if not current_user.is_email_verified:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Email address is not verified",
        )
    return current_user


def require_admin_gateway(request: Request) -> None:
    """
    Druga warstwa ochrony panelu admina (pierwsza to mTLS w Caddy).
    Nagłówek X-Admin-Gateway dokleja tylko Caddy na subdomenie admina; na głównej
    domenie Caddy go usuwa. Bez sekretu w konfiguracji panel jest całkowicie wyłączony.
    """
    expected = settings.ADMIN_GATEWAY_SECRET
    given = request.headers.get("x-admin-gateway", "")
    if not expected or not hmac.compare_digest(given.encode(), expected.encode()):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Forbidden")


def get_superadmin(current_user: User = Depends(get_verified_user)) -> User:
    if not current_user.is_superadmin:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Forbidden")
    return current_user
