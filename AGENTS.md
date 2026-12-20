# AGENTS.md

<!-- INSFORGE:START -->
## InsForge backend

This project uses [InsForge](https://insforge.dev): an all-in-one, open-source Postgres-based backend (BaaS) that gives this app a database, authentication, file storage, edge functions, realtime, an AI model gateway, and payments through one platform.

- **Project:** **Tremble** (API base `https://ubeq5da7.us-east.insforge.app`)
- **Skills:** these InsForge skills are installed for supported coding agents. Reach for them before implementing any InsForge feature instead of guessing the API:
  - `insforge`: app code with the `@insforge/sdk` client (database CRUD, auth, storage, edge functions, realtime, AI, email, and Stripe payments).
  - `insforge-cli`: backend and infrastructure via the `insforge` CLI (projects, SQL, migrations, RLS policies, storage buckets, functions, secrets, payment setup, schedules, deploys).
  - `insforge-debug`: diagnosing failures (SDK/HTTP errors, RLS denials, auth and OAuth issues) and running security or performance audits.
  - `insforge-integrations`: wiring external auth providers (Clerk, Auth0, WorkOS, Better Auth, etc.) for JWT-based RLS, or the OKX x402 payment facilitator.
  - `find-skills`: discovering additional skills on demand.
- **Credentials:** app code reads keys from `.env.local`; the CLI reads `.insforge/project.json`. Never hardcode or commit keys.

Key patterns:

- Database inserts take an array: `insert([{ ... }])`.
- Reference users with `auth.users(id)`; use `auth.uid()` in RLS policies.
- For storage uploads, persist both the returned `url` and `key`.
<!-- INSFORGE:END -->

<!-- START_PROTOCOL:START -->
## Start Protocol ("start")

When the user says **"start"**, start the entire Tremble app locally (plus web tunnel) in this exact order without asking:

1. **Initialize local DB & folders:** Run `node local-server/init-db.js` from the repo root.
2. **Start HTTPS tunnel (daemon):** Prefer `local-server/bin/cloudflared.exe tunnel --url http://localhost:3000` if present; otherwise use built-in Windows SSH zero-download tunnel: `ssh -o StrictHostKeyChecking=no -o ServerAliveInterval=30 -R 80:localhost:3000 nokey@localhost.run` and capture the `https://*.lhr.life` (or `*.trycloudflare.com`) URL.
3. **Start Backend API (port 3000, daemon):** In `backend/`, set `USE_LOCAL_DB=true`, `NODE_ENV=development`, `PORT=3000`, and `LOCAL_PUBLIC_URL=<tunnel-url>` (when tunnel is active), then run `npm run dev`.
4. **Start Frontend UI (port 5173, daemon):** In the repo root, set `VITE_API_URL=http://localhost:3000` (without modifying `.env`, to protect Vercel builds) and run `npm run dev`.
5. **Verify health:** Check `http://localhost:3000/api/health`, `http://localhost:3000/api/db-status` (expect `dbState: "connected"`, `host: "local-sqlite"`), `http://localhost:5173` (HTTP `200`), and `<tunnel-url>/api/health` (if tunnel started).
6. **Report to user:** Give the local frontend URL, backend URL, public tunnel **Web App URL** (`https://tremble-full-app-85d9.vercel.app/?api=<tunnel-url>`), DB status, and current disk usage of `local-server/data/` (via `.\local-server\manage.ps1 size`).

Notes:
- Skip restarting a service if its port is already healthy and responding.
- Manual one-click alternative for the user: `.\local-server\start-all.ps1`.
- All mutable local data lives in `local-server/data/` (gitignored) and can be cleared with `.\local-server\manage.ps1 reset-data`.
- To switch back to InsForge cloud once `ubeq5da7` is back online, use `USE_LOCAL_DB=false`.
<!-- START_PROTOCOL:END -->
