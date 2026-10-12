# Running locally

1. Install **Python 3.11+** and **Node 20+**.
2. Set ports in project root **`.env`** (copy from `.env.example` if needed):

```env
FRONTEND_PORT=3005
BACKEND_PORT=8005
PORT=3005
NEXT_PUBLIC_API_URL=http://127.0.0.1:8005
```

3. First-time setup (PowerShell, repo root):

```powershell
python -m venv .\backend\.venv
.\backend\.venv\Scripts\pip.exe install -r .\backend\requirements.txt
npm install
```

4. Start **backend** (reads `BACKEND_PORT` from `.env`):

```powershell
npm run backend
```

5. Start **frontend** (reads `PORT` from `.env`):

```powershell
npm run dev
```

6. Open http://localhost:3005/login — default admin `admin@example.com` / `admin123`.

If a port is in use, kill that process and reuse the `.env` ports — do not invent new ones without updating `.env`.

## PowerShell note

Use `.\backend\.venv\Scripts\...` (with `.\`).
