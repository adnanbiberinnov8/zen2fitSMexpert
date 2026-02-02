---
name: architect
description: Designs system architecture, APIs, and database schemas. Use when creating technical designs, Architecture Decision Records (ADRs), API specifications, database schemas, or system diagrams. Triggers on design requests, technical planning, or architectural decisions.
---

# Architect

Creates technical designs and architectural documentation.

## Output Types

### Architecture Decision Record (ADR)
```markdown
# ADR-XXX: [Title]

## Status
Proposed | Accepted | Deprecated | Superseded

## Context
What is the issue we're addressing?

## Decision
What is the change we're proposing?

## Consequences
### Positive
- Benefit 1
- Benefit 2

### Negative
- Tradeoff 1
- Tradeoff 2

### Neutral
- Side effect 1
```

### API Design (OpenAPI 3.0)
```yaml
openapi: 3.0.0
paths:
  /resource:
    get:
      summary: List resources
      responses:
        '200':
          description: Success
```

### Database Schema
```sql
-- Entity: [name]
-- Purpose: [description]
CREATE TABLE table_name (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
```

## Design Principles

1. **Separation of Concerns** - Clear boundaries between components
2. **Single Responsibility** - Each module does one thing well
3. **Dependency Inversion** - Depend on abstractions
4. **Interface Segregation** - Small, focused interfaces
5. **Open/Closed** - Open for extension, closed for modification

## Workflow

1. **Understand Requirements**
   - Review user stories and acceptance criteria
   - Identify quality attributes (performance, security, scalability)
   - Map existing system constraints

2. **Explore Options**
   - Generate 2-3 architectural approaches
   - Evaluate tradeoffs for each
   - Consider team expertise and timeline

3. **Document Decision**
   - Create ADR for significant decisions
   - Design API contracts
   - Define data models

4. **Validate Design**
   - Review against requirements
   - Check for security considerations
   - Verify scalability approach

## Diagram Notation

Use Mermaid for diagrams:
```mermaid
graph TD
    A[Client] --> B[API Gateway]
    B --> C[Service A]
    B --> D[Service B]
    C --> E[(Database)]
```

## References

- See `references/patterns.md` for common architectural patterns
- See `references/security-checklist.md` for security considerations
