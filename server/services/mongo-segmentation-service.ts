import { connectToMongoDB } from "./mongodb";
import type { SegmentRule } from "@shared/schema";
import type { PipelineStage } from "mongoose";
import { MongoClient, ObjectId } from "mongodb";
import { newsletterUserService } from "./newsletter-user-service";

export interface SegmentCalculationResult {
  userIds: string[];
  userCount: number;
  preview?: any[];
}

export class MongoSegmentationService {
  /**
   * Calculate segment users from SF users and newsletter users using aggregation pipeline
   */
  async calculateSegment(rules: SegmentRule[]): Promise<SegmentCalculationResult> {
    if (rules.length === 0) {
      return { userIds: [], userCount: 0 };
    }

    try {
      console.log(`🔍 Calculating segment with ${rules.length} rules using enhanced aggregation (SF + Newsletter users)`);
      
      // Connect directly to users database
      const client = new MongoClient(process.env.MONGODB_URI!);
      await client.connect();
      const usersDB = client.db('users');
      
      // Try to use all_users_v2 collection first, fallback to 3-table join if needed
      let collectionName = 'all_users_v2';
      let useAggregatedData = true;
      
      try {
        const allUsersCount = await usersDB.collection('all_users_v2').countDocuments();
        if (allUsersCount === 0) {
          useAggregatedData = false;
          collectionName = 'airbyte_raw_sf_users';
          console.log('ℹ️ all_users_v2 collection empty, using raw SF data with joins for segment calculation');
        }
      } catch (error) {
        useAggregatedData = false;
        collectionName = 'airbyte_raw_sf_users';
        console.log('ℹ️ all_users_v2 collection not available, using raw SF data with joins for segment calculation');
      }
      
      // Build MongoDB aggregation pipeline
      const pipeline: any[] = [];
      
      if (!useAggregatedData) {
        // Add joins for raw data (same as user service)
        pipeline.push(
          {
            $lookup: {
              from: 'airbyte_raw_sf_user_profile',
              localField: '_airbyte_data.id',
              foreignField: '_airbyte_data.user_id',
              as: 'userProfile'
            }
          },
          {
            $lookup: {
              from: 'airbyte_raw_sf_sitefinity_profile',
              localField: 'userProfile._airbyte_data.id',
              foreignField: '_airbyte_data.id',
              as: 'sitefinityProfile'
            }
          },
          {
            $addFields: {
              // Flatten the structure to match all_users format
              // IMPORTANT: Construct canonical _id matching all_users_v2 format (sf_<GUID>)
              canonicalId: { $concat: ['sf_', { $toString: '$_airbyte_data.id' }] },
              email: '$_airbyte_data.email',
              username: '$_airbyte_data.username',
              firstName: { $arrayElemAt: ['$sitefinityProfile._airbyte_data.first_name', 0] },
              lastName: { $arrayElemAt: ['$sitefinityProfile._airbyte_data.last_name', 0] },
              phone: { $arrayElemAt: ['$sitefinityProfile._airbyte_data.phone', 0] },
              country: { $arrayElemAt: ['$sitefinityProfile._airbyte_data.country', 0] },
              gender: { $arrayElemAt: ['$sitefinityProfile._airbyte_data.gender', 0] },
              consent_email: { $arrayElemAt: ['$sitefinityProfile._airbyte_data.consent_email', 0] },
              consent_sms: { $arrayElemAt: ['$sitefinityProfile._airbyte_data.consent_sms', 0] },
              consent: { $arrayElemAt: ['$sitefinityProfile._airbyte_data.consent', 0] },
              consent_promocija_email: { $arrayElemAt: ['$sitefinityProfile._airbyte_data.consent_promocija_email', 0] },
              consent_promocija_sms: { $arrayElemAt: ['$sitefinityProfile._airbyte_data.consent_promocija_sms', 0] },
              consent_ponuda_email: { $arrayElemAt: ['$sitefinityProfile._airbyte_data.consent_ponuda_email', 0] },
              consent_ponuda_sms: { $arrayElemAt: ['$sitefinityProfile._airbyte_data.consent_ponuda_sms', 0] },
              createdAt: '$_airbyte_data.date_created',
              lastModified: '$_airbyte_data.last_modified'
            }
          }
        );
      }
      
      // Build match conditions from rules
      const matchConditions = this.buildMongoConditions(rules);
      
      if (Object.keys(matchConditions).length > 0) {
        pipeline.push({ $match: matchConditions });
      }
      
      // Project only needed fields for response
      pipeline.push({
        $project: {
          _id: 1,
          canonicalId: 1, // Include the sf_<GUID> ID for all_users_v2 compatibility
          email: 1,
          firstName: 1,
          lastName: 1,
          phone: 1,
          country: 1,
          consent_email: 1,
          consent_sms: 1
        }
      });
      
      // Execute aggregation for SF users
      const sfMatchingUsers = await usersDB.collection(collectionName).aggregate(pipeline).toArray();
      await client.close();
      
      console.log(`✅ Found ${sfMatchingUsers.length} SF users matching segment criteria`);
      if (sfMatchingUsers.length > 0) {
        console.log('🔍 DEBUG - First SF user structure:', {
          _id: sfMatchingUsers[0]._id,
          canonicalId: sfMatchingUsers[0].canonicalId,
          email: sfMatchingUsers[0].email
        });
      }
      
      // Get matching newsletter users
      const newsletterMatchingUsers = await this.getMatchingNewsletterUsers(rules);
      console.log(`✅ Found ${newsletterMatchingUsers.length} newsletter users matching segment criteria`);
      
      // Combine both user types
      const allMatchingUsers = [
        ...sfMatchingUsers.map(user => ({
          ...user,
          // Use canonical ID (sf_<GUID>) instead of raw ObjectId for all_users_v2 compatibility
          // When using all_users_v2, _id is already in sf_<GUID> format
          // When using raw data, canonicalId contains the sf_<GUID> format
          _id: user.canonicalId || (typeof user._id === 'string' ? user._id : user._id?.toString()),
          userType: 'SF' as const
        })),
        ...newsletterMatchingUsers.map(user => ({
          ...user,
          userType: 'Newsletter' as const
        }))
      ];
      
      // Remove duplicates by email (SF users take priority)
      const uniqueUsers = this.removeDuplicatesByEmail(allMatchingUsers);
      
      console.log(`✅ Total unique users after combining SF + Newsletter: ${uniqueUsers.length}`);
      if (uniqueUsers.length > 0) {
        console.log('Sample matched users:', uniqueUsers.slice(0, 3).map(u => ({ 
          _id: u._id,
          email: u.email, 
          firstName: u.firstName, 
          lastName: u.lastName,
          userType: u.userType 
        })));
        console.log('🔍 DEBUG - First user full _id:', uniqueUsers[0]._id);
      }
      
      return {
        userIds: uniqueUsers.map(user => user._id?.toString() || user._id),
        userCount: uniqueUsers.length,
        preview: uniqueUsers.slice(0, 10) // Return first 10 for preview
      };
    } catch (error) {
      console.error('Error calculating MongoDB segment:', error);
      throw error;
    }
  }

  /**
   * Build MongoDB match conditions from segment rules
   */
  private buildMongoConditions(rules: SegmentRule[]): any {
    if (rules.length === 0) {
      return {};
    }
    
    if (rules.length === 1) {
      const condition = this.buildSingleCondition(rules[0]);
      return condition || {};
    }
    
    // Build conditions with proper logical operators
    const conditions: any[] = [];
    const orGroups: any[] = [];
    let currentAndGroup: any[] = [];
    
    for (let i = 0; i < rules.length; i++) {
      const rule = rules[i];
      const condition = this.buildSingleCondition(rule);
      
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
   */
  private buildSingleCondition(rule: SegmentRule): any {
    const { field, operator, value } = rule;
    
    try {
      switch (field) {
        case "email":
          return this.buildStringCondition("email", operator, value);
          
        case "firstName":
          return this.buildStringCondition("firstName", operator, value);
          
        case "lastName":
          return this.buildStringCondition("lastName", operator, value);
          
        case "phone":
          return this.buildPhoneCondition(operator, value);
          
        case "age":
          return this.buildAgeCondition(operator, value);
          
        case "city":
          return this.buildStringCondition("address.city", operator, value);
          
        case "country":
          return this.buildCountryCondition(operator, value);
          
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
          // Use the actual registration date field: rawSFData.sfUser.creation_date
          // This field is stored as an ISO string in the all_users_v2 collection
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
      case "equals":
        return { [fieldPath]: value };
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
      case "equals":
        return { [fieldPath]: numValue };
      case "not_equals":
        return { [fieldPath]: { $ne: numValue } };
      case "greater_than":
        return { [fieldPath]: { $gt: numValue } };
      case "greater_than_or_equal":
        return { [fieldPath]: { $gte: numValue } };
      case "less_than":
        return { [fieldPath]: { $lt: numValue } };
      case "less_than_or_equal":
        return { [fieldPath]: { $lte: numValue } };
      default:
        return { [fieldPath]: numValue };
    }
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
      
      if (isRawSFData) {
        // For rawSFData, use string comparison (ISO date strings compare correctly)
        return {
          [fieldPath]: {
            $gte: value.from,
            $lte: value.to
          }
        };
      }
      
      const fromDate = new Date(value.from);
      const toDate = new Date(value.to);
      
      // Validate dates are valid
      if (isNaN(fromDate.getTime()) || isNaN(toDate.getTime())) {
        console.warn(`Invalid date values in range: from=${value.from}, to=${value.to}`);
        return null;
      }
      
      // Set time to start of day for fromDate and end of day for toDate
      fromDate.setHours(0, 0, 0, 0);
      toDate.setHours(23, 59, 59, 999);
      
      return {
        [fieldPath]: {
          $gte: fromDate,
          $lte: toDate
        }
      };
    }

    // For non-between operators, value should be a string or Date
    // If value is an object (e.g. leftover from "between"), reject it
    if (typeof value === 'object' && !(value instanceof Date)) {
      console.warn(`Invalid value type for operator "${operator}". Expected string or Date, got object:`, value);
      return null;
    }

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

  private buildBooleanCondition(fieldPath: string, operator: string, value: any): any {
    const boolValue = Boolean(value);
    switch (operator) {
      case "equals":
        return { [fieldPath]: boolValue };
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

  private buildCountryCondition(operator: string, value: any): any {
    // In all_users collection, country is already flattened at the top level
    return this.buildStringCondition("country", operator, value);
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
   * Checks both security.accountStatus and profileData.Active from Sitefinity
   */
  private buildActiveStatusCondition(operator: string, value: any): any {
    // Convert value to boolean (handle string "true"/"false", 1/0, etc)
    const isActive = value === true || value === 'true' || value === 1 || value === '1';
    
    if (operator === '=' || operator === 'equals') {
      if (isActive) {
        // Looking for active users:
        // - security.accountStatus = 'active' OR
        // - rawSFData.sitefinityProfile.profileData.Active is true/1
        return {
          $or: [
            { 'security.accountStatus': 'active' },
            { 'rawSFData.sitefinityProfile.profileData.Active': true },
            { 'rawSFData.sitefinityProfile.profileData.Active': 1 },
            { 'rawSFData.sitefinityProfile.profileData.Active': '1' },
            { 'metadata.customFields.Active': true },
            { 'metadata.customFields.Active': 1 },
            { 'metadata.customFields.Active': '1' }
          ]
        };
      } else {
        // Looking for inactive users:
        // - security.accountStatus = 'inactive' OR
        // - rawSFData.sitefinityProfile.profileData.Active is false/0
        return {
          $or: [
            { 'security.accountStatus': 'inactive' },
            { 'rawSFData.sitefinityProfile.profileData.Active': false },
            { 'rawSFData.sitefinityProfile.profileData.Active': 0 },
            { 'rawSFData.sitefinityProfile.profileData.Active': '0' },
            { 'metadata.customFields.Active': false },
            { 'metadata.customFields.Active': 0 },
            { 'metadata.customFields.Active': '0' }
          ]
        };
      }
    } else if (operator === '!=' || operator === 'not_equals') {
      // Opposite of above
      if (isActive) {
        // NOT active = inactive
        return {
          $or: [
            { 'security.accountStatus': 'inactive' },
            { 'rawSFData.sitefinityProfile.profileData.Active': false },
            { 'rawSFData.sitefinityProfile.profileData.Active': 0 },
            { 'rawSFData.sitefinityProfile.profileData.Active': '0' },
            { 'metadata.customFields.Active': false },
            { 'metadata.customFields.Active': 0 },
            { 'metadata.customFields.Active': '0' }
          ]
        };
      } else {
        // NOT inactive = active
        return {
          $or: [
            { 'security.accountStatus': 'active' },
            { 'rawSFData.sitefinityProfile.profileData.Active': true },
            { 'rawSFData.sitefinityProfile.profileData.Active': 1 },
            { 'rawSFData.sitefinityProfile.profileData.Active': '1' },
            { 'metadata.customFields.Active': true },
            { 'metadata.customFields.Active': 1 },
            { 'metadata.customFields.Active': '1' }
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