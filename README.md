# CareerOS

A universal opportunity intelligence platform and deterministic eligibility engine built with Next.js (App Router, TypeScript strict mode), Tailwind CSS, shadcn/ui, Prisma ORM, PostgreSQL, and Better Auth.

## Core Capabilities
1. **Authentication, Roles & 18+ Gate:** Email/password auth with Better Auth, PostgreSQL-backed sign-in rate limiting, self-declared 18+ gate at sign-up, and interactive CLI first-admin seed (`npm run seed:admin`).
2. **Verified Opportunities & Admin Governance:** Draft → Mark Verified → Publish → Archive lifecycle, `Asia/Kolkata` (IST) formatting, positive-evidence window badges (`Open`, `Upcoming`, `Closed`, `Expired`, `Withdrawn`, `Dates Not Stated`), and immutable `AdminAuditLog`.
3. **Universal Profile, Consent, Export & Deletion:** Separated, versioned, withdrawable consent (`ConsentRecord`), `Decimal(5, 2)` marks, Indian State/UT codes + optional global career preferences (`nationality`, `workExperienceMonths`, `skills`, `preferredCountries`, `preferredSectors`, `careerInterests`), rate-limited `no-store` JSON export (`/api/account/export`), and password-reauthenticated transactional deletion with keyed-HMAC `PrivacyDeletionLog`.
4. **Universal Eligibility Engine:** Pure deterministic TypeScript engine supporting 15 criterion types, versioned adapters (`universal-core@1.0.0`, `gov-exam-in@1.0.0`, `scholarship@1.0.0`, `job-internship@1.0.0`), multi-source SHA-256 provenance, `Serializable` rule-set approval, and friendly outcomes on `/eligibility`.
5. **Autonomous Opportunity Discovery & Monitoring:** 26 registered official portals across India and global agencies (including official `Grants.gov` federal API JSON feeds and HTML/PDF/RSS/Sitemap portals), SSRF-protected retrieval, 5-stage grounded verification, anti-overwrite merging, `OpportunityChangeEvent` tracking, empty-tick suppression, and source quarantine/backoff (`npm run intelligence:scheduler`).
6. **Grounded Opportunity Assistant:** Conversational RAG assistant (`/assistant` and `POST /api/assistant/chat`) grounded strictly in verified published database records, approved rule-set provenance, multi-turn follow-up resolution, and explicit citations. Persists conversations for authenticated users.
7. **Saved Opportunities & Progress Tracking:** Bookmark opportunities on `/saved` with progress status (`SAVED`, `PLANNING`, `PREPARING`, `APPLIED`, `SUBMITTED`, `RESULT_AWAITED`, `COMPLETED`, `ARCHIVED`) and personal notes.

## Routes
- `/` — Personal Dashboard (open/upcoming counts, deadlines, recent discoveries, updates)
- `/opportunities` — Explore (search, category, country, qualification, window status, sort, deadline view)
- `/opportunities/[id]` — Details, extracted notification facts, revision history, deterministic eligibility checker
- `/eligibility` — Profile summary and rule-by-rule eligibility across published opportunities
- `/assistant` — Grounded AI Opportunity Assistant
- `/saved` — Bookmarked opportunities, progress status, and personal notes
- `/profile` — Consent, education & career preferences, JSON export, account deletion
- `/admin` & `/admin/agent` — Governance, source health, AI provider telemetry, verification queue, execution history

## AI Provider Configuration (Safe by Default)
Paid external APIs are **disabled by default** even if an API key is present in your environment:
- **Zero-cost default (`DETERMINISTIC_FALLBACK`):** Works with no configuration; honestly labeled in `/admin/agent` and `/assistant`.
- **Free local Ollama:** Set `AI_PROVIDER=ollama` and `OLLAMA_MODEL=llama3.2:3b` (restricted to `localhost` / `127.0.0.1` / `::1`; requires free RAM/disk for the model).
- **External paid LLM (explicit opt-in):** Set `AI_ENABLE_EXTERNAL=true` together with `AI_PROVIDER=gemini` (`GEMINI_API_KEY`) or `AI_PROVIDER=openai-compatible` (`AI_API_KEY`, optional `AI_BASE_URL`, `AI_MODEL`). Controlled by `AI_MAX_TOKENS_PER_CALL` (default `2048`).

## Local Setup & Operations
```bash
cp .env.example .env
# Or use `npx prisma dev -n careeros-local -P 54331` when Docker is unavailable
docker compose up -d
npm install
npm run db:migrate:deploy
npm run db:generate
npm run seed:admin
npm run intelligence:discover
npm run dev
```

### Continuous Monitoring
- **Local daemon:** `npm run intelligence:scheduler` (default 300s poll; skips creating empty log rows when 0 sources are due).
- **One-shot worker:** `npx tsx prisma/scheduler.ts --once` (suitable for Windows Task Scheduler or OS `cron`).
- **Authenticated HTTP cron:** Set `CRON_SECRET` (min 16 chars) in `.env` and call `POST /api/cron/intelligence` with `Authorization: Bearer <CRON_SECRET>`.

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
