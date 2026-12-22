#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

MODE="${1:-dev}" # dev | prod

echo "=========================================="
echo "  AI TRO GIANG - Khoi dong he thong ($MODE)"
echo "=========================================="

# 1. Kiem tra cong cu Node/Bun
PKG_RUNNER=""
if command -v bun >/dev/null 2>&1; then
  PKG_RUNNER="bun"
elif command -v npm >/dev/null 2>&1 && command -v node >/dev/null 2>&1; then
  PKG_RUNNER="npm"
else
  echo "[LOI] Can cai dat Node.js (>= 18) + npm hoac Bun de chay du an."
  exit 1
fi
echo "[OK] Su dung runtime: $PKG_RUNNER"

# 2. Tao va nap file .env
if [ ! -f ".env" ]; then
  if [ -f ".env.example" ]; then
    cp .env.example .env
    echo "[INFO] Da tao .env tu .env.example"
  else
    echo "[LOI] Khong tim thay .env hoac .env.example"
    exit 1
  fi
fi

set -a
# shellcheck disable=SC1091
source .env
set +a

# 3. Neu chua cau hinh SQL_HOST, tu dong khoi tao PostgreSQL bang Docker (neu co)
if [ -z "${SQL_HOST:-}" ]; then
  if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
    echo "[INFO] Chua cau hinh SQL_HOST trong .env. Dang khoi dong PostgreSQL cuc bo bang Docker..."
    if ! docker ps -a --format '{{.Names}}' | grep -qx 'trogiang-postgres'; then
      docker run -d \
        --name trogiang-postgres \
        -e POSTGRES_USER=postgres \
        -e POSTGRES_PASSWORD=postgres \
        -e POSTGRES_DB=trogiang_ai \
        -p 5432:5432 \
        postgres:16-alpine >/dev/null
    else
      docker start trogiang-postgres >/dev/null || true
    fi

    export SQL_HOST="127.0.0.1"
    export SQL_USER="${SQL_USER:-postgres}"
    export SQL_PASSWORD="${SQL_PASSWORD:-postgres}"
    export SQL_DB_NAME="${SQL_DB_NAME:-trogiang_ai}"
    export SQL_ADMIN_USER="${SQL_ADMIN_USER:-$SQL_USER}"
    export SQL_ADMIN_PASSWORD="${SQL_ADMIN_PASSWORD:-$SQL_PASSWORD}"

    # Cap nhat gia tri mac dinh vao .env de lan sau dung lai
    python_or_sed_update() {
      local key="$1"
      local val="$2"
      if grep -q "^${key}=" .env; then
        sed -i.bak "s|^${key}=.*|${key}=\"${val}\"|" .env && rm -f .env.bak
      else
        echo "${key}=\"${val}\"" >> .env
      fi
    }
    python_or_sed_update "SQL_HOST" "$SQL_HOST"
    python_or_sed_update "SQL_USER" "$SQL_USER"
    python_or_sed_update "SQL_PASSWORD" "$SQL_PASSWORD"
    python_or_sed_update "SQL_DB_NAME" "$SQL_DB_NAME"
    python_or_sed_update "SQL_ADMIN_USER" "$SQL_ADMIN_USER"
    python_or_sed_update "SQL_ADMIN_PASSWORD" "$SQL_ADMIN_PASSWORD"
    echo "[OK] PostgreSQL Docker da san sang tai 127.0.0.1:5432 (db: trogiang_ai)"
  else
    echo "[LOI] Chua cau hinh SQL_HOST trong .env va khong tim thay Docker dang chay."
    echo "      Vui long mo file .env va dien: SQL_HOST, SQL_USER, SQL_PASSWORD, SQL_DB_NAME, GEMINI_API_KEY."
    exit 1
  fi
fi

export SQL_ADMIN_USER="${SQL_ADMIN_USER:-${SQL_USER:-}}"
export SQL_ADMIN_PASSWORD="${SQL_ADMIN_PASSWORD:-${SQL_PASSWORD:-}}"

if [ -z "${GEMINI_API_KEY:-}" ] || [ "${GEMINI_API_KEY:-}" = "MY_GEMINI_API_KEY" ]; then
  echo "[CANH BAO] GEMINI_API_KEY chua duoc dien trong .env (Chat AI va TTS se chua hoat dong cho den khi dien key)."
fi

# 4. Cai dat dependencies neu chua co node_modules
if [ ! -d "node_modules" ]; then
  echo "[INFO] Dang cai dat thu vien ($PKG_RUNNER install)..."
  if [ "$PKG_RUNNER" = "bun" ]; then
    bun install
  else
    npm install
  fi
fi

# 5. Cho PostgreSQL san sang va dong bo schema Drizzle
echo "[INFO] Dang kiem tra ket noi PostgreSQL ($SQL_HOST)..."
for i in $(seq 1 20); do
  if (echo >/dev/tcp/"$SQL_HOST"/5432) >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

echo "[INFO] Dang dong bo cau truc bang CSDL (drizzle-kit push)..."
if [ "$PKG_RUNNER" = "bun" ]; then
  bunx drizzle-kit push --config=src/db/drizzle.config.ts
else
  npx drizzle-kit push --config=src/db/drizzle.config.ts
fi

mkdir -p uploads/materials

# 6. Khoi chay ung dung
if [ "$MODE" = "prod" ]; then
  echo "[INFO] Dang build frontend (vite build)..."
  if [ "$PKG_RUNNER" = "bun" ]; then
    bun run build
    echo "[OK] Server dang chay tai http://0.0.0.0:3000 (production)"
    NODE_ENV=production exec bun run start
  else
    npm run build
    echo "[OK] Server dang chay tai http://0.0.0.0:3000 (production)"
    NODE_ENV=production exec npm run start
  fi
else
  echo "[OK] Server dang chay tai http://0.0.0.0:3000 (development)"
  if [ "$PKG_RUNNER" = "bun" ]; then
    exec bun run dev
  else
    exec npm run dev
  fi
fi
