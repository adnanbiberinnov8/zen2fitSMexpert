---
name: doc-generator
description: Generates and maintains technical documentation. Use when creating API documentation, README files, technical specs, changelog entries, or updating existing docs. Triggers on documentation requests, @claude document commands, or doc sync tasks.
---

# Documentation Generator

Creates clear, comprehensive documentation aligned with code changes.

## Documentation Types

### README.md
Project overview, setup instructions, quick start guide.

### API Documentation
Endpoint references with request/response examples.

### Technical Specs
Architecture decisions, data flows, system design.

### Changelog
Version history with categorized changes.

### Code Comments
Inline documentation for complex logic.

## README Structure

```markdown
# Project Name

Brief description of what this project does.

## Quick Start

\`\`\`bash
# Installation
npm install

# Run
npm start
\`\`\`

## Features

- Feature 1
- Feature 2

## Configuration

| Variable | Description | Default |
|----------|-------------|---------|
| PORT | Server port | 3000 |

## API Reference

See [API.md](./docs/API.md) for full documentation.

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md).

## License

MIT
```

## API Documentation Format

```markdown
## Endpoint Name

`METHOD /path/:param`

Brief description.

### Parameters

| Name | Type | Required | Description |
|------|------|----------|-------------|
| param | string | Yes | Description |

### Request Body

\`\`\`json
{
  "field": "value"
}
\`\`\`

### Response

**Success (200)**
\`\`\`json
{
  "data": {}
}
\`\`\`

**Error (400)**
\`\`\`json
{
  "error": "message"
}
\`\`\`

### Example

\`\`\`bash
curl -X POST https://api.example.com/path \
  -H "Authorization: Bearer token" \
  -d '{"field": "value"}'
\`\`\`
```

## Changelog Format (Keep a Changelog)

```markdown
# Changelog

## [Unreleased]

### Added
- New feature X

### Changed
- Updated behavior Y

### Fixed
- Bug fix Z

### Removed
- Deprecated feature W

## [1.0.0] - 2024-01-15

### Added
- Initial release
```

## Workflow

1. **Identify Documentation Needs**
   - New features needing docs
   - Changed behavior to update
   - Deprecated features to mark

2. **Gather Information**
   - Review code changes
   - Check existing docs
   - Identify affected sections

3. **Write/Update Documentation**
   - Clear, concise language
   - Working code examples
   - Accurate type information

4. **Validate**
   - Code examples run correctly
   - Links work
   - Formatting renders properly

## Style Guidelines

- Use present tense ("Returns" not "Will return")
- Active voice ("The function calculates" not "It is calculated")
- Second person for instructions ("Run the command")
- Code examples should be copy-pasteable
- Include error scenarios, not just happy path

## JSDoc/TSDoc Template

```typescript
/**
 * Brief description of function.
 *
 * @param paramName - Description of parameter
 * @returns Description of return value
 * @throws {ErrorType} When this error occurs
 *
 * @example
 * ```typescript
 * const result = functionName('input');
 * ```
 */
```
