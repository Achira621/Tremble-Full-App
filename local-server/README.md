# Tremble Local Server & Database

Because the cloud InsForge backend (`ubeq5da7`) is currently returning `503 No backend services available`, this folder provides a **self-contained local database and file storage** inside your app directory — powered by Node.js 24's built-in SQLite (`node:sqlite`), with **no Docker, Postgres, or external installs required**.

## Folder Layout (Easy to Track & Delete)

```text
local-server/
├── README.md           # This file
├── manage.ps1          # Helper script (status, size, init, start, reset-data)
├── init-db.js          # Creates all 10 tables matching backend/schema.sql
├── localDbAdapter.js   # Drop-in InsForge-compatible database & storage adapter
└── data/               # ALL user data lives here (gitignored)
    ├── db/
    │   └── tremble.sqlite
    ├── uploads/
    │   └── photos/
    └── logs/
```

## Quick Commands

Run from `local-server/`:

```powershell
# 1. Initialize database & folders
.\manage.ps1 init

# 2. Check server & database status
.\manage.ps1 status

# 3. Check exact disk space used by local data
.\manage.ps1 size

# 4. Start the backend API on http://localhost:3000 using local SQLite
.\manage.ps1 start

# 5. Free up space by deleting ALL local user data & uploads
.\manage.ps1 reset-data
```

## How to Completely Remove Local Data

To reclaim disk space at any time:
- Run `.\manage.ps1 reset-data` (asks for `YES` confirmation), **or**
- Manually delete the single folder: `local-server/data/`

## Switching Back to InsForge Cloud Later

When InsForge (`ubeq5da7`) is back online, simply remove or set `USE_LOCAL_DB=false` in `backend/.env` and restart the server. The app will automatically use the cloud InsForge SDK again.
