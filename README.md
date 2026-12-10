<div align="center">

<img src="frontend/public/icons/icon-192.png" width="88" alt="SplitNoVEX logo" />

# SplitNoVEX

**Precyzyjny podział rachunków w grupach** — wspólne wyjazdy, mieszkanie, wyjścia.<br/>
Kto ile zapłacił, kto komu ile oddaje i najkrótsza droga do rozliczenia.

[![Next.js](https://img.shields.io/badge/Next.js-15-000?logo=nextdotjs)](https://nextjs.org)
[![React](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white)](https://react.dev)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169e1?logo=postgresql&logoColor=white)](https://www.postgresql.org)
[![Docker](https://img.shields.io/badge/Docker_Compose-ready-2496ed?logo=docker&logoColor=white)](https://docs.docker.com/compose/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-4-38bdf8?logo=tailwindcss&logoColor=white)](https://tailwindcss.com)

[**Demo →** splitnovex.pywcio.com](https://splitnovex.pywcio.com)

</div>

---

## Spis treści

- [Funkcje](#funkcje)
- [Architektura](#architektura)
- [Stos technologiczny](#stos-technologiczny)
- [Instalacja na serwerze (produkcja)](#instalacja-na-serwerze-produkcja)
- [Konfiguracja `.env` — co, gdzie i jak](#konfiguracja-env--co-gdzie-i-jak)
- [Logowanie przez Google](#logowanie-przez-google)
- [Wysyłka e-maili](#wysyłka-e-maili)
- [Panel administratora](#panel-administratora)
- [Uruchomienie lokalne](#uruchomienie-lokalne)
- [Aktualizacja, migracje i kopie zapasowe](#aktualizacja-migracje-i-kopie-zapasowe)
- [RODO, cookies i SEO](#rodo-cookies-i-seo)
- [Struktura projektu](#struktura-projektu)
- [Bezpieczeństwo](#bezpieczeństwo)

---

## Funkcje

**Rozliczenia**
- Grupy z własną walutą (PLN, EUR, USD, GBP)
- Cztery sposoby podziału wydatku: **po równo**, **wagami** (np. 1.5 / 1.0 / 0.5), **kwotowo**, **procentowo**
- Salda na żywo i **uproszczenie długów** — minimalna liczba przelewów, żeby wszyscy wyszli na zero
- Zapisywanie spłat i ich cofanie
- **Zwrot pieniędzy kodem QR lub BLIK na telefon** — płacący podaje przy wydatku numer rachunku i/lub telefon; dłużnik skanuje kod QR w aplikacji banku (standard ZBP: odbiorca, kwota i tytuł wypełniają się same) albo kopiuje numer do przelewu BLIK. Bez operatora płatności i prowizji — przelew idzie prosto między bankami
- Kwoty liczone w groszach (liczby całkowite) — zero błędów zaokrągleń typu `0.1 + 0.2`

**Grupy i ludzie**
- Znajomi, zaproszenia do znajomych i grup (także na e-mail osób bez konta)
- Role w grupie: admin / członek
- **Tryb zatwierdzania** — zmiany wydatków, spłat i członków trafiają do admina jako prośby, z podglądem różnic „przed / po” i ostrzeżeniem, gdy proszący zyskuje na zmianie

**Konto**
- Rejestracja z weryfikacją e-mail (kod 6-cyfrowy), reset hasła
- **Logowanie przez Google** (OAuth 2.0, własny przycisk)
- Ustawienia: zmiana nazwy, e-maila i hasła (z kodem potwierdzającym), preferencje powiadomień per kategoria, **trwałe usunięcie konta** (anonimizacja)

**Interfejs**
- Polski i angielski (także treść maili)
- Motyw ciemny i jasny, bez mignięcia przy ładowaniu
- **PWA** — instalacja na telefonie jako aplikacja, dolne menu z obsługą „notcha”
- Polityka prywatności, Regulamin, informacja o cookies, `robots.txt`, `sitemap.xml`

**Administracja**
- Panel głównego administratora na osobnej subdomenie chronionej **mTLS** (certyfikat klienta na urządzeniu): blokowanie kont, zmiana nazw użytkowników, zarządzanie rolami w grupach

---

## Architektura

```mermaid
flowchart LR
    U([Przeglądarka / PWA]) -->|HTTPS| C[Caddy<br/>reverse proxy + TLS]
    A([Urządzenie admina<br/>z certyfikatem]) -->|HTTPS + mTLS| C
    C -->|/api/*| B[backend<br/>FastAPI :8002]
    C -->|/*| F[frontend<br/>Next.js :3002]
    B --> D[(PostgreSQL 16)]
    B -->|SMTP / Resend| M[Poczta]
    B -->|OAuth code → token| G[Google]
```

- Frontend i API są **pod jedną domeną** (`/` i `/api`) — brak CORS, a tokeny nie wędrują między domenami.
- Kontenery nasłuchują tylko na `127.0.0.1`; z internetu dostępny jest wyłącznie Caddy (porty 80/443).
- Caddy sam pobiera i odnawia certyfikaty Let's Encrypt.

---

## Stos technologiczny

| Warstwa | Technologie |
|---|---|
| Frontend | Next.js 15 (App Router, `output: standalone`), React 19, TypeScript, Tailwind CSS 4, next-intl, lucide-react |
| Backend | Python 3.11, FastAPI, SQLAlchemy 2, Alembic, Pydantic 2, PyJWT, Argon2 (pwdlib) |
| Baza | PostgreSQL 16 |
| Infrastruktura | Docker Compose, Caddy 2 |

---

## Instalacja na serwerze (produkcja)

### Wymagania

- Serwer z Linuxem (testowane na Debian 12), **min. 2 GB RAM** (build Next.js jest pamięciożerny)
- [Docker Engine](https://docs.docker.com/engine/install/) z wtyczką Compose
- [Caddy 2](https://caddyserver.com/docs/install) jako reverse proxy
- Domena z rekordem `A` (i ewentualnie `AAAA`) wskazującym na IP serwera
- Skrzynka e-mail do wysyłki (SMTP) albo konto w [Resend](https://resend.com)

### Krok po kroku

**1. Pobierz kod**

```bash
git clone https://github.com/Pywcio/splitnovex.git
```

```bash
cd splitnovex
```

**2. Utwórz plik konfiguracyjny**

```bash
cp .env.example .env
```

```bash
chmod 600 .env
```

Uzupełnij go według sekcji [Konfiguracja `.env`](#konfiguracja-env--co-gdzie-i-jak). Minimum: `POSTGRES_PASSWORD`, `JWT_SECRET_KEY`, `FRONTEND_URL`, ustawienia e-mail i dane `LEGAL_*`.

**3. Zbuduj obrazy**

```bash
docker compose build
```

**4. Uruchom bazę i wykonaj migracje** (tworzą tabele)

```bash
docker compose up -d db
```

```bash
docker compose run --rm backend alembic upgrade head
```

**5. Uruchom całość**

```bash
docker compose up -d
```

Sprawdź, czy backend żyje:

```bash
curl http://127.0.0.1:8002/v1/health
```

**6. Skonfiguruj Caddy**

Dopisz do `/etc/caddy/Caddyfile` (zamień domenę na swoją):

```caddy
splitvex.twojadomena.pl {
	encode gzip zstd

	route {
		# panel admina tylko przez subdomenę z mTLS — na głównej domenie zablokowany
		@adminPaths path /api/v1/admin /api/v1/admin/* /admin /admin/* /en/admin /en/admin/*
		respond @adminPaths 403

		handle_path /api/* {
			reverse_proxy 127.0.0.1:8002
		}
		handle {
			reverse_proxy 127.0.0.1:3002
		}
	}
}
```

Pełny wzór (z subdomeną admina i nagłówkami bezpieczeństwa): [`infra/Caddyfile.splitnovex`](infra/Caddyfile.splitnovex).

```bash
sudo caddy validate --config /etc/caddy/Caddyfile
```

```bash
sudo systemctl reload caddy
```

**7. Gotowe** — wejdź na `https://splitvex.twojadomena.pl`, załóż konto i sprawdź, czy przyszedł e-mail z kodem.

---

## Konfiguracja `.env` — co, gdzie i jak

Wszystkie zmienne są opisane w [`.env.example`](.env.example). Po każdej zmianie: `docker compose up -d`.

### Wymagane

| Zmienna | Co wpisać | Skąd wziąć |
|---|---|---|
| `POSTGRES_USER` | nazwa użytkownika bazy | dowolna, np. `splitvex` |
| `POSTGRES_PASSWORD` | silne hasło do bazy | `openssl rand -base64 24` |
| `POSTGRES_DB` | nazwa bazy | dowolna, np. `splitvex` |
| `ROOT_PATH` | prefiks API za proxy | zostaw `/api` |
| `JWT_SECRET_KEY` | klucz do podpisywania sesji | `openssl rand -hex 32` — zmiana wyloguje wszystkich |
| `FRONTEND_URL` | publiczny adres aplikacji, bez `/` na końcu | np. `https://splitvex.twojadomena.pl` |
| `EMAIL_PROVIDER` | `smtp`, `resend` albo `console` | `console` tylko do testów — maile lądują w logach |
| `EMAIL_FROM` | nadawca maili | np. `SplitNoVEX <noreply@twojadomena.pl>` |

### E-mail — tylko jedna z dwóch opcji

| Zmienna | Opis |
|---|---|
| `SMTP_HOST`, `SMTP_PORT` | serwer poczty wychodzącej |
| `SMTP_USER`, `SMTP_PASSWORD` | login i hasło do skrzynki |
| `SMTP_USE_SSL` / `SMTP_USE_TLS` | port 465 → `SSL=true, TLS=false`; port 587 → `SSL=false, TLS=true` |
| `RESEND_API_KEY` | klucz API z resend.com (gdy `EMAIL_PROVIDER=resend`) |

### Dane prawne — wyświetlane w Polityce prywatności i Regulaminie

| Zmienna | Opis | Przykład |
|---|---|---|
| `LEGAL_CONTROLLER_NAME` | administrator danych (imię i nazwisko lub firma) | `Jan Kowalski` |
| `LEGAL_CONTROLLER_ADDRESS` | adres korespondencyjny (opcjonalny) | `ul. Przykładowa 1, 00-001 Warszawa` |
| `LEGAL_CONTACT_EMAIL` | e-mail w sprawach danych i reklamacji | `kontakt@twojadomena.pl` |
| `LEGAL_HOSTING_PROVIDER` | kto hostuje serwer | `OVH SAS, Francja` |
| `LEGAL_EMAIL_PROVIDER` | kto wysyła maile | `OVH SAS, Francja` |

Brakujące pola są na stronach `/privacy` i `/terms` **zaznaczone na czerwono** nazwą zmiennej — nie da się ich przeoczyć.
Dane są czytane w czasie działania, więc po zmianie wystarczy `docker compose up -d frontend` (bez przebudowy).

### Opcjonalne

| Zmienna | Opis |
|---|---|
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | logowanie przez Google — [instrukcja niżej](#logowanie-przez-google). Puste = przycisk ukryty |
| `SUPERADMIN_EMAILS` | e-maile głównych administratorów, po przecinku |
| `ADMIN_GATEWAY_SECRET` | sekret bramki panelu admina (`openssl rand -hex 32`). Pusty = panel wyłączony |

> [!CAUTION]
> `.env` zawiera hasła i klucze — jest w `.gitignore` i **nigdy** nie może trafić do repozytorium.
> Jeśli sekret wycieknie, wygeneruj nowy (dla Google: *Clients → Reset secret*).

---

## Logowanie przez Google

1. Wejdź na [console.cloud.google.com](https://console.cloud.google.com) i utwórz projekt.
2. **Google Auth Platform → Branding** — nazwa aplikacji, e-mail pomocy, logo oraz linki:
   - Strona główna: `https://twojadomena.pl`
   - Polityka prywatności: `https://twojadomena.pl/privacy`
   - Warunki korzystania: `https://twojadomena.pl/terms`
   - Autoryzowane domeny: `twojadomena.pl`
3. **Audience** — typ **External**, a gdy wszystko działa: **Publish app** (w trybie *Testing* zalogują się tylko dodani testerzy).
4. **Data Access** — zakresy `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile` (nie wymagają weryfikacji przez Google).
5. **Clients → Create client → Web application**:
   - *Authorized JavaScript origins*: `https://splitvex.twojadomena.pl`
   - *Authorized redirect URIs*: puste (aplikacja używa trybu popup z `postmessage`)
6. Skopiuj **Client ID** i **Client secret** do `.env`:

   ```ini
   GOOGLE_CLIENT_ID=1234567890-abc.apps.googleusercontent.com
   GOOGLE_CLIENT_SECRET=GOCSPX-...
   ```

7. Przeładuj kontenery:

   ```bash
   docker compose up -d
   ```

**Jak to działa:** przycisk otwiera okno Google, które zwraca jednorazowy kod. Backend wymienia go na token z użyciem *Client secret* (sekret nigdy nie trafia do przeglądarki), weryfikuje podpis tokenu kluczami publicznymi Google oraz pola `aud`, `iss`, `exp` i `email_verified`. Konto łączone jest po stałym identyfikatorze Google (`sub`), z ochroną przed przejęciem konta założonego wcześniej na ten sam e-mail.

---

## Wysyłka e-maili

| Dostawca | Ustawienia |
|---|---|
| OVH (skrzynka w domenie) | `SMTP_HOST=ssl0.ovh.net`, `SMTP_PORT=465`, `SMTP_USE_SSL=true`, `SMTP_USE_TLS=false` |
| Gmail | `smtp.gmail.com`, port `587`, `SMTP_USE_TLS=true`, hasło **aplikacji** (wymaga 2FA) |
| Resend | `EMAIL_PROVIDER=resend` + `RESEND_API_KEY`, domena zweryfikowana w Resend |

Żeby maile nie wpadały do spamu, ustaw dla domeny nadawcy rekordy **SPF**, **DKIM** i **DMARC** (panel Twojego dostawcy poczty pokaże gotowe wartości).

Test bez prawdziwej poczty: `EMAIL_PROVIDER=console`, a kody odczytasz z logów:

```bash
docker compose logs -f backend
```

---

## Panel administratora

Panel działa wyłącznie na subdomenie `admin.` i wpuszcza tylko urządzenia z zainstalowanym certyfikatem klienta (mTLS). Na głównej domenie wszystkie ścieżki admina zwracają 403, a sama zakładka jest niewidoczna.

Pełna instrukcja (DNS, generowanie certyfikatów skryptem [`infra/admin-pki.sh`](infra/admin-pki.sh), instalacja na telefonie/laptopie, dodawanie i odbieranie dostępu): **[`infra/ADMIN_PANEL.md`](infra/ADMIN_PANEL.md)**.

> [!IMPORTANT]
> Klucz urzędu certyfikacji (`ca.key`) trzymaj poza repozytorium i zrób jego kopię offline.

---

## Uruchomienie lokalne

Frontend woła API pod względnym adresem `/api/v1`, więc lokalnie też potrzebny jest reverse proxy łączący oba serwisy — gotowy jest w [`infra/Caddyfile.local`](infra/Caddyfile.local).

```bash
cp .env.example .env
```

W `.env` ustaw `FRONTEND_URL=http://localhost:8080` i `EMAIL_PROVIDER=console`, potem:

```bash
docker compose up -d --build db backend frontend
```

```bash
docker compose run --rm backend alembic upgrade head
```

```bash
docker run --rm --network host -v "$PWD/infra/Caddyfile.local:/etc/caddy/Caddyfile:ro" caddy:2
```

Aplikacja: **http://localhost:8080**. Kody weryfikacyjne znajdziesz w `docker compose logs -f backend`.
Dokumentacja API (Swagger): http://localhost:8080/api/docs.

---

## Aktualizacja, migracje i kopie zapasowe

### Kopia bazy

```bash
mkdir -p ~/splitvex-backups && chmod 700 ~/splitvex-backups
```

```bash
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' | gzip > ~/splitvex-backups/splitvex-$(date +%F-%H%M).sql.gz
```

Kopie zawierają dane osobowe — trzymaj je poza repozytorium i usuwaj starsze niż 30 dni (tak obiecuje Polityka prywatności):

```bash
find ~/splitvex-backups -name '*.sql.gz' -mtime +30 -delete
```

### Aktualizacja do nowej wersji

Kolejność ma znaczenie — obraz musi zawierać pliki migracji, a migracja musi przejść **przed** startem nowego kodu:

```bash
git pull
```

```bash
docker compose build
```

```bash
docker compose run --rm backend alembic upgrade head
```

```bash
docker compose up -d
```

### Nowa migracja (dla deweloperów)

Po zmianie modeli w `backend/app/models/models.py`:

```bash
docker compose run --rm -v "$PWD/backend:/app" backend alembic revision --autogenerate -m "opis zmiany"
```

Przejrzyj wygenerowany plik w `backend/alembic/versions/` przed commitem — autogenerate nie wykrywa np. zmian w typach `ENUM`.

---

## RODO, cookies i SEO

| Element | Gdzie | Uwagi |
|---|---|---|
| Polityka prywatności | `/privacy`, `/en/privacy` | art. 13/14 RODO; dane administratora z `.env` |
| Regulamin | `/terms`, `/en/terms` | art. 8 ustawy o świadczeniu usług drogą elektroniczną |
| Informacja o cookies | baner przy pierwszej wizycie | tylko niezbędne cookies → wystarczy informacja, zgoda nie jest wymagana |
| Akceptacja Regulaminu | checkbox przy rejestracji (niezaznaczony domyślnie) | w bazie data i wersja (`terms_accepted_at`, `terms_version`); konta z Google i sprzed Regulaminu akceptują na ekranie w aplikacji |
| Nowa wersja Regulaminu | `TERMS_VERSION` w `backend/app/core/legal.py` | po zmianie daty każdy użytkownik zobaczy prośbę o ponowną akceptację |
| Usunięcie konta | Ustawienia → Usuń konto | anonimizacja; salda w grupach muszą być rozliczone |
| Logi | `docker-compose.yaml` → `x-logging` | rotacja 3 × 10 MB na kontener (logi zawierają IP) |
| `robots.txt` | `frontend/src/app/robots.ts` | blokuje `/api` i strony po zalogowaniu; na subdomenie `admin.` blokuje wszystko |
| `sitemap.xml` | `frontend/src/app/sitemap.ts` | publiczne strony w PL i EN z `hreflang` |

> [!WARNING]
> Aplikacja **nie używa** analityki ani reklam. Jeśli dodasz np. Google Analytics, sam baner informacyjny przestanie wystarczać — potrzebny będzie baner zgody (Akceptuj / Odrzuć), który blokuje skrypty do czasu zgody. Zaktualizuj też tabelę cookies w `frontend/src/components/legal/privacy-content.tsx`.

Treść dokumentów jest szablonem opisującym faktyczne działanie aplikacji — przy komercyjnym użyciu warto, żeby przejrzał ją prawnik.

---

## Struktura projektu

```
splitnovex/
├── backend/
│   ├── alembic/versions/       # migracje bazy
│   └── app/
│       ├── api/v1/             # endpointy: auth, account, groups, expenses, friends, invitations, requests, admin
│       ├── core/config.py      # ustawienia z .env
│       ├── models/models.py    # modele SQLAlchemy
│       ├── schemas/            # walidacja wejścia/wyjścia (Pydantic)
│       └── services/           # logika: split_engine, balances, e-maile, Google, powiadomienia
├── frontend/
│   ├── messages/               # tłumaczenia pl.json / en.json
│   ├── public/icons/           # ikony PWA
│   └── src/
│       ├── app/[locale]/       # strony (App Router)
│       ├── app/robots.ts, sitemap.ts, manifest.ts
│       ├── components/         # UI, w tym legal/ (polityka, regulamin, cookies)
│       ├── context/            # stan logowania
│       └── lib/                # klient API, typy, motyw, dane prawne
├── infra/                      # Caddyfile, panel admina (mTLS), PKI
├── docker-compose.yaml
└── .env.example
```

---

## Bezpieczeństwo

- Hasła: **Argon2**; sesje: krótki access token (60 min) + refresh token (7 dni), unieważniane przy zmianie hasła, blokadzie i usunięciu konta
- Zmiana e-maila / hasła i usunięcie konta wymagają kodu z e-maila; limit ponownej wysyłki kodów
- Logowanie Google: weryfikacja podpisu RS256 i `aud` / `iss` / `exp` / `email_verified`; sekret tylko po stronie serwera
- Panel admina: mTLS + allowlista urządzeń + sekret bramki + lista superadminów + `strict_sni_host`
- Porty aplikacji tylko na `127.0.0.1`, TLS wyłącznie przez Caddy
- Limity prób na logowanie, kody i maile (szczegóły niżej)

### Poprawki z przeglądu bezpieczeństwa (grudzień 2026)

| # | Problem | Ryzyko | Poprawka |
|---|---|---|---|
| 1 | **Logowanie bez limitu prób.** `/auth/login` zapisywał nieudane próby, ale ich nie blokował. | Zgadywanie hasła jednego konta bez końca albo sprawdzanie wyciekniętych haseł na wielu kontach. | Limit na IP (30 prób / 15 min) **i** na adres e-mail (10 prób / 15 min). Limit na adres działa także wtedy, gdy atakujący zmienia IP. Po przekroczeniu `429` z nagłówkiem `Retry-After`, a frontend pokazuje, za ile minut spróbować ponownie. |
| 2 | **„Nie pamiętasz hasła?” bez przerwy między mailami.** Każde wywołanie `/auth/forgot-password` od razu wysyłało nowy kod. | Zalewanie cudzej skrzynki mailami. Obejście limitu 5 prób na kod: prosić o nowy kod i zgadywać dalej (6 cyfr). | Przerwa 60 s między kodami (ta sama `RESEND_COOLDOWN_SECONDS` co przy innych kodach). Częstsze prośby są **po cichu pomijane**, a odpowiedź to nadal `200`, więc nie zdradza, czy konto istnieje. Do tego max 3 maile na adres na godzinę i limit prób kodu liczony **na adres e-mail**, a nie na kod: nowy kod nie daje nowych prób. W efekcie zgadywanie to najwyżej ~20 prób na godzinę na milion możliwości. |
| 3a | **Enumeracja kont przy rejestracji.** `/auth/register` odpowiadał wprost: „Email is already registered”. | Każdy mógł sprawdzić, czy dana osoba ma konto. | Rejestracja **zawsze** odpowiada tak samo (`202`, „sprawdź skrzynkę”) i nie wydaje tokenów. Nowy adres dostaje kod, a zajęty dostaje maila „masz już konto” z linkiem do logowania i resetu hasła. Logowanie następuje dopiero po wpisaniu kodu (`/auth/verify-email-code`), czyli po udowodnieniu dostępu do skrzynki. Hash hasła jest liczony w obu przypadkach, żeby czas odpowiedzi był podobny. |
| 3b | **Enumeracja kont przez czas logowania.** Dla nieistniejącego konta kod pomijał sprawdzanie hasła (Argon2), więc odpowiedź przychodziła wyraźnie szybciej. | Rozpoznawanie istniejących kont po czasie odpowiedzi. | Dla nieistniejącego konta liczony jest hash na pusto (`burn_password_check`), więc koszt czasu jest taki sam. Pomiar po poprawce: mediana 136 ms (konto istnieje) i 142 ms (konto nie istnieje). |

Przy okazji ujednolicone zostały też odpowiedzi endpointów z kodem bez logowania (`/auth/reset-password`, `/auth/verify-email-code`, `/auth/resend-verification-code`). Zły, wygasły i wyczerpany kod oraz nieznany adres dają **ten sam** komunikat i ten sam moment blokady `429`, więc i tędy nie da się sprawdzić, czy konto istnieje.

Każdą poprawkę sprawdzają testy automatyczne: `backend/tests/test_rate_limit.py` i `backend/tests/test_auth_hardening.py`. Uruchamia się je przez `backend/scripts/test.sh` na osobnej, tymczasowej bazie.

**Znane ograniczenia:**
- Liczniki limitów są w pamięci procesu (jeden proces uvicorn). Restart backendu je zeruje, a przy kilku procesach trzeba je przenieść do Redisa lub Postgresa.
- Zmiana adresu e-mail w Ustawieniach nadal informuje, że nowy adres jest zajęty. Wymaga to zalogowania i potwierdzonego konta, więc ryzyko masowej enumeracji jest małe.

Znalazłeś podatność? Napisz na adres z [Polityki prywatności](https://splitnovex.pywcio.com/privacy) zamiast zakładać publiczne issue.
