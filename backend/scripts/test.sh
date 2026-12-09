#!/usr/bin/env bash
# Uruchamia testy backendu w jednorazowym kontenerze na tymczasowej bazie splitvex_test.
# Produkcyjna baza nie jest dotykana. Użycie (z katalogu repo):  backend/scripts/test.sh [argumenty pytest]
set -euo pipefail
cd "$(dirname "$0")/../.."
DB=splitvex_test
docker exec splitvex-db sh -c "psql -U \"\$POSTGRES_USER\" -d postgres -qc 'DROP DATABASE IF EXISTS $DB' -c 'CREATE DATABASE $DB'" >/dev/null
trap 'docker exec splitvex-db sh -c "psql -U \"\$POSTGRES_USER\" -d postgres -qc \"DROP DATABASE IF EXISTS $DB\"" >/dev/null' EXIT
docker compose run --rm --no-deps -T \
  -v "$PWD/backend:/app" -e PYTHONPATH=/app -e PYTHONDONTWRITEBYTECODE=1 \
  -e EMAIL_PROVIDER=console -e RESEND_API_KEY= -e STRIPE_SECRET_KEY= -e STRIPE_WEBHOOK_SECRET= \
  --entrypoint sh backend -c "
    pip install -q -r requirements-dev.txt >/dev/null 2>&1
    export DATABASE_URL=\"\${DATABASE_URL%/*}/$DB\"
    alembic upgrade head >/dev/null 2>&1
    python -m pytest -q -p no:cacheprovider $*
  "
