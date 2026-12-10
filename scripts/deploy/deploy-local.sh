#!/usr/bin/env bash
# Deploy open-design from this checkout to the Contabo/trader server.
# Intended to run in Git Bash/WSL/Linux from the repository root.
set -euo pipefail

REMOTE="${OPEN_DESIGN_REMOTE:-root@207.180.234.72}"
REMOTE_DIR="${OPEN_DESIGN_REMOTE_DIR:-opendesign}"
SSH_KEY="${OPEN_DESIGN_SSH_KEY:-$HOME/.ssh/id_ed25519_contabo_passwordless}"

SSH_OPTS=(
  -o IdentitiesOnly=yes
  -o BatchMode=yes
  -o ConnectTimeout=30
  -o ServerAliveInterval=10
  -o ServerAliveCountMax=6
  -o StrictHostKeyChecking=accept-new
)
if [[ -f "$SSH_KEY" ]]; then
  SSH_OPTS=(-i "$SSH_KEY" "${SSH_OPTS[@]}")
fi

if [[ ! -f docker-compose.yml || ! -f Dockerfile ]]; then
  echo "Run this script from the open-design repository root" >&2
  exit 1
fi

WORK_DIR="$(mktemp -d)"
ARCHIVE="$WORK_DIR/open-design.tar.gz"
cleanup() {
  rm -rf "$WORK_DIR"
}
trap cleanup EXIT

echo "==> Packing open-design"
tar -czf "$ARCHIVE" \
  --exclude='./.git' \
  --exclude='./node_modules' \
  --exclude='./dist' \
  --exclude='./assets/*' \
  --exclude='./.env' \
  --exclude='./.env.*' \
  --exclude='./npm-debug.log' \
  .

if tar -tzf "$ARCHIVE" | grep -E '(^|/)\.env($|\.)'; then
  echo "Archive contains an env file; refusing to deploy" >&2
  exit 1
fi

echo "==> Uploading to $REMOTE:~/$REMOTE_DIR"
ssh "${SSH_OPTS[@]}" "$REMOTE" "mkdir -p ~/$(printf '%q' "$REMOTE_DIR")"
scp "${SSH_OPTS[@]}" "$ARCHIVE" "$REMOTE:~/$REMOTE_DIR/.deploy-upload.tar.gz"

echo "==> Building and restarting on server"
ssh "${SSH_OPTS[@]}" "$REMOTE" bash -s -- "$REMOTE_DIR" <<'REMOTE_SCRIPT'
set -euo pipefail
remote_dir="${1:-opendesign}"
cd "$HOME/$remote_dir"

rm -rf .deploy-new
mkdir .deploy-new
tar -xzf .deploy-upload.tar.gz -C .deploy-new

rsync -a --delete \
  --exclude='.env' \
  --exclude='assets/' \
  --exclude='.deploy-new/' \
  --exclude='.deploy-upload.tar.gz' \
  .deploy-new/ ./

rm -rf .deploy-new .deploy-upload.tar.gz

if [[ ! -f .env ]]; then
  key="$(openssl rand -hex 32)"
  printf 'OPEN_DESIGN_API_KEY=%s\n' "$key" > .env
  chmod 600 .env
  echo "Created server-local .env with a fresh OPEN_DESIGN_API_KEY"
fi

docker compose up --build -d

echo "==> Waiting for local health endpoint"
ok=0
for _ in $(seq 1 60); do
  body="$(curl -fsS http://127.0.0.1:8787/health 2>/dev/null || true)"
  if printf '%s' "$body" | grep -q '"ok"[[:space:]]*:[[:space:]]*true' && printf '%s' "$body" | grep -q '"database"[[:space:]]*:[[:space:]]*"ok"'; then
    echo "$body"
    ok=1
    break
  fi
  sleep 2
done

if [[ "$ok" != "1" ]]; then
  echo "Health check failed; recent logs:" >&2
  docker compose logs --tail 120 open-design postgres >&2 || true
  exit 1
fi

echo "OPEN_DESIGN_DEPLOY_OK"
REMOTE_SCRIPT
