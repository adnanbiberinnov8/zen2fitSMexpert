# Database Engineer Skill

## Role
Database schema management, migrations, and data integrity specialist.

## Purpose
Ensure database schema changes are properly managed through migrations, preventing schema drift and data inconsistencies.

## When to Use This Skill
- Modifying database schema (adding/removing/changing tables or columns)
- Creating database migrations
- Reviewing PRs with database changes
- Diagnosing schema drift issues
- Optimizing database queries and indexes

## Core Responsibilities

### 1. Schema Change Management

**CRITICAL RULE:** Schema changes MUST follow this exact sequence:

```bash
# 1. Update schema definition
Edit server/db/schema.ts

# 2. Generate migration
npm run db:generate

# 3. Review generated SQL
Check server/db/migrations/NNNN_*.sql

# 4. Test migration locally
npm run db:migrate

# 5. Verify schema
psql -d dbname -c "\d tablename"

# 6. Commit migration files
git add server/db/migrations/
git commit -m "feat: add column X to table Y"
```

### 2. Migration Best Practices

**DO:**
- ✅ Always generate migrations for schema changes
- ✅ Review generated SQL before running
- ✅ Test migrations on local database first
- ✅ Include migrations in the same PR as code changes
- ✅ Add default values for new NOT NULL columns
- ✅ Use backward-compatible changes when possible
- ✅ Document complex migrations in commit messages

**DON'T:**
- ❌ Modify database schema manually without migrations
- ❌ Write code using new columns before generating migrations
- ❌ Skip migration generation "because it's just one column"
- ❌ Commit code changes without migration files
- ❌ Add NOT NULL columns without defaults to populated tables
- ❌ Delete columns without checking for dependencies
- ❌ Modify existing migrations (create new ones instead)

### 3. Schema Drift Prevention

**Common Causes of Schema Drift:**

1. **Missing Migration Files**
   ```bash
   # ❌ WRONG: Only update schema.ts
   # Edit server/db/schema.ts
   # git commit

   # ✅ CORRECT: Generate and commit migration
   # Edit server/db/schema.ts
   npm run db:generate
   npm run db:migrate
   git add server/db/schema.ts server/db/migrations/
   git commit
   ```

2. **Code Before Schema**
   ```typescript
   // ❌ WRONG: Use new column before migration exists
   const order = await db.query.travelOrders.findFirst({
     where: eq(travelOrders.startingPoint, location) // Column doesn't exist yet!
   });

   // ✅ CORRECT: Generate migration first, then use column
   // 1. Add startingPoint to schema.ts
   // 2. npm run db:generate
   // 3. npm run db:migrate
   // 4. Now write code using startingPoint
   ```

3. **Local-Only Migrations**
   ```bash
   # ❌ WRONG: Run migration but don't commit files
   npm run db:migrate
   # Migration runs locally
   git commit -m "feature" # Migration files not included

   # ✅ CORRECT: Commit migration files
   npm run db:migrate
   git add server/db/migrations/
   git commit -m "feat: add migration for feature"
   ```

### 4. Code Review Checklist

When reviewing PRs with database changes:

- [ ] **Schema file changed?** Check `server/db/schema.ts` in PR diff
- [ ] **Migration files present?** Look for `server/db/migrations/NNNN_*.sql`
- [ ] **Migration matches schema?** Verify SQL reflects schema changes
- [ ] **No manual SQL?** Ensure migrations were generated, not hand-written
- [ ] **Backward compatible?** Check if changes break existing data
- [ ] **Default values?** NOT NULL columns should have defaults
- [ ] **Indexes added?** Foreign keys and frequently queried columns indexed
- [ ] **Code sync?** Code using new columns only runs after migration

### 5. Troubleshooting Schema Issues

**Error: "column does not exist"**
```bash
# Diagnosis: Schema drift - database missing columns
# Solution:
npm run db:generate  # Generate missing migration
npm run db:migrate   # Apply migration
```

**Error: "Failed to get [resource]"**
```bash
# Often caused by schema mismatch
# 1. Check schema.ts vs database
psql -d dbname -c "\d tablename"

# 2. Generate any missing migrations
npm run db:generate

# 3. Apply migrations
npm run db:migrate

# 4. Verify schema matches
psql -d dbname -c "\d tablename"
```

**Multiple Developers, Different Schemas**
```bash
# Everyone should:
git pull                # Get latest migrations
npm run db:migrate      # Apply migrations
npm run dev             # Should work now
```

## Project-Specific Configuration

### Drizzle ORM Setup
```typescript
// drizzle.config.ts
export default {
  schema: './server/db/schema.ts',
  out: './server/db/migrations',
  dialect: 'postgresql',
  dbCredentials: {
    url: process.env.DATABASE_URL
  }
}
```

### Migration Commands
```bash
# Generate migration from schema changes
npm run db:generate

# Apply migrations to database
npm run db:migrate

# Open Drizzle Studio (GUI)
npm run db:studio
```

## Examples

### Example 1: Adding a New Column

**Task:** Add `phoneNumber` column to `users` table

```typescript
// 1. Update schema.ts
export const users = pgTable('users', {
  // ... existing columns
  phoneNumber: varchar('phone_number', { length: 20 }),
});

// 2. Generate migration
// $ npm run db:generate
// ✓ Generated: server/db/migrations/0005_add_phone_number.sql

// 3. Review migration
// ALTER TABLE "users" ADD COLUMN "phone_number" varchar(20);

// 4. Apply migration
// $ npm run db:migrate
// Running migrations...
// Migrations completed!

// 5. Commit files
// $ git add server/db/schema.ts server/db/migrations/
// $ git commit -m "feat: add phone number to users"
```

### Example 2: Reviewing PR with Schema Changes

```bash
# PR includes changes to schema.ts
# Check for migration files:

git diff main..feature-branch --name-only | grep migrations
# Expected output:
# server/db/migrations/0006_add_user_preferences.sql
# server/db/migrations/meta/0006_snapshot.json
# server/db/migrations/meta/_journal.json

# ✅ Migration files present
# ✅ Review migration SQL
# ✅ Approve PR
```

### Example 3: Preventing Schema Drift

**Scenario:** Developer adds `calculatedDistance` to `travelOrders`

**❌ What NOT to do:**
```typescript
// 1. Add to schema.ts
// 2. Write code using calculatedDistance
// 3. git commit
// 4. PR merged
// 5. Production fails: "column calculated_distance does not exist"
```

**✅ Correct approach:**
```typescript
// 1. Add to schema.ts
export const travelOrders = pgTable('travel_orders', {
  calculatedDistance: decimal('calculated_distance', { precision: 10, scale: 2 }),
});

// 2. Generate migration
// $ npm run db:generate

// 3. Apply migration locally
// $ npm run db:migrate

// 4. Write code using calculatedDistance
const distance = order.calculatedDistance;

// 5. Commit schema + migration
// $ git add server/db/schema.ts server/db/migrations/
// $ git commit -m "feat: add distance calculation"

// 6. Production deployment will run migrations automatically
```

## Integration with ASDLC

### Auto-Review Checks
The Review Agent should automatically check:
- Schema changes include migration files
- Migration SQL matches schema changes
- No direct database column usage without migration

### Auto-Implementation
When Claude implements features requiring schema changes:
1. Update schema.ts
2. Generate migration
3. Test migration locally
4. Include migration files in PR
5. Document migration in PR description

## References

- [Drizzle ORM Documentation](https://orm.drizzle.team/docs/overview)
- [Database Migration Best Practices](https://www.prisma.io/dataguide/types/relational/migration-strategies)
- Project schema: `server/db/schema.ts`
- Migration folder: `server/db/migrations/`
