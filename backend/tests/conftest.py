"""
Testy działają na OSOBNEJ bazie (DATABASE_URL wskazuje na splitvex_test — patrz scripts/test.sh).
Każdy test dostaje świeżych użytkowników z unikalnymi adresami, więc testy nie muszą czyścić bazy.
"""

import os
import uuid

import pytest

assert os.environ.get("DATABASE_URL", "").rstrip("/").endswith("_test"), "Testy uruchamiaj tylko na bazie *_test"
os.environ.setdefault("EMAIL_PROVIDER", "console")

from fastapi.testclient import TestClient  # noqa: E402

from app.api.deps import get_superadmin, require_admin_gateway  # noqa: E402
from app.core import rate_limit  # noqa: E402
from app.core.database import SessionLocal  # noqa: E402
from app.core.security import create_access_token, hash_password  # noqa: E402
from app.main import app  # noqa: E402
from app.models.models import Group, GroupMember, GroupRole, User  # noqa: E402


@pytest.fixture(autouse=True)
def _clean_limits():
    rate_limit.reset()
    app.dependency_overrides.clear()
    yield
    app.dependency_overrides.clear()


@pytest.fixture
def db():
    s = SessionLocal()
    yield s
    s.close()


@pytest.fixture
def client():
    return TestClient(app)


@pytest.fixture
def make_user(db):
    def _make(name="user", password="Haslo123!xyz", **kw):
        u = User(
            email=f"{name}-{uuid.uuid4().hex[:8]}@example.com",
            name=name,
            password_hash=hash_password(password),
            is_email_verified=True,
            terms_version="test",
            **kw,
        )
        u.accept_terms()
        db.add(u)
        db.commit()
        db.refresh(u)
        return u

    return _make


@pytest.fixture
def auth():
    return lambda u: {"Authorization": f"Bearer {create_access_token(u.id)}"}


@pytest.fixture
def make_group(db):
    def _make(admin, members=(), name="Grupa", currency="PLN", **kw):
        g = Group(name=name, currency=currency, created_by_id=admin.id, **kw)
        db.add(g)
        db.flush()
        db.add(GroupMember(group_id=g.id, user_id=admin.id, role=GroupRole.ADMIN))
        for m in members:
            db.add(GroupMember(group_id=g.id, user_id=m.id, role=GroupRole.MEMBER))
        db.commit()
        db.refresh(g)
        return g

    return _make


@pytest.fixture
def as_admin(make_user):
    """Panel admina bez mTLS/sekretu bramki — zwraca konto „głównego admina”."""
    boss = make_user("boss")
    app.dependency_overrides[require_admin_gateway] = lambda: None
    app.dependency_overrides[get_superadmin] = lambda: boss
    return boss
