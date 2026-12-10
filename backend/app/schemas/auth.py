import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


class RegisterRequest(BaseModel):
    email: EmailStr
    name: str = Field(min_length=2, max_length=100)
    password: str = Field(min_length=8, max_length=128)
    locale: Literal["pl", "en"] = "pl"
    # Zaznaczony checkbox „Akceptuję Regulamin” — bez niego konta nie zakładamy
    accept_terms: bool = False


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class RefreshRequest(BaseModel):
    refresh_token: str


class VerifyEmailRequest(BaseModel):
    code: str = Field(pattern=r"^\d{6}$")


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class VerifyEmailCodeRequest(BaseModel):
    """Potwierdzenie adresu po rejestracji — bez logowania (rejestracja nie wydaje już tokenów)."""
    email: EmailStr
    code: str = Field(pattern=r"^\d{6}$")


class EmailOnlyRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    email: EmailStr
    code: str = Field(pattern=r"^\d{6}$")
    new_password: str = Field(min_length=8, max_length=128)


class GoogleLoginRequest(BaseModel):
    # ID token (JWT) z Google Identity Services
    credential: str = Field(min_length=20, max_length=4096)
    locale: Literal["pl", "en"] = "pl"
    accept_terms: bool = False


class GoogleCodeRequest(BaseModel):
    # Jednorazowy kod autoryzacyjny z okienka Google (initCodeClient, tryb popup)
    code: str = Field(min_length=10, max_length=2048)
    locale: Literal["pl", "en"] = "pl"
    # Checkbox z rejestracji. Z ekranu logowania False — wtedy akceptacja na ekranie w aplikacji
    accept_terms: bool = False


class UserUpdateRequest(BaseModel):
    locale: Literal["pl", "en"] | None = None
    name: str | None = Field(default=None, min_length=2, max_length=100)

    @field_validator("name")
    @classmethod
    def _strip_name(cls, v: str | None) -> str | None:
        if v is None:
            return v
        v = " ".join(v.split())  # bez spacji na brzegach i podwójnych w środku
        if len(v) < 2:
            raise ValueError("Name must have at least 2 characters")
        return v


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: EmailStr
    name: str
    locale: str
    is_email_verified: bool
    is_superadmin: bool = False
    has_password: bool = True
    google_linked: bool = False
    # False = trzeba pokazać ekran akceptacji (nowe konto z Google albo nowa wersja Regulaminu)
    terms_accepted: bool = False
    # Ostatnio zaakceptowana wersja (None = nigdy) — frontend rozróżnia „pierwsza akceptacja” i „nowa wersja”
    terms_version: str | None = None
    created_at: datetime


class AuthResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    user: UserResponse


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"