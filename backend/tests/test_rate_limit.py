from app.core import rate_limit


def test_login_wrong_password_limited_per_email(client, make_user):
    u = make_user("ann")
    codes = [client.post("/v1/auth/login", json={"email": u.email, "password": "zle-haslo"}).status_code for _ in range(11)]
    assert codes[:10] == [401] * 10
    assert codes[10] == 429
    # Nawet poprawne hasło jest teraz wstrzymane (inaczej limit byłby bez sensu)
    r = client.post("/v1/auth/login", json={"email": u.email, "password": "Haslo123!xyz"})
    assert r.status_code == 429
    assert r.json()["detail"]["code"] == "RATE_LIMITED"
    assert int(r.headers["Retry-After"]) > 0


def test_login_limit_is_per_email(client, make_user):
    a, b = make_user("a"), make_user("b")
    for _ in range(10):
        client.post("/v1/auth/login", json={"email": a.email, "password": "zle"})
    assert client.post("/v1/auth/login", json={"email": b.email, "password": "Haslo123!xyz"}).status_code == 200


def test_register_limited_per_ip(client):
    def reg(i):
        return client.post(
            "/v1/auth/register",
            json={"email": f"r{i}-rl@example.com", "name": "Reg", "password": "Haslo123!xyz", "locale": "pl", "accept_terms": True},
        ).status_code

    assert [reg(i) for i in range(5)] == [202] * 5
    assert reg(99) == 429


def test_forgot_password_limited_per_email(client, make_user):
    u = make_user("f")
    codes = [client.post("/v1/auth/forgot-password", json={"email": u.email}).status_code for _ in range(4)]
    assert codes == [200, 200, 200, 429]


def test_limiter_can_be_disabled(monkeypatch):
    monkeypatch.setattr(rate_limit.settings, "RATE_LIMIT_ENABLED", False)
    for _ in range(100):
        rate_limit.hit("x", "k", 1, 60)
