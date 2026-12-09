# Panel głównego administratora — wdrożenie

Panel działa pod `https://admin.splitnovex.pywcio.com/admin` i jest chroniony trzema warstwami:

| Warstwa | Gdzie | Co blokuje |
|---|---|---|
| mTLS (certyfikat klienta) + allowlista urządzeń | Caddy, subdomena `admin.` | Każde urządzenie bez certyfikatu z listy — połączenie zrywane w TLS, zanim padnie jakiekolwiek HTTP |
| 403 na ścieżkach admina + `strict_sni_host` | Caddy, domena główna | Wejście na panel/API admina przez zwykłą domenę i domain fronting |
| Sekret bramki `X-Admin-Gateway` + `SUPERADMIN_EMAILS` | Backend | Wywołanie API admina z pominięciem Caddy albo kontem spoza listy |

> Adresów MAC nie da się użyć: MAC jest widoczny tylko w sieci lokalnej, serwer w internecie
> widzi wyłącznie MAC najbliższego routera. Odpowiednikiem „tylko moje urządzenia” jest
> certyfikat klienta zainstalowany na urządzeniu.

## 1. DNS

Rekord `A` dla `admin.splitnovex` → `57.128.198.139` (ten sam IP co `splitnovex`).

## 2. `.env`

```
SUPERADMIN_EMAILS=twoj@adres.pl
ADMIN_GATEWAY_SECRET=<openssl rand -hex 32>
```

Pusty `ADMIN_GATEWAY_SECRET` = panel całkowicie wyłączony (każde zapytanie 403).

## 3. Certyfikaty urządzeń

```bash
./infra/admin-pki.sh init            # jednorazowo: CA w ~/splitvex-admin-pki
./infra/admin-pki.sh client laptop   # jeden certyfikat na urządzenie
```

Instalacja pliku `.p12` na urządzeniu:
- **Windows**: dwuklik → „Bieżący użytkownik” → hasło.
- **macOS**: dwuklik → Pęk kluczy „login” → hasło.
- **Android**: Ustawienia → Bezpieczeństwo → Szyfrowanie → Zainstaluj certyfikat → „Certyfikat użytkownika VPN i aplikacji”.
- **iPhone/iPad** (plik `-ios.p12`): wyślij plik do siebie (AirDrop/mail) → Ustawienia → „Pobrany profil” → Zainstaluj.

Przeglądarka przy pierwszym wejściu na `admin.` zapyta, którego certyfikatu użyć.

## 4. Caddy

```bash
sudo mkdir -p /etc/caddy/splitvex-admin
sudo cp ~/splitvex-admin-pki/ca.crt ~/splitvex-admin-pki/laptop.crt /etc/caddy/splitvex-admin/
# skrypt tworzy pliki tylko dla właściciela — serwis Caddy (użytkownik caddy) musi móc je czytać
sudo chown root:caddy /etc/caddy/splitvex-admin/*.crt && sudo chmod 640 /etc/caddy/splitvex-admin/*.crt
sudo cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.bak-$(date +%F)
sudo nano /etc/caddy/Caddyfile        # zmiany wg infra/Caddyfile.splitnovex
sudo chown root:caddy /etc/caddy/Caddyfile && sudo chmod 640 /etc/caddy/Caddyfile   # sekret w pliku
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy
```

### Dodanie / odebranie urządzenia

Dodanie: `./infra/admin-pki.sh client telefon`, skopiuj `telefon.crt` do `/etc/caddy/splitvex-admin/`
(i nadaj mu `root:caddy` / `640` jak wyżej), dopisz go w linii `verifier leaf file ...` i `sudo systemctl reload caddy`.
Odebranie: usuń plik z tej linii i przeładuj Caddy — urządzenie traci dostęp natychmiast.

## 5. Weryfikacja

```bash
curl -sI https://admin.splitnovex.pywcio.com/            # błąd TLS (brak certyfikatu) = dobrze
curl -s -o /dev/null -w '%{http_code}\n' https://splitnovex.pywcio.com/api/v1/admin/me   # 403
curl -s -o /dev/null -w '%{http_code}\n' https://splitnovex.pywcio.com/admin             # 403
```

Działania admina są logowane: `docker compose logs backend | grep ADMIN`.
