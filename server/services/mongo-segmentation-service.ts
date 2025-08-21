import { User as UserModel } from "../models/User";
import { connectToMongoDB } from "./mongodb";
import type { SegmentRule } from "@shared/schema";
import type { PipelineStage } from "mongoose";

export interface SegmentCalculationResult {
  userIds: string[];
  userCount: number;
  preview?: any[];
}

export class MongoSegmentationService {
  /**
   * Calculate segment users from MongoDB using aggregation pipeline
   */
  async calculateSegment(rules: SegmentRule[]): Promise<SegmentCalculationResult> {
    if (rules.length === 0) {
      return { userIds: [], userCount: 0 };
    }

    try {
      await connectToMongoDB();
      console.log(`🔍 Calculating segment with ${rules.length} rules using MongoDB aggregation`);
      
      // Build MongoDB aggregation pipeline
      const pipeline: PipelineStage[] = [];
      
      // Build match conditions from rules
      const matchConditions = this.buildMongoConditions(rules);
      
      if (Object.keys(matchConditions).length > 0) {
        pipeline.push({ $match: matchConditions });
      }
      
      // Project only needed fields
      pipeline.push({
        $project: {
          _id: 1,
          email: 1,
          firstName: 1,
          lastName: 1,
          phone: 1,
          preferences: 1,
          profile: 1,
          metadata: 1,
          "rawSFData.sitefinityProfile": 1
        }
      });
      
      // Execute aggregation
      const matchingUsers = await UserModel.aggregate(pipeline);
      
      console.log(`✅ Found ${matchingUsers.length} users matching segment criteria`);
      if (matchingUsers.length > 0) {
        console.log('Sample matched users:', matchingUsers.slice(0, 3).map(u => ({ 
          email: u.email, 
          firstName: u.firstName, 
          lastName: u.lastName 
        })));
      }
      
      const userIds = matchingUsers.map(user => user._id.toString()).filter(Boolean);
      
      return {
        userIds,
        userCount: userIds.length,
        preview: matchingUsers.slice(0, 10) // Return first 10 for preview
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
    const conditions: any[] = [];
    
    for (let i = 0; i < rules.length; i++) {
      const rule = rules[i];
      const condition = this.buildSingleCondition(rule);
      
      if (condition) {
        conditions.push(condition);
      }
    }
    
    if (conditions.length === 0) {
      return {};
    } else if (conditions.length === 1) {
      return conditions[0];
    } else {
      // Combine with AND logic by default
      return { $and: conditions };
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
          return this.buildDateCondition("createdAt", operator, value);
          
        // Enriched profile fields from Sitefinity
        case "enriched_company":
          return this.buildStringCondition("rawSFData.sitefinityProfile.company", operator, value);
          
        case "enriched_job_title":
          return this.buildStringCondition("rawSFData.sitefinityProfile.job_title", operator, value);
          
        case "enriched_nationality":
          return this.buildStringCondition("rawSFData.sitefinityProfile.nationality", operator, value);
          
        case "consent_email":
          return this.buildConsentCondition("email", operator, value);
          
        case "consent_sms":
          return this.buildConsentCondition("sms", operator, value);
          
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
          [fieldPath]: { $exists: true, $ne: null, $ne: "" }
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
    let dateValue: Date;
    if (typeof value === 'string') {
      dateValue = new Date(value);
    } else if (value instanceof Date) {
      dateValue = value;
    } else {
      return null;
    }

    switch (operator) {
      case "equals":
        return { [fieldPath]: dateValue };
      case "after":
        return { [fieldPath]: { $gt: dateValue } };
      case "before":
        return { [fieldPath]: { $lt: dateValue } };
      case "on_or_after":
        return { [fieldPath]: { $gte: dateValue } };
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

  private buildPhoneCondition(operator: string, value: any): any {
    const phoneCondition = this.buildStringCondition("phone", operator, value);
    const enrichedPhoneCondition = this.buildStringCondition("rawSFData.sitefinityProfile.phone", operator, value);
    
    if (operator === "is_not_empty") {
      return {
        $or: [
          phoneCondition,
          enrichedPhoneCondition
        ]
      };
    } else if (operator === "is_empty") {
      return {
        $and: [
          phoneCondition,
          enrichedPhoneCondition
        ]
      };
    } else {
      return {
        $or: [
          phoneCondition,
          enrichedPhoneCondition
        ]
      };
    }
  }

  private buildCountryCondition(operator: string, value: any): any {
    const addressCountryCondition = this.buildStringCondition("address.country", operator, value);
    const enrichedCountryCondition = this.buildStringCondition("rawSFData.sitefinityProfile.nationality", operator, value);
    
    return {
      $or: [
        addressCountryCondition,
        enrichedCountryCondition
      ]
    };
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
          { "rawSFData.sitefinityProfile.consent_email": boolValue },
          { "rawSFData.sitefinityProfile.consent": boolValue }
        ]
      };
      
      return operator === "not_equals" ? { $not: condition } : condition;
    } else if (consentType === "sms") {
      const condition = { "rawSFData.sitefinityProfile.consent_sms": boolValue };
      return operator === "not_equals" ? { $not: condition } : condition;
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
}

// Export singleton instance
export const mongoSegmentationService = new MongoSegmentationService();