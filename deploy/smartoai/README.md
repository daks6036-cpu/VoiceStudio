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

## What it sets up

- `deploy/smartoai/.env` — generated `OMNIVOICE_API_KEY` (long random),
  `OMNIVOICE_SERVER_MODE=1` (headless server: relaxes the desktop loopback
  origin gate), optional `HF_TOKEN` for gated models.
- persistent data in `<repo>/.data` (SQLite DB, outputs, HF cache) —
  Docker mode uses the `smartoai-data` volume instead.
- service name: `smartoai-voicestudio` (systemd: `systemctl status|logs|restart smartoai-voicestudio`).

## After install

```sh
curl -fsS http://127.0.0.1:3900/health     # {"status":"ok",...}
open http://<server-ip>:3900/               # smartoai.voicestudio web UI
```

Notes:

- The port binds `0.0.0.0` so the LAN can reach it. Before exposing it
  beyond a trusted network, front it with TLS (Caddy/nginx) or an encrypted
  overlay, and keep `OMNIVOICE_API_KEY` secret.
- First boot may download engine models on demand (several GB) when you
  use a feature; the API/UI come up immediately.
- ffmpeg + libsndfile1 are installed by the native path (audio tooling);
  without them the server still boots, with audio features degraded.
- Re-running `install.sh` after a `git pull` refreshes dependencies and
  restarts the service.

## Manual commands

```sh
# Docker
export OMNIVOICE_API_KEY="$(openssl rand -hex 32)"
docker compose -f deploy/smartoai/docker-compose.yml up -d --build

# Native (equivalent of the systemd ExecStart)
PYTHONPATH=$PWD/backend OMNIVOICE_DATA_DIR=$PWD/.data \
  .venv/bin/python -m uvicorn main:app --host 0.0.0.0 --port 3900
```
