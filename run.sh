#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

MODE="${1:-dev}" # dev | prod | deploy | start | bg | stop | status | logs
CUSTOM_PORT="${2:-}"
PID_FILE="$ROOT_DIR/.trogiang.pid"
PORT_FILE="$ROOT_DIR/.trogiang.port"
LOG_FILE="$ROOT_DIR/trogiang.log"

stop_background_server() {
  if [ -f "$PID_FILE" ]; then
    local old_pid
    old_pid="$(cat "$PID_FILE" 2>/dev/null || true)"
    if [ -n "$old_pid" ] && kill -0 "$old_pid" 2>/dev/null; then
      echo "[INFO] Dang dung server nen cu (PID: $old_pid)..."
      kill "$old_pid" 2>/dev/null || true
      for _ in $(seq 1 10); do
        if ! kill -0 "$old_pid" 2>/dev/null; then
          break
        fi
        sleep 0.5
      done
      if kill -0 "$old_pid" 2>/dev/null; then
        kill -9 "$old_pid" 2>/dev/null || true
      fi
      echo "[OK] Da dung server nen."
    else
      echo "[INFO] Khong co server nen nao dang chay."
    fi
    rm -f "$PID_FILE" "$PORT_FILE"
  else
    echo "[INFO] Khong tim thay PID server nen."
  fi
}

case "$MODE" in
  stop)
    stop_background_server
    exit 0
    ;;
  status)
    if [ -f "$PID_FILE" ]; then
      CUR_PID="$(cat "$PID_FILE" 2>/dev/null || true)"
      CUR_PORT="$(cat "$PORT_FILE" 2>/dev/null || echo 3000)"
      if [ -n "$CUR_PID" ] && kill -0 "$CUR_PID" 2>/dev/null; then
        echo "[OK] Server dang chay nen (PID: $CUR_PID) tai http://0.0.0.0:${CUR_PORT}"
        exit 0
      fi
    fi
    echo "[INFO] Server nen hien khong chay."
    exit 1
    ;;
  logs)
    if [ -f "$LOG_FILE" ]; then
      tail -n 100 -f "$LOG_FILE"
    else
      echo "[INFO] Chua co file log ($LOG_FILE)."
    fi
    exit 0
    ;;
esac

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

# Neu dang deploy nen, dung ban cu truoc de giai phong cong
if [ "$MODE" = "deploy" ] || [ "$MODE" = "start" ] || [ "$MODE" = "bg" ]; then
  if [ -f "$PID_FILE" ]; then
    stop_background_server
  fi
fi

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

# 3. Neu chua cau hinh SQL_HOST (hoac dang dung PostgreSQL Docker trogiang_ai nhung container chua chay), tu dong khoi dong/tao lai
EXISTING_STATE="$(docker inspect -f '{{.State.Running}}' trogiang-postgres 2>/dev/null || true)"
NEED_LOCAL_DOCKER_PG=0
if [ -z "${SQL_HOST:-}" ]; then
  NEED_LOCAL_DOCKER_PG=1
elif [ "${SQL_HOST:-}" = "127.0.0.1" ] && [ "${SQL_DB_NAME:-}" = "trogiang_ai" ]; then
  if [ "$EXISTING_STATE" = "false" ] || { [ -z "$EXISTING_STATE" ] && ! is_port_busy "${SQL_PORT:-5432}"; }; then
    NEED_LOCAL_DOCKER_PG=1
  fi
fi

if [ "$NEED_LOCAL_DOCKER_PG" -eq 1 ]; then
  if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
    echo "[INFO] Dang kiem tra PostgreSQL Docker cho TrogiangAI..."

    if [ "$EXISTING_STATE" = "true" ]; then
      MAPPED_PORT="$(docker port trogiang-postgres 5432/tcp 2>/dev/null | head -n1 | awk -F: '{print $NF}')"
      SQL_PORT="${MAPPED_PORT:-5432}"
      echo "[OK] Su dung container trogiang-postgres dang chay tren cong $SQL_PORT"
    elif [ "$EXISTING_STATE" = "false" ]; then
      echo "[INFO] Dang khoi dong lai container trogiang-postgres..."
      docker start trogiang-postgres >/dev/null
      MAPPED_PORT="$(docker port trogiang-postgres 5432/tcp 2>/dev/null | head -n1 | awk -F: '{print $NF}')"
      SQL_PORT="${MAPPED_PORT:-${SQL_PORT:-5433}}"
      echo "[OK] Da bat lai container trogiang-postgres tren cong $SQL_PORT"
    else
      SQL_PORT="$(find_free_port "${SQL_PORT:-5432}" 5499)" || {
        echo "[LOI] Khong tim thay cong trong tu 5432 den 5499 cho PostgreSQL."
        exit 1
      }

      echo "[INFO] Dang khoi dong PostgreSQL Docker tren cong $SQL_PORT..."
      docker run -d \
        --name trogiang-postgres \
        --restart unless-stopped \
        -e POSTGRES_USER=postgres \
        -e POSTGRES_PASSWORD=postgres \
        -e POSTGRES_DB=trogiang_ai \
        -v trogiang_pgdata:/var/lib/postgresql/data \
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
  echo "[CANH BAO] GEMINI_API_KEY chua duoc dien trong .env (Chat AI, TTS va AI tao cau hoi se chua hoat dong cho den khi dien key)."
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

# 6. Chon cong web con trong (uu tien tham so thu 2, bien PORT trong .env, hoac tim cong trong tu 3000)
REQ_PORT="${CUSTOM_PORT:-${PORT:-3000}}"
if [ -n "$CUSTOM_PORT" ]; then
  if is_port_busy "$CUSTOM_PORT"; then
    echo "[LOI] Cong $CUSTOM_PORT dang bi chiem boi tien trinh khac."
    exit 1
  fi
  WEB_PORT="$CUSTOM_PORT"
else
  WEB_PORT="$(find_free_port "$REQ_PORT" "$((REQ_PORT + 99))")" || {
    echo "[LOI] Khong tim thay cong web trong tu $REQ_PORT den $((REQ_PORT + 99))."
    exit 1
  }
fi
if [ "$WEB_PORT" -lt 1024 ] && [ "$(id -u)" -ne 0 ]; then
  echo "[LOI] Cong $WEB_PORT (< 1024) yeu cau quyen root/sudo tren Linux."
  echo "      Hay chon cong >= 1024 (vd: 3450, 8345, 12346) hoac chay voi sudo."
  exit 1
fi
export PORT="$WEB_PORT"

if [ "$MODE" = "deploy" ] || [ "$MODE" = "start" ] || [ "$MODE" = "bg" ]; then
  echo "[INFO] Dang build frontend (vite build)..."
  if [ "$PKG_RUNNER" = "bun" ]; then
    bun run build
    if command -v setsid >/dev/null 2>&1; then
      NODE_ENV=production PORT="$WEB_PORT" setsid nohup bun run start > "$LOG_FILE" 2>&1 < /dev/null &
    else
      NODE_ENV=production PORT="$WEB_PORT" nohup bun run start > "$LOG_FILE" 2>&1 < /dev/null &
    fi
  else
    npm run build
    if command -v setsid >/dev/null 2>&1; then
      NODE_ENV=production PORT="$WEB_PORT" setsid nohup "$ROOT_DIR/node_modules/.bin/tsx" server.ts > "$LOG_FILE" 2>&1 < /dev/null &
    else
      NODE_ENV=production PORT="$WEB_PORT" nohup "$ROOT_DIR/node_modules/.bin/tsx" server.ts > "$LOG_FILE" 2>&1 < /dev/null &
    fi
  fi
  SERVER_PID=$!
  echo "$SERVER_PID" > "$PID_FILE"
  echo "$WEB_PORT" > "$PORT_FILE"

  sleep 2
  if ! kill -0 "$SERVER_PID" 2>/dev/null; then
    echo "[LOI] Server bi dung dot ngot khi khoi dong. Log gan nhat:"
    tail -n 30 "$LOG_FILE" || true
    rm -f "$PID_FILE" "$PORT_FILE"
    exit 1
  fi

  SERVER_IP="$(hostname -I 2>/dev/null | awk '{print $1}' || echo '210.245.53.88')"
  echo "=========================================="
  echo "[OK] DA DEPLOY CHAY NEN THANH CONG!"
  echo "     Local     : http://127.0.0.1:${WEB_PORT}"
  echo "     IP Server : http://${SERVER_IP}:${WEB_PORT} (hoac http://210.245.53.88:${WEB_PORT})"
  echo "     PID       : ${SERVER_PID}"
  echo "     Log       : ./run.sh logs"
  echo "     Trang thai: ./run.sh status"
  echo "     Dung lai  : ./run.sh stop"
  echo "=========================================="
elif [ "$MODE" = "prod" ]; then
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
