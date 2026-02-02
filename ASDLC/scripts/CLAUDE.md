# CLAUDE.md - ASDLC Project Configuration

This file configures Claude Code behavior for this repository. It serves as the "onboarding document" for AI agents working on this codebase.

## Project Overview

<!-- Replace with your project description -->
**Name:** [Project Name]
**Type:** [Web App / API / Library / CLI / Mobile]
**Stack:** [e.g., TypeScript, React, Node.js, PostgreSQL]

## Quick Commands

```bash
# Development
npm install          # Install dependencies
npm run dev          # Start dev server
npm run build        # Build for production

# Testing
npm test             # Run unit tests
npm run test:e2e     # Run E2E tests
npm run test:cov     # Run with coverage

# Code Quality
npm run lint         # Run linter
npm run format       # Format code
npm run typecheck    # TypeScript check
```

## Architecture

<!-- Brief architecture overview -->
```
src/
├── api/           # API routes and handlers
├── components/    # React components
├── hooks/         # Custom React hooks
├── lib/           # Shared utilities
├── services/      # Business logic
├── types/         # TypeScript types
└── db/            # Database models and migrations
```

## Code Conventions

### Naming
- **Files:** kebab-case (`user-service.ts`)
- **Components:** PascalCase (`UserProfile.tsx`)
- **Functions:** camelCase (`getUserById`)
- **Constants:** SCREAMING_SNAKE (`MAX_RETRY_COUNT`)
- **Types/Interfaces:** PascalCase with prefix (`IUserService`, `TUserResponse`)

### Git
- **Branches:** `type/issue-description` (e.g., `feat/123-add-auth`)
- **Commits:** Conventional commits (`feat:`, `fix:`, `docs:`, etc.)
- **PRs:** Link issue, describe changes, include test evidence

### Code Style
- Max line length: 100 characters
- Prefer `const` over `let`
- Use async/await (no raw promises or callbacks)
- Early returns for guard clauses
- Explicit return types on public functions

## Testing Requirements

- Unit tests required for all business logic
- Integration tests for API endpoints
- E2E tests for critical user flows
- Minimum coverage: 80% lines, 70% branches

## ASDLC Agent Instructions

### When Implementing Features
1. Read linked issue thoroughly
2. Check existing patterns in codebase
3. Write tests alongside code
4. Update documentation if needed
5. Self-review before creating PR

### When Reviewing Code
1. Check against conventions above
2. Verify test coverage
3. Look for security issues
4. Suggest performance improvements
5. Be constructive, not critical

### When Writing Tests
1. Use AAA pattern (Arrange, Act, Assert)
2. One assertion per test when possible
3. Meaningful test names
4. Mock external dependencies
5. Include edge cases

### When Updating Docs
1. Keep README current
2. Document public APIs
3. Update changelog
4. Add inline comments for complex logic

## Project-Specific Rules

<!-- Add any project-specific rules here -->

### Database
- Always use transactions for multi-table operations
- Index all foreign keys
- Use soft deletes for user data

### API
- All endpoints require authentication except `/health`
- Rate limiting: 100 req/min per user
- Response format: `{ data, error, meta }`

### Security
- No secrets in code (use environment variables)
- Sanitize all user inputs
- Use parameterized queries only

## Environment Variables

| Variable | Description | Required |
|----------|-------------|----------|
| `DATABASE_URL` | PostgreSQL connection string | Yes |
| `JWT_SECRET` | JWT signing secret | Yes |
| `API_KEY` | External API key | No |

## Troubleshooting

### Common Issues
- **Build fails:** Run `npm ci` to clean install
- **Tests fail locally:** Ensure test database is running
- **Type errors:** Run `npm run typecheck` for details

## Team Contacts

- **Tech Lead:** @username
- **Product:** @username
- **On-call:** #oncall-channel
