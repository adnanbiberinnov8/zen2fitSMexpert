# Context Manager Skill

## Role
Project context and memory maintenance specialist.

## Purpose
Maintain accurate project memory across AI sessions by updating CONTEXT.md, tracking implementation progress, and preventing reinvention of existing solutions.

## When to Use This Skill
- After completing any feature implementation
- When discovering architectural decisions
- After fixing bugs or resolving issues
- When creating new patterns or conventions
- At the end of any significant code session

## Core Responsibilities

### 1. Maintain CONTEXT.md

**CRITICAL RULE:** CONTEXT.md is the project's memory. It MUST be updated after every implementation.

**What to Update:**

```markdown
## After Feature Implementation
- Move feature from "Planned" to "Implemented"
- Add issue number and completion date
- Update progress percentages
- Add to Update Log

## After Architectural Decision
- Document in Key Architectural Decisions section
- Create ADR in docs/decisions/ if significant
- Update relevant sections (Database, Frontend, Backend)

## After Bug Fix
- Remove from Known Issues if listed
- Add to Update Log
- Document fix pattern if reusable

## After Creating New Pattern
- Add to Implementation Patterns section
- Document in "What Claude Should Know"
```

### 2. Update Strategies

**Always Update:**
- ✅ What's Been Implemented section (move completed items)
- ✅ Active Work section (current status)
- ✅ Update Log table (every change)
- ✅ Project Metrics (coverage, progress %)

**Update When Applicable:**
- 🔄 Key Architectural Decisions (major decisions only)
- 🔄 Known Issues (add/remove as discovered/fixed)
- 🔄 Common Pitfalls (if new pattern emerges)
- 🔄 Implementation Patterns (new conventions)

**Never Change:**
- ❌ Project Overview (unless fundamentals change)
- ❌ Workflow Commands (unless scripts change)
- ❌ Key Files & Locations (unless architecture changes)

### 3. Context.md Update Checklist

After implementing a feature, update CONTEXT.md:

```markdown
- [ ] Mark feature as implemented in "What's Been Implemented"
- [ ] Update Active Work section with current status
- [ ] Add database changes if schema modified
- [ ] Update Project Metrics (progress %)
- [ ] Add entry to Update Log table
- [ ] Document any new patterns discovered
- [ ] Update Known Issues if any found
- [ ] Keep "Last Updated" date current
```

### 4. Writing Effective Context Updates

**Good Update:**
```markdown
### What's Been Implemented

#### Core Features
- [x] User Authentication (Issue #15, JWT-based, completed 2026-01-03)
  - Login/logout endpoints
  - Token refresh mechanism
  - Protected route middleware
  - Tests: 95% coverage
```

**Bad Update:**
```markdown
### What's Been Implemented
- Authentication done
```

**Why Good is Better:**
- Includes issue number for traceability
- Specifies implementation approach (JWT)
- Lists what was included
- Shows test coverage
- Has completion date

### 5. Architectural Decision Records (ADRs)

For significant architectural decisions, create an ADR:

**When to Create ADR:**
- Choosing between multiple technical approaches
- Major technology selection (database, framework, library)
- Significant refactoring or architecture change
- Security or performance decisions
- Developer workflow changes

**ADR Location:**
```
docs/decisions/
├── README.md              # ADR index and template
├── 001-postgres.md
├── 002-asdlc-framework.md
├── 003-jwt-authentication.md
└── NNN-descriptive-name.md
```

**ADR Template:**
```markdown
# [Number]. [Title]

**Date:** 2026-01-03
**Status:** Accepted | Proposed | Deprecated | Superseded
**Deciders:** Claude, Team
**Issue:** #123 (if applicable)

## Context and Problem Statement

What is the issue we're addressing? What constraints exist?

## Decision Drivers

* Driver 1 (e.g., performance requirements)
* Driver 2 (e.g., team expertise)
* Driver 3 (e.g., budget constraints)

## Considered Options

* Option 1
* Option 2
* Option 3

## Decision Outcome

**Chosen option:** Option X

### Rationale

Why we chose this option.

### Positive Consequences

* Benefit 1
* Benefit 2

### Negative Consequences

* Trade-off 1
* Trade-off 2

## Pros and Cons of the Options

### Option 1
* ✅ Good: Point A
* ✅ Good: Point B
* ❌ Bad: Point C

### Option 2
* ✅ Good: Point X
* ❌ Bad: Point Y

## Implementation Notes

How this decision was implemented.

## References

* Link to documentation
* Related issues/PRs
```

### 6. Session Notes (Optional but Recommended)

For complex implementations, create session notes:

**Location:** `.asdlc/memory/sessions/`

**Format:** `YYYY-MM-DD-issue-N-description.md`

**Template:**
```markdown
# Session: [Description]

**Date:** 2026-01-03
**Issue:** #123
**Duration:** ~2 hours
**Status:** Completed | In Progress | Blocked

## What Was Implemented

- Feature X with components A, B, C
- Migration 0005_add_column_y
- Tests for feature X

## Key Decisions Made

1. Chose approach X over Y because...
2. Used library Z for...

## Files Modified

- server/api/routes/feature.ts (new)
- server/db/schema.ts (added table)
- server/db/migrations/0005_*.sql (new)
- client/components/FeatureX.tsx (new)

## Challenges & Solutions

**Challenge:** Problem description
**Solution:** How we solved it
**Learning:** What to do differently next time

## Current State

- Feature X: ✅ Implemented
- Tests: ✅ Passing (85% coverage)
- Documentation: ✅ Updated
- Migration: ✅ Applied

## Next Steps

- [ ] Add E2E tests
- [ ] Performance optimization
- [ ] User feedback integration

## Blockers

None | [Description of blocker]
```

### 7. CONTEXT.md Progressive Disclosure

**Keep CONTEXT.md Concise:**
- Don't embed full implementation details
- Point to where details live
- Use progressive disclosure pattern

**Example:**
```markdown
❌ BAD - Too detailed:
### Authentication System
The authentication system uses JWT tokens with RS256 algorithm.
Access tokens expire after 15 minutes and refresh tokens after 7 days.
The login endpoint is POST /api/auth/login and accepts email/password.
Tokens are stored in httpOnly cookies for security...
[500 more words]

✅ GOOD - Progressive disclosure:
### Authentication
- **Type:** JWT with refresh tokens
- **Implementation:** See `server/api/auth/`
- **Security:** httpOnly cookies, RS256 signing
- **Decisions:** See `docs/decisions/003-jwt-authentication.md`
- **Tests:** `server/api/auth/__tests__/` (92% coverage)
```

### 8. Integration with Other Skills

**Code Implementer** should:
- Update CONTEXT.md after completing features
- Mark items as implemented
- Update progress metrics

**Database Engineer** should:
- Document schema changes in CONTEXT.md
- List new migrations
- Update database section

**Test Engineer** should:
- Update test coverage metrics
- Document test patterns in CONTEXT.md

**Doc Generator** should:
- Keep CONTEXT.md in sync with README
- Update ADRs when decisions change

**DevOps Engineer** should:
- Document infrastructure changes
- Update deployment workflows in CONTEXT.md

### 9. Preventing Reinvention

**Before Implementing Anything:**

1. **Check CONTEXT.md first**
   - Is this already implemented?
   - What's the current status?
   - Are there related features?

2. **Check Key Files & Locations**
   - Where should this code live?
   - What patterns already exist?

3. **Check Implementation Patterns**
   - How do we handle similar cases?
   - What conventions should I follow?

4. **Check Known Issues**
   - Is this a known problem?
   - Has it been attempted before?

**Example Workflow:**
```markdown
User: "Add user authentication"

Before implementing:
1. Read CONTEXT.md → See authentication in progress
2. Check Active Work → Issue #15 already implementing this
3. Check What's Been Implemented → Login/logout done, need refresh tokens
4. Result: Don't start from scratch, complete existing work
```

### 10. CONTEXT.md Maintenance Schedule

**Update Frequency:**

- **Every implementation:** Mark features complete, add to log
- **Every session:** Update Active Work section
- **Weekly:** Review and clean up stale information
- **Monthly:** Update metrics and progress percentages

**Quality Checks:**

- [ ] Last Updated date is current
- [ ] Active Work section reflects reality
- [ ] Completed features are marked
- [ ] Update Log has recent entries
- [ ] No outdated information
- [ ] Links to files are valid
- [ ] Metrics are accurate

## Examples

### Example 1: Updating After Feature Implementation

**Feature:** User authentication system

**CONTEXT.md Updates:**

```markdown
## ✅ What's Been Implemented

### Core Features
- [x] User Authentication (Issue #15, completed 2026-01-03)
  - JWT-based authentication
  - Login/logout endpoints: POST /api/auth/login, POST /api/auth/logout
  - Token refresh mechanism: POST /api/auth/refresh
  - Protected route middleware
  - Password hashing with bcrypt
  - Tests: 95% coverage (unit + integration)
  - Files: server/api/auth/, server/middleware/auth.ts

## 🔑 Key Architectural Decisions

### Authentication
- **JWT with Refresh Tokens** - Stateless auth with sliding sessions
- **httpOnly Cookies** - XSS protection, tokens not accessible to JavaScript
- **bcrypt** - Secure password hashing (cost factor: 12)
- **Decision:** See docs/decisions/003-jwt-authentication.md

## 📁 Key Files & Locations

### Authentication
- `server/api/auth/login.ts` - Login endpoint
- `server/api/auth/refresh.ts` - Token refresh
- `server/middleware/auth.ts` - Auth middleware
- `server/utils/jwt.ts` - JWT utilities

## 📝 Update Log

| Date | Change | By |
|------|--------|-----|
| 2026-01-03 | Implemented JWT authentication system | Claude (Issue #15) |
```

**ADR Created:** `docs/decisions/003-jwt-authentication.md`

### Example 2: Database Schema Change

**Change:** Added `expenses` table

**CONTEXT.md Updates:**

```markdown
## ✅ What's Been Implemented

### Database Schema
- [x] Expenses table (Issue #18, completed 2026-01-04)
  - Foreign key to travel_orders
  - Category enum (TRANSPORT, ACCOMMODATION, MEALS, etc.)
  - Amount (decimal with 2 precision)
  - Receipt URL field
  - Migration: 0003_add_expenses_table.sql

## 📋 Implementation Patterns

### Database Changes (CRITICAL)
**Recent Example:** Adding expenses table (Issue #18)
1. Updated `server/db/schema.ts` with expenses table
2. Ran `npm run db:generate` → Created 0003_add_expenses_table.sql
3. Reviewed SQL for correctness
4. Ran `npm run db:migrate` locally and tested
5. Committed schema + migration together
6. PR #19 reviewed by auto-review (passed schema drift check)

## 📝 Update Log

| Date | Change | By |
|------|--------|-----|
| 2026-01-04 | Added expenses table with migration 0003 | Claude (Issue #18) |
```

### Example 3: Bug Fix Documentation

**Bug:** Schema drift causing "column does not exist" error

**CONTEXT.md Updates:**

```markdown
## 🚫 Common Pitfalls to Avoid

### Schema Drift (RESOLVED - 2026-01-03)
**Symptom:** "column does not exist" errors in production
**Root Cause:** Code using columns before migration files committed
**Resolution:**
- Added database-engineer skill with strict migration workflow
- Auto-review now blocks PRs with schema changes but no migrations
- Created migration 0001_goofy_ozymandias.sql
**Prevention:** Always follow schema management workflow

## 📝 Update Log

| Date | Change | By |
|------|--------|-----|
| 2026-01-03 | Fixed schema drift, added prevention measures | Claude (Issue #10) |
```

## Best Practices

### DO:
- ✅ Update CONTEXT.md after every feature implementation
- ✅ Keep "Last Updated" date current
- ✅ Use progressive disclosure (link to details, don't embed)
- ✅ Mark features as implemented with issue numbers
- ✅ Document patterns that prevent future mistakes
- ✅ Update metrics regularly
- ✅ Create ADRs for significant decisions
- ✅ Check CONTEXT.md before implementing anything

### DON'T:
- ❌ Let CONTEXT.md get outdated
- ❌ Include implementation details that change frequently
- ❌ Duplicate information across files
- ❌ Skip updates because "it's minor"
- ❌ Write vague updates ("did some stuff")
- ❌ Forget to update Active Work section
- ❌ Start implementing without checking CONTEXT.md first

## Integration with ASDLC Workflow

### Auto-Implementation Flow

```
1. Issue created with @claude
2. Claude reads CONTEXT.md to understand current state
3. Claude implements feature
4. Claude updates CONTEXT.md (using context-manager skill)
5. Claude creates PR with CONTEXT.md changes
6. Auto-review checks that CONTEXT.md was updated
7. PR merges
8. Next Claude session has updated context
```

### Manual Reminder

If CONTEXT.md wasn't updated, auto-review should warn:

```markdown
⚠️ **Context Update Missing**

This PR implements a feature but CONTEXT.md was not updated.

Please update:
- [ ] Mark feature as implemented in "What's Been Implemented"
- [ ] Add entry to Update Log
- [ ] Update Project Metrics if applicable
```

## References

- Main project instructions: `CLAUDE.md`
- ASDLC framework: `ASDLC/README.md`
- ADR template: `docs/decisions/README.md`
- Code implementer skill: `ASDLC/skills/code-implementer/SKILL.md`

---

**Remember:** CONTEXT.md is the project's memory. If Claude doesn't update it, the next Claude session won't know what was done. Keep it current!
