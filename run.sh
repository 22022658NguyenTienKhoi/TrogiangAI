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

# Ham kiem tra cong dang ban
is_port_busy() {
  local p="$1"
  if (echo >/dev/tcp/127.0.0.1/"$p") >/dev/null 2>&1; then
    return 0
  fi
  if command -v ss >/dev/null 2>&1 && ss -tuln 2>/dev/null | grep -qE "[:.]${p}[[:space:]]"; then
    return 0
  fi
  if command -v lsof >/dev/null 2>&1 && lsof -iTCP:"$p" -sTCP:LISTEN >/dev/null 2>&1; then
    return 0
  fi
  return 1
}

find_free_port() {
  local start="$1"
  local end="$2"
  local p
  for p in $(seq "$start" "$end"); do
    if ! is_port_busy "$p"; then
      echo "$p"
      return 0
    fi
  done
  return 1
}

update_env_var() {
  local key="$1"
  local val="$2"
  if grep -q "^${key}=" .env; then
    sed -i.bak "s|^${key}=.*|${key}=\"${val}\"|" .env && rm -f .env.bak
  else
    echo "${key}=\"${val}\"" >> .env
  fi
}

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

# 3. Neu chua cau hinh SQL_HOST (hoac container trogiang-postgres truoc do bi dung/loi), tu dong khoi tao PostgreSQL bang Docker tren cong trong
EXISTING_STATE="$(docker inspect -f '{{.State.Running}}' trogiang-postgres 2>/dev/null || true)"
if [ -z "${SQL_HOST:-}" ] || { [ "${SQL_HOST:-}" = "127.0.0.1" ] && [ "${SQL_DB_NAME:-}" = "trogiang_ai" ] && [ "$EXISTING_STATE" = "false" ]; }; then
  if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
    echo "[INFO] Dang kiem tra PostgreSQL Docker cho TrogiangAI..."

    if [ "$EXISTING_STATE" = "true" ]; then
      MAPPED_PORT="$(docker port trogiang-postgres 5432/tcp 2>/dev/null | head -n1 | awk -F: '{print $NF}')"
      SQL_PORT="${MAPPED_PORT:-5432}"
      echo "[OK] Su dung container trogiang-postgres dang chay tren cong $SQL_PORT"
    else
      if [ -n "$EXISTING_STATE" ]; then
        docker rm -f trogiang-postgres >/dev/null 2>&1 || true
      fi

      SQL_PORT="$(find_free_port "${SQL_PORT:-5432}" 5499)" || {
        echo "[LOI] Khong tim thay cong trong tu 5432 den 5499 cho PostgreSQL."
        exit 1
      }

      echo "[INFO] Dang khoi dong PostgreSQL Docker tren cong $SQL_PORT..."
      docker run -d \
        --name trogiang-postgres \
        -e POSTGRES_USER=postgres \
        -e POSTGRES_PASSWORD=postgres \
        -e POSTGRES_DB=trogiang_ai \
        -p "127.0.0.1:${SQL_PORT}:5432" \
        postgres:16-alpine >/dev/null
    fi

    export SQL_HOST="127.0.0.1"
    export SQL_PORT
    export SQL_USER="${SQL_USER:-postgres}"
    export SQL_PASSWORD="${SQL_PASSWORD:-postgres}"
    export SQL_DB_NAME="${SQL_DB_NAME:-trogiang_ai}"
    export SQL_ADMIN_USER="${SQL_ADMIN_USER:-$SQL_USER}"
    export SQL_ADMIN_PASSWORD="${SQL_ADMIN_PASSWORD:-$SQL_PASSWORD}"

    update_env_var "SQL_HOST" "$SQL_HOST"
    update_env_var "SQL_PORT" "$SQL_PORT"
    update_env_var "SQL_USER" "$SQL_USER"
    update_env_var "SQL_PASSWORD" "$SQL_PASSWORD"
    update_env_var "SQL_DB_NAME" "$SQL_DB_NAME"
    update_env_var "SQL_ADMIN_USER" "$SQL_ADMIN_USER"
    update_env_var "SQL_ADMIN_PASSWORD" "$SQL_ADMIN_PASSWORD"
    echo "[OK] PostgreSQL Docker da san sang tai 127.0.0.1:${SQL_PORT} (db: ${SQL_DB_NAME})"
  else
    echo "[LOI] Chua cau hinh SQL_HOST trong .env va khong tim thay Docker dang chay."
    echo "      Vui long mo file .env va dien: SQL_HOST, SQL_PORT, SQL_USER, SQL_PASSWORD, SQL_DB_NAME, GEMINI_API_KEY."
    exit 1
  fi
fi

export SQL_PORT="${SQL_PORT:-5432}"
export SQL_ADMIN_USER="${SQL_ADMIN_USER:-${SQL_USER:-}}"
export SQL_ADMIN_PASSWORD="${SQL_ADMIN_PASSWORD:-${SQL_PASSWORD:-}}"

if [ -z "${GEMINI_API_KEY:-}" ] || [ "${GEMINI_API_KEY:-}" = "MY_GEMINI_API_KEY" ]; then
  echo "[CANH BAO] GEMINI_API_KEY chua duoc dien trong .env (Chat AI va TTS se chua hoat dong cho den khi dien key)."
fi

# 4. Cai dat dependencies neu chua co hoac package.json moi hon node_modules
if [ ! -d "node_modules/.bin" ] || [ ! -d "node_modules/react-is" ] || [ ! -d "node_modules/pdfjs-dist" ] || [ "package.json" -nt "node_modules" ]; then
  echo "[INFO] Dang cai dat thu vien ($PKG_RUNNER install)..."
  if [ "$PKG_RUNNER" = "bun" ]; then
    bun install
  else
    npm install --legacy-peer-deps
  fi
  rm -rf node_modules/.vite
fi

# 5. Cho PostgreSQL san sang thuc su (da xong initdb va chap nhan truy van SQL)
echo "[INFO] Dang cho PostgreSQL (${SQL_HOST}:${SQL_PORT}) chap nhan ket noi SQL..."
DB_READY=0
for _ in $(seq 1 30); do
  if node -e "import('pg').then(async ({default:{Pool}})=>{const p=new Pool({host:process.env.SQL_HOST,port:Number(process.env.SQL_PORT||5432),user:process.env.SQL_ADMIN_USER,password:process.env.SQL_ADMIN_PASSWORD,database:process.env.SQL_DB_NAME});await p.query('SELECT 1');await p.end();}).catch(()=>process.exit(1))" >/dev/null 2>&1; then
    DB_READY=1
    break
  fi
  sleep 1
done
if [ "$DB_READY" -ne 1 ]; then
  echo "[LOI] Khong ket noi SQL duoc toi PostgreSQL tai ${SQL_HOST}:${SQL_PORT} (user: ${SQL_ADMIN_USER}, db: ${SQL_DB_NAME})."
  node -e "import('pg').then(async ({default:{Pool}})=>{const p=new Pool({host:process.env.SQL_HOST,port:Number(process.env.SQL_PORT||5432),user:process.env.SQL_ADMIN_USER,password:process.env.SQL_ADMIN_PASSWORD,database:process.env.SQL_DB_NAME});await p.query('SELECT 1');await p.end();})" || true
  exit 1
fi

echo "[INFO] Dang dong bo cau truc bang CSDL (drizzle-kit push)..."
if [ "$PKG_RUNNER" = "bun" ]; then
  bunx drizzle-kit push --config=src/db/drizzle.config.ts
else
  npx drizzle-kit push --config=src/db/drizzle.config.ts
fi

mkdir -p uploads/materials

# 6. Chon cong web con trong (mac dinh 3000) va khoi chay ung dung
WEB_PORT="$(find_free_port "${PORT:-3000}" 3099)" || {
  echo "[LOI] Khong tim thay cong web trong tu 3000 den 3099."
  exit 1
}
export PORT="$WEB_PORT"

if [ "$MODE" = "prod" ]; then
  echo "[INFO] Dang build frontend (vite build)..."
  if [ "$PKG_RUNNER" = "bun" ]; then
    bun run build
    echo "[OK] Server dang chay tai http://0.0.0.0:${PORT} (production)"
    NODE_ENV=production exec bun run start
  else
    npm run build
    echo "[OK] Server dang chay tai http://0.0.0.0:${PORT} (production)"
    NODE_ENV=production exec npm run start
  fi
else
  echo "[OK] Server dang chay tai http://0.0.0.0:${PORT} (development)"
  if [ "$PKG_RUNNER" = "bun" ]; then
    exec bun run dev
  else
    exec npm run dev
  fi
fi
