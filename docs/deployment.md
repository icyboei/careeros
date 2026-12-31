# Deployment Guide

## 1. Prerequisites
- **Node.js:** v20+ (tested on v24.15.0)
- **PostgreSQL:** 16+ (local dev provided via `docker-compose.yml`)

## 2. Environment Variables
Copy `.env.example` to `.env` (or configure in your hosting environment) and set strong production values:

- `DATABASE_URL` — PostgreSQL connection string
- `BETTER_AUTH_SECRET` — Random secret (`>= 32` characters, e.g. `openssl rand -base64 32`)
- `BETTER_AUTH_URL` — Canonical public origin (e.g. `https://app.example.com`)
- `NEXT_PUBLIC_APP_URL` — Same canonical public origin
- `DELETION_LOG_HMAC_SECRET` — Separate random secret (`>= 32` characters) for keyed-HMAC deletion audit logs
- `NODE_ENV="production"`

> **Important:** Never commit `.env` or run `npm run seed:test` in production (`NODE_ENV=production` explicitly blocks test data seeding and hides `isTestData: true` rows).

## 3. Database Migrations & First Admin
Run migrations before starting the server:
```bash
npx prisma migrate deploy
npx prisma generate
```

Create the initial `ADMIN` user via the interactive CLI seed:
```bash
npm run seed:admin
```

## 4. Build & Start
```bash
npm ci
npm run build
npm start
```

## 5. Scheduled Maintenance (Privacy Retention)
Run `npm run privacy:purge-logs` on a daily schedule (e.g., cron) to purge expired `PrivacyDeletionLog` entries past their 365-day `retainUntil` timestamp.

## 6. Reverse Proxy & TLS
- Terminate TLS (HTTPS) at your reverse proxy or load balancer so session cookies (`Secure`, `HttpOnly`, `SameSite=Lax`) are protected in transit.
- Application security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`) are configured in `next.config.ts`.
