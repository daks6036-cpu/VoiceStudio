# smartoai.voicestudio — server deployment

This folder ports the **full repository** onto a server and runs it as one
service: the Python backend and the rebranded React web UI share a single
port (**3900**). The browser tab, API titles, notifications and copy all
read `smartoai.voicestudio` (branded via `config/app.json` + the locale
files; internal compatibility identifiers such as `omnivoice`,
`OMNIVOICE_*` env vars and `X-VoiceStudio-*` headers are intentionally
unchanged, per `docs/branding.md`).

## Install

```sh
# from the repository root, on the server
sudo ./deploy/smartoai/install.sh
```

The installer picks a mode automatically:

| Mode | When | What it does |
|---|---|---|
| **docker** | `docker compose` v2 available | builds `deploy/Dockerfile` from the full repo (bun stage → `frontend/dist`, uv stage → backend) and runs the compose service |
| **native** | no docker | apt/dnf system deps → `uv` → `.venv` with the repo's pinned constraints → systemd unit (or nohup fallback) running `uvicorn main:app` |

Force one with `--docker` / `--native`.

### The native path needs no container runtime

`./deploy/smartoai/install.sh --native` (what the auto mode picks when Docker
is absent) is verified to run the full stack with **only**:

- `python3` ≥ 3.11 (+ pip or curl, to bootstrap `uv`)
- network access to PyPI (plus GitHub release assets for two engine wheels —
  see *Offline wheels* below if those are unreachable)
- optionally: root or passwordless sudo (for ffmpeg and the systemd unit),
  and systemd (without it the installer falls back to a `setsid nohup`
  service that survives SSH logout)

Everything degrades gracefully: no apt → warn and continue (audio features
degraded), no systemd → detached nohup service, missing GitHub wheels →
offline wheel placeholders. Re-running the installer is idempotent: it
refreshes dependencies, takes the port over from any previous instance
(systemd ⇄ nohup either direction) and restarts the service.

## What it sets up

- `deploy/smartoai/.env` — `OMNIVOICE_OPEN_SERVER=1` (**open server: no
  API key, the web UI never prompts for one**), `OMNIVOICE_SERVER_MODE=1`
  (headless server: relaxes the desktop loopback origin gate), optional
  `HF_TOKEN` for gated models. To require a key again: delete
  `OMNIVOICE_OPEN_SERVER` and set `OMNIVOICE_API_KEY` to a long random
  value, then restart the service.
- persistent data in `<repo>/.data` (SQLite DB, outputs, HF cache) —
  Docker mode uses the `smartoai-data` volume instead.
- service name: `smartoai-voicestudio` (systemd: `systemctl status|logs|restart smartoai-voicestudio`).

## Offline wheels (air-gapped hosts)

Two dependencies are pinned to GitHub **release-asset** wheels that PyPI does
not host (`kittentts`, `en-core-web-sm`). On hosts that cannot reach GitHub
release downloads, drop replacement `.whl` files into
`deploy/smartoai/offline-wheels/` (or point `SMARTOA_OFFLINE_WHEELS` at a
directory) — the installer turns every wheel found there into a local
`file://` dependency override, exactly like `deploy/uv-overrides.txt`.
Without that directory the install uses the canonical GitHub URLs unchanged.

## After install

```sh
curl -fsS http://127.0.0.1:3900/health     # {"status":"ok",...}
open http://<server-ip>:3900/               # smartoai.voicestudio web UI
```

Notes:

- The port binds `0.0.0.0` so the LAN can reach it, and the server is
  **open** (no API key, no login). Anyone who can reach the port has full
  access — before exposing it beyond a trusted network, front it with TLS
  (Caddy/nginx) or an encrypted overlay, or switch to key auth (see *What
  it sets up*).
- First boot may download engine models on demand (several GB) when you
  use a feature; the API/UI come up immediately.
- ffmpeg + libsndfile1 are installed by the native path (audio tooling);
  without them the server still boots, with audio features degraded.
- Re-running `install.sh` after a `git pull` refreshes dependencies and
  restarts the service.

## Manual commands

```sh
# Docker (open server — no API key needed)
docker compose -f deploy/smartoai/docker-compose.yml up -d --build

# Native (equivalent of the systemd ExecStart)
PYTHONPATH=$PWD/backend OMNIVOICE_DATA_DIR=$PWD/.data \
  .venv/bin/python -m uvicorn main:app --host 0.0.0.0 --port 3900
```
