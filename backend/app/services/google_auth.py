"""
Weryfikacja ID tokenu z „Zaloguj przez Google” (Google Identity Services).

Token to JWT podpisany kluczem RSA Google. Zanim komukolwiek zaufamy, sprawdzamy:
  - podpis (klucze publiczne Google z JWKS, cache'owane),
  - aud == nasz GOOGLE_CLIENT_ID (token wydany dla TEJ aplikacji, nie dla cudzej),
  - iss == accounts.google.com,
  - exp/iat (ważność) — robi to PyJWT,
  - email_verified == true (Google potwierdził, że ten e-mail należy do konta).
"""

import json
import logging
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass

import jwt
from jwt import PyJWKClient

from app.core.config import settings

GOOGLE_CERTS_URL = "https://www.googleapis.com/oauth2/v3/certs"
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
# Kod z initCodeClient w trybie popup trafia do strony przez postMessage — Google wymaga
# wtedy przy wymianie redirect_uri równego dokładnie "postmessage".
POPUP_REDIRECT_URI = "postmessage"

logger = logging.getLogger("splitvex.google")
GOOGLE_ISSUERS = {"accounts.google.com", "https://accounts.google.com"}

# Klient JWKS trzyma klucze w pamięci (Google rotuje je co kilka dni)
_jwks_client = PyJWKClient(GOOGLE_CERTS_URL, cache_keys=True, lifespan=3600, timeout=5)


class GoogleTokenError(Exception):
    """Token/kod nieprawidłowy — wina klienta (401)."""


class GoogleUnavailableError(Exception):
    """Google nie odpowiedział poprawnie — problem po stronie sieci/Google (502)."""


def code_flow_enabled() -> bool:
    return bool(settings.GOOGLE_CLIENT_ID and settings.GOOGLE_CLIENT_SECRET)


@dataclass
class GoogleIdentity:
    sub: str
    email: str
    name: str


def verify_google_id_token(token: str) -> GoogleIdentity:
    if not settings.GOOGLE_CLIENT_ID:
        raise GoogleTokenError("Google login is not configured")
    try:
        signing_key = _jwks_client.get_signing_key_from_jwt(token).key
        claims = jwt.decode(
            token,
            signing_key,
            algorithms=["RS256"],  # stała lista — nie ufamy polu "alg" z nagłówka tokenu
            audience=settings.GOOGLE_CLIENT_ID,
            options={"require": ["exp", "iat", "iss", "aud", "sub"]},
            leeway=30,
        )
    except (jwt.PyJWTError, jwt.exceptions.PyJWKClientError) as exc:
        raise GoogleTokenError(f"Invalid Google token: {exc}") from exc

    if claims.get("iss") not in GOOGLE_ISSUERS:
        raise GoogleTokenError("Invalid issuer")
    if claims.get("email_verified") is not True or not claims.get("email"):
        raise GoogleTokenError("Google email is not verified")

    email = str(claims["email"]).strip().lower()
    name = str(claims.get("name") or claims.get("given_name") or email.split("@")[0]).strip()
    return GoogleIdentity(sub=str(claims["sub"]), email=email, name=name)


def exchange_code_for_identity(code: str) -> GoogleIdentity:
    """
    Wymienia jednorazowy kod autoryzacyjny na tokeny (serwer ↔ Google, z Client Secret)
    i zwraca zweryfikowaną tożsamość. Kodu nie da się użyć bez naszego sekretu ani drugi raz.
    """
    if not code_flow_enabled():
        raise GoogleTokenError("Google code flow is not configured")

    body = urllib.parse.urlencode(
        {
            "code": code,
            "client_id": settings.GOOGLE_CLIENT_ID,
            "client_secret": settings.GOOGLE_CLIENT_SECRET,
            "redirect_uri": POPUP_REDIRECT_URI,
            "grant_type": "authorization_code",
        }
    ).encode()
    request = urllib.request.Request(
        GOOGLE_TOKEN_URL,
        data=body,
        headers={"Content-Type": "application/x-www-form-urlencoded", "Accept": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=10) as response:
            data = json.loads(response.read())
    except urllib.error.HTTPError as exc:
        # 400/401 = zły, zużyty lub wygasły kod (albo zła konfiguracja klienta) — loguj sam kod błędu
        try:
            error = json.loads(exc.read()).get("error", "unknown")
        except Exception:
            error = "unparseable"
        if error == "invalid_client":
            logger.error("Google token exchange: invalid_client — sprawdź GOOGLE_CLIENT_ID/SECRET")
            raise GoogleUnavailableError("Google client misconfigured") from None
        if exc.code >= 500:
            raise GoogleUnavailableError(f"Google error {exc.code}") from None
        logger.info("Google token exchange rejected: %s", error)
        raise GoogleTokenError(f"Code rejected: {error}") from None
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
        raise GoogleUnavailableError(f"Google unreachable: {type(exc).__name__}") from None

    id_token = data.get("id_token") if isinstance(data, dict) else None
    if not id_token:
        # Brak id_token = brak zakresu "openid" — traktujemy jak nieprawidłowe żądanie
        raise GoogleTokenError("No id_token in Google response")
    # Token z kanału serwer–Google i tak weryfikujemy w pełni (podpis, aud, iss, e-mail)
    return verify_google_id_token(id_token)
