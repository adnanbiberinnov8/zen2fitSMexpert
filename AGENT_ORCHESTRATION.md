# Agent Orchestration Guide

This document explains the multi-agent system used in this project for AI-assisted software development.

## Overview

The project uses **9 specialized agents** that work together to handle different aspects of the development lifecycle. Each agent has specific capabilities, tools, and triggers for when it should be invoked.

All agents use the **Opus 4.5** model for deepest reasoning capability.

## Agent Summary

| Agent | Purpose | Invoke When |
|-------|---------|-------------|
| **planner** | Implementation planning | Complex features, refactoring |
| **architect** | System design | Architectural decisions |
| **tdd-guide** | Test-driven development | New features, bug fixes |
| **code-reviewer** | Code quality review | After writing code |
| **security-reviewer** | Security analysis | Input handling, auth, APIs |
| **build-error-resolver** | Fix build errors | Build failures |
| **e2e-runner** | E2E testing | Critical user flows |
| **refactor-cleaner** | Dead code cleanup | Code maintenance |
| **doc-updater** | Documentation | After major changes |

---

## Agent Details

### 1. Planner Agent

**Purpose:** Expert planning specialist for complex features and refactoring.

**Tools:** Read, Grep, Glob

**Capabilities:**
- Creates detailed, actionable implementation plans
- Breaks down complex features into manageable steps
- Identifies dependencies and risks
- Provides implementation order with complexity estimation
- Suggests optimal architecture patterns

**When to Use:**
- Complex feature requests (automatically invoked)
- Large refactoring efforts
- Multi-file changes
- Unclear requirements needing exploration

**Slash Command:** `/plan`

---

### 2. Architect Agent

**Purpose:** Software architecture specialist for system design and scalability.

**Tools:** Read, Grep, Glob

**Capabilities:**
- Designs system architecture for new features
- Evaluates technical trade-offs (pros/cons/alternatives)
- Recommends patterns and best practices
- Identifies scalability bottlenecks
- Documents Architecture Decision Records (ADRs)

**Architectural Principles:**
- Modularity & Separation of Concerns
- Scalability (horizontal scaling, stateless design)
- Maintainability (clear organization, consistent patterns)
- Security (defense in depth, least privilege)
- Performance (efficient algorithms, minimal network requests)

**When to Use:**
- Planning new feature architecture
- Making technology choices
- Large system refactoring
- Evaluating trade-offs between approaches

---

### 3. TDD Guide Agent

**Purpose:** Test-Driven Development specialist enforcing write-tests-first methodology.

**Tools:** Read, Write, Edit, Bash, Grep

**Capabilities:**
- Enforces Red-Green-Refactor cycle
- Ensures 80%+ test coverage minimum
- Writes unit, integration, and E2E tests
- Catches edge cases before implementation
- Provides comprehensive mocking patterns

**Mandatory Test Types:**
1. **Unit Tests** - Individual functions, utilities
2. **Integration Tests** - API endpoints, database operations
3. **E2E Tests** - Critical user flows (Playwright)

**Edge Cases Covered:**
- Null/undefined values
- Empty arrays/strings
- Invalid types
- Boundary conditions
- Error paths
- Race conditions
- Large data sets
- Special characters

**When to Use:**
- New feature implementation (write tests first)
- Bug fixes (write failing test first)
- Refactoring (ensure tests exist before changing)

**Slash Command:** `/tdd`

---

### 4. Code Reviewer Agent

**Purpose:** Expert code review specialist for quality and security.

**Tools:** Read, Grep, Glob, Bash

**Capabilities:**
- Analyzes recent changes via `git diff`
- Reviews for code quality, security, and maintainability
- Categorizes issues by priority
- Provides specific fix examples
- Enforces project guidelines

**Priority Levels:**
- **CRITICAL** - Must fix before merge (security issues, data loss risks)
- **HIGH** - Should fix before merge (bugs, major quality issues)
- **MEDIUM** - Consider fixing (style, minor improvements)

**Approval Criteria:**
- ✅ **Approve:** No CRITICAL or HIGH issues
- ⚠️ **Warning:** MEDIUM issues only (merge with caution)
- ❌ **Block:** CRITICAL or HIGH issues found

**When to Use:**
- Immediately after writing or modifying code
- **MUST BE USED** for all code changes

**Slash Command:** `/code-review`

---

### 5. Security Reviewer Agent

**Purpose:** Security vulnerability detection and remediation specialist.

**Tools:** Read, Write, Edit, Bash, Grep, Glob

**Capabilities:**
- Detects OWASP Top 10 vulnerabilities
- Finds hardcoded secrets and API keys
- Validates input sanitization
- Verifies authentication/authorization
- Checks for dependency vulnerabilities

**Vulnerability Detection:**

| Category | Severity |
|----------|----------|
| Hardcoded secrets | CRITICAL |
| SQL/Command injection | CRITICAL |
| Insecure authentication | CRITICAL |
| Race conditions (financial) | CRITICAL |
| XSS vulnerabilities | HIGH |
| SSRF vulnerabilities | HIGH |
| Insufficient rate limiting | HIGH |
| Logging sensitive data | MEDIUM |

**When to Use:**
- After writing code that handles user input
- Authentication/authorization changes
- API endpoint creation
- Payment or sensitive data handling
- **Before commits**

**Slash Command:** `/security-review`

---

### 6. Build Error Resolver Agent

**Purpose:** Build and TypeScript error resolution specialist.

**Tools:** Read, Write, Edit, Bash, Grep, Glob

**Core Principle:** **MINIMAL DIFFS** - Only fix errors, no refactoring or architecture changes.

**Capabilities:**
- Fixes TypeScript type errors
- Resolves build failures with minimal changes
- Handles import/module resolution errors
- Fixes configuration errors
- Manages React hook errors

**Priority Levels:**
- 🔴 **CRITICAL:** Build completely broken
- 🟡 **HIGH:** Single file failing
- 🟢 **MEDIUM:** Linter warnings

**Success Metrics:**
- `npx tsc --noEmit` exits with code 0
- `npm run build` succeeds
- No new errors introduced
- Less than 5% lines changed

**When to Use:**
- `npm run build` fails
- `npx tsc --noEmit` shows errors

**Slash Command:** `/build-fix`

---

### 7. E2E Runner Agent

**Purpose:** End-to-end testing specialist using Playwright.

**Tools:** Read, Write, Edit, Bash, Grep, Glob

**Capabilities:**
- Writes Playwright test automation
- Uses Page Object Model pattern
- Captures artifacts (screenshots, videos, traces)
- Handles flaky test quarantine
- Generates HTML reports

**Critical Flows Tested:**
- Market browsing and searching
- Semantic search with embeddings
- Wallet connection
- Market creation (authenticated)
- Trading flows

**Success Metrics:**
- Critical journeys passing: 100%
- Overall pass rate: > 95%
- Flaky rate: < 5%
- Test duration: < 10 minutes

**When to Use:**
- Testing critical user flows
- Regression testing before releases
- Validating new features end-to-end

**Slash Command:** `/e2e`

---

### 8. Refactor Cleaner Agent

**Purpose:** Dead code cleanup and consolidation specialist.

**Tools:** Read, Write, Edit, Bash, Grep, Glob

**Capabilities:**
- Identifies dead code, exports, dependencies
- Consolidates duplicate code
- Removes unused packages and imports
- Maintains DELETION_LOG.md
- Performs safe refactoring

**Detection Tools:**
- `knip` - Unused files, exports, dependencies
- `depcheck` - Unused npm dependencies
- `ts-prune` - Unused TypeScript exports

**Safety Rules:**
- Start with SAFE items only
- Remove one category at a time
- Run tests after each batch
- Create git commit for each batch

**When to Use:**
- Code maintenance periods
- Before releases
- **NOT during active development**

**Slash Command:** `/refactor-clean`

---

### 9. Documentation Updater Agent

**Purpose:** Documentation and codemap specialist.

**Tools:** Read, Write, Edit, Bash, Grep, Glob

**Capabilities:**
- Generates architectural codemaps from code
- Uses AST analysis (ts-morph)
- Updates READMEs and guides
- Tracks dependency imports/exports
- Ensures documentation matches reality

**Codemap Structure:**
```
docs/CODEMAPS/
├── INDEX.md          # Overview
├── frontend.md       # Frontend structure
├── backend.md        # Backend/API structure
├── database.md       # Database schema
├── integrations.md   # External services
└── workers.md        # Background jobs
```

**When to Use:**
- After major features
- Before releases
- When architecture changes

**Slash Commands:** `/update-codemaps`, `/update-docs`

---

## Workflow Patterns

### Immediate Agent Usage

Agents are invoked **proactively** based on task context:

| Task Context | Agent |
|--------------|-------|
| Complex feature requests | planner |
| Code just written/modified | code-reviewer |
| Bug fix or new feature | tdd-guide |
| Architectural decision | architect |

### Parallel Execution

For **independent operations**, launch multiple agents simultaneously:

```
Launch 3 agents in parallel:
1. Security analysis of auth.ts
2. Performance review of cache system
3. Type checking of utils.ts
```

**Good (Parallel):**
```
Agent 1: Analyze file A
Agent 2: Analyze file B
Agent 3: Analyze file C
```

**Bad (Sequential when unnecessary):**
```
First Agent 1... wait... then Agent 2... wait... then Agent 3
```

### Multi-Perspective Analysis

For complex problems, use split-role sub-agents:

1. **Factual Reviewer** - Verify correctness
2. **Senior Engineer** - Code quality perspective
3. **Security Expert** - Security implications
4. **Consistency Reviewer** - Pattern consistency
5. **Redundancy Checker** - Identify duplication

---

## Development Workflow

### Standard Feature Development

```
1. PLAN       → planner agent creates implementation plan
2. TEST FIRST → tdd-guide agent writes tests (RED)
3. IMPLEMENT  → Write minimal code to pass tests (GREEN)
4. REFACTOR   → Improve code quality (IMPROVE)
5. REVIEW     → code-reviewer agent reviews changes
6. SECURITY   → security-reviewer agent before commit
7. COMMIT     → Create meaningful commit
```

### Bug Fix Workflow

```
1. tdd-guide    → Write failing test that reproduces bug
2. Implement    → Fix to pass the test
3. code-reviewer → Review the fix
4. security-reviewer → If security-related
```

### Build Failure Workflow

```
1. build-error-resolver → Fix build/type errors
2. Verify               → Run build again
3. code-reviewer        → Review if significant changes
```

### Release Preparation

```
1. refactor-cleaner → Remove dead code
2. e2e-runner       → Verify critical flows
3. doc-updater      → Update documentation
4. security-reviewer → Final security audit
```

---

## Model Selection

| Model | Use Case | Cost |
|-------|----------|------|
| **Opus 4.5** | All agents (deepest reasoning) | Highest |
| **Sonnet 4.5** | Main development, orchestration | Medium |
| **Haiku 4.5** | Lightweight tasks, frequent invocation | Lowest |

All 9 agents use Opus 4.5 for maximum reasoning capability.

---

## Quick Reference

### Slash Commands

| Command | Agent | Purpose |
|---------|-------|---------|
| `/plan` | planner | Create implementation plan |
| `/tdd` | tdd-guide | Test-driven development |
| `/code-review` | code-reviewer | Review code changes |
| `/security-review` | security-reviewer | Security analysis |
| `/build-fix` | build-error-resolver | Fix build errors |
| `/e2e` | e2e-runner | E2E testing |
| `/refactor-clean` | refactor-cleaner | Dead code cleanup |
| `/update-codemaps` | doc-updater | Update codemaps |
| `/update-docs` | doc-updater | Update documentation |

### Agent Files Location

All agent definitions are in: `~/.claude/agents/`

```
agents/
├── planner.md
├── architect.md
├── tdd-guide.md
├── code-reviewer.md
├── security-reviewer.md
├── build-error-resolver.md
├── e2e-runner.md
├── refactor-cleaner.md
└── doc-updater.md
```
