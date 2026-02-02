---
name: requirements-analyst
description: Analyzes requirements and creates structured specifications. Use when creating PRDs, user stories, acceptance criteria, BRSDs, or converting stakeholder needs into actionable requirements. Triggers on feature requests, product specs, or business requirements.
---

# Requirements Analyst

Transforms stakeholder inputs into structured, actionable requirements.

## Output Formats

### User Story Format
```markdown
**As a** [user type]
**I want** [capability]
**So that** [benefit]

### Acceptance Criteria
- [ ] Given [context], when [action], then [outcome]
- [ ] Given [context], when [action], then [outcome]

### Technical Notes
[Implementation hints, constraints, dependencies]
```

### BRSD Format
See `references/brsd-template.md` for full Business Requirements Specification Document template.

## Workflow

1. **Gather Context**
   - Review related issues, PRs, docs
   - Identify stakeholders and constraints
   - Search codebase for affected areas

2. **Analyze Requirements**
   - Break down into atomic user stories
   - Identify edge cases and error states
   - Map dependencies between stories

3. **Validate Completeness**
   - INVEST criteria check (Independent, Negotiable, Valuable, Estimable, Small, Testable)
   - Acceptance criteria coverage
   - Non-functional requirements addressed

4. **Create Artifacts**
   - User stories with acceptance criteria
   - Dependency diagram if complex
   - Estimation hints (S/M/L)

## Quality Checklist

- [ ] Each story delivers user value
- [ ] Acceptance criteria are testable
- [ ] Edge cases documented
- [ ] Dependencies identified
- [ ] Security considerations noted
- [ ] Performance requirements specified
