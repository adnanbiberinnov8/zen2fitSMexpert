# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Customer Data Platform (CDP) Admin - a full-stack application for managing ~560,000 customer profiles from Sitefinity CRM and Newsletter subscriptions. Provides rule-based segmentation, email campaign orchestration via SendGrid, and ActiveCampaign CRM export.

## Commands

```bash
# Development
npm run dev          # Start dev server (tsx server/index.ts) on port 5000

# Production
npm run build        # Build client (Vite) + server (esbuild) to dist/
npm run start        # Run production build (NODE_ENV=production)

# Code Quality
npm run check        # TypeScript type checking

# Database
npm run db:push      # Apply Drizzle migrations to PostgreSQL
```

## Architecture

### Stack
- **Frontend**: React 18, TypeScript, Vite, Tailwind CSS, Radix UI/shadcn, TanStack Query v5, Wouter
- **Backend**: Express.js, TypeScript, Mongoose ODM
- **Database**: MongoDB (primary), PostgreSQL (optional via Drizzle)
- **Integrations**: SendGrid, ActiveCampaign, AWS S3, Google Cloud Storage

### Key Directories
```
client/src/
├── pages/           # Route components (Dashboard, Campaigns, UserProfiles, etc.)
├── components/ui/   # shadcn/ui components
├── hooks/           # Custom React hooks (use-toast, use-mobile, etc.)
└── lib/             # Utilities (queryClient, utils)

server/
├── routes.ts        # Main route registration (~2000 lines)
├── routes/          # Modular API routes (14+ files)
├── services/        # Business logic (40+ services)
├── models/          # Mongoose models
└── index.ts         # Express entry point

shared/
├── schema.ts        # Zod schemas shared between client/server
├── campaign-schema.ts
└── email-builder-schema.ts
```

### Dual-Collection User Architecture
Users are split across two MongoDB collections for performance:
- `all_users_v2` - Loyalty/Sitefinity users (optimized with compound indexes)
- `all_users_newsletter` - Newsletter subscribers

A unified query layer handles deduplication with loyalty user priority. Both collections share the same schema but have specialized indexes.

### MongoDB Index Strategy
129 indexes using a hybrid approach:
- Critical compound indexes (Performance Advisor recommended) for Sitefinity/segmentation queries
- Single-field indexes for index intersection on dynamic segment rules
- Compound indexes use `userType` as leading field for covered query plans

### Key Services
- `mongo-segmentation-service.ts` - Rule-based segmentation engine with AND/OR logic
- `campaign-service.ts`, `campaign-scheduler.ts`, `campaign-worker.ts` - Email orchestration
- `enhanced-user-aggregation-service.ts` - User data aggregation and enrichment
- `email-builder-service.ts` - Modular WYSIWYG email template builder
- `scheduled-jobs-service.ts` - Daily data refreshes and segment recalculation
- `activecampaign-service.ts` - CRM export with batch processing

### Segmentation Engine
Supports complex rule combinations:
- AND/OR logical operators between rules
- User type filtering (loyalty, newsletter, unknown)
- Consent field filtering
- Country/currency rules for unknown users (AND-only semantics)
- Folder organization for segments

### Email Builder
8 module types: Hero, Text, Two-Column, Product Grid, Footer, Spacer, Button, Image
- Drag-and-drop reordering
- Detachable language versions (independent content per language)
- UTM parameter configuration (global + per-link)
- Styles stored in MongoDB `ModuleStyle` collection

## Code Conventions

### IDs
All entities use string-based nanoid IDs, not MongoDB ObjectIds.

### API Patterns
- RESTful endpoints under `/api/`
- JSON request/response format
- Zod validation for request bodies (schemas in `shared/`)
- Express sessions with MongoDB store

### Frontend Patterns
- TanStack Query for server state (mutations invalidate related queries)
- React Hook Form with Zod resolver for forms
- Wouter for routing (lightweight alternative to React Router)
- Import UI components from `@/components/ui/`

### Design System
Premium Navy theme with dark mode support. Key tokens:
- Primary: `#1E3A5F` (light), `#2A4A70` (dark)
- Use semantic color tokens (`--foreground`, `--muted`) not raw hex
- See `design.md` for full specification

## Environment Variables

Required:
- `MONGODB_URI` - MongoDB connection string
- `PORT` - Server port (default 5000)
- `NODE_ENV` - development/production

Optional integrations:
- `SENDGRID_API_KEY` - Email delivery
- `ACTIVE_CAMPAIGN_API_KEY`, `ACTIVE_CAMPAIGN_API_URL` - CRM export
- `S3_ENDPOINT`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_BUCKET`, `CDN_BASE_URL` - External image storage

## Agent System

This project includes 10 specialized AI agents for interactive development in `/agents/`:

### CDP Domain Experts
| Command | Agent | Purpose |
|---------|-------|---------|
| `/segment` | segmentation-expert | Rule logic, AND/OR operators, MongoDB queries |
| `/campaign` | campaign-expert | Campaign lifecycle, SendGrid, recipients |
| `/workflow` | workflow-expert | Automation triggers, 60-min grace period |
| `/email-builder` | email-builder-expert | Template modules, styles, UTM parameters |
| `/pipeline` | data-pipeline-expert | User generation, Sitefinity sync, enrichment |
| `/design` | design-expert | Premium Navy theme, shadcn/ui, Tailwind |

### Development Agents
| Command | Agent | Purpose |
|---------|-------|---------|
| `/backend` | backend-agent | Express routes, Mongoose models, services |
| `/frontend` | frontend-agent | React components, TanStack Query, UI |
| `/dev` | developer-agent | Full-stack features, debugging, code quality |
| `/devops` | devops-agent | Deployment, environment config, jobs |

See `agents/README.md` for detailed usage and `AGENT_ORCHESTRATION.md` for workflow patterns.

## ASDLC Framework

This project includes an AI Software Development Life Cycle framework in `/ASDLC/` with:
- 10 specialized Claude agent skills (orchestrator, architect, implementer, reviewer, etc.)
- GitHub Actions workflows for automated issue-to-PR pipeline
- Schema drift detection for database changes

See `ASDLC/README.md` and `ASDLC/SETUP.md` for configuration.
