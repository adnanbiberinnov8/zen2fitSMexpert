import { db } from "../db";
import { usersTable } from "@shared/schema";
import { eq, gt, lt, gte, lte, and, or, sql, ilike, inArray, not } from "drizzle-orm";
import type { SegmentRule } from "@shared/schema";

export interface SegmentCalculationResult {
  userIds: string[];
  userCount: number;
  preview?: any[];
}

export class PostgresSegmentationService {
  /**
   * Calculate segment users from PostgreSQL database using enriched profile data
   */
  async calculateSegment(rules: SegmentRule[]): Promise<SegmentCalculationResult> {
    if (rules.length === 0) {
      return { userIds: [], userCount: 0 };
    }

    try {
      console.log(`🔍 Calculating segment with ${rules.length} rules using PostgreSQL enriched data`);
      
      // Build PostgreSQL query conditions
      const conditions = this.buildPostgresConditions(rules);
      
      // Execute query to get matching users
      const matchingUsers = await db
        .select({ 
          mongoId: usersTable.mongoId,
          email: usersTable.email,
          firstName: usersTable.firstName,
          lastName: usersTable.lastName,
          phone: usersTable.phone,
          preferences: usersTable.preferences,
          profile: usersTable.profile,
          metadata: usersTable.metadata
        })
        .from(usersTable)
        .where(conditions);
      
      console.log(`✅ Found ${matchingUsers.length} users matching segment criteria`);
      if (matchingUsers.length > 0) {
        console.log('Sample matched users:', matchingUsers.slice(0, 3).map(u => ({ 
          email: u.email, 
          firstName: u.firstName, 
          lastName: u.lastName 
        })));
      }
      
      const userIds = matchingUsers.map(user => user.mongoId).filter(Boolean);
      
      return {
        userIds,
        userCount: userIds.length,
        preview: matchingUsers.slice(0, 10) // Return first 10 for preview
      };
    } catch (error) {
      console.error('Error calculating PostgreSQL segment:', error);
      throw error;
    }
  }

  /**
   * Build PostgreSQL WHERE conditions from segment rules using enriched profile data
   */
  private buildPostgresConditions(rules: SegmentRule[]): any {
    const conditions: any[] = [];
    
    for (let i = 0; i < rules.length; i++) {
      const rule = rules[i];
      const condition = this.buildSingleCondition(rule);
      
      if (condition) {
        conditions.push(condition);
      }
    }
    
    if (conditions.length === 0) {
      return sql`1=1`; // Always true if no conditions
    }
    
    if (conditions.length === 1) {
      return conditions[0];
    }
    
    // Apply logical operators between conditions
    let result = conditions[0];
    for (let i = 1; i < conditions.length; i++) {
      const rule = rules[i-1]; // Previous rule determines the operator for this condition
      const logicalOp = rule.logicalOperator || 'AND';
      
      if (logicalOp === 'OR') {
        result = or(result, conditions[i]);
      } else {
        result = and(result, conditions[i]);
      }
    }
    
    return result;
  }

  /**
   * Build individual PostgreSQL condition from a single rule
   */
  private buildSingleCondition(rule: SegmentRule): any {
    const { field, operator, value } = rule;
    
    console.log(`Building condition: ${field} ${operator} ${value}`);
    
    // Direct PostgreSQL fields (enriched data from Sitefinity)
    switch (field) {
      case 'email':
        return this.applyOperator(usersTable.email, operator, value);
      
      case 'firstName':
      case 'first_name':
        return this.applyOperator(usersTable.firstName, operator, value);
      
      case 'lastName':
      case 'last_name':
        return this.applyOperator(usersTable.lastName, operator, value);
      
      case 'phone':
        return this.applyOperator(usersTable.phone, operator, value);
      
      case 'username':
        return this.applyOperator(usersTable.username, operator, value);
        
      // JSON field queries for enriched profile data
      case 'country':
        return this.applyJsonOperator(usersTable.rawSFData, 'sitefinityProfile.country', operator, value);
      
      case 'company':
        return this.applyOperator(sql`${usersTable.profile}->>'company'`, operator, value);
      
      case 'jobTitle':
      case 'job_title':
        return this.applyOperator(sql`${usersTable.profile}->>'jobTitle'`, operator, value);
      
      case 'industry':
        return this.applyOperator(sql`${usersTable.profile}->>'industry'`, operator, value);
      
      case 'language':
      case 'preferred_language':
        return this.applyOperator(sql`${usersTable.profile}->>'language'`, operator, value);
      
      case 'newsletter':
        return this.applyOperator(sql`${usersTable.preferences}->>'newsletter'`, operator, value);
      
      case 'marketing':
        return this.applyOperator(sql`${usersTable.preferences}->>'marketing'`, operator, value);
      
      // Consent fields from Sitefinity profile
      case 'consent_email':
        return this.applyJsonOperator(usersTable.rawSFData, 'sitefinityProfile.consent_email', operator, value);
      
      case 'consent_sms':
        return this.applyJsonOperator(usersTable.rawSFData, 'sitefinityProfile.consent_sms', operator, value);
      
      case 'consent_promocija_email':
        return this.applyJsonOperator(usersTable.rawSFData, 'sitefinityProfile.consent_promocija_email', operator, value);
      
      case 'consent_promocija_sms':
      case 'consent_promocija_s_m_s':
        return this.applyJsonOperator(usersTable.rawSFData, 'sitefinityProfile.consent_promocija_s_m_s', operator, value);
      
      case 'consent_ponuda_email':
        return this.applyJsonOperator(usersTable.rawSFData, 'sitefinityProfile.consent_ponuda_email', operator, value);
      
      case 'consent_ponuda_sms':
      case 'consent_ponuda_s_m_s':
        return this.applyJsonOperator(usersTable.rawSFData, 'sitefinityProfile.consent_ponuda_s_m_s', operator, value);
      
      // Profile completeness fields
      case 'hasPhone':
        if (operator === '=' && value === true) {
          return and(sql`${usersTable.phone} IS NOT NULL`, sql`${usersTable.phone} != ''`);
        } else {
          return or(sql`${usersTable.phone} IS NULL`, sql`${usersTable.phone} = ''`);
        }
      
      case 'hasName':
        if (operator === '=' && value === true) {
          // User has a name if they have either first name OR last name
          return or(
            and(sql`${usersTable.firstName} IS NOT NULL`, sql`${usersTable.firstName} != ''`),
            and(sql`${usersTable.lastName} IS NOT NULL`, sql`${usersTable.lastName} != ''`)
          );
        } else {
          // User doesn't have a name if both first name AND last name are empty/null
          return and(
            or(sql`${usersTable.firstName} IS NULL`, sql`${usersTable.firstName} = ''`),
            or(sql`${usersTable.lastName} IS NULL`, sql`${usersTable.lastName} = ''`)
          );
        }
      
      case 'hasCompany':
        return operator === '=' && value === true
          ? and(not(eq(sql`${usersTable.profile}->>'company'`, null)), not(eq(sql`${usersTable.profile}->>'company'`, '')))
          : or(eq(sql`${usersTable.profile}->>'company'`, null), eq(sql`${usersTable.profile}->>'company'`, ''));
      
      // Date fields
      case 'createdAt':
      case 'created_at':
        return this.applyDateOperator(usersTable.createdAt, operator, value);
      
      case 'updatedAt':
      case 'updated_at':
        return this.applyDateOperator(usersTable.updatedAt, operator, value);
      
      case 'syncedAt':
      case 'synced_at':
        return this.applyDateOperator(usersTable.syncedAt, operator, value);
      
      default:
        console.warn(`Unknown field for segmentation: ${field}`);
        return null;
    }
  }

  /**
   * Apply operator to regular columns
   */
  private applyOperator(column: any, operator: string, value: any): any {
    switch (operator) {
      case '=':
        return eq(column, value);
      case '!=':
        return not(eq(column, value));
      case '>':
        return gt(column, value);
      case '>=':
        return gte(column, value);
      case '<':
        return lt(column, value);
      case '<=':
        return lte(column, value);
      case 'contains':
        return ilike(column, `%${value}%`);
      case 'not_contains':
        return not(ilike(column, `%${value}%`));
      case 'in':
        return Array.isArray(value) ? inArray(column, value) : eq(column, value);
      case 'not_in':
        return Array.isArray(value) ? not(inArray(column, value)) : not(eq(column, value));
      default:
        console.warn(`Unknown operator: ${operator}`);
        return null;
    }
  }

  /**
   * Apply operator to JSON fields (for nested Sitefinity profile data)
   */
  private applyJsonOperator(column: any, jsonPath: string, operator: string, value: any): any {
    // Create JSON path safely with proper casting for text operations
    const pathParts = jsonPath.split('.');
    let jsonField;
    if (pathParts.length === 2) {
      // Cast JSON to text for string operations
      jsonField = sql`CAST(${column}->${sql.raw(`'${pathParts[0]}'`)}->${sql.raw(`'${pathParts[1]}'`)} AS TEXT)`;
    } else {
      // Use ->> operator for direct text extraction
      jsonField = sql`${column}->>${sql.raw(`'${jsonPath}'`)}`;
    }
    
    switch (operator) {
      case '=':
        return eq(jsonField, String(value));
      case '!=':
        return not(eq(jsonField, String(value)));
      case 'contains':
        return ilike(jsonField, `%${value}%`);
      case 'not_contains':
        return not(ilike(jsonField, `%${value}%`));
      case 'in':
        return Array.isArray(value) ? inArray(jsonField, value.map(String)) : eq(jsonField, String(value));
      case 'not_in':
        return Array.isArray(value) ? not(inArray(jsonField, value.map(String))) : not(eq(jsonField, String(value)));
      default:
        console.warn(`JSON operator ${operator} not supported for ${jsonPath}`);
        return null;
    }
  }

  /**
   * Apply operator to date fields
   */
  private applyDateOperator(column: any, operator: string, value: any): any {
    const dateValue = new Date(value);
    
    switch (operator) {
      case '=':
        // For dates, check same day
        const nextDay = new Date(dateValue.getTime() + 24 * 60 * 60 * 1000);
        return and(gte(column, dateValue), lt(column, nextDay));
      case '!=':
        const nextDayNe = new Date(dateValue.getTime() + 24 * 60 * 60 * 1000);
        return not(and(gte(column, dateValue), lt(column, nextDayNe)));
      case '>':
        return gt(column, dateValue);
      case '>=':
        return gte(column, dateValue);
      case '<':
        return lt(column, dateValue);
      case '<=':
        return lte(column, dateValue);
      default:
        console.warn(`Date operator ${operator} not supported`);
        return null;
    }
  }

  /**
   * Get available fields for segmentation from enriched profile data
   */
  getAvailableFields(): Array<{field: string, label: string, type: string, category: string}> {
    return [
      // Basic Profile Fields (from Sitefinity enrichment)
      { field: 'firstName', label: 'First Name', type: 'text', category: 'Profile' },
      { field: 'lastName', label: 'Last Name', type: 'text', category: 'Profile' },
      { field: 'email', label: 'Email', type: 'text', category: 'Profile' },
      { field: 'phone', label: 'Phone Number', type: 'text', category: 'Profile' },
      { field: 'username', label: 'Username', type: 'text', category: 'Profile' },
      
      // Professional Information (from Sitefinity enrichment)
      { field: 'company', label: 'Company', type: 'text', category: 'Professional' },
      { field: 'jobTitle', label: 'Job Title', type: 'text', category: 'Professional' },
      { field: 'industry', label: 'Industry', type: 'text', category: 'Professional' },
      
      // Location & Language
      { field: 'country', label: 'Country', type: 'text', category: 'Location' },
      { field: 'language', label: 'Preferred Language', type: 'text', category: 'Preferences' },
      
      // Communication Preferences
      { field: 'newsletter', label: 'Newsletter Subscription', type: 'boolean', category: 'Preferences' },
      { field: 'marketing', label: 'Marketing Consent', type: 'boolean', category: 'Preferences' },
      
      // Consent Fields (from Sitefinity enrichment)
      { field: 'consent_email', label: 'Email Consent', type: 'boolean', category: 'Consent' },
      { field: 'consent_sms', label: 'SMS Consent', type: 'boolean', category: 'Consent' },
      { field: 'consent_promocija_email', label: 'Promocija Email Consent', type: 'boolean', category: 'Consent' },
      { field: 'consent_promocija_sms', label: 'Promocija SMS Consent', type: 'boolean', category: 'Consent' },
      { field: 'consent_ponuda_email', label: 'Ponuda Email Consent', type: 'boolean', category: 'Consent' },
      { field: 'consent_ponuda_sms', label: 'Ponuda SMS Consent', type: 'boolean', category: 'Consent' },
      
      // Data Completeness
      { field: 'hasPhone', label: 'Has Phone Number', type: 'boolean', category: 'Data Quality' },
      { field: 'hasName', label: 'Has Name', type: 'boolean', category: 'Data Quality' },
      { field: 'hasCompany', label: 'Has Company', type: 'boolean', category: 'Data Quality' },
      
      // Date Fields
      { field: 'createdAt', label: 'Created Date', type: 'date', category: 'Timeline' },
      { field: 'updatedAt', label: 'Updated Date', type: 'date', category: 'Timeline' },
      { field: 'syncedAt', label: 'Synced Date', type: 'date', category: 'Timeline' },
    ];
  }
}

export const postgresSegmentationService = new PostgresSegmentationService();