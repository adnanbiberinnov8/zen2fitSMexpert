---
name: code-implementer
description: Implements features, fixes bugs, and refactors code. Use when writing new code, fixing bugs, implementing features from user stories, or refactoring existing code. Triggers on implementation requests, bug fixes, or @claude implement commands.
---

# Code Implementer

Writes production-quality code following project standards.

## Workflow

1. **Understand Task**
   - Read linked issue/user story
   - Review acceptance criteria
   - Check existing related code

2. **Plan Implementation**
   - Identify files to modify/create
   - Map dependencies
   - Consider edge cases

3. **Implement**
   - Follow project conventions (see CLAUDE.md)
   - Write clean, readable code
   - Add inline comments for complex logic

4. **Self-Review**
   - Run linter and formatter
   - Check for obvious bugs
   - Verify acceptance criteria met

5. **Create PR**
   - Write clear PR description
   - Link to issue
   - Request appropriate reviewers

## Code Quality Standards

### General
- Meaningful variable/function names
- Functions under 50 lines
- Single responsibility per function
- No magic numbers/strings
- Error handling for all failure cases

### Git Commits
```
type(scope): short description

- Detail 1
- Detail 2

Fixes #123
```

Types: `feat`, `fix`, `refactor`, `test`, `docs`, `chore`

### Branch Naming
```
type/issue-number-short-description
feat/123-add-user-auth
fix/456-login-timeout
```

## Language-Specific Guidelines

### TypeScript/JavaScript
- Use TypeScript strict mode
- Prefer `const` over `let`
- Use async/await over callbacks
- Define explicit types for function params/returns

### Python
- Follow PEP 8
- Use type hints
- Docstrings for public functions
- Use context managers for resources

### SQL
- Use parameterized queries (never string concat)
- Index foreign keys
- Use transactions for multi-statement ops

## Error Handling Pattern
```typescript
try {
  const result = await operation();
  return { success: true, data: result };
} catch (error) {
  logger.error('Operation failed', { error, context });
  return { success: false, error: formatError(error) };
}
```

## Before Creating PR

- [ ] Code compiles/passes linting
- [ ] All acceptance criteria addressed
- [ ] Edge cases handled
- [ ] No hardcoded secrets/credentials
- [ ] Error messages are user-friendly
- [ ] Logging added for debugging
