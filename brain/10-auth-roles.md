# Auth & role-based data isolation

## Roles
- `admin` — full access; can import NSE master; can list/create users
- `user` — own portfolio only (holdings, watchlists, settings, reports, recommendations)

## Default seed
- Email: `admin@example.com`
- Password: `admin123`
- Created on first `init_db` when no users exist
- Legacy `primary` portfolio / `default` settings are attached to this admin

## Auth flow
- `POST /auth/register` — first registered user becomes admin if DB empty; else `user`
- `POST /auth/login` — returns JWT + user
- `GET /auth/me` — current user
- `GET|POST /auth/users` — admin only
- JWT: Bearer token, 7-day expiry (`STOCK_WATCHER_SECRET` env, default local secret)
- Frontend stores token in `localStorage` via Zustand (`stock-watcher-auth`)

## Data scoping
| Resource | Scope |
|----------|--------|
| Holdings, recommendations | `portfolio.user_id` |
| Watchlists / items | via portfolio |
| Settings | row id = `user.id` |
| Master stocks, price cache | shared |
| Master CSV import | admin only |
| Holdings CSV import | current user's portfolio |

## Workspace bootstrap
On login/register, `ensure_user_workspace` creates:
- Portfolio `pf_{user.id}` (or legacy `primary` for seeded admin)
- Settings row keyed by `user.id`
- Default watchlist bucket
