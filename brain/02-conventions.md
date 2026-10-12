# Conventions

- Currency display: INR with Indian grouping (`en-IN`).
- Prices: 2 decimal places by default (settings override).
- Status badge colors: SELL_NOW=red, WATCH=orange, HOLD=blue, ACCUMULATE=green, AVOID_ADDING=gray, REVIEW=amber, UNAVAILABLE=muted.
- Financial green/red for gains/losses (not purple themes).
- Dark mode default; theme toggle in settings + header.
- No auth. Local-only single user.
- Backend CORS open for `http://localhost:${FRONTEND_PORT}` (from `.env`, default 3005).
- Price cache TTL default 25 seconds.
- Never delete `/brain`.
- Ports: only change `FRONTEND_PORT`, `BACKEND_PORT`, `PORT`, and `NEXT_PUBLIC_API_URL` in `.env`.
