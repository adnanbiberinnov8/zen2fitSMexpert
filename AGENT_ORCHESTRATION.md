# Agent Orchestration Guide

This document explains the multi-agent system used in this project for AI-assisted software development.

## Overview

The project uses **10 specialized agents** organized into two categories:

1. **CDP Domain Experts** (6 agents) - Deep knowledge of CDP-specific features
2. **Development Agents** (4 agents) - General development workflow support

All agents use the **Opus 4.5** model for deepest reasoning capability.

Agent definitions are located in the project at `agents/` (version-controlled with the codebase).

---

## Quick Reference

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

---

## Agent Decision Tree

```
What are you working on?
│
├─► Segmentation / Rules / User queries
│   └─► /segment
│
├─► Email campaigns / SendGrid / Recipients
│   └─► /campaign
│
├─► Automated workflows / Triggers / Grace periods
│   └─► /workflow
│
├─► Email templates / Modules / Styles
│   └─► /email-builder
│
├─► User data / Sitefinity / Scheduled jobs
│   └─► /pipeline
│
├─► Colors / Typography / UI components
│   └─► /design
│
├─► Backend code only
│   └─► /backend
│
├─► Frontend code only
│   └─► /frontend
│
├─► Full-stack feature / General development
│   └─► /dev
│
└─► Deployment / Environment / Monitoring
    └─► /devops
```

---

## CDP Domain Experts (6 agents)

### 1. Segmentation Expert (`/segment`)

**Purpose:** Expert in CDP rule-based segmentation engine and MongoDB queries.

**Specializes in:**
- Building and debugging segment rules with AND/OR logic
- Understanding dual-collection architecture (all_users_v2, all_users_newsletter, unknown_users)
- MongoDB query optimization (129 indexes)
- Troubleshooting empty/slow segments

**When to Use:**
- "How do I create a segment for users who bought X but not Y?"
- "Why does my segment return 0 users?"
- "This segment takes too long to count"

**Key Files:**
- `server/services/mongo-segmentation-service.ts`
- `client/src/pages/RuleEngine.tsx`
- `shared/schema.ts` (SegmentRule type)

---

### 2. Campaign Expert (`/campaign`)

**Purpose:** Expert in CDP email campaign lifecycle and SendGrid integration.

**Specializes in:**
- Campaign lifecycle: Draft → Scheduled → Queued → Sending → Completed
- Recipient materialization and deduplication
- SendGrid template integration and webhooks
- Batch sending and rate limit handling

**When to Use:**
- "My campaign is stuck in 'Sending' status"
- "Campaign sent to wrong users"
- "Open/click tracking not working"

**Key Files:**
- `server/services/campaign-service.ts` (940 lines)
- `server/services/campaign-worker.ts` (341 lines)
- `server/services/sendgrid-service.ts`

---

### 3. Workflow Expert (`/workflow`)

**Purpose:** Expert in CDP automated workflow system with segment-based triggers.

**Specializes in:**
- Workflow triggers (segment_entry ONLY)
- **60-minute grace period** for segment exit
- Message scheduling and auto-progression
- Email deduplication and concurrency safety

**When to Use:**
- "Why aren't users entering my workflow?"
- "How does the exit grace period work?"
- "Messages sending at wrong times"

**Key Files:**
- `server/services/workflow-service.ts`
- `server/services/scheduled-jobs-service.ts` (lines 504-534)
- `server/models/Workflow.ts`

---

### 4. Email Builder Expert (`/email-builder`)

**Purpose:** Expert in CDP modular email template builder and WYSIWYG editing.

**Specializes in:**
- 8 module types: Hero, Text, Two-Column, Product Grid, Footer, Spacer, Button, Image
- TipTap rich text editing
- Style management with Handlebars templates
- UTM parameter configuration

**When to Use:**
- "How do I add a product grid?"
- "Images not showing in emails"
- "How do detachable languages work?"

**Key Files:**
- `server/services/email-builder-service.ts`
- `client/src/pages/EmailBuilder.tsx`
- `shared/email-builder-schema.ts`

---

### 5. Data Pipeline Expert (`/pipeline`)

**Purpose:** Expert in CDP user data generation, Sitefinity sync, and enrichment pipelines.

**Specializes in:**
- User generation schedules (loyalty daily 05:00 UTC, newsletter every 5 days)
- Sitefinity CRM synchronization
- Google Sheets enrichment, phone validation
- Scheduled job configuration

**When to Use:**
- "Sitefinity data not updating"
- "Why is this field empty?"
- "When does the loyalty sync run?"

**Key Files:**
- `server/services/enhanced-user-aggregation-service.ts`
- `server/services/scheduled-jobs-service.ts`
- `server/services/enrichment-service.ts`

---

### 6. Design Expert (`/design`)

**Purpose:** Expert in CDP Premium Navy design system and shadcn/ui components.

**Specializes in:**
- Premium Navy theme: #1E3A5F (light), #2A4A70 (dark)
- CSS variables and Tailwind configuration
- shadcn/ui component customization
- Dark mode implementation

**When to Use:**
- "What's the primary color in dark mode?"
- "How do I style a button?"
- "Dark mode colors look wrong"

**Key Files:**
- `design.md`
- `client/src/index.css`
- `tailwind.config.ts`

---

## Development Agents (4 agents)

### 7. Backend Agent (`/backend`)

**Purpose:** Expert in CDP Express.js backend, Mongoose ODM, and API development.

**Specializes in:**
- Express.js route and middleware patterns
- Mongoose schema design and queries
- Service layer architecture
- Zod validation

**When to Use:**
- "Add a new API endpoint"
- "How do I query users by date range?"
- "Where should this business logic go?"

**Key Files:**
- `server/routes.ts`, `server/routes/*.ts`
- `server/services/*.ts`
- `server/models/*.ts`

---

### 8. Frontend Agent (`/frontend`)

**Purpose:** Expert in CDP React 18 frontend, TanStack Query, and UI components.

**Specializes in:**
- TanStack Query v5 patterns (useQuery, useMutation)
- Wouter routing
- React Hook Form with Zod
- shadcn/ui component usage

**When to Use:**
- "Create a new page component"
- "How do I fetch and cache data?"
- "Data not updating after mutation"

**Key Files:**
- `client/src/App.tsx`
- `client/src/pages/*.tsx`
- `client/src/lib/queryClient.ts`

---

### 9. Developer Agent (`/dev`)

**Purpose:** Full-stack development expert for CDP features and debugging.

**Specializes in:**
- Full-stack feature implementation workflow
- Debugging strategies (backend logging, frontend React Query)
- Code quality and TypeScript patterns
- Project conventions (nanoid IDs, Zod schemas)

**When to Use:**
- "Implement user export functionality"
- "Users can't save segments - help debug"
- "What's the right way to structure this feature?"

**Key Files:**
- `CLAUDE.md` (conventions)
- `shared/schema.ts`
- Full stack context

---

### 10. DevOps Agent (`/devops`)

**Purpose:** Expert in CDP deployment, environment configuration, and monitoring.

**Specializes in:**
- Replit and Railway deployment
- Environment variable management
- Scheduled job configuration (node-cron)
- External service integration (SendGrid, S3, MongoDB Atlas)

**When to Use:**
- "App not starting on Railway"
- "How do I configure SendGrid?"
- "How do I change job timing?"

**Key Files:**
- `.replit`, `railway.toml`, `nixpacks.toml`
- `server/services/scheduled-jobs-service.ts`
- `replit.md`

---

## Workflow Patterns

### CDP Feature Development

When building CDP-specific features, combine domain experts with development agents:

**Campaign Creation Flow:**
1. `/segment` - Build the audience rules
2. `/email-builder` - Create the email template
3. `/campaign` - Configure and send

**Workflow Creation Flow:**
1. `/segment` - Define entry segment criteria
2. `/email-builder` - Create email templates for each step
3. `/workflow` - Set up automation with triggers and timing

**Full Feature Implementation:**
1. `/design` - Understand visual requirements
2. `/backend` - Build API and services
3. `/frontend` - Implement UI components
4. `/dev` - Integration and debugging

### Common Scenarios

| Scenario | Agent |
|----------|-------|
| "Why isn't my segment returning users?" | `/segment` |
| "Campaign stuck in 'Sending' status" | `/campaign` |
| "Users not entering workflow" | `/workflow` |
| "Email template not rendering" | `/email-builder` |
| "User data not syncing" | `/pipeline` |
| "How do I style this?" | `/design` |
| "Add new API endpoint" | `/backend` |
| "Create new page component" | `/frontend` |
| "Implement feature end-to-end" | `/dev` |
| "Set up environment variable" | `/devops` |

---

## Agent Files Location

All agent definitions are in the project's `agents/` directory:

```
agents/
├── README.md                    # Agent usage guide
├── domain/                      # CDP domain experts (6)
│   ├── segmentation-expert.md
│   ├── campaign-expert.md
│   ├── workflow-expert.md
│   ├── email-builder-expert.md
│   ├── data-pipeline-expert.md
│   └── design-expert.md
└── development/                 # Development agents (4)
    ├── backend-agent.md
    ├── frontend-agent.md
    ├── developer-agent.md
    └── devops-agent.md
```

---

## Relationship with ASDLC

The ASDLC framework in `/ASDLC/` is designed for **GitHub Actions automation** (issue-to-PR pipeline). The agents in `/agents/` are for **interactive Claude Code sessions**.

| System | Purpose | Trigger |
|--------|---------|---------|
| ASDLC Skills | Automated CI/CD workflows | GitHub events (issues, PRs) |
| CDP Agents | Interactive development | Slash commands, user requests |

Both can coexist - ASDLC handles automation, agents handle interactive work.

---

## Model Selection

| Model | Use Case |
|-------|----------|
| **Opus 4.5** | All domain experts and development agents |

All 10 agents use Opus 4.5 for maximum reasoning capability with deep CDP domain knowledge.
