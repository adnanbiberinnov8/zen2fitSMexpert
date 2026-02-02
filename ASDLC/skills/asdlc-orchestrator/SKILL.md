---
name: asdlc-orchestrator
description: AI-powered Software Development Life Cycle orchestrator. Use when coordinating full development workflows, managing sprints, triaging issues, or routing tasks to specialized agents. Triggers on project planning, sprint management, issue triage, or multi-phase development requests.
---

# ASDLC Orchestrator

Coordinates AI agents across the software development lifecycle phases.

## SDLC Phases & Agent Routing

| Phase | Agent | Triggers |
|-------|-------|----------|
| Requirements | requirements-analyst | PRDs, user stories, acceptance criteria |
| Architecture | architect | System design, API design, database schema |
| Implementation | code-implementer | Feature development, bug fixes, refactoring |
| Review | code-reviewer | PR reviews, security audits, code quality |
| Testing | test-engineer | Unit tests, integration tests, E2E tests |
| Documentation | doc-generator | API docs, READMEs, technical specs |
| DevOps | devops-engineer | CI/CD, deployment, infrastructure |

## Workflow Orchestration

### Issue Triage Flow
```
1. Analyze issue → Classify type (bug/feature/docs/infra)
2. Estimate complexity → Assign labels (S/M/L/XL)
3. Route to agent → Create subtasks if needed
4. Track progress → Update issue status
```

### Feature Development Flow
```
1. Requirements → Create/validate user stories
2. Architecture → Design solution, create ADR
3. Implementation → Code changes in feature branch
4. Review → Automated + human review
5. Testing → Run test suite, coverage check
6. Documentation → Update affected docs
7. Deployment → Merge, deploy, monitor
```

## GitHub Integration Commands

Respond to these @claude commands in issues/PRs:

- `@claude triage` - Analyze and label issue
- `@claude plan` - Create implementation plan
- `@claude implement` - Start coding the solution
- `@claude review` - Review PR changes
- `@claude test` - Generate/run tests
- `@claude document` - Update documentation
- `@claude deploy` - Prepare deployment

## Configuration

Read `CLAUDE.md` in repository root for:
- Project-specific conventions
- Tech stack details
- Team preferences
- Custom workflows

## Progress Tracking

Create tracking comments in format:
```markdown
## 🤖 ASDLC Progress

| Phase | Status | Details |
|-------|--------|---------|
| Requirements | ✅ | 3 user stories created |
| Architecture | 🔄 | Designing API schema |
| Implementation | ⏳ | Pending |
```
