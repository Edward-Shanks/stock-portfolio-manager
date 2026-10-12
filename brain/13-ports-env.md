# Ports (.env)

All local ports come from project root `.env`:

| Variable | Default | Used by |
|----------|---------|---------|
| `FRONTEND_PORT` | 3005 | CORS + docs |
| `PORT` | 3005 | Next.js (`npm run dev`) |
| `BACKEND_PORT` | 8005 | FastAPI (`npm run backend`) |
| `BACKEND_HOST` | 127.0.0.1 | FastAPI bind |
| `NEXT_PUBLIC_API_URL` | http://127.0.0.1:8005 | Browser → API |

Change ports only in `.env` (see `.env.example`). Do not hardcode 3005/8005 elsewhere.
