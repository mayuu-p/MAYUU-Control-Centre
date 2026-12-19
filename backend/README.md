# MAYUU LABS Authentication API

Node.js 26 LTS + Express 5 + PostgreSQL. This service is intentionally isolated in `/backend`; it does not replace the existing frontend or other repositories.

## Existing database contract

Uses the existing `public.users`, `public.roles`, and `public.security_logs` tables. Expected columns are based on the current MAYUU LABS schema:

- users: id, full_name, email, password_hash, role_id, is_active, created_at
- roles: id, name (admin, analyst, owner, staff)
- security_logs: id, event_type, description, user_id, created_at

The only migration adds `public.auth_sessions` and indexes. It does not drop, truncate, rename, or rewrite existing tables or records.

## Local setup

```bash
cd backend
npm install
cp .env.example .env
# Set DATABASE_URL to the existing mayuu_labs database.
npm run migrate
npm start
```

Bootstrap an initial admin only if `public.users` is empty:

```bash
BOOTSTRAP_ADMIN_EMAIL=admin@example.com BOOTSTRAP_ADMIN_NAME="MAYUU LABS Admin" BOOTSTRAP_ADMIN_PASSWORD="use-a-unique-14+-character-secret" npm run bootstrap-admin
```

Do not commit `.env` or put database credentials in GitHub. Remove bootstrap environment variables immediately after the one-time command.

## Endpoints

- GET `/health` — API and database health
- GET `/api/auth/csrf` — issue CSRF token
- POST `/api/auth/login` — email/password sign-in
- GET `/api/auth/me` — current authenticated user
- POST `/api/auth/logout` — revoke current session
- GET `/api/admin/users` — admin/owner only
- GET `/api/admin/audit-logs` — admin/owner only

For state-changing browser requests, first call the CSRF endpoint, then send its token in `X-CSRF-Token`; send requests with `credentials: "include"`. Configure `ALLOWED_ORIGINS` with exact trusted frontend origins. Production cookies require HTTPS. Use a same-site custom domain for the frontend/API where possible; cross-site cookies may be blocked by browser privacy controls.

## Deployment

Create a Railway service from this repository with root directory `/backend`. Set `DATABASE_URL`, `NODE_ENV=production`, `ALLOWED_ORIGINS`, and `PGSSL` as appropriate for the provider's PostgreSQL endpoint. In the repository root, set `window.MAYUU_API_BASE_URL` in `api-config.js` to the deployed HTTPS API origin. The `prestart` script runs the additive migration automatically before the service starts. Health check: `/health`.

The current database has RLS enabled on its existing tables but no policies, and the existing table owner is the role shown in the database inspection. For this first integration, the API connection must use the existing table-owner role (not a superuser) so those existing RLS settings do not silently block queries. Keep that credential only in Railway Variables. Before switching to a separate restricted DB role, design and test explicit RLS policies for every required table. The in-memory login limiter is per instance; use a shared store such as Redis before horizontally scaling.

## Security notes

- Password verification uses bcrypt; session tokens are random, stored only as SHA-256 hashes, and expire.
- Session cookie is HttpOnly; CSRF cookie/header validation and exact-origin CORS are enabled.
- Login rate-limited; request bodies validated; Helmet headers enabled; SQL uses parameters.
- No default password, hard-coded secret, or public registration endpoint.
- The current frontend lock screen is still a visual-only shell until it is explicitly wired to these API endpoints. Do not treat it as authentication until that integration and end-to-end tests are complete.
