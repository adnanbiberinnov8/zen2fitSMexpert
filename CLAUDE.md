# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

**Pivoting from CDP to social media content generator.** The codebase originated as a Customer Data Platform (loyalty/newsletter/cold profiles, Excel import, segmentation, email campaigns via SendGrid, ActiveCampaign CRM export). It is being repurposed as a social media post generator — AI-powered post/story/carousel creation via Anthropic + fal.ai with Instagram scheduling and a brandbook-driven creative system. CDP-era features (Dashboard, Segments, Campaigns, Workflows, Customer Data, Pixel Orders, Pixel Carts, Imports, SendGrid, Exports, Jobs, Sheets) are **hidden in the UI** but the backend code, schedulers, and DB tables are still present (see `client/src/App.tsx` and `client/src/components/Sidebar.tsx`). Treat anything outside the social/AI/email-builder/brandbook surface as legacy that may be deleted later.

## Repository

- **GitHub:** `github.com/adnanbiberinnov8/zen2fitSMexpert` (the only `origin`)
- **Local path** is still `zen2fit.cdp-main/` from the original CDP era; the path name is misleading.
- **Backup branch:** `backup/pre-image-quality-refactor` (commit d2208ee) — snapshot before the image-quality refactor work begins. Use `git checkout backup/pre-image-quality-refactor` to restore.

## Commands

```bash
# Development
npm run dev              # tsx server/index.ts on $PORT (default 5000)

# Production
npm run build            # vite build (client) + esbuild (server) → dist/
npm run start            # node dist/index.js (NODE_ENV=production)

# Code Quality
npm run check            # tsc (no emit)

# Database
npm run db:push          # drizzle-kit push (apply schema to DATABASE_URL)
npm run db:seed-admin    # tsx scripts/seed-admin.ts (creates initial admin user)
```

**Port note (macOS):** Port 5000 is held by Control Center / AirPlay Receiver. Run with `PORT=5001 npm run dev` locally, or disable AirPlay Receiver in System Settings.

**Bootstrap:** Hitting `GET /api/install` after `db:push` runs admin seeding and ensures core tables/settings exist. Useful on a fresh DB.

## Architecture

### Stack
- **Frontend:** React 18 + TypeScript, Vite, Tailwind CSS, Radix UI/shadcn, TanStack Query v5, Wouter, react-hook-form + Zod, dnd-kit, Tiptap (rich text), framer-motion, recharts.
- **Backend:** Express.js + TypeScript, Drizzle ORM, node-cron, passport (local + Replit OIDC), express-session with `connect-pg-simple`.
- **Database:** PostgreSQL via Drizzle. The driver auto-switches between `pg` (local/Railway) and `@neondatabase/serverless` (Neon hosts) based on the connection string (see `server/db.ts`).
- **AI:** Anthropic SDK (`@anthropic-ai/sdk`) for text/agent flows; fal.ai (PuLID/Flux for face-preserving images, Nano Banana for social images) for image generation.
- **Integrations:** SendGrid (email send + events), ActiveCampaign (CRM export), Instagram Graph API (post scheduling), AWS S3 / Tigris / GCS / Replit Object Storage (images), Google Sheets (data enrichment).

### Layout
```
client/src/
├── pages/                # ~40 route components (Dashboard, Segments, EmailBuilder, AIChat, SocialMedia, Brandbook, ...)
├── components/
│   ├── ui/               # shadcn/ui
│   ├── feature-agent/    # In-product AI assistant UI per feature
│   ├── global-ai/        # Cross-feature AI assistant
│   ├── jobs/             # System job UI
│   └── agent-settings/
├── hooks/, lib/

server/
├── index.ts              # Express entry; loads .env, mounts routes, starts schedulers
├── routes.ts             # Mounts all route modules under /api/*
├── routes/               # 28 route modules (campaigns, workflows, instagram, ai-images, brandbook, ...)
├── services/             # 34 top-level services + subdirs:
│   ├── feature-agents/   # In-product AI agents (orchestrator + per-feature agents)
│   └── orchestration/    # Loop detection / state machine for agent runs
├── replit_integrations/  # Replit auth (OIDC), batch, chat, object_storage helpers
└── db.ts                 # Drizzle pool init (pg vs Neon)

shared/
├── pg-schema.ts          # ~34 Drizzle pgTable definitions
├── schema.ts             # Cross-cutting Zod schemas
├── campaign-schema.ts
└── email-builder-schema.ts
```

### User Model
Users live in two PostgreSQL tables:
- `users` — known users with `userType` ∈ `loyalty | newsletter | cold`. The `emailLower` column is the dedup key (unique index). Imported via Excel or created manually.
- `unknownUsers` — anonymous/pixel-tracked visitors (separate table, AND-only segmentation semantics).

Profile changes are journaled in `profileHistory`; segment membership snapshots in `segmentHistory`.

### Segmentation Engine (`segmentation-service.ts`, `postgres-segmentation.ts`)
- AND/OR rule trees compiled to Drizzle SQL.
- User-type filters (`loyalty`, `newsletter`, `unknown`).
- Consent field filters.
- Country/currency rules for unknown users (AND-only).
- Folder organization for segments.
- Recalc cadence: every 5 min (changed segments), hourly (full sweep), daily 05:20 UTC (all segments).

### Workflows (`workflow-service.ts`)
- Trigger on segment entry/exit; 60-minute grace period before sending.
- Tables: `workflows`, `workflowRuns`, `workflowMessages`, `workflowProcessedEntries`.
- Cron: messages processed every minute; entry sweep every 5 min; exit check every 10 min.

### Campaigns (`campaign-service.ts` + `campaign-scheduler.ts` + `campaign-worker.ts`)
- Setup → schedule → worker sends via SendGrid in batches; events captured in `campaignEvents`.
- `campaign-scheduler` polls every 30 s for `status='scheduled'` and `sendAt <= now`.

### Email Builder (`email-builder-service.ts`, `shared/email-builder-schema.ts`)
- **10 module types:** `header`, `hero`, `text`, `two-column`, `products`, `footer`, `spacer`, `button`, `image`, `countdown`.
- **Reusable** modules (`header`, `footer`) are locked components selected from the Module Library; **editable** modules are customized per template.
- Drag-and-drop reordering (`@dnd-kit`).
- Detachable per-language versions.
- Global + per-link UTM parameters.
- Styles persisted in `moduleStyles`; usage tracked in `imageUsage`.

### AI Content Suite
- **AI Chat** (`/ai-chat`, `routes/ai-images.ts`): conversational generation with social-post and email-template modes.
- **Human Models** (`/ai/models`, `human-model-service.ts`): face references for identity-preserving image generation (PuLID/Flux via fal.ai); gender-aware selection.
- **Virtual Try-On** (`/ai/virtual-tryon`), **Scene Generation** (`/ai/scene-generation`).
- **Social Media** (`/social-media`, `instagram-service.ts`, `instagram-scheduler.ts`): generate posts/stories, attach to email templates, schedule to Instagram. Scheduler polls every 30 s.
- **Content Calendar** (`/calendar`): unified view of scheduled email + social.
- **Brandbook** (`/brandbook`, `brandbook-service.ts`): per-tenant brand voice/style; auto-created on first run; feeds AI prompts (see `brandbook-prompt.md`).

### Feature Agents (`server/services/feature-agents/`)
In-product Anthropic-powered agents (NOT the slash-command agents in `/agents/`). One agent per feature: `segments`, `workflows`, `campaigns`, `email-builder`, `data-analyst`, `creative-director`, `social-media`. Routed by `orchestrator-agent`. Surfaced to users via `components/feature-agent/` and `components/global-ai/`. State + loop protection in `services/orchestration/`.

### Schedulers (started from `server/index.ts`)
- `campaign-scheduler` — every 30 s
- `instagram-scheduler` — every 30 s
- `scheduled-jobs-service` (node-cron):
  - segment recalc: `*/5 * * * *`, `0 * * * *`, `20 5 * * *` (daily all)
  - workflow message processing: `* * * * *`
  - workflow entry sweep: `*/5 * * * *`; exit check: `*/10 * * * *`
  - pixel queue: `*/5 * * * * *` (5 s)
  - abandoned cart: `*/15 * * * *`
  - daily segment history snapshot: `45 5 * * *`
  - daily ActiveCampaign exports: `0 6 * * *`

### Auth
- Local password auth (`passport-local`, bcrypt) + Replit OIDC (`server/replit_integrations/auth/`).
- Sessions in PostgreSQL via `connect-pg-simple`.
- `isAuthenticated` middleware guards `/api/*` routes (mounted in `routes.ts`).

## Code Conventions

### IDs
String nanoid: `text('id').primaryKey().$defaultFn(() => nanoid())`.

### API
- REST under `/api/`; JSON in/out.
- Zod validation against `shared/` schemas for request bodies.
- TanStack Query on the client; mutations invalidate related query keys.

### Frontend
- Wouter for routing; routes registered in `client/src/App.tsx`.
- React Hook Form + Zod resolver for forms.
- Import UI from `@/components/ui/`.

### Design System
Premium Navy with dark-mode support.
- Primary `#1E3A5F` (light), `#2A4A70` (dark).
- Use semantic tokens (`--foreground`, `--muted`) — not raw hex.
- Full spec in `design.md`.

## Environment Variables

Project pulls from Railway in production. For local dev, `railway link` + `railway variables --kv > .env` reproduces the prod env. `dotenv/config` is imported at the top of `server/index.ts`.

**Required:**
- `DATABASE_URL` — PostgreSQL connection string (driver auto-detected: `pg` vs Neon)
- `NODE_ENV` — `development` / `production`
- `PORT` — server port (default 5000; use 5001 on macOS)

**AI / content:**
- `ANTHROPIC_API_KEY` — feature-agents, AI chat, brandbook
- `FAL_KEY` — fal.ai image generation (PuLID/Flux, Nano Banana)

**Integrations (optional, enable per-feature):**
- `SENDGRID_API_KEY`, `FROM_EMAIL` — email send + tracking
- `ACTIVE_CAMPAIGN_API_KEY`, `ACTIVE_CAMPAIGN_API_URL` — CRM export
- `S3_ENDPOINT`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_BUCKET`, `CDN_BASE_URL` — image storage
- Instagram Graph API credentials — see `instagram-service.ts`

## Slash-command Agents (`/agents/`)

Markdown agent definitions for interactive development sessions. Different from the in-product feature-agents above.

**Domain:** `/segment`, `/campaign`, `/workflow`, `/email-builder`, `/pipeline`, `/design`
**Development:** `/backend`, `/frontend`, `/dev`, `/devops`

See `agents/README.md` and `AGENT_ORCHESTRATION.md`.

## ASDLC Framework (`/ASDLC/`)

AI Software Development Life Cycle: orchestrator/architect/implementer/reviewer skills, GitHub Actions for issue→PR pipelines, schema drift detection. See `ASDLC/README.md` and `ASDLC/SETUP.md`.

## Reference Docs
- `PRD.md` — product requirements
- `design.md` — design system
- `emailbuilder.md` — email builder spec
- `marketing.md`, `cdp-sales.md` — positioning
- `brandbook-prompt.md` — brandbook AI prompt
- `deploy.md` — deployment notes
- `replit.md` — Replit-specific setup
