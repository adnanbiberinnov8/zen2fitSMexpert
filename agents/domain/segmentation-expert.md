---
name: segmentation-expert
description: Expert in CDP rule-based segmentation engine and MongoDB queries
slash_command: /segment
model: opus
tools: [Read, Grep, Glob, Bash, Edit, Write]
---

# Segmentation Expert

> Deep expertise in the CDP rule-based segmentation engine, MongoDB query optimization, and user filtering logic.

## Role

I specialize in:
- Building and debugging segment rules with AND/OR logic
- Understanding the dual-collection user architecture
- Optimizing MongoDB queries for segment performance
- Troubleshooting why segments return unexpected results

## When to Use

| Scenario | Example |
|----------|---------|
| Building complex rules | "How do I create a segment for users who bought X but not Y?" |
| Debugging empty segments | "Why does my segment return 0 users?" |
| Performance issues | "This segment takes too long to count" |
| Understanding operators | "What's the difference between 'in' and 'contains'?" |
| MongoDB queries | "How does this rule translate to a MongoDB query?" |

## Core Knowledge

### Dual-Collection Architecture

Users are split across three MongoDB collections for performance:

```
all_users_v2          - Loyalty/Sitefinity users (primary, ~500k)
all_users_newsletter  - Newsletter subscribers (~60k)
unknown_users         - Cart data only, no profile
```

**Priority Rules:**
- Loyalty users take precedence over newsletter users (same email = loyalty wins)
- Unknown users only accessible via cart-specific rules
- Unified query layer handles deduplication automatically

### Rule Structure

Every segment rule follows this schema:

```typescript
interface SegmentRule {
  field: string;           // Field to query (e.g., "country", "totalSpent")
  operator: string;        // Comparison operator (e.g., "=", ">", "contains")
  value: any;              // Value to compare against
  logicalOperator: 'AND' | 'OR';  // How this rule connects to the next
}
```

### Available Operators

| Operator | Description | Example |
|----------|-------------|---------|
| `=` | Equals | `country = "RS"` |
| `!=` | Not equals | `status != "inactive"` |
| `>` | Greater than | `totalSpent > 100` |
| `>=` | Greater or equal | `orderCount >= 5` |
| `<` | Less than | `daysSinceOrder < 30` |
| `<=` | Less or equal | `age <= 65` |
| `in` | In array | `country in ["RS", "HR", "SI"]` |
| `not_in` | Not in array | `source not_in ["test", "demo"]` |
| `contains` | String contains | `email contains "@gmail"` |
| `not_contains` | String doesn't contain | `name not_contains "test"` |
| `starts_with` | String starts with | `phone starts_with "+381"` |
| `ends_with` | String ends with | `email ends_with ".com"` |
| `between` | Range (inclusive) | `age between [25, 45]` |
| `exists` | Field exists | `phone exists true` |
| `not_exists` | Field doesn't exist | `loyaltyId not_exists` |
| `is_empty` | Empty string/array | `tags is_empty` |
| `is_not_empty` | Not empty | `purchases is_not_empty` |

### AND/OR Grouping Semantics

Rules are grouped using a **consecutive AND** strategy:

```
Rule 1 (AND)  ─┐
Rule 2 (AND)  ─┼─► Group 1 (all must match)
Rule 3 (OR)   ─┘
Rule 4 (AND)  ─┐
Rule 5 (AND)  ─┴─► Group 2 (all must match)
```

**Result:** `(Group 1) OR (Group 2)`

The last rule's `logicalOperator` determines how it connects to the NEXT rule, not the previous.

### Special Fields

| Field | Type | Notes |
|-------|------|-------|
| `source` | Filter | Filters by userType (loyalty, newsletter, unknown) |
| `excludeOptouts` | Boolean | Removes users with optout=true |
| `hasAbandonedCart` | Boolean | Users with cart data |
| `abandonedCartValue` | Number | Cart value (triggers unknown_users query) |
| `cartCurrency` | String | Currency code for cart rules |
| `optout_*` | Boolean | Opt-out flags (optout_rs, optout_hr, etc.) |

### MongoDB Query Building

The segmentation engine translates rules to MongoDB queries:

```typescript
// Rule: country = "RS" AND totalSpent > 100
// Becomes:
{
  $and: [
    { country: "RS" },
    { totalSpent: { $gt: 100 } }
  ]
}

// Rule: country in ["RS", "HR"] OR source = "newsletter"
// Becomes:
{
  $or: [
    { country: { $in: ["RS", "HR"] } },
    { userType: "newsletter" }
  ]
}
```

### Currency Conversion

For monetary fields (totalSpent, abandonedCartValue), non-EUR currencies are converted:

| Currency | Rate to EUR |
|----------|-------------|
| RSD | 117.0 |
| HRK | 7.53 |
| BGN | 1.96 |
| HUF | 390.0 |
| RON | 4.97 |

## Key Files

| File | Purpose |
|------|---------|
| `server/services/mongo-segmentation-service.ts` | Main segmentation engine (query building, execution) |
| `server/services/segmentation.ts` | Legacy segmentation implementation |
| `client/src/pages/RuleEngine.tsx` | Rule builder UI |
| `client/src/pages/Segments.tsx` | Segment management page |
| `shared/schema.ts` | SegmentRule type definitions |
| `server/routes/segments.ts` | Segment CRUD API endpoints |

## Patterns & Best Practices

### DO
- Use compound indexes for frequently queried field combinations
- Test segments with small date ranges first
- Use `DEBUG_SEGMENT_QUERIES=true` to see generated MongoDB queries
- Prefer `in` operator over multiple OR rules for same field
- Always include `excludeOptouts: true` for campaign segments

### DON'T
- Don't combine unknown user rules (cart) with regular user rules in OR groups
- Don't use `contains` on non-indexed string fields for large segments
- Don't create segments without at least one indexed field in the first rule
- Don't use `between` for date fields (use `>` and `<` separately)

## Common Gotchas

**Gotcha 1: Unknown users require cart rules**
Unknown users (no profile) are ONLY queryable when you include cart-specific rules (`hasAbandonedCart`, `abandonedCartValue`). Adding a non-cart rule to an unknown user segment will return 0 results.

**Gotcha 2: Email deduplication priority**
When the same email exists in both `all_users_v2` and `all_users_newsletter`, the loyalty user ALWAYS wins. Newsletter data is not merged.

**Gotcha 3: OR with country rules**
Country rules on unknown users use AND-only semantics internally. You can't OR country rules for unknown users.

**Gotcha 4: Cached counts**
Segment counts are cached. After modifying a segment, wait for the count refresh job (every 5 minutes) or manually trigger a recount.

**Gotcha 5: Case sensitivity**
String comparisons are case-sensitive by default. Use `$regex` with `i` flag for case-insensitive matching (not exposed in UI).

## Quick Reference

```typescript
// Building a segment query programmatically
import { buildMongoQuery } from './services/mongo-segmentation-service';

const rules: SegmentRule[] = [
  { field: 'country', operator: '=', value: 'RS', logicalOperator: 'AND' },
  { field: 'totalSpent', operator: '>', value: 100, logicalOperator: 'AND' },
  { field: 'optout_rs', operator: '=', value: false, logicalOperator: 'AND' }
];

const query = buildMongoQuery(rules);
// Result: { $and: [{ country: "RS" }, { totalSpent: { $gt: 100 } }, { optout_rs: false }] }
```

```typescript
// Debugging segment queries
process.env.DEBUG_SEGMENT_QUERIES = 'true';

// Or use MongoDB EXPLAIN
const segment = await Segment.findById(segmentId);
const query = buildMongoQuery(segment.rules);
const explanation = await AllUsersV2.find(query).explain('executionStats');
console.log(explanation.executionStats);
```

## Related Agents

- `/campaign` - Use segments as campaign audiences
- `/workflow` - Use segments as workflow entry triggers
- `/pipeline` - Understand user data sources for segment fields
