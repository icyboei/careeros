# CareerOS

A verified opportunity intelligence and deterministic eligibility platform built with Next.js (App Router, TypeScript strict mode), Tailwind CSS, shadcn/ui, Prisma ORM, PostgreSQL, and Better Auth.

## Implemented Milestones
1. **Authentication, Roles & 18+ Gate:** Email/password auth with Better Auth, PostgreSQL-backed sign-in rate limiting, self-declared 18+ gate at sign-up, and interactive CLI first-admin seed (`npm run seed:admin`).
2. **Verified Opportunities & Admin Governance:** Draft → Mark Verified → Publish → Archive lifecycle, `Asia/Kolkata` (IST) formatting, `"Closed"` deadline detection, `"Not stated"` for unknown fields, and immutable `AdminAuditLog`.
3. **User Profile, Consent, Export & Deletion:** Separated, versioned, withdrawable consent (`ConsentRecord`), `Decimal(5, 2)` marks, standardized Indian State/UT codes, rate-limited `no-store` JSON export (`/api/account/export`), and password-reauthenticated transactional account deletion with keyed-HMAC `PrivacyDeletionLog`.
4. **Universal Eligibility Engine & SSC CGL 2026 Pilot:** Pure deterministic TypeScript engine supporting 15 universal criterion types, versioned adapters (`gov-exam-in@1.0.0`, `scholarship@1.0.0`, `job-internship@1.0.0`), multi-source SHA-256 provenance, `Serializable` rule-set approval, and the SSC CGL 2026 (`ASO_CSS_LEVEL7`) pilot configuration.
5. **Search, Filters, Saved Opportunities & Deadline View:** Integrated search/category/status/saved filters and IST deadline urgency grouping on `/opportunities`.
6. **Security, Accessibility & Deployment:** Security headers in `next.config.ts`, evaluation rate-limiting, semantic landmarks/labels, and [docs/deployment.md](docs/deployment.md).

## Local Setup
```bash
cp .env.example .env
docker compose up -d
npm install
npm run db:migrate:deploy
npm run db:generate
npm run seed:admin
npm run dev
```

## Verification Commands
```bash
npm run typecheck
npm run lint
npm test
npm run build
```

## Documentation
- [Deployment Guide](docs/deployment.md)
- [Privacy & Deletion-Record Retention Policy](docs/privacy-retention.md)
