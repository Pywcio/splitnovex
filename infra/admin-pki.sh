#!/usr/bin/env bash
# Certyfikaty klienta (mTLS) do panelu admina SplitNoVEX.
#
#   ./infra/admin-pki.sh init            # jednorazowo: własne CA (urząd certyfikacji)
#   ./infra/admin-pki.sh client laptop   # certyfikat dla jednego urządzenia
#
# Klucze trafiają do $PKI_DIR (domyślnie ~/splitvex-admin-pki), POZA repozytorium.
# Do Caddy kopiujesz tylko pliki .crt (publiczne). Pliki .key i .p12 nie mogą wyciec.
set -euo pipefail

PKI_DIR="${PKI_DIR:-$HOME/splitvex-admin-pki}"
CA_DAYS=3650      # CA ważne 10 lat
CLIENT_DAYS=825   # certyfikat urządzenia ~2 lata (limit Apple dla certyfikatów)

umask 077  # nowe pliki czytelne tylko dla właściciela
mkdir -p "$PKI_DIR"
cd "$PKI_DIR"

case "${1:-}" in
  init)
    if [[ -f ca.key ]]; then echo "CA już istnieje w $PKI_DIR — nie nadpisuję." >&2; exit 1; fi
    # Klucz EC P-256: krótki, szybki i obsługiwany przez wszystkie przeglądarki
    openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes \
      -keyout ca.key -out ca.crt -days "$CA_DAYS" \
      -subj "/CN=SplitNoVEX Admin CA" \
      -addext "basicConstraints=critical,CA:TRUE,pathlen:0" \
      -addext "keyUsage=critical,keyCertSign,cRLSign"
    echo "CA gotowe: $PKI_DIR/ca.crt (publiczny) i ca.key (TAJNY)"
    ;;

  client)
    name="${2:?Podaj nazwę urządzenia, np. laptop albo iphone}"
    [[ "$name" =~ ^[a-z0-9-]+$ ]] || { echo "Nazwa: tylko a-z, 0-9 i '-'" >&2; exit 1; }
    [[ -f ca.key ]] || { echo "Najpierw: $0 init" >&2; exit 1; }
    [[ -f "$name.crt" ]] && { echo "Certyfikat $name już istnieje" >&2; exit 1; }

    openssl req -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes \
      -keyout "$name.key" -out "$name.csr" -subj "/CN=splitvex-admin-$name"
    # extendedKeyUsage=clientAuth: certyfikat działa tylko do logowania klienta, nie jako serwer
    openssl x509 -req -in "$name.csr" -CA ca.crt -CAkey ca.key -CAcreateserial \
      -out "$name.crt" -days "$CLIENT_DAYS" -sha256 \
      -extfile <(printf "basicConstraints=CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=clientAuth\n")
    rm -f "$name.csr"

    echo "Hasło do pliku .p12 (będzie potrzebne przy instalacji na urządzeniu):"
    read -rs P12_PASS; echo
    export P12_PASS
    # Wersja nowoczesna (Windows, macOS, Android, Chrome/Firefox)
    openssl pkcs12 -export -inkey "$name.key" -in "$name.crt" -certfile ca.crt \
      -name "SplitNoVEX Admin ($name)" -out "$name.p12" -passout env:P12_PASS
    # Wersja dla iOS/iPadOS: starsze szyfrowanie, inaczej iPhone odrzuca hasło
    openssl pkcs12 -export -inkey "$name.key" -in "$name.crt" -certfile ca.crt \
      -name "SplitNoVEX Admin ($name)" -out "$name-ios.p12" -passout env:P12_PASS \
      -certpbe PBE-SHA1-3DES -keypbe PBE-SHA1-3DES -macalg sha1
    unset P12_PASS

    echo
    echo "Gotowe w $PKI_DIR:"
    echo "  $name.crt     -> skopiuj do /etc/caddy/splitvex-admin/ i dopisz w Caddyfile"
    echo "  $name.p12     -> zainstaluj na komputerze/Androidzie"
    echo "  $name-ios.p12 -> zainstaluj na iPhonie/iPadzie"
    ;;

  *)
    sed -n '2,9p' "$0"; exit 1
    ;;
esac
