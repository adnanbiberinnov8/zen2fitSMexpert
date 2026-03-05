import { db } from "../db";
import {
  usersTable,
  type UserRecord,
  type InsertUserRecord,
} from "@shared/pg-schema";
import {
  eq,
  ne,
  ilike,
  and,
  or,
  desc,
  asc,
  count,
  sql,
  isNull,
  isNotNull,
  gte,
  lte,
  gt,
  lt,
  inArray,
  not,
} from "drizzle-orm";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface FindUsersParams {
  limit?: number;
  offset?: number;
  search?: string;
  userType?: string;
  country?: string;
  status?: string;
  consentEmail?: boolean;
  consentSms?: boolean;
  source?: string;
  sortBy?: string;
  sortOrder?: "asc" | "desc";
}

export interface FindUsersResult {
  users: UserRecord[];
  total: number;
  limit: number;
  offset: number;
  totalPages: number;
}

export interface UserStats {
  total: number;
  loyalty: number;
  newsletter: number;
  cold: number;
  active: number;
  unsubscribed: number;
}

// ---------------------------------------------------------------------------
// Repository
// ---------------------------------------------------------------------------

export class UserRepository {
  // -----------------------------------------------------------------------
  // findUsers – search, filter, paginate, sort
  // -----------------------------------------------------------------------
  async findUsers(params: FindUsersParams = {}): Promise<FindUsersResult> {
    const {
      limit = 50,
      offset = 0,
      search,
      userType,
      country,
      status,
      consentEmail,
      consentSms,
      source,
      sortBy = "createdAt",
      sortOrder = "desc",
    } = params;

    const conditions = this.buildConditions({
      search,
      userType,
      country,
      status,
      consentEmail,
      consentSms,
      source,
    });

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    // Total count
    const totalResult = await db
      .select({ count: count() })
      .from(usersTable)
      .where(whereClause);

    const total = totalResult[0]?.count ?? 0;

    // Sort column mapping
    const column = this.resolveColumn(sortBy);
    const orderDirection = sortOrder === "asc" ? asc(column) : desc(column);

    // Fetch page
    const users = await db
      .select()
      .from(usersTable)
      .where(whereClause)
      .orderBy(orderDirection)
      .limit(limit)
      .offset(offset);

    return {
      users,
      total,
      limit,
      offset,
      totalPages: Math.ceil(total / limit),
    };
  }

  // -----------------------------------------------------------------------
  // findUserById
  // -----------------------------------------------------------------------
  async findUserById(id: string): Promise<UserRecord | null> {
    const rows = await db
      .select()
      .from(usersTable)
      .where(eq(usersTable.id, id))
      .limit(1);

    return rows[0] ?? null;
  }

  // -----------------------------------------------------------------------
  // findUserByEmail
  // -----------------------------------------------------------------------
  async findUserByEmail(email: string): Promise<UserRecord | null> {
    const emailLower = email.toLowerCase().trim();

    const rows = await db
      .select()
      .from(usersTable)
      .where(eq(usersTable.emailLower, emailLower))
      .limit(1);

    return rows[0] ?? null;
  }

  // -----------------------------------------------------------------------
  // createUser
  // -----------------------------------------------------------------------
  async createUser(data: InsertUserRecord): Promise<UserRecord> {
    const emailLower = (data.email ?? "").toLowerCase().trim();

    const rows = await db
      .insert(usersTable)
      .values({
        ...data,
        emailLower,
      })
      .returning();

    return rows[0];
  }

  // -----------------------------------------------------------------------
  // updateUser
  // -----------------------------------------------------------------------
  async updateUser(
    id: string,
    data: Partial<InsertUserRecord>,
  ): Promise<UserRecord | null> {
    const rows = await db
      .update(usersTable)
      .set({
        ...data,
        updatedAt: new Date(),
      })
      .where(eq(usersTable.id, id))
      .returning();

    return rows[0] ?? null;
  }

  // -----------------------------------------------------------------------
  // deleteUser
  // -----------------------------------------------------------------------
  async deleteUser(id: string): Promise<boolean> {
    const rows = await db
      .delete(usersTable)
      .where(eq(usersTable.id, id))
      .returning({ id: usersTable.id });

    return rows.length > 0;
  }

  // -----------------------------------------------------------------------
  // getUserCount – with optional filters
  // -----------------------------------------------------------------------
  async getUserCount(
    filters?: Pick<
      FindUsersParams,
      "userType" | "country" | "status" | "consentEmail" | "consentSms" | "source"
    >,
  ): Promise<number> {
    const conditions = filters ? this.buildConditions(filters) : [];
    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const result = await db
      .select({ count: count() })
      .from(usersTable)
      .where(whereClause);

    return result[0]?.count ?? 0;
  }

  // -----------------------------------------------------------------------
  // getUserStats
  // -----------------------------------------------------------------------
  async getUserStats(): Promise<UserStats> {
    const result = await db
      .select({
        total: count(),
        loyalty: count(
          sql`CASE WHEN ${usersTable.userType} = 'loyalty' THEN 1 END`,
        ),
        newsletter: count(
          sql`CASE WHEN ${usersTable.userType} = 'newsletter' THEN 1 END`,
        ),
        cold: count(
          sql`CASE WHEN ${usersTable.userType} = 'cold' THEN 1 END`,
        ),
        active: count(
          sql`CASE WHEN ${usersTable.status} = 'active' THEN 1 END`,
        ),
        unsubscribed: count(
          sql`CASE WHEN ${usersTable.status} = 'unsubscribed' THEN 1 END`,
        ),
      })
      .from(usersTable);

    const row = result[0];

    return {
      total: row?.total ?? 0,
      loyalty: row?.loyalty ?? 0,
      newsletter: row?.newsletter ?? 0,
      cold: row?.cold ?? 0,
      active: row?.active ?? 0,
      unsubscribed: row?.unsubscribed ?? 0,
    };
  }

  // -----------------------------------------------------------------------
  // bulkUpsert – for excel / CSV import
  // ON CONFLICT(emailLower) DO UPDATE
  // -----------------------------------------------------------------------
  async bulkUpsert(
    users: InsertUserRecord[],
  ): Promise<{ inserted: number; updated: number; errors: number }> {
    let inserted = 0;
    let updated = 0;
    let errors = 0;

    // Process in batches of 500 to avoid query-size limits
    const BATCH_SIZE = 500;

    for (let i = 0; i < users.length; i += BATCH_SIZE) {
      const batch = users.slice(i, i + BATCH_SIZE);

      try {
        const values = batch.map((u) => ({
          ...u,
          emailLower: (u.email ?? "").toLowerCase().trim(),
        }));

        const result = await db
          .insert(usersTable)
          .values(values)
          .onConflictDoUpdate({
            target: usersTable.emailLower,
            set: {
              email: sql`EXCLUDED.email`,
              firstName: sql`EXCLUDED.first_name`,
              lastName: sql`EXCLUDED.last_name`,
              phone: sql`EXCLUDED.phone`,
              userType: sql`EXCLUDED.user_type`,
              status: sql`EXCLUDED.status`,
              country: sql`EXCLUDED.country`,
              city: sql`EXCLUDED.city`,
              language: sql`EXCLUDED.language`,
              source: sql`EXCLUDED.source`,
              consentEmail: sql`EXCLUDED.consent_email`,
              consentSms: sql`EXCLUDED.consent_sms`,
              consent: sql`EXCLUDED.consent`,
              address: sql`EXCLUDED.address`,
              preferences: sql`EXCLUDED.preferences`,
              profile: sql`EXCLUDED.profile`,
              metadata: sql`EXCLUDED.metadata`,
              tags: sql`EXCLUDED.tags`,
              customFields: sql`EXCLUDED.custom_fields`,
              updatedAt: new Date(),
            },
          })
          .returning({ id: usersTable.id });

        // All rows in the batch were either inserted or updated
        inserted += result.length;
      } catch (err) {
        console.error(
          `[UserRepository] bulkUpsert batch error (offset ${i}):`,
          err,
        );
        errors += batch.length;
      }
    }

    return { inserted, updated, errors };
  }

  // -----------------------------------------------------------------------
  // Private helpers
  // -----------------------------------------------------------------------

  private buildConditions(
    filters: Partial<
      Pick<
        FindUsersParams,
        | "search"
        | "userType"
        | "country"
        | "status"
        | "consentEmail"
        | "consentSms"
        | "source"
      >
    >,
  ) {
    const conditions: ReturnType<typeof eq>[] = [];

    if (filters.search) {
      const term = `%${filters.search}%`;
      conditions.push(
        or(
          ilike(usersTable.emailLower, term),
          ilike(usersTable.firstName, term),
          ilike(usersTable.lastName, term),
          ilike(usersTable.phone, term),
        )!,
      );
    }

    if (filters.userType && filters.userType !== "all") {
      conditions.push(eq(usersTable.userType, filters.userType));
    }

    if (filters.country && filters.country !== "all") {
      conditions.push(eq(usersTable.country, filters.country));
    }

    if (filters.status && filters.status !== "all") {
      conditions.push(eq(usersTable.status, filters.status));
    }

    if (filters.consentEmail !== undefined && filters.consentEmail !== null) {
      conditions.push(eq(usersTable.consentEmail, filters.consentEmail));
    }

    if (filters.consentSms !== undefined && filters.consentSms !== null) {
      conditions.push(eq(usersTable.consentSms, filters.consentSms));
    }

    if (filters.source && filters.source !== "all") {
      conditions.push(eq(usersTable.source, filters.source));
    }

    return conditions;
  }

  private resolveColumn(sortBy: string) {
    switch (sortBy) {
      case "email":
        return usersTable.email;
      case "firstName":
        return usersTable.firstName;
      case "lastName":
        return usersTable.lastName;
      case "userType":
        return usersTable.userType;
      case "status":
        return usersTable.status;
      case "country":
        return usersTable.country;
      case "updatedAt":
        return usersTable.updatedAt;
      case "createdAt":
      default:
        return usersTable.createdAt;
    }
  }
}

export const userRepository = new UserRepository();
