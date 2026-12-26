# Havyn

Nigerian rental + property-management platform. Tenants find and rent homes;
agents/managers and landlords list and manage them; admins operate the platform
(moderation, finance, support, governance).

- **client/** — Next.js 15 (App Router), Redux Toolkit Query, Tailwind, Supabase Auth.
- **server/** — Express 5 + Prisma + PostgreSQL (PostGIS), Paystack payments/payouts,
  Smile Identity KYC, Socket.IO realtime, S3 media, SES email.

## Local development

### Prerequisites
- Node 20+
- PostgreSQL with PostGIS (the schema uses geography columns)
- Copy env templates and fill them in:
  - `server/.env`  (see `server/.env.example`)
  - `client/.env`  (see `client/.env.example`)

### Run the server
```bash
cd server
npm install
npx prisma generate
npx prisma migrate deploy   # or `migrate dev` while iterating on schema
npm run dev                 # ts-node + nodemon on PORT (default 3002)
```

### Run the client
```bash
cd client
npm install
npm run dev                 # http://localhost:3000
```

### Dev auth bypass (local only)
Set `DEV_AUTH_BYPASS=true` (server) and `NEXT_PUBLIC_DEV_AUTH_BYPASS=true`
(client) to use `/dev-login` instead of real sign-in. This is **hard-disabled in
production** — the server refuses to boot if `NODE_ENV=production` and
`DEV_AUTH_BYPASS=true` (see `server/src/lib/envCheck.ts`).

## Tests & checks
```bash
cd server
npm run typecheck   # tsc --noEmit
npm test            # vitest (pure-logic unit tests: fees, rent period, rent score)
```
CI (`.github/workflows/ci.yml`) runs the server typecheck + tests and the client
lint + build on every push/PR to `main`/`dev`.

## Operational notes (production)

- **Health checks:** `GET /healthz` (liveness), `GET /readyz` (DB reachable → 503 if not).
- **Background jobs:** rent generation, overdue marking, and payout retries run
  in-process via `node-cron`. They start only when `RUN_CRON_JOBS !== "false"`.
  When running more than one instance, set `RUN_CRON_JOBS=false` on **all but one**
  so jobs don't double-execute.
- **Scaling caveat:** rate limiting, the in-memory cache, and Socket.IO session
  tracking are per-process. Before scaling past one instance, move rate-limit +
  cache to Redis and add the Socket.IO Redis adapter. (Tracked as a follow-up.)
- **Required prod env (server refuses to boot without these):** `DATABASE_URL`,
  `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `ALLOWED_ORIGINS`,
  `PAYSTACK_SECRET_KEY`. Recommended: `ADMIN_ALLOWED_ORIGINS`, `ADMIN_APP_URL`,
  `SMILE_PARTNER_ID`. Full list: `DEPLOYMENT.md` §17.
- **Deploying:** `DEPLOYMENT.md` (Vercel + Render + Supabase + R2 + Brevo).
  Database/auth setup: `SUPABASE_SETUP.md`.

## Security must-dos before onboarding real users

1. **Run `server/supabase/auth-setup.sql`** on every Supabase project.
   Authorization keys off `app_metadata.role`, which only the server can
   write. The trigger in that file sets it at sign-up (tenant/manager/landlord
   only), and the file also blocks Supabase's public REST API from reading
   the app tables. The server never reads roles from user-editable
   `user_metadata`; `server/src/lib/roleGuard.ts` adds cross-role exclusivity
   as a backstop.
2. Enforce the **Content-Security-Policy** (currently shipped Report-Only in
   `client/next.config.ts`) once violation reports are clean.
3. Keep `ADMIN_ALLOWED_ORIGINS` set in production so admin-origin enforcement is active.
