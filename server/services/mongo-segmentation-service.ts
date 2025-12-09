import { connectToMongoDB } from "./mongodb";
import type { SegmentRule } from "@shared/schema";
import type { PipelineStage } from "mongoose";
import { MongoClient, ObjectId } from "mongodb";
import { newsletterUserService } from "./newsletter-user-service";

const LOYALTY_COLLECTION = 'all_users_v2';
const NEWSLETTER_COLLECTION = 'all_users_newsletter';

export interface SegmentCalculationResult {
  userIds: string[];
  userCount: number;
  loyaltyCount?: number;
  newsletterCount?: number;
  preview?: any[];
}

export class MongoSegmentationService {
  /**
   * Calculate segment users from BOTH collections:
   * - all_users_v2 (loyalty users)
   * - all_users_newsletter (newsletter users)
   */
  async calculateSegment(rules: SegmentRule[]): Promise<SegmentCalculationResult> {
    if (rules.length === 0) {
      return { userIds: [], userCount: 0, loyaltyCount: 0, newsletterCount: 0 };
    }

    try {
      console.log(`🔍 Calculating segment with ${rules.length} rules using DUAL-COLLECTION approach`);
      
      const client = new MongoClient(process.env.MONGODB_URI!);
      await client.connect();
      const usersDB = client.db('users');
      
      // Check if there's a source filter to limit which collection(s) to query
      // Only handle = and != operators for source filter
      const sourceRule = rules.find(r => r.field === 'source');
      let queryLoyalty = true;
      let queryNewsletter = true;
      
      if (sourceRule) {
        const op = sourceRule.operator;
        const val = sourceRule.value;
        
        // Handle both symbol operators (=, !=) and word operators (equals, not_equals)
        if (op === '=' || op === 'equals') {
          // Equals: only query the specified source
          queryLoyalty = val === 'loyalty';
          queryNewsletter = val === 'newsletter';
        } else if (op === '!=' || op === 'not_equals') {
          // Not equals: exclude the specified source
          queryLoyalty = val !== 'loyalty';
          queryNewsletter = val !== 'newsletter';
        }
        // For any other operators, query both collections (default)
      }
      
      // Filter out source rules from conditions (handled by collection selection)
      const nonSourceRules = rules.filter(r => r.field !== 'source');
      
      // Build match conditions (separate for loyalty/newsletter due to different field paths)
      const loyaltyConditions = this.buildMongoConditions(nonSourceRules, 'loyalty');
      const newsletterConditions = this.buildMongoConditions(nonSourceRules, 'newsletter');
      
      console.log('📋 Loyalty conditions:', JSON.stringify(loyaltyConditions).substring(0, 200));
      console.log('📋 Newsletter conditions:', JSON.stringify(newsletterConditions).substring(0, 200));
      console.log(`📋 Query loyalty: ${queryLoyalty}, Query newsletter: ${queryNewsletter}`);
      
      let loyaltyUsers: any[] = [];
      let newsletterUsers: any[] = [];
      
      // Query LOYALTY users from all_users_v2
      if (queryLoyalty) {
        const loyaltyPipeline: any[] = [];
        if (Object.keys(loyaltyConditions).length > 0) {
          loyaltyPipeline.push({ $match: loyaltyConditions });
        }
        loyaltyPipeline.push({
          $project: {
            _id: 1, email: 1, emailLower: 1,
            firstName: '$profile.firstName', lastName: '$profile.lastName',
            phone: '$contact.phone', country: '$address.country',
            consent_email: '$consents.consent_email', consent_sms: '$consents.consent_sms'
          }
        });
        
        loyaltyUsers = await usersDB.collection(LOYALTY_COLLECTION)
          .aggregate(loyaltyPipeline).toArray();
        console.log(`✅ Found ${loyaltyUsers.length} LOYALTY users matching segment criteria`);
      }
      
      // Query NEWSLETTER users from all_users_newsletter
      if (queryNewsletter) {
        const newsletterPipeline: any[] = [];
        if (Object.keys(newsletterConditions).length > 0) {
          newsletterPipeline.push({ $match: newsletterConditions });
        }
        newsletterPipeline.push({
          $project: {
            _id: 1, email: 1, emailLower: 1,
            firstName: '$profile.firstName', lastName: '$profile.lastName',
            phone: '$contact.phone', country: '$address.country',
            consent_email: '$consents.consent_email', consent_sms: '$consents.consent_sms'
          }
        });
        
        newsletterUsers = await usersDB.collection(NEWSLETTER_COLLECTION)
          .aggregate(newsletterPipeline).toArray();
        console.log(`✅ Found ${newsletterUsers.length} NEWSLETTER users matching segment criteria`);
      }
      
      await client.close();
      
      // Combine both user types with source indicator
      const allMatchingUsers = [
        ...loyaltyUsers.map(user => ({
          ...user,
          _id: typeof user._id === 'string' ? user._id : user._id?.toString(),
          userType: 'loyalty' as const,
          _source: 'loyalty'
        })),
        ...newsletterUsers.map(user => ({
          ...user,
          _id: typeof user._id === 'string' ? user._id : user._id?.toString(),
          userType: 'newsletter' as const,
          _source: 'newsletter'
        }))
      ];
      
      // Remove duplicates by email (loyalty users take priority - already deduplicated during generation)
      const uniqueUsers = this.removeDuplicatesByEmail(allMatchingUsers);
      
      console.log(`✅ Total unique users: ${uniqueUsers.length} (${loyaltyUsers.length} loyalty + ${newsletterUsers.length} newsletter)`);
      if (uniqueUsers.length > 0) {
        console.log('Sample matched users:', uniqueUsers.slice(0, 3).map(u => ({ 
          _id: u._id, email: u.email, userType: u.userType 
        })));
      }
      
      return {
        userIds: uniqueUsers.map(user => user._id?.toString() || user._id),
        userCount: uniqueUsers.length,
        loyaltyCount: loyaltyUsers.length,
        newsletterCount: newsletterUsers.length,
        preview: uniqueUsers.slice(0, 10)
      };
    } catch (error) {
      console.error('Error calculating segment from dual collections:', error);
      throw error;
    }
  }

  /**
   * Build MongoDB match conditions from segment rules
   * @param rules The segment rules to build conditions from
   * @param collectionType 'loyalty' or 'newsletter' - affects field path mapping
   */
  private buildMongoConditions(rules: SegmentRule[], collectionType: 'loyalty' | 'newsletter' = 'loyalty'): any {
    if (rules.length === 0) {
      return {};
    }
    
    if (rules.length === 1) {
      const condition = this.buildSingleCondition(rules[0], collectionType);
      return condition || {};
    }
    
    // Build conditions with proper logical operators
    const conditions: any[] = [];
    const orGroups: any[] = [];
    let currentAndGroup: any[] = [];
    
    for (let i = 0; i < rules.length; i++) {
      const rule = rules[i];
      const condition = this.buildSingleCondition(rule, collectionType);
      
      if (!condition) continue;
      
      // For the first rule, or when logicalOperator is AND (or undefined)
      if (i === 0 || !rule.logicalOperator || rule.logicalOperator === 'AND') {
        currentAndGroup.push(condition);
      } else if (rule.logicalOperator === 'OR') {
        // Finish current AND group and start new OR group
        if (currentAndGroup.length > 0) {
          if (currentAndGroup.length === 1) {
            orGroups.push(currentAndGroup[0]);
          } else {
            orGroups.push({ $and: currentAndGroup });
          }
          currentAndGroup = [];
        }
        currentAndGroup.push(condition);
      }
    }
    
    // Add final AND group
    if (currentAndGroup.length > 0) {
      if (currentAndGroup.length === 1) {
        orGroups.push(currentAndGroup[0]);
      } else {
        orGroups.push({ $and: currentAndGroup });
      }
    }
    
    // Combine OR groups
    if (orGroups.length === 0) {
      return {};
    } else if (orGroups.length === 1) {
      return orGroups[0];
    } else {
      return { $or: orGroups };
    }
  }

  /**
   * Build single condition from a rule
   * @param rule The segment rule
   * @param collectionType 'loyalty' or 'newsletter' - affects field path mapping for createdAt
   */
  private buildSingleCondition(rule: SegmentRule, collectionType: 'loyalty' | 'newsletter' = 'loyalty'): any {
    const { field, operator, value } = rule;
    
    try {
      switch (field) {
        case "source":
          // Source filter is handled at the collection selection level, skip here
          return null;
          
        case "email":
          return this.buildStringCondition("email", operator, value);
          
        case "firstName":
          return this.buildStringCondition("profile.firstName", operator, value);
          
        case "lastName":
          return this.buildStringCondition("profile.lastName", operator, value);
          
        case "phone":
          return this.buildPhoneCondition(operator, value);
          
        case "age":
          return this.buildAgeCondition(operator, value);
          
        case "city":
          return this.buildStringCondition("address.city", operator, value);
          
        case "state":
          return this.buildStringCondition("address.state", operator, value);
          
        case "country":
          return this.buildCountryCondition(operator, value, collectionType);
          
        case "interest":
          return this.buildInterestCondition(operator, value, collectionType);
          
        case "newsletter":
          return this.buildBooleanCondition("preferences.newsletter", operator, value);
          
        case "marketing":
          return this.buildBooleanCondition("preferences.marketing", operator, value);
          
        case "company":
          return this.buildStringCondition("profile.company", operator, value);
          
        case "jobTitle":
          return this.buildStringCondition("profile.jobTitle", operator, value);
          
        case "totalPurchases":
          return this.buildNumberCondition("financialData.totalPurchases", operator, value);
          
        case "totalSpent":
          return this.buildNumberCondition("financialData.totalSpent", operator, value);
          
        case "lastPurchase":
          return this.buildDateCondition("financialData.lastPurchaseDate", operator, value);
          
        case "registeredAt":
        case "createdAt":
          // Different field paths for loyalty vs newsletter users
          // Loyalty: rawSFData.sfUser.creation_date (ISO string)
          // Newsletter: security.registrationDate or metadata.createdAt (from "Date Created" CSV field)
          if (collectionType === 'newsletter') {
            // Newsletter uses security.registrationDate which comes from "Date Created" field
            return this.buildNewsletterDateCondition(operator, value);
          }
          return this.buildDateCondition("rawSFData.sfUser.creation_date", operator, value);
          
        // Enriched profile fields from Sitefinity (flattened in all_users)
        case "enriched_company":
          return this.buildStringCondition("company", operator, value);
          
        case "enriched_job_title":
          return this.buildStringCondition("job_title", operator, value);
          
        case "enriched_nationality":
          return this.buildStringCondition("nationality", operator, value);
          
        case "consent_email":
          return this.buildConsentCondition("email", operator, value);
          
        case "consent_sms":
          return this.buildConsentCondition("sms", operator, value);
          
        case "consent":
          return this.buildConsentBooleanCondition("rawSFData.sitefinityProfile.profileData.consent", operator, value);
          
        case "newConsent":
          return this.buildConsentBooleanCondition("rawSFData.sitefinityProfile.profileData.NewConsent", operator, value);
          
        case "kvizConsent":
          return this.buildConsentBooleanCondition("rawSFData.sitefinityProfile.profileData.KvizConsent", operator, value);
          
        case "active":
          // Filter by Active/Aktiv status from Sitefinity profile
          // Check both security.accountStatus and profileData.Active
          return this.buildActiveStatusCondition(operator, value);
          
        default:
          console.warn(`Unknown field: ${field}`);
          return null;
      }
    } catch (error) {
      console.error(`Error building condition for field ${field}:`, error);
      return null;
    }
  }

  private buildStringCondition(fieldPath: string, operator: string, value: any): any {
    switch (operator) {
      case "=":
      case "equals":
        return { [fieldPath]: value };
      case "!=":
      case "not_equals":
        return { [fieldPath]: { $ne: value } };
      case "contains":
        return { [fieldPath]: { $regex: value, $options: "i" } };
      case "not_contains":
        return { [fieldPath]: { $not: { $regex: value, $options: "i" } } };
      case "starts_with":
        return { [fieldPath]: { $regex: `^${value}`, $options: "i" } };
      case "ends_with":
        return { [fieldPath]: { $regex: `${value}$`, $options: "i" } };
      case "is_empty":
        return { 
          $or: [
            { [fieldPath]: { $exists: false } },
            { [fieldPath]: null },
            { [fieldPath]: "" }
          ]
        };
      case "is_not_empty":
        return { 
          $and: [
            { [fieldPath]: { $exists: true } },
            { [fieldPath]: { $ne: null } },
            { [fieldPath]: { $ne: "" } }
          ]
        };
      default:
        return { [fieldPath]: value };
    }
  }

  private buildNumberCondition(fieldPath: string, operator: string, value: any): any {
    const numValue = Number(value);
    switch (operator) {
      case "=":
      case "equals":
        return { [fieldPath]: numValue };
      case "!=":
      case "not_equals":
        return { [fieldPath]: { $ne: numValue } };
      case ">":
      case "greater_than":
        return { [fieldPath]: { $gt: numValue } };
      case ">=":
      case "greater_than_or_equal":
        return { [fieldPath]: { $gte: numValue } };
      case "<":
      case "less_than":
        return { [fieldPath]: { $lt: numValue } };
      case "<=":
      case "less_than_or_equal":
        return { [fieldPath]: { $lte: numValue } };
      default:
        return { [fieldPath]: numValue };
    }
  }

  /**
   * Normalize a date value to YYYY-MM-DD format
   * Handles ISO timestamps, Date objects, and plain date strings
   */
  private normalizeDateToYYYYMMDD(value: any): string | null {
    if (!value) return null;
    
    if (value instanceof Date) {
      return value.toISOString().split('T')[0];
    }
    
    if (typeof value === 'string') {
      // If it's an ISO timestamp like "2023-11-20T12:03:59.000Z", extract just the date
      if (value.includes('T')) {
        return value.split('T')[0];
      }
      // If it's a YYYY-MM-DD HH:MM:SS format, extract just the date
      if (value.includes(' ')) {
        return value.split(' ')[0];
      }
      // Assume it's already YYYY-MM-DD
      return value;
    }
    
    return null;
  }

  private buildDateCondition(fieldPath: string, operator: string, value: any): any {
    // Special handling for rawSFData.sfUser.creation_date which is stored as ISO string
    const isRawSFData = fieldPath.includes('rawSFData.sfUser.creation_date');
    
    // Handle "between" operator for date ranges
    if (operator === 'between') {
      // Validate that value is an object with from/to fields
      if (typeof value !== 'object' || !value.from || !value.to) {
        console.warn(`Invalid date range for "between" operator. Expected {from, to}, got:`, value);
        return null;
      }
      
      // Normalize dates to YYYY-MM-DD
      const fromDate = this.normalizeDateToYYYYMMDD(value.from);
      const toDate = this.normalizeDateToYYYYMMDD(value.to);
      
      if (!fromDate || !toDate) {
        console.warn(`Invalid date values in range: from=${value.from}, to=${value.to}`);
        return null;
      }
      
      if (isRawSFData) {
        // For rawSFData, use string comparison (ISO date strings compare correctly)
        // The dates are stored as ISO strings like "2023-11-20T12:03:59.000Z"
        return {
          [fieldPath]: {
            $gte: fromDate + 'T00:00:00.000Z',
            $lte: toDate + 'T23:59:59.999Z'
          }
        };
      }
      
      // For regular Date fields
      const fromDateObj = new Date(value.from);
      const toDateObj = new Date(value.to);
      
      // Validate dates are valid
      if (isNaN(fromDateObj.getTime()) || isNaN(toDateObj.getTime())) {
        console.warn(`Invalid date values in range: from=${value.from}, to=${value.to}`);
        return null;
      }
      
      // Set time to start of day for fromDate and end of day for toDate
      fromDateObj.setHours(0, 0, 0, 0);
      toDateObj.setHours(23, 59, 59, 999);
      
      return {
        [fieldPath]: {
          $gte: fromDateObj,
          $lte: toDateObj
        }
      };
    }

    // For non-between operators, value should be a string or Date
    // If value is an object (e.g. leftover from "between"), reject it
    if (typeof value === 'object' && !(value instanceof Date)) {
      console.warn(`Invalid value type for operator "${operator}". Expected string or Date, got object:`, value);
      return null;
    }

    // Normalize to YYYY-MM-DD format, handling ISO timestamps and other formats
    const dateStr = this.normalizeDateToYYYYMMDD(value);
    if (!dateStr) {
      console.warn(`Unable to normalize date value: ${value}`);
      return null;
    }
    
    // For rawSFData fields stored as ISO strings, use string comparison
    if (isRawSFData) {
      switch (operator) {
        case "=":
        case "equals":
          // Match any time on that day using string prefix
          return { [fieldPath]: { $regex: `^${dateStr}` } };
        case "!=":
        case "not_equals":
          return { [fieldPath]: { $not: { $regex: `^${dateStr}` } } };
        case ">":
        case "after":
          return { [fieldPath]: { $gt: dateStr + 'T23:59:59.999Z' } };
        case "<":
        case "before":
          return { [fieldPath]: { $lt: dateStr + 'T00:00:00.000Z' } };
        case ">=":
        case "on_or_after":
          return { [fieldPath]: { $gte: dateStr + 'T00:00:00.000Z' } };
        case "<=":
        case "on_or_before":
          return { [fieldPath]: { $lte: dateStr + 'T23:59:59.999Z' } };
        default:
          return { [fieldPath]: { $regex: `^${dateStr}` } };
      }
    }

    // For regular Date fields, use Date objects
    let dateValue: Date;
    if (typeof value === 'string') {
      dateValue = new Date(value);
      // Validate date is valid
      if (isNaN(dateValue.getTime())) {
        console.warn(`Invalid date string: ${value}`);
        return null;
      }
    } else if (value instanceof Date) {
      dateValue = value;
    } else {
      console.warn(`Invalid value type for date condition:`, value);
      return null;
    }

    switch (operator) {
      case "=":
      case "equals":
        return { [fieldPath]: dateValue };
      case "!=":
      case "not_equals":
        return { [fieldPath]: { $ne: dateValue } };
      case ">":
      case "after":
        return { [fieldPath]: { $gt: dateValue } };
      case "<":
      case "before":
        return { [fieldPath]: { $lt: dateValue } };
      case ">=":
      case "on_or_after":
        return { [fieldPath]: { $gte: dateValue } };
      case "<=":
      case "on_or_before":
        return { [fieldPath]: { $lte: dateValue } };
      default:
        return { [fieldPath]: dateValue };
    }
  }

  /**
   * Build date condition for newsletter users
   * Newsletter dates are stored in "security.registrationDate" as strings like "2023-11-20 12:03:59"
   */
  private buildNewsletterDateCondition(operator: string, value: any): any {
    // Newsletter dates use security.registrationDate field
    const fieldPath = 'security.registrationDate';
    
    // Handle "between" operator for date ranges
    if (operator === 'between') {
      if (typeof value !== 'object' || !value.from || !value.to) {
        console.warn(`Invalid date range for "between" operator. Expected {from, to}, got:`, value);
        return null;
      }
      
      // Normalize dates to YYYY-MM-DD
      const fromDate = this.normalizeDateToYYYYMMDD(value.from);
      const toDate = this.normalizeDateToYYYYMMDD(value.to);
      
      if (!fromDate || !toDate) {
        console.warn(`Invalid date values in range: from=${value.from}, to=${value.to}`);
        return null;
      }
      
      // For newsletter, use string comparison on the date part (YYYY-MM-DD)
      // The dates are stored as "YYYY-MM-DD HH:MM:SS" so we can do string comparison
      return {
        [fieldPath]: {
          $gte: fromDate,
          $lte: toDate + ' 23:59:59'
        }
      };
    }
    
    // For non-between operators
    if (typeof value === 'object' && !(value instanceof Date)) {
      console.warn(`Invalid value type for operator "${operator}". Expected string or Date, got object:`, value);
      return null;
    }
    
    // Normalize to YYYY-MM-DD format, handling ISO timestamps and other formats
    const dateStr = this.normalizeDateToYYYYMMDD(value);
    if (!dateStr) {
      console.warn(`Unable to normalize newsletter date value: ${value}`);
      return null;
    }
    
    // Newsletter dates are stored as "YYYY-MM-DD HH:MM:SS" format
    // For equality, use regex to match the date part
    switch (operator) {
      case "=":
      case "equals":
        // Match any time on that day using regex
        return { [fieldPath]: { $regex: `^${dateStr}` } };
      case "!=":
      case "not_equals":
        // Not equal: exclude any time on that day
        return { [fieldPath]: { $not: { $regex: `^${dateStr}` } } };
      case ">":
      case "after":
        return { [fieldPath]: { $gt: dateStr + ' 23:59:59' } };
      case "<":
      case "before":
        return { [fieldPath]: { $lt: dateStr + ' 00:00:00' } };
      case ">=":
      case "on_or_after":
        return { [fieldPath]: { $gte: dateStr + ' 00:00:00' } };
      case "<=":
      case "on_or_before":
        return { [fieldPath]: { $lte: dateStr + ' 23:59:59' } };
      default:
        return { [fieldPath]: { $regex: `^${dateStr}` } };
    }
  }

  private buildBooleanCondition(fieldPath: string, operator: string, value: any): any {
    // Convert value to boolean properly (0/"0"/false → false, 1/"1"/true → true)
    const boolValue = value === "0" || value === 0 || value === false || value === "false" ? false : Boolean(value);
    switch (operator) {
      case "=":
      case "equals":
        return { [fieldPath]: boolValue };
      case "!=":
      case "not_equals":
        return { [fieldPath]: { $ne: boolValue } };
      default:
        return { [fieldPath]: boolValue };
    }
  }

  /**
   * Build consent condition - treats null as false (no consent)
   * When filtering for false/0, matches both false AND null (only for SF users with profiles)
   */
  private buildConsentBooleanCondition(fieldPath: string, operator: string, value: any): any {
    // Convert value to boolean (0/"0"/false → false, 1/"1"/true → true)
    const boolValue = value === "0" || value === 0 || value === false || value === "false" ? false : Boolean(value);
    
    switch (operator) {
      case "=":
      case "equals":
        if (boolValue === false) {
          // When looking for false/0, match both false AND null 
          // BUT only for users with Sitefinity profiles (to exclude newsletter-only users)
          return {
            $and: [
              { 'rawSFData.sitefinityProfile.profileData': { $exists: true } },
              {
                $or: [
                  { [fieldPath]: false },
                  { [fieldPath]: null }
                ]
              }
            ]
          };
        } else {
          // When looking for true/1, only match true
          return { [fieldPath]: true };
        }
      case "!=":
      case "not_equals":
        if (boolValue === false) {
          // Not false = only true (exclude null and false)
          return { [fieldPath]: true };
        } else {
          // Not true = false or null (only SF users with profiles)
          return {
            $and: [
              { 'rawSFData.sitefinityProfile.profileData': { $exists: true } },
              {
                $or: [
                  { [fieldPath]: false },
                  { [fieldPath]: null }
                ]
              }
            ]
          };
        }
      default:
        // Default behavior for other operators
        if (boolValue === false) {
          return {
            $and: [
              { 'rawSFData.sitefinityProfile.profileData': { $exists: true } },
              {
                $or: [
                  { [fieldPath]: false },
                  { [fieldPath]: null }
                ]
              }
            ]
          };
        }
        return { [fieldPath]: true };
    }
  }

  private buildPhoneCondition(operator: string, value: any): any {
    // In all_users collection, phone is already flattened at the top level
    return this.buildStringCondition("phone", operator, value);
  }

  private buildInterestCondition(operator: string, value: any, forCollection?: 'loyalty' | 'newsletter'): any {
    // Interest data is stored differently in each collection:
    // - Loyalty: preferences.interests OR rawSFData.sitefinityProfile.profileData.Interest
    // - Newsletter: preferences.interests OR metadata.customFields.*Interest
    // 
    // ALSO need to check for BOTH the text values AND numeric codes:
    // - "Women and Men" = codes "0", "1"
    // - "Women" = code "2"
    // - "Men" = code "3"
    
    // Build array of values to check based on the input value
    const valuesToCheck: string[] = [];
    const strValue = String(value).toLowerCase();
    
    // Add the original value
    valuesToCheck.push(String(value));
    
    // Add corresponding numeric codes if searching for text values
    if (strValue.includes('women') && strValue.includes('men')) {
      // "Women and Men" - check for codes 0, 1
      valuesToCheck.push('0', '1', 'Women and Men', 'Woman and Man');
    } else if (strValue.includes('women') || strValue === '2') {
      // "Women" - check for code 2
      valuesToCheck.push('2', 'Women', 'Woman', 'women', 'woman');
    } else if (strValue.includes('men') || strValue === '3') {
      // "Men" - check for code 3
      valuesToCheck.push('3', 'Men', 'Man', 'men', 'man');
    }
    
    // Remove duplicates
    const uniqueValues = Array.from(new Set(valuesToCheck));
    
    if (forCollection === 'loyalty') {
      // Build conditions for each possible value
      const allConditions: any[] = [];
      for (const val of uniqueValues) {
        allConditions.push(
          this.buildStringCondition("preferences.interests", operator, val),
          this.buildStringCondition("rawSFData.sitefinityProfile.profileData.Interest", operator, val),
          this.buildStringCondition("rawSFData.sitefinityProfile.profileData.interest", operator, val),
          this.buildStringCondition("rawSFData.sitefinityProfile.profileData.Interests", operator, val),
          this.buildStringCondition("rawSFData.sitefinityProfile.profileData.interests", operator, val)
        );
      }
      return { $or: allConditions };
    } else if (forCollection === 'newsletter') {
      const allConditions: any[] = [];
      for (const val of uniqueValues) {
        allConditions.push(
          this.buildStringCondition("preferences.interests", operator, val),
          this.buildStringCondition("metadata.customFields.*Interest", operator, val)
        );
      }
      return { $or: allConditions };
    }
    
    // Default: check preferences.interests with all possible values
    const conditions: any[] = [];
    for (const val of uniqueValues) {
      conditions.push(this.buildStringCondition("preferences.interests", operator, val));
    }
    return { $or: conditions };
  }

  private buildCountryCondition(operator: string, value: any, forCollection?: 'loyalty' | 'newsletter'): any {
    // Country data is stored differently in each collection:
    // - Loyalty: rawSFData.sitefinityProfile.profileData.Country OR address.country
    // - Newsletter: metadata.customFields.*Language (language code) OR address.country
    
    // Handle common language/country code mappings (e.g., 'SR' -> 'RS' for Serbia)
    let normalizedValue = value;
    if (typeof value === 'string') {
      const upper = value.toUpperCase();
      // Map language codes to country codes if needed
      if (upper === 'SR') normalizedValue = 'RS'; // Serbian language -> Serbia country
    }
    
    if (forCollection === 'loyalty') {
      // For loyalty users, check both the mapped field and raw SF data
      const conditions = [
        this.buildStringCondition("address.country", operator, normalizedValue),
        this.buildStringCondition("rawSFData.sitefinityProfile.profileData.Country", operator, normalizedValue)
      ];
      return { $or: conditions };
    } else if (forCollection === 'newsletter') {
      // For newsletter users, check both address.country and the raw language field
      // Also need to check for the original language code (sr, hr, si, bg)
      const langCode = typeof value === 'string' ? value.toLowerCase() : value;
      const conditions = [
        this.buildStringCondition("address.country", operator, normalizedValue),
        this.buildStringCondition("metadata.customFields.*Language", operator, langCode),
        this.buildStringCondition("metadata.customFields.*Language", operator, value)
      ];
      return { $or: conditions };
    }
    
    // Default: check address.country (used when source filter is applied before this)
    return this.buildStringCondition("address.country", operator, normalizedValue);
  }

  private buildAgeCondition(operator: string, value: any): any {
    const numValue = Number(value);
    const now = new Date();
    const birthDateThreshold = new Date(now.getFullYear() - numValue, now.getMonth(), now.getDate());
    
    switch (operator) {
      case "equals":
        const nextYear = new Date(now.getFullYear() - numValue - 1, now.getMonth(), now.getDate());
        return {
          dateOfBirth: {
            $gte: nextYear,
            $lt: birthDateThreshold
          }
        };
      case "greater_than":
        return { dateOfBirth: { $lt: birthDateThreshold } };
      case "less_than":
        return { dateOfBirth: { $gt: birthDateThreshold } };
      case "greater_than_or_equal":
        const gteDate = new Date(now.getFullYear() - numValue + 1, now.getMonth(), now.getDate());
        return { dateOfBirth: { $lt: gteDate } };
      case "less_than_or_equal":
        return { dateOfBirth: { $gte: birthDateThreshold } };
      default:
        return null;
    }
  }

  private buildConsentCondition(consentType: "email" | "sms", operator: string, value: any): any {
    const boolValue = Boolean(value);
    
    if (consentType === "email") {
      const condition = {
        $or: [
          { "consent_email": boolValue },
          { "consent": boolValue }
        ]
      };
      
      return operator === "not_equals" ? { $not: condition } : condition;
    } else if (consentType === "sms") {
      const condition = { "consent_sms": boolValue };
      return operator === "not_equals" ? { $not: condition } : condition;
    }
    
    return null;
  }

  /**
   * Build condition for Active/Aktiv status filter
   * ONLY applies to loyalty customers (userType: 'loyalty')
   * Checks rawSFData.sitefinityProfile.profileData.Active (boolean true/false/null)
   * UI uses 0 for No (inactive), 1 for Yes (active)
   * Maps: 1 → true, 0 → false/null
   */
  private buildActiveStatusCondition(operator: string, value: any): any {
    // Debug log to trace incoming values
    console.log('🔍 buildActiveStatusCondition called:', { operator, value, valueType: typeof value });
    
    // Map UI value (0/1) to boolean: 1 = true (active), 0 = false (inactive)
    const isActive = value === 1 || value === '1' || value === true || value === 'true';
    console.log('🔍 isActive calculated:', isActive);
    
    if (operator === '=' || operator === 'equals') {
      if (isActive) {
        // User selected 1 (Yes) → find loyalty users where Active = true
        return {
          $and: [
            { userType: 'loyalty' },
            { 'rawSFData.sitefinityProfile.profileData.Active': true }
          ]
        };
      } else {
        // User selected 0 (No) → find loyalty users where Active = false OR null
        return {
          $and: [
            { userType: 'loyalty' },
            {
              $or: [
                { 'rawSFData.sitefinityProfile.profileData.Active': false },
                { 'rawSFData.sitefinityProfile.profileData.Active': null },
                { 'rawSFData.sitefinityProfile.profileData.Active': { $exists: false } }
              ]
            }
          ]
        };
      }
    } else if (operator === '!=' || operator === 'not_equals') {
      if (isActive) {
        // NOT active (1) = loyalty users with inactive (false or null)
        return {
          $and: [
            { userType: 'loyalty' },
            {
              $or: [
                { 'rawSFData.sitefinityProfile.profileData.Active': false },
                { 'rawSFData.sitefinityProfile.profileData.Active': null },
                { 'rawSFData.sitefinityProfile.profileData.Active': { $exists: false } }
              ]
            }
          ]
        };
      } else {
        // NOT inactive (0) = loyalty users with active (true)
        return {
          $and: [
            { userType: 'loyalty' },
            { 'rawSFData.sitefinityProfile.profileData.Active': true }
          ]
        };
      }
    }
    
    return null;
  }

  /**
   * Get available fields for the rule engine
   */
  getAvailableFields() {
    return [
      {
        id: "email",
        label: "Email",
        type: "string",
        operators: ["equals", "not_equals", "contains", "not_contains", "is_empty", "is_not_empty"]
      },
      {
        id: "firstName",
        label: "First Name",
        type: "string",
        operators: ["equals", "not_equals", "contains", "not_contains", "is_empty", "is_not_empty"]
      },
      {
        id: "lastName",
        label: "Last Name",
        type: "string",
        operators: ["equals", "not_equals", "contains", "not_contains", "is_empty", "is_not_empty"]
      },
      {
        id: "phone",
        label: "Phone Number",
        type: "string",
        operators: ["equals", "not_equals", "contains", "not_contains", "is_empty", "is_not_empty"]
      },
      {
        id: "age",
        label: "Age",
        type: "number",
        operators: ["equals", "greater_than", "less_than", "greater_than_or_equal", "less_than_or_equal"]
      },
      {
        id: "city",
        label: "City",
        type: "string",
        operators: ["equals", "not_equals", "contains", "not_contains", "is_empty", "is_not_empty"]
      },
      {
        id: "country",
        label: "Country",
        type: "string",
        operators: ["equals", "not_equals", "contains", "not_contains", "is_empty", "is_not_empty"]
      },
      {
        id: "newsletter",
        label: "Newsletter Subscription",
        type: "boolean",
        operators: ["equals", "not_equals"]
      },
      {
        id: "marketing",
        label: "Marketing Consent",
        type: "boolean",
        operators: ["equals", "not_equals"]
      },
      {
        id: "company",
        label: "Company",
        type: "string",
        operators: ["equals", "not_equals", "contains", "not_contains", "is_empty", "is_not_empty"]
      },
      {
        id: "jobTitle",
        label: "Job Title",
        type: "string",
        operators: ["equals", "not_equals", "contains", "not_contains", "is_empty", "is_not_empty"]
      },
      {
        id: "registeredAt",
        label: "Registration Date",
        type: "date",
        operators: ["equals", "after", "before", "on_or_after", "on_or_before"]
      },
      // Enriched fields from Sitefinity
      {
        id: "enriched_company",
        label: "Company (Enriched)",
        type: "string",
        operators: ["equals", "not_equals", "contains", "not_contains", "is_empty", "is_not_empty"]
      },
      {
        id: "enriched_job_title",
        label: "Job Title (Enriched)",
        type: "string",
        operators: ["equals", "not_equals", "contains", "not_contains", "is_empty", "is_not_empty"]
      },
      {
        id: "enriched_nationality",
        label: "Nationality (Enriched)",
        type: "string",
        operators: ["equals", "not_equals", "contains", "not_contains", "is_empty", "is_not_empty"]
      },
      {
        id: "consent_email",
        label: "Email Consent",
        type: "boolean",
        operators: ["equals", "not_equals"]
      },
      {
        id: "consent_sms",
        label: "SMS Consent",
        type: "boolean",
        operators: ["equals", "not_equals"]
      }
    ];
  }

  /**
   * Get matching newsletter users based on segment rules
   */
  private async getMatchingNewsletterUsers(rules: SegmentRule[]): Promise<any[]> {
    try {
      // Get all active newsletter users
      const result = await newsletterUserService.getNewsletterUsers(0, 10000, 'active');
      const newsletterUsers = result.data;
      
      // Apply rules to filter newsletter users
      const matchingUsers = newsletterUsers.filter(user => {
        return this.userMatchesRules(user, rules);
      });
      
      // Transform to match expected format
      return matchingUsers.map(user => ({
        _id: user._id,
        email: user.email,
        firstName: user.firstName || '',
        lastName: user.lastName || '',
        phone: user.phone || '',
        country: '', // Newsletter users may not have country
        consent_email: user.status === 'active',
        consent_sms: false, // Newsletter users don't have SMS consent by default
        userType: 'Newsletter'
      }));
      
    } catch (error) {
      console.error('Error getting matching newsletter users:', error);
      return [];
    }
  }

  /**
   * Check if a user matches the segment rules
   */
  private userMatchesRules(user: any, rules: SegmentRule[]): boolean {
    if (rules.length === 0) return true;
    
    // Simple rule matching for newsletter users
    for (const rule of rules) {
      const matches = this.userMatchesSingleRule(user, rule);
      
      // For now, use AND logic (all rules must match)
      // TODO: Implement proper logical operators for newsletter users
      if (!matches) return false;
    }
    
    return true;
  }

  /**
   * Check if a user matches a single rule
   */
  private userMatchesSingleRule(user: any, rule: SegmentRule): boolean {
    const { field, operator, value } = rule;
    
    let userValue: any;
    
    switch (field) {
      case 'email':
        userValue = user.email || '';
        break;
      case 'firstName':
        userValue = user.firstName || '';
        break;
      case 'lastName':
        userValue = user.lastName || '';
        break;
      case 'phone':
        userValue = user.phone || '';
        break;
      case 'newsletter':
        userValue = user.status === 'active';
        break;
      case 'consent_email':
        userValue = user.status === 'active';
        break;
      default:
        return true; // Unknown fields match by default for newsletter users
    }
    
    return this.evaluateCondition(userValue, operator, value);
  }

  /**
   * Evaluate a condition between user value and rule value
   */
  private evaluateCondition(userValue: any, operator: string, ruleValue: any): boolean {
    switch (operator) {
      case '=':
      case 'equals':
        return userValue === ruleValue;
      case '!=':
      case 'not_equals':
        return userValue !== ruleValue;
      case 'contains':
        return String(userValue).toLowerCase().includes(String(ruleValue).toLowerCase());
      case 'not_contains':
        return !String(userValue).toLowerCase().includes(String(ruleValue).toLowerCase());
      case 'is_empty':
        return !userValue || userValue === '';
      case 'is_not_empty':
        return userValue && userValue !== '';
      case '>':
      case 'greater_than':
        return Number(userValue) > Number(ruleValue);
      case '<':
      case 'less_than':
        return Number(userValue) < Number(ruleValue);
      case '>=':
      case 'greater_than_or_equal':
        return Number(userValue) >= Number(ruleValue);
      case '<=':
      case 'less_than_or_equal':
        return Number(userValue) <= Number(ruleValue);
      default:
        return true;
    }
  }

  /**
   * Remove duplicate users by email, prioritizing SF users
   */
  private removeDuplicatesByEmail(users: any[]): any[] {
    const emailMap = new Map<string, any>();
    
    users.forEach(user => {
      const email = user.email?.toLowerCase();
      if (!email) return;
      
      const existing = emailMap.get(email);
      
      if (!existing) {
        emailMap.set(email, user);
      } else {
        // Priority: SF users over Newsletter users
        if (existing.userType === 'Newsletter' && user.userType === 'SF') {
          emailMap.set(email, {
            ...user,
            hasNewsletterSubscription: true
          });
        }
      }
    });
    
    return Array.from(emailMap.values());
  }
}

// Export singleton instance
export const mongoSegmentationService = new MongoSegmentationService();