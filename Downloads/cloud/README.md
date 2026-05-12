# CloudPanel

A self-hosted web panel for managing a fleet of Linux/macOS servers — SSH
terminals, live metrics, Docker (containers, images, networks, compose),
deployments, domains + nginx + SSL, CI/CD pipelines, and an in-browser
VS Code workspace per host. Ships with a Claude-powered ⌘K command palette
that can diagnose your fleet in read-only mode.

## Stack

- **Frontend** — Next.js 16 (App Router) + React 19 + TypeScript + Tailwind CSS
- **Backend**  — Node + Express + better-sqlite3 + ssh2 + dockerode + Socket.io
- **Terminal** — xterm.js streaming over a Socket.io `/terminal` namespace
- **Editor**   — Monaco (file edits) + code-server (full IDE) embedded per host
- **AI**       — `@anthropic-ai/sdk` with read-only tool use (Phase 1)

```
cloud/
├── backend/        # Express + Socket.io + SSH/Docker services
├── frontend/       # Next.js app
├── .env.example    # Documented env template — copy to backend/.env etc.
└── package.json    # npm workspace orchestrating both
```

## Quick start

```bash
# 1. Install
npm install

# 2. Copy env template + fill in any keys you want (Anthropic for AI palette etc.)
cp .env.example backend/.env
# echo 'NEXT_PUBLIC_BACKEND_URL=http://localhost:3001' > frontend/.env.local   # optional

# 3. Run backend + frontend together
npm run dev
```

Open http://localhost:3000.

## Notable features

- **Servers** — hero cards per host with live CPU/RAM/Disk, collapsible system
  info, copy-IP chips, inline Add/Edit panel.
- **Inline terminal** — macOS-style window chrome, tabs for multiple parallel
  SSH sessions per host, minimize/maximize/close.
- **Inline IDE** — `Open IDE` on any server card spawns a full code-server
  VS Code embed in the right panel.
- **Docker** — `/docker` (containers), `/docker/images`, `/docker/networks`,
  `/docker/compose` — each a dedicated route with grandeur hero cards, server
  pills, and a combined engine + stats card.
- **Compose** — tabbed editor (YAML / .env), upload .env from disk, mask /
  reveal secrets, split `Restart` button with options popover (`-t`,
  `--no-deps`, per-service).
- **Image updates** — non-destructive digest check (`docker manifest inspect`)
  + bulk "Check all" summary + animated `↑ update available` chip.
- **Dashboard** — bespoke grandeur cards across the nav surfaces with sparklines,
  donuts, and a dark command-center hero strip.
- **⌘K Command Palette** — global jumpy search + Claude-powered Q&A. AI is
  read-only (Phase 1): only allow-listed inspection commands run over SSH.
- **Theme toggle** — floating bottom-right buttons for grid on/off and
  light/dark — persisted in `localStorage`.

## Security note

CloudPanel currently runs without authentication. Don't expose it to the
public internet without putting it behind a reverse proxy with basic-auth or
a VPN. The bundled SQLite DB stores SSH credentials — it lives in
`backend/data/` and is `.gitignore`d.

## License

MIT (or whatever you prefer — adjust as needed).
