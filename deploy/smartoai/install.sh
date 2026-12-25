#!/usr/bin/env bash
# ──────────────────────────────────────────────────────────────
#  smartoai.voicestudio — server installer
#
#  Ports the full repository onto this machine and runs it as a single
#  service on http://<host>:3900 (API + rebranded web UI).
#
#    sudo ./deploy/smartoai/install.sh              # auto: Docker if present
#    sudo ./deploy/smartoai/install.sh --docker     # force Docker Compose
#    sudo ./deploy/smartoai/install.sh --native     # force bare-metal venv
#
#  Idempotent: re-running refreshes the code, rebuilds what is needed and
#  restarts the service.
# ──────────────────────────────────────────────────────────────
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
PORT="${OMNIVOICE_PORT:-3900}"
SERVICE_NAME="smartoai-voicestudio"
ENV_FILE="${SCRIPT_DIR}/.env"
MODE="auto"

for arg in "$@"; do
  case "$arg" in
    --docker) MODE="docker" ;;
    --native) MODE="native" ;;
    -h|--help) grep '^#' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "unknown option: $arg" >&2; exit 2 ;;
  esac
done

log()  { printf '\033[1;36m[smartoai]\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m[smartoai]\033[0m %s\n' "$*" >&2; }
die()  { printf '\033[1;31m[smartoai]\033[0m %s\n' "$*" >&2; exit 1; }

have() { command -v "$1" >/dev/null 2>&1; }

# Run a privileged command as root when possible: works as root, via
# passwordless sudo, or degrades to a plain call (the caller warns).
run_as_root() {
  if [[ "$(id -u)" -eq 0 ]]; then "$@"
  elif sudo -n true 2>/dev/null; then sudo -n "$@"
  else "$@"
  fi
}

# ── shared: API key + env file ───────────────────────────────
ensure_env() {
  # Reconciled on every run: the server is OPEN — OMNIVOICE_OPEN_SERVER=1
  # disables the admin gates and NO OMNIVOICE_API_KEY is set, so the web UI
  # never shows the "remote backend API key" prompt. HF_TOKEN survives
  # re-runs; an API key from an older kit version is dropped.
  local hf=""
  if [[ -f "$ENV_FILE" ]]; then
    hf="$(grep -E '^HF_TOKEN=' "$ENV_FILE" | head -n1 | cut -d= -f2- || true)"
  fi
  cat > "$ENV_FILE" <<EOF
# smartoai.voicestudio server env — reconciled by install.sh $(date -u +%Y-%m-%dT%H:%M:%SZ)
# Open server: no API key and no credential prompt. To require a key again,
# delete OMNIVOICE_OPEN_SERVER and set OMNIVOICE_API_KEY to a long random value.
OMNIVOICE_OPEN_SERVER=1
OMNIVOICE_SERVER_MODE=1
HF_TOKEN=${hf:-${HF_TOKEN:-}}
EOF
  chmod 600 "$ENV_FILE"
  # shellcheck disable=SC1090
  set -a; source "$ENV_FILE"; set +a
  unset OMNIVOICE_API_KEY
}

# ── shared: prebuilt web UI check ────────────────────────────
ensure_frontend() {
  if [[ ! -f "${REPO_ROOT}/frontend/dist/index.html" ]]; then
    log "frontend/dist missing — building the web UI with bun"
    if have bun; then
      (cd "$REPO_ROOT" && bun install --frozen-lockfile && bun run --cwd electron build:web)
    else
      die "frontend/dist is not built and bun is not installed. Install bun (https://bun.sh) and re-run, or ship the repo with frontend/dist included."
    fi
  fi
}

# ── Docker path ──────────────────────────────────────────────
install_docker() {
  have docker || die "docker not found"
  docker compose version >/dev/null 2>&1 || die "docker compose v2 not available"
  [[ "$(id -u)" -eq 0 ]] || warn "not running as root — docker may require sudo/docker group"
  ensure_env
  ensure_frontend
  log "building smartoai.voicestudio image from the full repo (first build pulls GBs)…"
  docker compose -f "${SCRIPT_DIR}/docker-compose.yml" build
  log "starting service…"
  docker compose -f "${SCRIPT_DIR}/docker-compose.yml" up -d
  wait_health "http://127.0.0.1:${PORT}/health" "docker compose -f ${SCRIPT_DIR}/docker-compose.yml logs --tail 40"
  log "done — http://<server-ip>:${PORT}"
}

# ── Native path ──────────────────────────────────────────────
install_native() {
  [[ "$(id -u)" -eq 0 ]] || warn "not running as root — will use passwordless sudo where available, else degrade gracefully"

  # 1. system packages (best effort; ffmpeg/libsndfile1 matter at runtime)
  if have apt-get; then
    log "installing system packages (ffmpeg, libsndfile1, build-essential, curl)…"
    run_as_root apt-get update -qq || warn "apt-get update failed — continuing with existing packages"
    run_as_root env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends \
      ffmpeg libsndfile1 build-essential curl python3 python3-venv python3-pip >/dev/null || warn "apt reported issues — continuing"
    # Separate call: a missing espeak-ng name must not abort the batch above.
    run_as_root env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends espeak-ng >/dev/null \
      || warn "espeak-ng not installed — non-English Kokoro voices will be unavailable"
  elif have dnf; then
    run_as_root dnf install -y -q ffmpeg libsndfile build-essential curl python3 python3-pip >/dev/null || warn "dnf reported issues — continuing"
    run_as_root dnf install -y -q espeak-ng >/dev/null || warn "espeak-ng not installed — non-English Kokoro voices will be unavailable"
  elif have yum; then
    run_as_root yum install -y -q ffmpeg libsndfile gcc make curl python3 python3-pip >/dev/null || warn "yum reported issues — continuing"
    run_as_root yum install -y -q espeak-ng >/dev/null || warn "espeak-ng not installed — non-English Kokoro voices will be unavailable"
  fi

  # 2. uv (fast installer used by the repo's own Dockerfile)
  if ! have uv; then
    log "installing uv…"
    if python3 -m pip install --quiet uv 2>/dev/null \
      || python3 -m pip install --quiet --user --break-system-packages uv 2>/dev/null \
      || python3 -m pip install --quiet --break-system-packages uv 2>/dev/null; then
      export PATH="${HOME}/.local/bin:${PATH}"
    elif have curl && curl -LsSf https://astral.sh/uv/install.sh | sh; then
      export PATH="${HOME}/.local/bin:${PATH}"
    else
      die "could not install uv (need python3-pip or curl for astral.sh)"
    fi
  fi
  export PATH="${HOME}/.local/bin:${PATH}"
  have uv || die "uv was installed but is not on PATH"

  # 3. python 3.11+ venv (repo pins .python-version = 3.11; 3.11/3.12 both work)
  local py="${REPO_ROOT}/.venv/bin/python"
  if [[ ! -x "$py" ]]; then
    log "creating virtualenv…"
    if python3 -c 'import sys; raise SystemExit(0 if sys.version_info >= (3, 11) else 1)' 2>/dev/null; then
      uv venv --python "$(command -v python3)" "${REPO_ROOT}/.venv"
    else
      log "system python < 3.11 — installing python 3.11 via uv"
      uv python install 3.11
      uv venv --python 3.11 "${REPO_ROOT}/.venv"
    fi
  fi

  # 4. project dependencies — exact same constraint/override files as deploy/Dockerfile.
  #    Air-gapped hosts: .whl files in SMARTOA_OFFLINE_WHEELS (default
  #    deploy/smartoai/offline-wheels) override the matching direct-URL
  #    dependencies (GitHub release assets), which such hosts cannot reach.
  local offline_dir="${SMARTOA_OFFLINE_WHEELS:-${SCRIPT_DIR}/offline-wheels}"
  local extra_override=""
  if compgen -G "${offline_dir}/*.whl" >/dev/null 2>&1; then
    extra_override="$(mktemp)"
    python3 - "$offline_dir" > "$extra_override" <<'PY' || die "failed to build offline wheel overrides"
import pathlib, re, sys
out = []
for f in sorted(pathlib.Path(sys.argv[1]).glob("*.whl")):
    m = re.match(r"(.+?)-([0-9][^-]*)-(?:py|cp)[^-]*-[^-]+-[^-]+\.whl$", f.name)
    name = (m.group(1) if m else f.name.split("-")[0]).replace("_", "-").lower()
    out.append(f"{name} @ file://{f.resolve()}")
print("\n".join(out))
PY
    [[ -s "$extra_override" ]] && log "offline wheels: $(wc -l < "$extra_override") override(s) from ${offline_dir}"
  fi
  (cd "$REPO_ROOT" && uv pip install --tls-ca-store system --python "$py" \
      --constraint deploy/torch-constraints.txt \
      --constraint deploy/security-constraints.txt \
      --override deploy/uv-overrides.txt \
      ${extra_override:+--override "$extra_override"} \
      .)
  "$py" -c "import torch, fastapi, uvicorn; print('deps ok:', 'torch', torch.__version__)" || die "dependency install verification failed"

  ensure_env
  ensure_frontend

  # persistent data dir
  local data_dir="${REPO_ROOT}/.data"
  mkdir -p "$data_dir"

  # 5. service: systemd if available, else a nohup runner (never hard-fail:
  #    a missing/broken bus must still leave the server running)
  if have systemctl && [[ -d /run/systemd/system ]] && install_systemd; then
    log "managed by systemd"
  else
    install_nohup
  fi

  wait_health "http://127.0.0.1:${PORT}/health" "tail -n 40 ${REPO_ROOT}/.data/server.log"
  log "done — http://<server-ip>:${PORT}"
}

install_systemd() {
  log "installing systemd unit ${SERVICE_NAME}.service"
  # Take the port from any detached (nohup) instance an earlier run left
  # behind — but never kill the unit's own process; the restart below does
  # that, so re-runs also pick up freshly pulled code.
  local unit_pid old
  unit_pid="$(run_as_root systemctl show -p MainPID --value "${SERVICE_NAME}" 2>/dev/null || true)"
  # Exclude the unit's own process, this script ($$) and its caller ($PPID) —
  # a caller's command line can legitimately contain the match pattern.
  old="$(pgrep -f "uvicorn main:app --host 0.0.0.0 --port ${PORT}" \
    | grep -vx -e "${unit_pid:-no-such-pid}" -e "$$" -e "$PPID" || true)"
  if [[ -n "$old" ]]; then
    log "stopping detached server pid(s): ${old}"
    run_as_root kill ${old} 2>/dev/null || true
    sleep 2
  fi
  if ! run_as_root tee "/etc/systemd/system/${SERVICE_NAME}.service" >/dev/null <<EOF
[Unit]
Description=smartoai.voicestudio — AI voice studio server
After=network.target

[Service]
Type=simple
WorkingDirectory=${REPO_ROOT}
EnvironmentFile=${ENV_FILE}
Environment=PYTHONPATH=${REPO_ROOT}/backend
Environment=OMNIVOICE_DATA_DIR=${REPO_ROOT}/.data
Environment=HF_HOME=${REPO_ROOT}/.data/huggingface
ExecStart=${REPO_ROOT}/.venv/bin/python -m uvicorn main:app --host 0.0.0.0 --port ${PORT}
Restart=on-failure
RestartSec=5
TimeoutStopSec=30

[Install]
WantedBy=multi-user.target
EOF
  then
    warn "could not write systemd unit (needs root)"
    return 1
  fi
  run_as_root systemctl daemon-reload || { warn "systemctl daemon-reload failed"; return 1; }
  run_as_root systemctl enable "${SERVICE_NAME}" >/dev/null 2>&1 || { warn "systemctl enable failed"; return 1; }
  run_as_root systemctl restart "${SERVICE_NAME}" || { warn "systemctl restart failed"; return 1; }
  sleep 2
  # Query through the same privilege path: a user-shell `systemctl` cannot
  # reach root's bus even when the sudo'd enable above succeeded.
  if ! run_as_root systemctl is-active --quiet "${SERVICE_NAME}"; then
    warn "systemd unit not active:"
    run_as_root systemctl status "${SERVICE_NAME}" --no-pager -l 2>&1 | tail -8 || true
    return 1
  fi
  rm -f "${REPO_ROOT}/.data/server.pid"   # stale pid file from a nohup run
  log "systemd service active"
}

install_nohup() {
  log "starting detached service (nohup; pid file ${REPO_ROOT}/.data/server.pid)"
  # Stop anything already bound to the port — a stale run, or a systemd unit
  # from a previous install this shell could not query.
  local old
  old="$(pgrep -f "uvicorn main:app --host 0.0.0.0 --port ${PORT}" \
    | grep -vx -e "$$" -e "$PPID" || true)"
  if [[ -n "$old" ]]; then
    log "stopping existing server pid(s): ${old}"
    run_as_root kill ${old} 2>/dev/null || true
    sleep 2
    old="$(pgrep -f "uvicorn main:app --host 0.0.0.0 --port ${PORT}" || true)"
    [[ -n "$old" ]] && { run_as_root kill -9 ${old} 2>/dev/null || true; sleep 1; }
  fi
  (
    set -a; source "$ENV_FILE"; set +a
    export PYTHONPATH="${REPO_ROOT}/backend"
    export OMNIVOICE_DATA_DIR="${REPO_ROOT}/.data"
    export HF_HOME="${REPO_ROOT}/.data/huggingface"
    cd "$REPO_ROOT"
    # setsid detaches from the controlling session so the server survives
    # the installer's shell exiting (SSH logout, cron, CI step).
    setsid nohup .venv/bin/python -m uvicorn main:app --host 0.0.0.0 --port "$PORT" \
      > "${REPO_ROOT}/.data/server.log" 2>&1 &
  )
  sleep 1
  local real_pid
  real_pid="$(pgrep -f "uvicorn main:app --host 0.0.0.0 --port ${PORT}" \
    | grep -vx -e "$$" -e "$PPID" | head -n1 || true)"
  if [[ -z "$real_pid" ]]; then
    warn "nohup start failed — see ${REPO_ROOT}/.data/server.log"
    return 1
  fi
  echo "$real_pid" > "${REPO_ROOT}/.data/server.pid"
  log "started (pid ${real_pid})"
}

# ── shared: health wait ──────────────────────────────────────
wait_health() {
  local url="$1" hint="$2" i
  log "waiting for ${url} …"
  for i in $(seq 1 60); do
    if have curl; then
      curl -sf --max-time 3 "$url" >/dev/null 2>&1 && { log "health check passed"; return 0; }
    else
      python3 - "$url" <<'PY' 2>/dev/null && { log "health check passed"; return 0; }
import sys, urllib.request
try:
    urllib.request.urlopen(sys.argv[1], timeout=3).read(); sys.exit(0)
except Exception: sys.exit(1)
PY
    fi
    sleep 3
  done
  warn "health check not green yet — inspect with: $hint"
  return 0
}

# ── dispatch ─────────────────────────────────────────────────
log "repo: ${REPO_ROOT}"
if [[ "$MODE" == "auto" ]]; then
  if have docker && docker compose version >/dev/null 2>&1; then MODE="docker"; else MODE="native"; fi
  log "auto-selected mode: ${MODE}"
fi

case "$MODE" in
  docker) install_docker ;;
  native) install_native ;;
esac
