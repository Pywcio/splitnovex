"""Poprawki z raportu bezpieczeństwa: enumeracja kont, przerwa przy resecie hasła, stały czas logowania."""

import uuid

import pytest

from app.api.v1 import auth as auth_api

REG = {"name": "Nowy", "password": "Haslo123!xyz", "locale": "pl", "accept_terms": True}


@pytest.fixture
def mails(monkeypatch):
    """Przechwytuje wysyłane maile: (rodzaj, adres, kod)."""
    sent = []
    monkeypatch.setattr(auth_api, "send_verification_code_email", lambda to, name, code, loc="pl": sent.append(("verify", to, code)))
    monkeypatch.setattr(auth_api, "send_password_reset_email", lambda to, name, code, loc="pl": sent.append(("reset", to, code)))
    monkeypatch.setattr(auth_api, "send_account_exists_email", lambda to, name, loc="pl": sent.append(("exists", to, None)))
    return sent


def new_email():
    return f"nowy-{uuid.uuid4().hex[:8]}@example.com"


# --- 3a. Rejestracja nie zdradza, czy adres jest zajęty

def test_register_same_response_for_new_and_taken_email(client, make_user, mails, db):
    taken = make_user("zajety")
    r_new = client.post("/v1/auth/register", json={**REG, "email": new_email()})
    r_taken = client.post("/v1/auth/register", json={**REG, "email": taken.email})
    assert r_new.status_code == r_taken.status_code == 202
    assert r_new.json() == r_taken.json() == {"status": "verification_sent"}
    assert "access_token" not in r_new.text
    # Prawdziwą informację dostaje tylko właściciel skrzynki
    assert [m[0] for m in mails] == ["verify", "exists"]
    assert mails[1][1] == taken.email
    # Hasło istniejącego konta się nie zmieniło
    db.refresh(taken)
    assert client.post("/v1/auth/login", json={"email": taken.email, "password": "Haslo123!xyz"}).status_code == 200


def test_register_then_verify_code_logs_in(client, mails, db):
    email = new_email()
    client.post("/v1/auth/register", json={**REG, "email": email})
    code = mails[0][2]
    r = client.post("/v1/auth/verify-email-code", json={"email": email, "code": code})
    assert r.status_code == 200
    body = r.json()
    assert body["access_token"] and body["user"]["is_email_verified"] is True
    # Kodu nie da się użyć drugi raz
    again = client.post("/v1/auth/verify-email-code", json={"email": email, "code": code})
    assert again.status_code == 400


def test_verify_code_same_error_for_unknown_wrong_and_verified(client, make_user, mails):
    email = new_email()
    client.post("/v1/auth/register", json={**REG, "email": email})
    verified = make_user("ok")
    responses = [
        client.post("/v1/auth/verify-email-code", json={"email": e, "code": "000000"})
        for e in (new_email(), email, verified.email)
    ]
    assert {r.status_code for r in responses} == {400}
    assert len({r.text for r in responses}) == 1


def test_resend_code_always_ok_and_has_cooldown(client, mails):
    email = new_email()
    client.post("/v1/auth/register", json={**REG, "email": email})
    assert client.post("/v1/auth/resend-verification-code", json={"email": email}).json() == {"status": "ok"}
    assert client.post("/v1/auth/resend-verification-code", json={"email": new_email()}).json() == {"status": "ok"}
    # Kod z rejestracji jest świeży (< 60 s), więc nowy nie poszedł
    assert [m[0] for m in mails] == ["verify"]


# --- 2. Przerwa między mailami „Nie pamiętasz hasła?”

def test_forgot_password_cooldown(client, make_user, mails):
    u = make_user("reset")
    for _ in range(3):
        assert client.post("/v1/auth/forgot-password", json={"email": u.email}).status_code == 200
    assert [m[0] for m in mails] == ["reset"]  # jeden mail, kolejne prośby w ciągu 60 s pominięte


def test_reset_password_cannot_be_renewed_to_keep_guessing(client, make_user, mails):
    u = make_user("guess")
    client.post("/v1/auth/forgot-password", json={"email": u.email})
    codes = [client.post("/v1/auth/reset-password", json={"email": u.email, "code": "000000", "new_password": "NoweHaslo!123"}).status_code for _ in range(6)]
    assert codes == [400] * 5 + [429]
    # Prośba o nowy kod nie odblokowuje zgadywania
    client.post("/v1/auth/forgot-password", json={"email": u.email})
    r = client.post("/v1/auth/reset-password", json={"email": u.email, "code": "000000", "new_password": "NoweHaslo!123"})
    assert r.status_code == 429


def test_reset_password_same_error_for_unknown_email(client, make_user, mails):
    u = make_user("r2")
    client.post("/v1/auth/forgot-password", json={"email": u.email})
    a = client.post("/v1/auth/reset-password", json={"email": u.email, "code": "000000", "new_password": "NoweHaslo!123"})
    b = client.post("/v1/auth/reset-password", json={"email": new_email(), "code": "000000", "new_password": "NoweHaslo!123"})
    assert (a.status_code, a.text) == (b.status_code, b.text)


def test_reset_password_limit_identical_for_unknown_email(client, make_user, mails):
    u = make_user("r3")
    client.post("/v1/auth/forgot-password", json={"email": u.email})
    ghost = new_email()
    seq = lambda e: [client.post("/v1/auth/reset-password", json={"email": e, "code": "000000", "new_password": "NoweHaslo!123"}).status_code for _ in range(6)]
    assert seq(u.email) == seq(ghost) == [400] * 5 + [429]


# --- 3b. Czas odpowiedzi logowania

def test_login_unknown_email_still_hashes(client, monkeypatch, make_user):
    calls = []
    real = auth_api.burn_password_check
    monkeypatch.setattr(auth_api, "burn_password_check", lambda p: (calls.append(p), real(p)))
    r = client.post("/v1/auth/login", json={"email": new_email(), "password": "cokolwiek1"})
    assert r.status_code == 401 and calls == ["cokolwiek1"]
    u = make_user("known")
    r2 = client.post("/v1/auth/login", json={"email": u.email, "password": "zle-haslo"})
    assert r2.status_code == 401 and r.json() == r2.json() and len(calls) == 1
