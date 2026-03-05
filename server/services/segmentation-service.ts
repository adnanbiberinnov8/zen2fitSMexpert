import { db } from "../db";
import {
  usersTable,
  segmentsTable,
  optOutsTable,
  cartsTable,
  ordersTable,
} from "@shared/pg-schema";
import {
  eq,
  ne,
  gt,
  gte,
  lt,
  lte,
  and,
  or,
  not,
  ilike,
  inArray,
  sql,
  isNull,
  isNotNull,
  count,
  exists,
  type SQL,
} from "drizzle-orm";
import type { SegmentRule } from "@shared/schema";

export interface SegmentCalculationResult {
  userIds: string[];
  userCount: number;
  preview: any[];
}

export class SegmentationService {
  // ----------------------------------------------------------------
  // Public API
  // ----------------------------------------------------------------

  /**
   * Calculate segment users from PostgreSQL using Drizzle ORM.
   * Builds a WHERE clause from the supplied rules, queries usersTable,
   * and returns matching user IDs plus a 10-row preview.
   */
  async calculateSegment(
    rules: SegmentRule[],
  ): Promise<SegmentCalculationResult> {
    if (rules.length === 0) {
      return { userIds: [], userCount: 0, preview: [] };
    }

    try {
      console.log(
        `Calculating segment with ${rules.length} rules using PostgreSQL`,
      );

      const where = this.buildWhereClause(rules);

      const matchingUsers = await db
        .select({
          id: usersTable.id,
          email: usersTable.email,
          emailLower: usersTable.emailLower,
          firstName: usersTable.firstName,
          lastName: usersTable.lastName,
          phone: usersTable.phone,
          userType: usersTable.userType,
          status: usersTable.status,
          country: usersTable.country,
          city: usersTable.city,
          language: usersTable.language,
          source: usersTable.source,
          consentEmail: usersTable.consentEmail,
          consentSms: usersTable.consentSms,
          createdAt: usersTable.createdAt,
        })
        .from(usersTable)
        .where(where);

      const userIds = matchingUsers.map((u) => u.id);

      console.log(`Found ${userIds.length} users matching segment criteria`);

      return {
        userIds,
        userCount: userIds.length,
        preview: matchingUsers.slice(0, 10),
      };
    } catch (error) {
      console.error("Error calculating PostgreSQL segment:", error);
      throw error;
    }
  }

  /**
   * Recalculate a saved segment by ID.
   * Loads the segment's rules from segmentsTable, runs calculateSegment,
   * then persists the new userCount and lastCalculated timestamp.
   */
  async recalculateSegment(segmentId: string): Promise<number> {
    const [segment] = await db
      .select()
      .from(segmentsTable)
      .where(eq(segmentsTable.id, segmentId))
      .limit(1);

    if (!segment) {
      throw new Error(`Segment not found: ${segmentId}`);
    }

    const rules = (segment.rules ?? []) as SegmentRule[];
    const { userCount } = await this.calculateSegment(rules);

    await db
      .update(segmentsTable)
      .set({
        userCount,
        lastCalculated: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(segmentsTable.id, segmentId));

    console.log(
      `Recalculated segment "${segment.name}" (${segmentId}): ${userCount} users`,
    );

    return userCount;
  }

  /**
   * Return the list of fields available for the UI rule builder.
   */
  getAvailableFields(): Array<{
    field: string;
    label: string;
    type: string;
    category: string;
  }> {
    return [
      // Direct columns - Profile
      { field: "email", label: "Email", type: "text", category: "Profile" },
      {
        field: "firstName",
        label: "First Name",
        type: "text",
        category: "Profile",
      },
      {
        field: "lastName",
        label: "Last Name",
        type: "text",
        category: "Profile",
      },
      {
        field: "phone",
        label: "Phone Number",
        type: "text",
        category: "Profile",
      },
      {
        field: "userType",
        label: "User Type",
        type: "text",
        category: "Profile",
      },
      { field: "status", label: "Status", type: "text", category: "Profile" },
      {
        field: "source",
        label: "Source",
        type: "text",
        category: "Profile",
      },

      // Location
      {
        field: "country",
        label: "Country",
        type: "text",
        category: "Location",
      },
      { field: "city", label: "City", type: "text", category: "Location" },
      {
        field: "language",
        label: "Language",
        type: "text",
        category: "Location",
      },

      // JSONB fields - Professional
      {
        field: "profile.company",
        label: "Company",
        type: "text",
        category: "Professional",
      },
      {
        field: "profile.jobTitle",
        label: "Job Title",
        type: "text",
        category: "Professional",
      },
      {
        field: "profile.language",
        label: "Profile Language",
        type: "text",
        category: "Preferences",
      },

      // JSONB fields - Address
      {
        field: "address.country",
        label: "Address Country",
        type: "text",
        category: "Location",
      },
      {
        field: "address.city",
        label: "Address City",
        type: "text",
        category: "Location",
      },

      // Boolean fields - Consent
      {
        field: "consentEmail",
        label: "Email Consent",
        type: "boolean",
        category: "Consent",
      },
      {
        field: "consentSms",
        label: "SMS Consent",
        type: "boolean",
        category: "Consent",
      },
      {
        field: "consent",
        label: "General Consent",
        type: "boolean",
        category: "Consent",
      },
      {
        field: "requestDelete",
        label: "Deletion Requested",
        type: "boolean",
        category: "Consent",
      },

      // Data Quality
      {
        field: "hasPhone",
        label: "Has Phone Number",
        type: "boolean",
        category: "Data Quality",
      },
      {
        field: "hasName",
        label: "Has Name",
        type: "boolean",
        category: "Data Quality",
      },
      {
        field: "hasCart",
        label: "Has Cart",
        type: "boolean",
        category: "Activity",
      },
      {
        field: "hasOrder",
        label: "Has Order",
        type: "boolean",
        category: "Activity",
      },
      {
        field: "isOptedOut",
        label: "Is Opted Out",
        type: "boolean",
        category: "Consent",
      },

      // Date fields
      {
        field: "createdAt",
        label: "Created Date",
        type: "date",
        category: "Timeline",
      },
      {
        field: "updatedAt",
        label: "Updated Date",
        type: "date",
        category: "Timeline",
      },
      {
        field: "subscriptionDate",
        label: "Subscription Date",
        type: "date",
        category: "Timeline",
      },
      {
        field: "dateOfBirth",
        label: "Date of Birth",
        type: "date",
        category: "Profile",
      },
    ];
  }

  // ----------------------------------------------------------------
  // WHERE clause builder
  // ----------------------------------------------------------------

  /**
   * Build a composite Drizzle SQL WHERE clause from an array of rules.
   *
   * Rules carry an optional `logicalOperator` that determines how the
   * CURRENT rule is joined to the PREVIOUS one (AND | OR).  The first
   * rule's logicalOperator is ignored.
   *
   * Grouping logic (matches the Mongo service):
   *   - Consecutive AND rules are collected into an AND-group.
   *   - When an OR rule is encountered the current AND-group is flushed
   *     and a new group starts.
   *   - All groups are finally combined with OR.
   */
  buildWhereClause(rules: SegmentRule[]): SQL {
    if (rules.length === 0) {
      return sql`1=1`;
    }

    const orGroups: SQL[] = [];
    let currentAndGroup: SQL[] = [];

    for (let i = 0; i < rules.length; i++) {
      const rule = rules[i];
      const condition = this.buildCondition(rule);

      if (!condition) continue;

      if (i === 0 || !rule.logicalOperator || rule.logicalOperator === "AND") {
        currentAndGroup.push(condition);
      } else {
        // OR — flush current AND group, start a new one
        if (currentAndGroup.length > 0) {
          orGroups.push(
            currentAndGroup.length === 1
              ? currentAndGroup[0]
              : and(...currentAndGroup)!,
          );
          currentAndGroup = [];
        }
        currentAndGroup.push(condition);
      }
    }

    // Flush last AND group
    if (currentAndGroup.length > 0) {
      orGroups.push(
        currentAndGroup.length === 1
          ? currentAndGroup[0]
          : and(...currentAndGroup)!,
      );
    }

    if (orGroups.length === 0) return sql`1=1`;
    if (orGroups.length === 1) return orGroups[0];
    return or(...orGroups)!;
  }

  // ----------------------------------------------------------------
  // Single-rule condition builder
  // ----------------------------------------------------------------

  /**
   * Translate one SegmentRule into a Drizzle SQL expression.
   */
  buildCondition(rule: SegmentRule): SQL | null {
    const { field, operator, value } = rule;

    try {
      // ---- Direct columns ----
      switch (field) {
        case "email":
          return this.applyOperator(usersTable.email, operator, value);
        case "firstName":
          return this.applyOperator(usersTable.firstName, operator, value);
        case "lastName":
          return this.applyOperator(usersTable.lastName, operator, value);
        case "phone":
          return this.applyOperator(usersTable.phone, operator, value);
        case "userType":
          return this.applyOperator(usersTable.userType, operator, value);
        case "status":
          return this.applyOperator(usersTable.status, operator, value);
        case "country":
          return this.applyOperator(usersTable.country, operator, value);
        case "city":
          return this.applyOperator(usersTable.city, operator, value);
        case "language":
          return this.applyOperator(usersTable.language, operator, value);
        case "source":
          return this.applyOperator(usersTable.source, operator, value);

        // ---- Boolean columns ----
        case "consentEmail":
          return this.applyBooleanOperator(
            usersTable.consentEmail,
            operator,
            value,
          );
        case "consentSms":
          return this.applyBooleanOperator(
            usersTable.consentSms,
            operator,
            value,
          );
        case "consent":
          return this.applyBooleanOperator(
            usersTable.consent,
            operator,
            value,
          );
        case "requestDelete":
          return this.applyBooleanOperator(
            usersTable.requestDelete,
            operator,
            value,
          );

        // ---- JSONB fields ----
        case "profile.company":
          return this.applyOperator(
            sql`${usersTable.profile}->>'company'`,
            operator,
            value,
          );
        case "profile.jobTitle":
          return this.applyOperator(
            sql`${usersTable.profile}->>'jobTitle'`,
            operator,
            value,
          );
        case "profile.language":
          return this.applyOperator(
            sql`${usersTable.profile}->>'language'`,
            operator,
            value,
          );
        case "address.country":
          return this.applyOperator(
            sql`${usersTable.address}->>'country'`,
            operator,
            value,
          );
        case "address.city":
          return this.applyOperator(
            sql`${usersTable.address}->>'city'`,
            operator,
            value,
          );

        // ---- Date columns ----
        case "createdAt":
          return this.applyDateOperator(usersTable.createdAt, operator, value);
        case "updatedAt":
          return this.applyDateOperator(usersTable.updatedAt, operator, value);
        case "subscriptionDate":
          return this.applyDateOperator(
            usersTable.subscriptionDate,
            operator,
            value,
          );
        case "dateOfBirth":
          return this.applyDateOperator(
            usersTable.dateOfBirth,
            operator,
            value,
          );

        // ---- Special / virtual rules ----
        case "hasPhone":
          return this.buildHasPhoneCondition(operator, value);
        case "hasName":
          return this.buildHasNameCondition(operator, value);
        case "hasCart":
          return this.buildHasCartCondition(operator, value);
        case "hasOrder":
          return this.buildHasOrderCondition(operator, value);
        case "isOptedOut":
          return this.buildIsOptedOutCondition(operator, value);

        default:
          console.warn(`Unknown segmentation field: ${field}`);
          return null;
      }
    } catch (error) {
      console.error(`Error building condition for field ${field}:`, error);
      return null;
    }
  }

  // ----------------------------------------------------------------
  // Operator helpers
  // ----------------------------------------------------------------

  /**
   * Apply a comparison operator to a text / varchar column or SQL expression.
   */
  private applyOperator(column: any, operator: string, value: any): SQL | null {
    switch (operator) {
      case "=":
        return eq(column, value);
      case "!=":
        return ne(column, value);
      case ">":
        return gt(column, value);
      case ">=":
        return gte(column, value);
      case "<":
        return lt(column, value);
      case "<=":
        return lte(column, value);
      case "contains":
        return ilike(column, `%${value}%`);
      case "not_contains":
        return not(ilike(column, `%${value}%`));
      case "starts_with":
        return ilike(column, `${value}%`);
      case "in":
        return Array.isArray(value)
          ? inArray(column, value)
          : eq(column, value);
      case "not_in":
        return Array.isArray(value)
          ? not(inArray(column, value))
          : ne(column, value);
      default:
        console.warn(`Unknown operator: ${operator}`);
        return null;
    }
  }

  /**
   * Apply a comparison operator to a boolean column.
   * Normalises the incoming value to a real boolean first.
   */
  private applyBooleanOperator(
    column: any,
    operator: string,
    value: any,
  ): SQL | null {
    const bool = this.toBool(value);

    switch (operator) {
      case "=":
        return eq(column, bool);
      case "!=":
        return ne(column, bool);
      default:
        console.warn(`Unsupported boolean operator: ${operator}`);
        return null;
    }
  }

  /**
   * Apply a comparison operator to a timestamp column.
   * Supports the 'between' operator with a {from, to} value.
   */
  private applyDateOperator(
    column: any,
    operator: string,
    value: any,
  ): SQL | null {
    if (operator === "between") {
      if (
        typeof value !== "object" ||
        value === null ||
        !("from" in value) ||
        !("to" in value)
      ) {
        console.warn(
          'Invalid value for "between" date operator. Expected {from, to}.',
        );
        return null;
      }
      const fromDate = new Date(value.from);
      const toDate = new Date(value.to);
      if (isNaN(fromDate.getTime()) || isNaN(toDate.getTime())) {
        console.warn(`Invalid date range: from=${value.from}, to=${value.to}`);
        return null;
      }
      // Include full day on both ends
      fromDate.setHours(0, 0, 0, 0);
      toDate.setHours(23, 59, 59, 999);
      return and(gte(column, fromDate), lte(column, toDate))!;
    }

    const dateValue = new Date(value as string);
    if (isNaN(dateValue.getTime())) {
      console.warn(`Invalid date value: ${value}`);
      return null;
    }

    switch (operator) {
      case "=": {
        // Same-day match
        const dayStart = new Date(dateValue);
        dayStart.setHours(0, 0, 0, 0);
        const dayEnd = new Date(dateValue);
        dayEnd.setHours(23, 59, 59, 999);
        return and(gte(column, dayStart), lte(column, dayEnd))!;
      }
      case "!=": {
        const dayStart = new Date(dateValue);
        dayStart.setHours(0, 0, 0, 0);
        const dayEnd = new Date(dateValue);
        dayEnd.setHours(23, 59, 59, 999);
        return or(lt(column, dayStart), gt(column, dayEnd))!;
      }
      case ">":
        return gt(column, dateValue);
      case ">=":
        return gte(column, dateValue);
      case "<":
        return lt(column, dateValue);
      case "<=":
        return lte(column, dateValue);
      default:
        console.warn(`Unknown date operator: ${operator}`);
        return null;
    }
  }

  // ----------------------------------------------------------------
  // Special / virtual rule builders
  // ----------------------------------------------------------------

  /**
   * hasPhone: phone IS NOT NULL AND phone != ''
   */
  private buildHasPhoneCondition(operator: string, value: any): SQL {
    const hasPhone = and(
      isNotNull(usersTable.phone),
      ne(usersTable.phone, ""),
    )!;

    const want = this.toBool(value);
    if ((operator === "=" && want) || (operator === "!=" && !want)) {
      return hasPhone;
    }
    return or(isNull(usersTable.phone), eq(usersTable.phone, ""))!;
  }

  /**
   * hasName: firstName IS NOT NULL AND firstName != ''
   */
  private buildHasNameCondition(operator: string, value: any): SQL {
    const hasName = and(
      isNotNull(usersTable.firstName),
      ne(usersTable.firstName, ""),
    )!;

    const want = this.toBool(value);
    if ((operator === "=" && want) || (operator === "!=" && !want)) {
      return hasName;
    }
    return or(isNull(usersTable.firstName), eq(usersTable.firstName, ""))!;
  }

  /**
   * hasCart: EXISTS (SELECT 1 FROM carts WHERE carts.email_lower = users.email_lower)
   */
  private buildHasCartCondition(operator: string, value: any): SQL {
    const subquery = db
      .select({ one: sql`1` })
      .from(cartsTable)
      .where(eq(cartsTable.emailLower, usersTable.emailLower));

    const want = this.toBool(value);
    if ((operator === "=" && want) || (operator === "!=" && !want)) {
      return exists(subquery);
    }
    return not(exists(subquery));
  }

  /**
   * hasOrder: EXISTS (SELECT 1 FROM orders WHERE orders.email_lower = users.email_lower)
   */
  private buildHasOrderCondition(operator: string, value: any): SQL {
    const subquery = db
      .select({ one: sql`1` })
      .from(ordersTable)
      .where(eq(ordersTable.emailLower, usersTable.emailLower));

    const want = this.toBool(value);
    if ((operator === "=" && want) || (operator === "!=" && !want)) {
      return exists(subquery);
    }
    return not(exists(subquery));
  }

  /**
   * isOptedOut: EXISTS (SELECT 1 FROM opt_outs WHERE opt_outs.email_lower = users.email_lower)
   */
  private buildIsOptedOutCondition(operator: string, value: any): SQL {
    const subquery = db
      .select({ one: sql`1` })
      .from(optOutsTable)
      .where(eq(optOutsTable.emailLower, usersTable.emailLower));

    const want = this.toBool(value);
    if ((operator === "=" && want) || (operator === "!=" && !want)) {
      return exists(subquery);
    }
    return not(exists(subquery));
  }

  // ----------------------------------------------------------------
  // Utility
  // ----------------------------------------------------------------

  /**
   * Coerce any value to a boolean.
   */
  private toBool(value: any): boolean {
    if (typeof value === "boolean") return value;
    if (typeof value === "string")
      return value === "true" || value === "1";
    if (typeof value === "number") return value === 1;
    return Boolean(value);
  }
}

export const segmentationService = new SegmentationService();
