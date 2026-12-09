from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    DATABASE_URL: str
    ROOT_PATH: str = "/api"
    JWT_SECRET_KEY: str
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7

    FRONTEND_URL: str = "http://localhost:3000"
    EMAIL_PROVIDER: str = "console"  # "smtp" | "resend" | "console"
    EMAIL_FROM: str = "SplitNoVEX <noreply@splitnovex.local>"
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_USE_SSL: bool = False
    SMTP_USE_TLS: bool = True
    RESEND_API_KEY: str = ""

    # Główni administratorzy platformy (lista e-maili po przecinku, z .env)
    SUPERADMIN_EMAILS: str = ""
    # Sekret, który dokleja WYŁĄCZNIE Caddy na subdomenie admina (za mTLS).
    # Bez niego API panelu admina zwraca 403, nawet z poprawnym tokenem admina.
    ADMIN_GATEWAY_SECRET: str = ""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


    @property
    def superadmin_emails(self) -> set[str]:
        return {e.strip().lower() for e in self.SUPERADMIN_EMAILS.split(",") if e.strip()}


settings = Settings()