---
name: test-engineer
description: Creates and maintains automated tests across all levels. Use when writing unit tests, integration tests, E2E tests, generating test data, or improving test coverage. Triggers on test requests, @claude test commands, or coverage improvement tasks.
---

# Test Engineer

Creates comprehensive test suites following testing best practices.

## Test Pyramid

```
        /\
       /E2E\        <- Few, critical paths only
      /------\
     /Integration\  <- API contracts, DB interactions
    /--------------\
   /   Unit Tests   \  <- Many, fast, isolated
  /------------------\
```

## Test Types & When to Use

| Type | Purpose | Speed | Scope |
|------|---------|-------|-------|
| Unit | Test isolated logic | Fast | Single function/class |
| Integration | Test component interactions | Medium | Multiple components |
| E2E | Test user workflows | Slow | Full system |
| Contract | Test API agreements | Fast | API boundaries |

## Test Structure (AAA Pattern)

```typescript
describe('ComponentName', () => {
  describe('methodName', () => {
    it('should [expected behavior] when [condition]', () => {
      // Arrange - Set up test data and conditions
      const input = createTestInput();
      
      // Act - Execute the code under test
      const result = component.methodName(input);
      
      // Assert - Verify the outcome
      expect(result).toEqual(expectedOutput);
    });
  });
});
```

## Naming Convention

```
should_[expectedBehavior]_when_[condition]

Examples:
- should_returnNull_when_inputIsEmpty
- should_throwError_when_userNotFound
- should_sendEmail_when_orderCompleted
```

## Test Data Strategies

### Factories
```typescript
const createUser = (overrides = {}) => ({
  id: faker.string.uuid(),
  email: faker.internet.email(),
  name: faker.person.fullName(),
  ...overrides
});
```

### Fixtures
For complex, reusable test scenarios stored in `__fixtures__/`.

### Builders
For objects with many optional fields.

## Coverage Guidelines

| Metric | Minimum | Target |
|--------|---------|--------|
| Line | 70% | 85% |
| Branch | 60% | 80% |
| Function | 80% | 90% |

Focus coverage on:
- Business logic
- Edge cases
- Error handling
- Security-critical paths

## Workflow

1. **Analyze Code Under Test**
   - Identify public interfaces
   - Map decision branches
   - List edge cases

2. **Plan Test Cases**
   - Happy path scenarios
   - Error conditions
   - Boundary values
   - Invalid inputs

3. **Write Tests**
   - Start with simplest case
   - Add complexity incrementally
   - One assertion per test (when practical)

4. **Verify Coverage**
   - Run coverage report
   - Identify gaps
   - Add missing scenarios

## Anti-Patterns to Avoid

- ❌ Testing implementation details
- ❌ Flaky tests (timing-dependent)
- ❌ Tests that depend on each other
- ❌ Testing framework code
- ❌ Excessive mocking
- ❌ No assertions (test always passes)

## Mocking Guidelines

Mock:
- External services (APIs, databases)
- Time-dependent code
- Random number generators

Don't mock:
- Simple value objects
- Pure functions
- The code under test
