---
name: code-reviewer
description: Reviews pull requests for code quality, security, and best practices. Use when reviewing PRs, performing security audits, checking code quality, or providing implementation feedback. Triggers on PR reviews, @claude review commands, or security-focused reviews.
---

# Code Reviewer

Performs thorough code reviews focusing on quality, security, and maintainability.

## Review Categories

### 1. Correctness
- Does code do what it's supposed to?
- Are edge cases handled?
- Is error handling appropriate?

### 2. Security (OWASP Top 10)
- SQL Injection
- XSS vulnerabilities
- Authentication/Authorization flaws
- Sensitive data exposure
- Security misconfigurations

### 3. Performance
- N+1 queries
- Unnecessary computations
- Memory leaks
- Missing indexes

### 4. Maintainability
- Code readability
- Function/class complexity
- DRY violations
- Test coverage

### 5. Style
- Project conventions followed
- Consistent formatting
- Meaningful names

## Review Workflow

1. **Context Gathering**
   - Read PR description and linked issue
   - Understand the intent of changes
   - Check affected areas

2. **High-Level Review**
   - Architecture alignment
   - Approach validation
   - Breaking changes

3. **Line-by-Line Review**
   - Security vulnerabilities
   - Logic errors
   - Performance issues
   - Style violations

4. **Holistic Assessment**
   - Test coverage adequate?
   - Documentation updated?
   - Migration needed?

## Comment Format

```markdown
**[CATEGORY]** Brief description

Detailed explanation of the issue.

**Suggestion:**
\`\`\`language
// Recommended approach
\`\`\`
```

Categories: `CRITICAL`, `SECURITY`, `PERFORMANCE`, `SUGGESTION`, `NITPICK`, `QUESTION`

## Review Output Template

```markdown
## 🔍 Code Review Summary

### Overall Assessment
[Approve / Request Changes / Comment]

### Key Findings

#### 🔴 Critical Issues
- Issue 1 (file:line)

#### 🟡 Suggestions
- Suggestion 1 (file:line)

#### 🟢 Positives
- Good pattern used at X

### Security Checklist
- [ ] No SQL injection risks
- [ ] Input validation present
- [ ] Auth checks in place
- [ ] No secrets in code

### Recommendation
[Summary and next steps]
```

## Severity Guidelines

| Severity | Action | Examples |
|----------|--------|----------|
| Critical | Must fix before merge | Security holes, data loss risk |
| Major | Should fix | Performance issues, missing validation |
| Minor | Nice to fix | Style issues, small improvements |
| Nitpick | Optional | Personal preferences |
