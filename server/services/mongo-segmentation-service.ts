import { connectToMongoDB } from "./mongodb";
import type { SegmentRule } from "@shared/schema";
import type { PipelineStage } from "mongoose";
import { MongoClient, ObjectId } from "mongodb";
import { newsletterUserService } from "./newsletter-user-service";
import { OptOut } from "../models/OptOut";
import { Cart } from "../models/Cart";
import { UnknownUser } from "../models/UnknownUser";

const LOYALTY_COLLECTION = 'all_users_v2';
const NEWSLETTER_COLLECTION = 'all_users_newsletter';
const UNKNOWN_USERS_COLLECTION = 'unknown_users';

export interface SegmentCalculationResult {
  userIds: string[];
  userCount: number;
  loyaltyCount?: number;
  newsletterCount?: number;
  unknownCount?: number;
  preview?: any[];
}

export class MongoSegmentationService {
  // Currency conversion rates to EUR for lifetime value calculation
  private static CURRENCY_RATES_TO_EUR: Record<string, number> = {
    EUR: 1,
    RON: 0.20,
    RSD: 0.0085,
    HRK: 0.13,
    HUF: 0.0025,
    BGN: 0.51,
  };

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
      
      // Check if there's a source filter to limit which user types to query
      // Since ALL users are now in all_users_v2 with a userType field, we filter by userType
      const sourceRule = rules.find(r => r.field === 'source');
      let userTypeFilter: any = null; // null = query all types
      
      if (sourceRule) {
        const op = sourceRule.operator as string;
        const val = sourceRule.value;
        
        // Handle both symbol operators (=, !=) and word operators (equals, not_equals)
        if (op === '=' || op === 'equals') {
          // Equals: only query the specified userType
          userTypeFilter = { userType: val };
        } else if (op === '!=' || op === 'not_equals') {
          // Not equals: exclude the specified userType
          userTypeFilter = { userType: { $ne: val } };
        }
      }
      
      // Check if excludeOptouts rule is present
      const excludeOptoutsRule = rules.find(r => r.field === 'excludeOptouts');
      let optoutEmails: string[] = [];
      
      if (excludeOptoutsRule) {
        const val = excludeOptoutsRule.value;
        const shouldExclude = val === 'true' || val === '1' || val === 1 || (typeof val === 'boolean' && val === true);
        if (shouldExclude) {
          console.log('🚫 Loading opt-out emails to exclude from segment...');
          const optouts = await OptOut.find({}, { email: 1 }).lean();
          optoutEmails = optouts.map(o => o.email.toLowerCase());
          console.log(`🚫 Found ${optoutEmails.length} opt-out emails to exclude`);
        }
      }
      
      // Filter out source, excludeOptouts, cart-related, and opt-out rules from conditions (handled separately)
      // NOTE: lifetimeValue now uses activity.totalSpentEur stored on user documents
      const cartFields = ['hasAbandonedCart', 'abandonedCartValue', 'abandonedCartAgeHours'];
      const optOutFields = ['optOutSource', 'optedOutAt', 'isOptedOut'];
      const nonSpecialRules = rules.filter(r => 
        r.field !== 'source' && 
        r.field !== 'excludeOptouts' && 
        !cartFields.includes(r.field) &&
        !optOutFields.includes(r.field)
      );
      const cartRules = rules.filter(r => cartFields.includes(r.field));
      const optOutRules = rules.filter(r => optOutFields.includes(r.field));
      
      // Build match conditions - now using single collection approach
      // Since all users are in all_users_v2, we just need one set of conditions
      const baseConditions = this.buildMongoConditions(nonSpecialRules, 'loyalty');
      
      // Handle cart-related rules by querying the carts collection
      let cartEmailFilter: any = null;
      if (cartRules.length > 0) {
        console.log(`🛒 Processing ${cartRules.length} cart-related rules`);
        
        // Build cart conditions from the rules
        const cartConditions: any[] = [];
        let invertCartMatch = false; // For "hasAbandonedCart = false"
        
        for (const rule of cartRules) {
          const condition = this.buildSingleCondition(rule, 'loyalty');
          if (condition && condition.__cartCondition) {
            if (condition.__cartCondition.type === 'hasAbandonedCart' && !condition.__cartCondition.hasAbandoned) {
              invertCartMatch = true;
            } else {
              cartConditions.push(condition.__cartCondition);
            }
          }
        }
        
        // Get emails with matching abandoned carts
        if (cartConditions.length > 0 || invertCartMatch) {
          const abandonedCartEmails = await this.getAbandonedCartEmails(
            cartConditions.length > 0 ? cartConditions : [{ type: 'hasAbandonedCart', hasAbandoned: true }]
          );
          
          if (invertCartMatch) {
            // For "hasAbandonedCart = false", we need to EXCLUDE these emails
            if (abandonedCartEmails.size > 0) {
              cartEmailFilter = { emailLower: { $nin: Array.from(abandonedCartEmails) } };
            }
          } else {
            // For positive cart matches, include only these emails
            if (abandonedCartEmails.size > 0) {
              cartEmailFilter = { emailLower: { $in: Array.from(abandonedCartEmails) } };
            } else {
              // No matching carts found, close client and return empty result
              console.log('🛒 No users found with matching abandoned carts');
              await client.close();
              return { userIds: [], userCount: 0, loyaltyCount: 0, newsletterCount: 0 };
            }
          }
        }
      }
      
      // NOTE: Cart rules are combined with AND semantics. For OR-based segments
      // (e.g., "hasAbandonedCart = true OR lifetimeValue > 100"), create separate
      // segments and merge results externally.
      
      // Handle opt-out related rules by querying the optouts collection
      let optOutEmailFilter: any = null;
      if (optOutRules.length > 0) {
        console.log(`📧 Processing ${optOutRules.length} opt-out related rules`);
        
        // Build opt-out conditions from the rules
        const optOutConditions: any[] = [];
        let invertOptOutMatch = false; // For "isOptedOut = false"
        
        for (const rule of optOutRules) {
          const condition = this.buildSingleCondition(rule, 'loyalty');
          if (condition && condition.__optOutCondition) {
            if (condition.__optOutCondition.type === 'isOptedOut' && !condition.__optOutCondition.isOptedOut) {
              invertOptOutMatch = true;
            } else {
              optOutConditions.push(condition.__optOutCondition);
            }
          }
        }
        
        // Get emails with matching opt-out conditions
        if (optOutConditions.length > 0 || invertOptOutMatch) {
          const optOutEmails = await this.getOptOutMatchingEmails(
            optOutConditions.length > 0 ? optOutConditions : [{ type: 'isOptedOut', isOptedOut: true }]
          );
          
          if (invertOptOutMatch) {
            // For "isOptedOut = false", we need to EXCLUDE these emails
            if (optOutEmails.size > 0) {
              optOutEmailFilter = { emailLower: { $nin: Array.from(optOutEmails) } };
            }
          } else {
            // For positive opt-out matches, include only these emails
            if (optOutEmails.size > 0) {
              optOutEmailFilter = { emailLower: { $in: Array.from(optOutEmails) } };
            } else {
              // No matching opt-outs found, close client and return empty result
              console.log('📧 No users found with matching opt-out conditions');
              await client.close();
              return { userIds: [], userCount: 0, loyaltyCount: 0, newsletterCount: 0 };
            }
          }
        }
      }
      
      // Combine base conditions with userType filter and cart filter
      let finalConditions: any = baseConditions;
      
      // Build array of conditions to combine
      const conditionsToMerge: any[] = [];
      if (Object.keys(baseConditions).length > 0) {
        conditionsToMerge.push(baseConditions);
      }
      if (userTypeFilter) {
        conditionsToMerge.push(userTypeFilter);
      }
      if (cartEmailFilter) {
        conditionsToMerge.push(cartEmailFilter);
      }
      if (optOutEmailFilter) {
        conditionsToMerge.push(optOutEmailFilter);
      }
      
      // Combine all conditions
      if (conditionsToMerge.length > 1) {
        finalConditions = { $and: conditionsToMerge };
      } else if (conditionsToMerge.length === 1) {
        finalConditions = conditionsToMerge[0];
      } else {
        finalConditions = {};
      }
      
      console.log('📋 Final conditions:', JSON.stringify(finalConditions).substring(0, 500));
      console.log(`📋 UserType filter: ${userTypeFilter ? JSON.stringify(userTypeFilter) : 'none (all users)'}`);
      
      // Build aggregation pipeline - query all_users_v2 which contains ALL users
      const pipeline: any[] = [];
      if (Object.keys(finalConditions).length > 0) {
        pipeline.push({ $match: finalConditions });
      }
      
      pipeline.push({
        $project: {
          _id: 1, email: 1, emailLower: 1, userType: 1,
          firstName: '$profile.firstName', lastName: '$profile.lastName',
          phone: '$contact.phone', country: '$address.country',
          consent_email: '$consents.consent_email', consent_sms: '$consents.consent_sms',
          lifetimeValueEur: '$activity.totalSpentEur'
        }
      });
      
      // Log query execution plan to verify index usage (if DEBUG_SEGMENT_QUERIES is set)
      if (process.env.DEBUG_SEGMENT_QUERIES === 'true' && Object.keys(finalConditions).length > 0) {
        try {
          const explainResult = await usersDB.collection(LOYALTY_COLLECTION)
            .aggregate([{ $match: finalConditions }])
            .explain();
          
          // Parse explain result - structure varies by MongoDB version
          const stages = (explainResult as any)?.stages;
          const queryPlanner = stages?.[0]?.$cursor?.queryPlanner || (explainResult as any)?.queryPlanner;
          const winningPlan = queryPlanner?.winningPlan;
          const inputStage = winningPlan?.inputStage || winningPlan?.queryPlan?.inputStage;
          const stage = inputStage?.stage || winningPlan?.stage || winningPlan?.queryPlan?.stage || 'UNKNOWN';
          const indexName = inputStage?.indexName || winningPlan?.indexName || inputStage?.keyPattern;
          
          console.log(`📊 Query Plan: stage=${stage}, indexUsed=${indexName ? JSON.stringify(indexName) : 'NONE (COLLSCAN)'}`);
          if (stage === 'COLLSCAN') {
            console.warn('⚠️ WARNING: Collection scan detected! Consider adding indexes for these conditions:', 
              JSON.stringify(finalConditions).substring(0, 300));
          }
        } catch (explainError: any) {
          console.log('Could not run explain:', explainError?.message || explainError);
        }
      }
      
      let matchingUsers = await usersDB.collection(LOYALTY_COLLECTION)
        .aggregate(pipeline).toArray();

      // Deduplicate by email lower to prevent multiple entries for the same user
      const seenEmails = new Set();
      matchingUsers = matchingUsers.filter(u => {
        const emailKey = (u.emailLower || u.email || "").toLowerCase();
        if (!emailKey || seenEmails.has(emailKey)) return false;
        seenEmails.add(emailKey);
        return true;
      });

      // Filter out opt-out emails if excludeOptouts rule is enabled
      if (optoutEmails.length > 0) {
        const optoutSet = new Set(optoutEmails);
        const beforeCount = matchingUsers.length;
        matchingUsers = matchingUsers.filter(u => {
          const userEmail = (u.email || u.emailLower || '').toLowerCase();
          return !optoutSet.has(userEmail);
        });
        console.log(`🚫 Excluded ${beforeCount - matchingUsers.length} opt-out users from ${beforeCount} total`);
      }
      
      // If cart rules are present OR userType is specifically 'unknown', include unknown users
      let unknownUsers: any[] = [];
      const isUnknownTypeRequested = userTypeFilter?.userType === 'unknown';
      
      console.log(`🔍 Unknown users check: cartEmailFilter exists=${!!cartEmailFilter}, isUnknownTypeRequested=${isUnknownTypeRequested}`);
      
      // Query unknown users if: 
      // 1. Cart rules with email filter exist, OR
      // 2. userType='unknown' is specifically requested
      if ((cartEmailFilter && cartEmailFilter.emailLower?.$in) || isUnknownTypeRequested) {
        let unknownEmailFilter: any = {};
        
        if (cartEmailFilter && cartEmailFilter.emailLower?.$in) {
          const cartEmails = cartEmailFilter.emailLower.$in as string[];
          // Find unknown users whose emails are in the cart filter but NOT already in matchingUsers
          const existingEmails = new Set(matchingUsers.map(u => (u.emailLower || u.email || '').toLowerCase()));
          const unmatchedCartEmails = cartEmails.filter(e => !existingEmails.has(e));
          console.log(`🔍 Cart emails: ${cartEmails.length}, Existing in loyalty: ${existingEmails.size}, Unmatched: ${unmatchedCartEmails.length}`);
          console.log(`🔍 Unmatched emails: ${unmatchedCartEmails.join(', ')}`);
          if (unmatchedCartEmails.length > 0) {
            unknownEmailFilter = { emailLower: { $in: unmatchedCartEmails } };
          }
        }
        
        // If only userType='unknown' is requested (no cart filter), fetch all unknown users
        const shouldFetchAll = isUnknownTypeRequested && !cartEmailFilter;
        
        console.log(`🔍 shouldFetchAll=${shouldFetchAll}, unknownEmailFilter keys=${Object.keys(unknownEmailFilter).length}`);
        
        if (shouldFetchAll || Object.keys(unknownEmailFilter).length > 0) {
          // Build query filter for unknown users, applying relevant segment rules
          const queryFilter: any = Object.keys(unknownEmailFilter).length > 0 ? { ...unknownEmailFilter } : {};
          
          // Apply applicable filters from segment rules to unknown users
          // Map field names from loyalty schema to unknown_users schema
          for (const rule of nonSpecialRules) {
            if (rule.field === 'country') {
              // Map address.country to just country for unknown users
              const op = rule.operator;
              const val = rule.value;
              if (op === '=' || op === 'equals') {
                queryFilter.country = val;
              } else if (op === '!=' || op === 'not_equals') {
                queryFilter.country = { $ne: val };
              } else if (op === 'in' && Array.isArray(val)) {
                queryFilter.country = { $in: val };
              } else if (op === 'not_in' && Array.isArray(val)) {
                queryFilter.country = { $nin: val };
              }
            }
            // Add other mappable fields as needed (email, currency, etc.)
            if (rule.field === 'currency') {
              const op = rule.operator;
              const val = rule.value;
              if (op === '=' || op === 'equals') {
                queryFilter.currency = val;
              } else if (op === '!=' || op === 'not_equals') {
                queryFilter.currency = { $ne: val };
              }
            }
          }
          
          console.log(`🔍 Unknown users query filter: ${JSON.stringify(queryFilter)}`);
          
          const unknownUsersFromDb = await UnknownUser.find(
            queryFilter,
            { _id: 1, email: 1, emailLower: 1, source: 1, country: 1, currency: 1, firstSeenAt: 1, lastSeenAt: 1 }
          ).lean();
          
          console.log(`🔍 Unknown users query returned: ${unknownUsersFromDb.length} users`);
          
          unknownUsers = unknownUsersFromDb.map(u => ({
            _id: u._id,
            email: u.email,
            emailLower: u.emailLower,
            userType: 'unknown',
            country: u.country,
            source: u.source,
            firstSeenAt: u.firstSeenAt,
            lastSeenAt: u.lastSeenAt
          }));
          
          // Filter out opt-outs from unknown users too
          if (optoutEmails.length > 0) {
            const optoutSet = new Set(optoutEmails);
            unknownUsers = unknownUsers.filter(u => !optoutSet.has(u.emailLower));
          }
          
          // Add unknown users to matching users and update seenEmails
          for (const u of unknownUsers) {
            if (!seenEmails.has(u.emailLower)) {
              matchingUsers.push(u);
              seenEmails.add(u.emailLower);
            }
          }
          
          const logSource = isUnknownTypeRequested && !cartEmailFilter ? 'unknown_users collection' : 'abandoned carts';
          console.log(`👤 Added ${unknownUsers.length} unknown users from ${logSource}`);
        }
      }
      
      // Count by userType
      const loyaltyCount = matchingUsers.filter(u => u.userType === 'loyalty').length;
      const newsletterCount = matchingUsers.filter(u => u.userType === 'newsletter').length;
      const unknownCount = matchingUsers.filter(u => u.userType === 'unknown').length;
      
      console.log(`✅ Found ${matchingUsers.length} users (${loyaltyCount} loyalty + ${newsletterCount} newsletter + ${unknownCount} unknown)`);
      
      await client.close();
      
      // Add _source field for compatibility
      const usersWithSource = matchingUsers.map((user: any) => ({
        ...user,
        _id: typeof user._id === 'string' ? user._id : user._id?.toString(),
        _source: user.userType
      }));
      
      if (usersWithSource.length > 0) {
        console.log('Sample matched users:', usersWithSource.slice(0, 3).map((u: any) => ({ 
          _id: u._id, email: u.email, userType: u.userType, lifetimeValueEur: u.lifetimeValueEur 
        })));
      }
      
      return {
        userIds: usersWithSource.map(user => user._id?.toString() || user._id),
        userCount: usersWithSource.length,
        loyaltyCount,
        newsletterCount,
        unknownCount,
        preview: usersWithSource.slice(0, 10)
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
          
        case "totalSpent":
          return this.buildNumberCondition("activity.totalSpent", operator, value);
          
        case "lastPurchase":
          return this.buildDateCondition("activity.lastPurchaseDate", operator, value);
          
        case "registeredAt":
        case "createdAt":
          // Since all users are in the same collection, we need to match BOTH field paths
          // Loyalty: rawSFData.sfUser.creation_date (ISO string)
          // Newsletter: security.registrationDate (from "Date Created" CSV field)
          return this.buildCreatedAtCondition(operator, value);
          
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
          // Use the unified consent builder that checks all paths including Enhanced V2 schema
          return this.buildConsentCondition("email", operator, value);
          
        case "newConsent":
          return this.buildConsentBooleanCondition("rawSFData.sitefinityProfile.profileData.NewConsent", operator, value);
          
        case "kvizConsent":
          return this.buildConsentBooleanCondition("rawSFData.sitefinityProfile.profileData.KvizConsent", operator, value);
          
        case "active":
          // Filter by Active/Aktiv status from Sitefinity profile
          // Check both security.accountStatus and profileData.Active
          return this.buildActiveStatusCondition(operator, value);
          
        case "lifetimeValue":
          // Filter by lifetime value (total spent in EUR from pixel orders)
          // Uses pre-calculated EUR value stored on user documents during generation
          return this.buildNumberCondition("activity.totalSpentEur", operator, value);
          
        // Pixel order / purchase-based fields
        case "spent30Days":
          return this.buildNumberCondition("activity.spent30Days", operator, value);
          
        case "spent90Days":
          return this.buildNumberCondition("activity.spent90Days", operator, value);
          
        case "spent365Days":
          return this.buildNumberCondition("activity.spent365Days", operator, value);
          
        case "orders30Days":
          return this.buildNumberCondition("activity.orders30Days", operator, value);
          
        case "orders90Days":
          return this.buildNumberCondition("activity.orders90Days", operator, value);
          
        case "lastOrderDaysAgo":
          return this.buildNumberCondition("activity.lastOrderDaysAgo", operator, value);
          
        case "averageOrderValue":
          return this.buildNumberCondition("activity.averageOrderValueEur", operator, value);
          
        case "totalPurchases":
          return this.buildNumberCondition("activity.totalPurchases", operator, value);
          
        case "hasPurchased":
          return this.buildHasPurchasedCondition(operator, value);
          
        case "usedCoupon":
          return this.buildBooleanCondition("activity.usedCoupon", operator, value);
          
        case "couponCode":
          return this.buildCouponCodeCondition(operator, value);
          
        case "birthday":
          return this.buildBirthdayCondition(operator, value);
          
        // Abandoned cart fields - these use special handling with cart collection lookup
        case "hasAbandonedCart":
          return this.buildHasAbandonedCartCondition(operator, value);
          
        case "abandonedCartValue":
          return this.buildAbandonedCartValueCondition(operator, value);
          
        case "abandonedCartAgeHours":
          return this.buildAbandonedCartAgeCondition(operator, value);
          
        // Opt-out fields - these use special handling with opt-out collection lookup
        case "optOutSource":
          return { __optOutCondition: { type: 'optOutSource', operator, value } };
          
        case "optedOutAt":
          return { __optOutCondition: { type: 'optedOutAt', operator, value } };
          
        case "isOptedOut":
          const isOptedOut = value === 'true' || value === '1' || value === 1 || (typeof value === 'boolean' && value === true);
          return { __optOutCondition: { type: 'isOptedOut', isOptedOut } };
          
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
   * Check if value is a date variable and resolve it, otherwise return original
   */
  private resolveDateVariableIfNeeded(value: any): any {
    const dateVariables = ['TODAY', 'TOMORROW', 'YESTERDAY', 'IN_7_DAYS', 'IN_30_DAYS', 'DAYS_AGO_7', 'DAYS_AGO_30'];
    if (typeof value === 'string' && dateVariables.includes(value)) {
      const resolved = this.resolveDateVariable(value);
      console.log(`📅 Resolved date variable ${value} to ${resolved.toISOString().split('T')[0]}`);
      return resolved;
    }
    return value;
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
    
    // Resolve date variables (TODAY, TOMORROW, etc.) to actual dates
    const resolvedValue = this.resolveDateVariableIfNeeded(value);
    
    // Handle "between" operator for date ranges
    if (operator === 'between') {
      // Validate that value is an object with from/to fields
      if (typeof resolvedValue !== 'object' || !resolvedValue.from || !resolvedValue.to) {
        console.warn(`Invalid date range for "between" operator. Expected {from, to}, got:`, resolvedValue);
        return null;
      }
      
      // Resolve date variables in from/to fields
      const resolvedFrom = this.resolveDateVariableIfNeeded(resolvedValue.from);
      const resolvedTo = this.resolveDateVariableIfNeeded(resolvedValue.to);
      
      // Normalize dates to YYYY-MM-DD
      const fromDate = this.normalizeDateToYYYYMMDD(resolvedFrom);
      const toDate = this.normalizeDateToYYYYMMDD(resolvedTo);
      
      if (!fromDate || !toDate) {
        console.warn(`Invalid date values in range: from=${resolvedValue.from}, to=${resolvedValue.to}`);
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
      const fromDateObj = resolvedFrom instanceof Date ? resolvedFrom : new Date(resolvedFrom);
      const toDateObj = resolvedTo instanceof Date ? resolvedTo : new Date(resolvedTo);
      
      // Validate dates are valid
      if (isNaN(fromDateObj.getTime()) || isNaN(toDateObj.getTime())) {
        console.warn(`Invalid date values in range: from=${resolvedValue.from}, to=${resolvedValue.to}`);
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

    // For non-between operators, resolvedValue should be a string or Date
    // If resolvedValue is an object (e.g. leftover from "between"), reject it
    if (typeof resolvedValue === 'object' && !(resolvedValue instanceof Date)) {
      console.warn(`Invalid value type for operator "${operator}". Expected string or Date, got object:`, resolvedValue);
      return null;
    }

    // Normalize to YYYY-MM-DD format, handling ISO timestamps and other formats
    const dateStr = this.normalizeDateToYYYYMMDD(resolvedValue);
    if (!dateStr) {
      console.warn(`Unable to normalize date value: ${resolvedValue}`);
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
    if (resolvedValue instanceof Date) {
      dateValue = resolvedValue;
    } else if (typeof resolvedValue === 'string') {
      dateValue = new Date(resolvedValue);
      // Validate date is valid
      if (isNaN(dateValue.getTime())) {
        console.warn(`Invalid date string: ${resolvedValue}`);
        return null;
      }
    } else {
      console.warn(`Invalid value type for date condition:`, resolvedValue);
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
   * Build createdAt condition that works for BOTH loyalty and newsletter users
   * Loyalty: rawSFData.sfUser.creation_date (ISO string like "2023-11-20T12:03:59.000Z")
   * Newsletter (ActiveCampaign): metadata.customFields.Date Created (string like "2023-11-20 12:03:59")
   * Newsletter (Sitefinity): metadata.submittedOn (Date object)
   */
  private buildCreatedAtCondition(operator: string, value: any): any {
    // Build conditions for all field paths and combine with $or
    // Note: metadata.createdAt is CDP import date, NOT original registration - don't use it
    const loyaltyCondition = this.buildDateCondition("rawSFData.sfUser.creation_date", operator, value);
    const acNewsletterCondition = this.buildNewsletterDateCondition(operator, value);
    const sfNewsletterCondition = this.buildSitefinityNewsletterDateCondition(operator, value);
    
    const conditions: any[] = [];
    if (loyaltyCondition) conditions.push(loyaltyCondition);
    if (acNewsletterCondition) conditions.push(acNewsletterCondition);
    if (sfNewsletterCondition) conditions.push(sfNewsletterCondition);
    
    if (conditions.length === 0) {
      return null;
    }
    if (conditions.length === 1) {
      return conditions[0];
    }
    
    // Combine with $or to match users from any source
    return { $or: conditions };
  }
  
  /**
   * Build date condition for ISO string fields (stored as "2025-12-31T11:34:42.586Z")
   * Uses string comparison since these are stored as strings not Date objects
   */
  private buildISOStringDateCondition(fieldPath: string, operator: string, value: any): any {
    // Resolve date variables (TODAY, TOMORROW, etc.) to actual dates
    const resolvedValue = this.resolveDateVariableIfNeeded(value);
    
    // Handle "between" operator for date ranges
    if (operator === 'between') {
      if (typeof resolvedValue !== 'object' || !resolvedValue.from || !resolvedValue.to) {
        return null;
      }
      
      const resolvedFrom = this.resolveDateVariableIfNeeded(resolvedValue.from);
      const resolvedTo = this.resolveDateVariableIfNeeded(resolvedValue.to);
      
      const fromDate = new Date(resolvedFrom);
      const toDate = new Date(resolvedTo);
      toDate.setHours(23, 59, 59, 999);
      
      if (isNaN(fromDate.getTime()) || isNaN(toDate.getTime())) {
        return null;
      }
      
      return {
        [fieldPath]: {
          $gte: fromDate.toISOString(),
          $lte: toDate.toISOString()
        }
      };
    }
    
    // Convert to ISO string for comparison
    let dateStr: string;
    if (resolvedValue instanceof Date) {
      dateStr = resolvedValue.toISOString().split('T')[0];
    } else if (typeof resolvedValue === 'string') {
      const parsed = new Date(resolvedValue);
      if (isNaN(parsed.getTime())) {
        return null;
      }
      dateStr = resolvedValue.split('T')[0]; // Get YYYY-MM-DD part
    } else {
      return null;
    }
    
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

  /**
   * Build date condition for Sitefinity newsletter users
   * Sitefinity dates are stored in "metadata.submittedOn" as ISO strings like "2025-12-06T12:42:47.063Z"
   */
  private buildSitefinityNewsletterDateCondition(operator: string, value: any): any {
    const fieldPath = 'metadata.submittedOn';
    
    // Resolve date variables (TODAY, TOMORROW, etc.) to actual dates
    const resolvedValue = this.resolveDateVariableIfNeeded(value);
    
    // Handle "between" operator for date ranges
    if (operator === 'between') {
      if (typeof resolvedValue !== 'object' || !resolvedValue.from || !resolvedValue.to) {
        console.warn(`Invalid date range for "between" operator. Expected {from, to}, got:`, resolvedValue);
        return null;
      }
      
      const resolvedFrom = this.resolveDateVariableIfNeeded(resolvedValue.from);
      const resolvedTo = this.resolveDateVariableIfNeeded(resolvedValue.to);
      
      const fromDate = new Date(resolvedFrom);
      const toDate = new Date(resolvedTo);
      toDate.setHours(23, 59, 59, 999);
      
      if (isNaN(fromDate.getTime()) || isNaN(toDate.getTime())) {
        console.warn(`Invalid date values in range: from=${resolvedValue.from}, to=${resolvedValue.to}`);
        return null;
      }
      
      // Use ISO string comparison for string dates
      const fromStr = fromDate.toISOString();
      const toStr = toDate.toISOString();
      
      return {
        [fieldPath]: {
          $gte: fromStr,
          $lte: toStr
        }
      };
    }
    
    // For non-between operators
    const dateValue = new Date(resolvedValue);
    if (isNaN(dateValue.getTime())) {
      console.warn(`Invalid date value: ${resolvedValue}`);
      return null;
    }
    
    // Use ISO string comparison for string dates
    switch (operator) {
      case "=":
      case "equals":
        // Match entire day using string prefix
        const datePrefix = dateValue.toISOString().substring(0, 10); // "YYYY-MM-DD"
        return { [fieldPath]: { $regex: `^${datePrefix}` } };
      case "!=":
      case "not_equals":
        const datePrefixNe = dateValue.toISOString().substring(0, 10);
        return { [fieldPath]: { $not: { $regex: `^${datePrefixNe}` } } };
      case ">":
      case "after":
        const nextDay = new Date(dateValue);
        nextDay.setDate(nextDay.getDate() + 1);
        nextDay.setHours(0, 0, 0, 0);
        return { [fieldPath]: { $gte: nextDay.toISOString() } };
      case "<":
      case "before":
        dateValue.setHours(0, 0, 0, 0);
        return { [fieldPath]: { $lt: dateValue.toISOString() } };
      case ">=":
      case "on_or_after":
        dateValue.setHours(0, 0, 0, 0);
        return { [fieldPath]: { $gte: dateValue.toISOString() } };
      case "<=":
      case "on_or_before":
        const endOfDay = new Date(dateValue);
        endOfDay.setHours(23, 59, 59, 999);
        return { [fieldPath]: { $lte: endOfDay.toISOString() } };
      default:
        return { [fieldPath]: dateValue.toISOString() };
    }
  }

  /**
   * Build date condition for newsletter users
   * Newsletter dates are stored in "metadata.customFields.Date Created" as strings like "2023-11-20 12:03:59"
   */
  private buildNewsletterDateCondition(operator: string, value: any): any {
    // Newsletter dates use metadata.customFields["Date Created"] field
    const fieldPath = 'metadata.customFields.Date Created';
    
    // Resolve date variables (TODAY, TOMORROW, etc.) to actual dates
    const resolvedValue = this.resolveDateVariableIfNeeded(value);
    
    // Handle "between" operator for date ranges
    if (operator === 'between') {
      if (typeof resolvedValue !== 'object' || !resolvedValue.from || !resolvedValue.to) {
        console.warn(`Invalid date range for "between" operator. Expected {from, to}, got:`, resolvedValue);
        return null;
      }
      
      // Resolve date variables in from/to fields
      const resolvedFrom = this.resolveDateVariableIfNeeded(resolvedValue.from);
      const resolvedTo = this.resolveDateVariableIfNeeded(resolvedValue.to);
      
      // Normalize dates to YYYY-MM-DD
      const fromDate = this.normalizeDateToYYYYMMDD(resolvedFrom);
      const toDate = this.normalizeDateToYYYYMMDD(resolvedTo);
      
      if (!fromDate || !toDate) {
        console.warn(`Invalid date values in range: from=${resolvedValue.from}, to=${resolvedValue.to}`);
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
    if (typeof resolvedValue === 'object' && !(resolvedValue instanceof Date)) {
      console.warn(`Invalid value type for operator "${operator}". Expected string or Date, got object:`, resolvedValue);
      return null;
    }
    
    // Normalize to YYYY-MM-DD format, handling ISO timestamps and other formats
    const dateStr = this.normalizeDateToYYYYMMDD(resolvedValue);
    if (!dateStr) {
      console.warn(`Unable to normalize newsletter date value: ${resolvedValue}`);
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

  private buildHasPurchasedCondition(operator: string, value: any): any {
    const boolValue = value === "0" || value === 0 || value === false || value === "false" ? false : Boolean(value);
    const hasPurchased = boolValue;
    
    switch (operator) {
      case "=":
      case "equals":
        if (hasPurchased) {
          return { "activity.totalPurchases": { $gt: 0 } };
        } else {
          return { $or: [
            { "activity.totalPurchases": { $exists: false } },
            { "activity.totalPurchases": 0 },
            { "activity.totalPurchases": null }
          ]};
        }
      case "!=":
      case "not_equals":
        if (hasPurchased) {
          return { $or: [
            { "activity.totalPurchases": { $exists: false } },
            { "activity.totalPurchases": 0 },
            { "activity.totalPurchases": null }
          ]};
        } else {
          return { "activity.totalPurchases": { $gt: 0 } };
        }
      default:
        return hasPurchased 
          ? { "activity.totalPurchases": { $gt: 0 } }
          : { "activity.totalPurchases": 0 };
    }
  }

  private buildCouponCodeCondition(operator: string, value: any): any {
    const fieldPath = "activity.couponCodes";
    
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
      default:
        return { [fieldPath]: value };
    }
  }

  /**
   * Build condition for hasAbandonedCart field
   * This queries the carts collection and returns an emailLower filter
   */
  private buildHasAbandonedCartCondition(operator: string, value: any): any {
    const boolValue = value === "0" || value === 0 || value === false || value === "false" ? false : Boolean(value);
    const hasAbandoned = boolValue;
    
    // This is a special marker that will be handled in calculateSegment
    // The actual cart lookup happens during segment calculation
    switch (operator) {
      case "=":
      case "equals":
        return { __cartCondition: { type: 'hasAbandonedCart', hasAbandoned } };
      case "!=":
      case "not_equals":
        return { __cartCondition: { type: 'hasAbandonedCart', hasAbandoned: !hasAbandoned } };
      default:
        return { __cartCondition: { type: 'hasAbandonedCart', hasAbandoned } };
    }
  }

  /**
   * Build condition for abandonedCartValue field
   * Filters users based on the total value of their abandoned cart
   */
  private buildAbandonedCartValueCondition(operator: string, value: any): any {
    const numValue = Number(value);
    
    // Map operator to MongoDB comparison
    let comparison: any;
    switch (operator) {
      case "=":
      case "equals":
        comparison = { $eq: numValue };
        break;
      case "!=":
      case "not_equals":
        comparison = { $ne: numValue };
        break;
      case ">":
      case "greater_than":
        comparison = { $gt: numValue };
        break;
      case ">=":
      case "greater_than_or_equal":
        comparison = { $gte: numValue };
        break;
      case "<":
      case "less_than":
        comparison = { $lt: numValue };
        break;
      case "<=":
      case "less_than_or_equal":
        comparison = { $lte: numValue };
        break;
      default:
        comparison = { $eq: numValue };
    }
    
    return { __cartCondition: { type: 'abandonedCartValue', comparison } };
  }

  /**
   * Build condition for abandonedCartAgeHours field
   * Filters users based on how long ago their cart was abandoned (in hours)
   */
  private buildAbandonedCartAgeCondition(operator: string, value: any): any {
    const numValue = Number(value);
    
    // Map operator to MongoDB comparison
    let comparison: any;
    switch (operator) {
      case "=":
      case "equals":
        comparison = { $eq: numValue };
        break;
      case "!=":
      case "not_equals":
        comparison = { $ne: numValue };
        break;
      case ">":
      case "greater_than":
        comparison = { $gt: numValue };
        break;
      case ">=":
      case "greater_than_or_equal":
        comparison = { $gte: numValue };
        break;
      case "<":
      case "less_than":
        comparison = { $lt: numValue };
        break;
      case "<=":
      case "less_than_or_equal":
        comparison = { $lte: numValue };
        break;
      default:
        comparison = { $eq: numValue };
    }
    
    return { __cartCondition: { type: 'abandonedCartAgeHours', comparison } };
  }

  /**
   * Get emails with abandoned carts matching the specified conditions
   * This is used during segment calculation
   */
  async getAbandonedCartEmails(conditions: any[]): Promise<Set<string>> {
    const emails = new Set<string>();
    
    if (conditions.length === 0) {
      return emails;
    }
    
    try {
      // Build cart query from conditions
      let cartQuery: any = { status: 'abandoned', emailLower: { $exists: true, $ne: null } };
      
      for (const condition of conditions) {
        if (condition.type === 'hasAbandonedCart') {
          // hasAbandonedCart is handled by the base query (status: 'abandoned')
          // If hasAbandoned is false, we'll invert the result in the caller
        } else if (condition.type === 'abandonedCartValue') {
          cartQuery.cartTotal = condition.comparison;
        } else if (condition.type === 'abandonedCartAgeHours') {
          // Calculate the time threshold based on hours
          // For "greater_than X hours", we want carts older than X hours ago
          const now = Date.now();
          
          if (condition.comparison.$gt !== undefined) {
            // Older than X hours = updatedAt < (now - X hours)
            const cutoff = new Date(now - condition.comparison.$gt * 60 * 60 * 1000);
            cartQuery.updatedAt = { $lt: cutoff };
          } else if (condition.comparison.$gte !== undefined) {
            const cutoff = new Date(now - condition.comparison.$gte * 60 * 60 * 1000);
            cartQuery.updatedAt = { $lte: cutoff };
          } else if (condition.comparison.$lt !== undefined) {
            // Younger than X hours = updatedAt > (now - X hours)
            const cutoff = new Date(now - condition.comparison.$lt * 60 * 60 * 1000);
            cartQuery.updatedAt = { $gt: cutoff };
          } else if (condition.comparison.$lte !== undefined) {
            const cutoff = new Date(now - condition.comparison.$lte * 60 * 60 * 1000);
            cartQuery.updatedAt = { $gte: cutoff };
          } else if (condition.comparison.$eq !== undefined) {
            // Approximately X hours old (within the same hour)
            const lowerBound = new Date(now - (condition.comparison.$eq + 1) * 60 * 60 * 1000);
            const upperBound = new Date(now - condition.comparison.$eq * 60 * 60 * 1000);
            cartQuery.updatedAt = { $gte: lowerBound, $lt: upperBound };
          }
        }
      }
      
      console.log(`🛒 Querying abandoned carts with:`, JSON.stringify(cartQuery));
      
      const carts = await Cart.find(cartQuery, { emailLower: 1 }).lean();
      
      for (const cart of carts) {
        if (cart.emailLower) {
          emails.add(cart.emailLower);
        }
      }
      
      console.log(`🛒 Found ${emails.size} users with matching abandoned carts`);
      
    } catch (error) {
      console.error('Error querying abandoned carts:', error);
    }
    
    return emails;
  }

  /**
   * Get emails from opt-out collection that match the given conditions
   */
  async getOptOutMatchingEmails(conditions: any[]): Promise<Set<string>> {
    const emails = new Set<string>();
    
    if (conditions.length === 0) {
      return emails;
    }
    
    try {
      // Build opt-out query from conditions
      let optOutQuery: any = {};
      
      for (const condition of conditions) {
        if (condition.type === 'isOptedOut') {
          // isOptedOut just means the user exists in the opt-out collection
          // No additional query conditions needed
        } else if (condition.type === 'optOutSource') {
          const { operator, value } = condition;
          
          switch (operator) {
            case 'equals':
            case '=':
              optOutQuery.source = value;
              break;
            case 'not_equals':
            case '!=':
              optOutQuery.source = { $ne: value };
              break;
            case 'contains':
              optOutQuery.source = { $regex: value, $options: 'i' };
              break;
            case 'not_contains':
              optOutQuery.source = { $not: { $regex: value, $options: 'i' } };
              break;
            case 'starts_with':
              optOutQuery.source = { $regex: `^${this.escapeRegex(value)}`, $options: 'i' };
              break;
            case 'is_empty':
              optOutQuery.$or = [{ source: { $exists: false } }, { source: '' }, { source: null }];
              break;
            case 'is_not_empty':
              optOutQuery.source = { $exists: true, $ne: '', $ne: null };
              break;
          }
        } else if (condition.type === 'optedOutAt') {
          const { operator, value } = condition;
          const dateValue = this.resolveDateVariable(value);
          
          switch (operator) {
            case 'equals':
            case '=':
              // Match the entire day
              const startOfDay = new Date(dateValue);
              startOfDay.setHours(0, 0, 0, 0);
              const endOfDay = new Date(dateValue);
              endOfDay.setHours(23, 59, 59, 999);
              optOutQuery.optedOutAt = { $gte: startOfDay, $lte: endOfDay };
              break;
            case 'after':
            case '>':
            case 'greater_than':
              optOutQuery.optedOutAt = { $gt: new Date(dateValue) };
              break;
            case 'before':
            case '<':
            case 'less_than':
              optOutQuery.optedOutAt = { $lt: new Date(dateValue) };
              break;
            case 'on_or_after':
            case '>=':
            case 'greater_than_or_equal':
              optOutQuery.optedOutAt = { $gte: new Date(dateValue) };
              break;
            case 'on_or_before':
            case '<=':
            case 'less_than_or_equal':
              optOutQuery.optedOutAt = { $lte: new Date(dateValue) };
              break;
          }
        }
      }
      
      console.log(`📧 Querying opt-outs with:`, JSON.stringify(optOutQuery));
      
      const optOuts = await OptOut.find(optOutQuery, { email: 1 }).lean();
      
      for (const optOut of optOuts) {
        if (optOut.email) {
          emails.add(optOut.email.toLowerCase());
        }
      }
      
      console.log(`📧 Found ${emails.size} users with matching opt-out conditions`);
      
    } catch (error) {
      console.error('Error querying opt-outs:', error);
    }
    
    return emails;
  }

  /**
   * Escape special regex characters in a string
   */
  private escapeRegex(str: string): string {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  /**
   * Resolve date variable to actual date
   * Handles: TODAY, TOMORROW, YESTERDAY, IN_7_DAYS, IN_30_DAYS, DAYS_AGO_7, DAYS_AGO_30
   * Also handles direct date strings like "1990-05-15" or Date objects
   */
  private resolveDateVariable(value: any): Date {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    
    // Handle Date objects directly
    if (value instanceof Date) {
      return value;
    }
    
    // Handle string values
    if (typeof value === 'string') {
      // Check if it's a known variable
      switch (value) {
        case 'TODAY':
          return today;
        case 'TOMORROW':
          return new Date(today.getTime() + 24 * 60 * 60 * 1000);
        case 'YESTERDAY':
          return new Date(today.getTime() - 24 * 60 * 60 * 1000);
        case 'IN_7_DAYS':
          return new Date(today.getTime() + 7 * 24 * 60 * 60 * 1000);
        case 'IN_30_DAYS':
          return new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000);
        case 'DAYS_AGO_7':
          return new Date(today.getTime() - 7 * 24 * 60 * 60 * 1000);
        case 'DAYS_AGO_30':
          return new Date(today.getTime() - 30 * 24 * 60 * 60 * 1000);
      }
      
      // Try to parse as a date string (YYYY-MM-DD or ISO format)
      if (/^\d{4}-\d{2}-\d{2}/.test(value)) {
        const parsed = new Date(value);
        if (!isNaN(parsed.getTime())) {
          return parsed;
        }
      }
    }
    
    // Default to today if unrecognized
    console.warn(`Unrecognized date variable: ${value}, defaulting to today`);
    return today;
  }

  /**
   * Build birthday condition - compares month and day only (ignores year)
   * Birthday field is stored as profile.birthday in format "YYYY-MM-DD" or ISO string
   * We extract MM-DD and compare against the target date's MM-DD
   */
  private buildBirthdayCondition(operator: string, value: any): any {
    // Resolve date variable to actual date
    const targetDate = this.resolveDateVariable(value);
    const month = String(targetDate.getMonth() + 1).padStart(2, '0');
    const day = String(targetDate.getDate()).padStart(2, '0');
    const mmdd = `${month}-${day}`;
    
    // Birthday is stored as "profile.birthday" in format like "1990-05-15" or ISO timestamp
    // We use $expr with $substr to extract the MM-DD portion and compare
    // Pattern: Match any string that contains "-MM-DD" at positions 5-10 (after YYYY-)
    const birthdayRegex = `-${mmdd}`;
    
    console.log(`🎂 Building birthday condition: ${operator} ${value} -> MM-DD: ${mmdd}`);
    
    switch (operator) {
      case "=":
      case "equals":
        // Match birthdays where month-day portion equals target
        return {
          $or: [
            { "profile.birthday": { $regex: birthdayRegex } },
            { "rawSFData.sitefinityProfile.profileData.birthDate": { $regex: birthdayRegex } }
          ]
        };
      case "!=":
      case "not_equals":
        // Match birthdays where month-day portion does NOT equal target
        return {
          $and: [
            { 
              $or: [
                { "profile.birthday": { $exists: false } },
                { "profile.birthday": null },
                { "profile.birthday": { $not: { $regex: birthdayRegex } } }
              ]
            },
            {
              $or: [
                { "rawSFData.sitefinityProfile.profileData.birthDate": { $exists: false } },
                { "rawSFData.sitefinityProfile.profileData.birthDate": null },
                { "rawSFData.sitefinityProfile.profileData.birthDate": { $not: { $regex: birthdayRegex } } }
              ]
            }
          ]
        };
      default:
        return {
          $or: [
            { "profile.birthday": { $regex: birthdayRegex } },
            { "rawSFData.sitefinityProfile.profileData.birthDate": { $regex: birthdayRegex } }
          ]
        };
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
    // Note: Must check for "women and men" FIRST and use exact/contains-word matching
    // because "women".includes("men") is TRUE (substring match)
    const isWomenAndMen = strValue === 'women and men' || strValue === 'woman and man' || strValue === '0' || strValue === '1';
    const isWomenOnly = (strValue === 'women' || strValue === 'woman' || strValue === '2') && !isWomenAndMen;
    const isMenOnly = (strValue === 'men' || strValue === 'man' || strValue === '3') && !isWomenAndMen;
    
    if (isWomenAndMen) {
      // "Women and Men" - check for codes 0, 1 and tt* format values
      valuesToCheck.push('0', '1', 'Women and Men', 'Woman and Man', 
        'ttWomanManInterest', 'ttWomanInterest,ttManInterest', 'ttManInterest,ttWomanInterest',
        'ttWomanInterest,ttManInterest,ttWomanManInterest');
    } else if (isWomenOnly) {
      // "Women" only - check for code 2 and tt* format
      valuesToCheck.push('2', 'Women', 'Woman', 'women', 'woman', 'ttWomanInterest');
    } else if (isMenOnly) {
      // "Men" only - check for code 3 and tt* format
      valuesToCheck.push('3', 'Men', 'Man', 'men', 'man', 'ttManInterest');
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
    
    // Build list of all country code variants to search for
    // This handles database inconsistencies where some users have 'SI', others 'SL', etc.
    const countryVariants: string[] = [];
    if (typeof value === 'string') {
      const upper = value.toUpperCase();
      const lower = value.toLowerCase();
      
      // Add the original value and case variants
      countryVariants.push(upper, lower);
      
      // Slovenia: handle SI/SL variants (both directions)
      if (upper === 'SI' || upper === 'SL') {
        countryVariants.push('SI', 'SL', 'si', 'sl');
      }
      // Serbia: handle SR/RS variants
      if (upper === 'RS' || upper === 'SR') {
        countryVariants.push('RS', 'SR', 'rs', 'sr');
      }
    } else {
      countryVariants.push(value);
    }
    
    // Remove duplicates
    const uniqueVariants = Array.from(new Set(countryVariants));
    
    // Build conditions for all variants
    const allConditions: any[] = [];
    
    for (const variant of uniqueVariants) {
      // Check address.country for all user types
      allConditions.push(this.buildStringCondition("address.country", operator, variant));
      
      // Also check raw SF data for loyalty users
      allConditions.push(this.buildStringCondition("rawSFData.sitefinityProfile.profileData.Country", operator, variant));
      
      // Also check language field for newsletter users
      allConditions.push(this.buildStringCondition("metadata.customFields.*Language", operator, variant));
    }
    
    // Return OR of all conditions
    return { $or: allConditions };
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
    // Properly convert UI values to boolean:
    // UI sends: 1/"1"/true/"yes" for Yes, 0/"0"/false/"no" for No
    // Note: Boolean("0") returns true (non-empty string), so we need explicit check
    const boolValue = value === 1 || value === "1" || value === true || value === "true" || value === "yes";
    
    if (consentType === "email") {
      // Check multiple possible paths for email consent:
      // - consents.consent_email (Enhanced V2 schema for newsletter users)
      // - consent_email (legacy schema at root)
      // - consent (alternative legacy field)
      const condition = {
        $or: [
          { "consents.consent_email": boolValue },
          { "consent_email": boolValue },
          { "consent": boolValue }
        ]
      };
      
      return operator === "not_equals" ? { $not: condition } : condition;
    } else if (consentType === "sms") {
      // Check multiple possible paths for SMS consent:
      // - consents.consent_sms (Enhanced V2 schema for newsletter users)
      // - consent_sms (legacy schema at root)
      const condition = {
        $or: [
          { "consents.consent_sms": boolValue },
          { "consent_sms": boolValue }
        ]
      };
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
      },
      // Pixel Order / Purchase-based fields
      {
        id: "spent30Days",
        label: "Spent Last 30 Days (EUR)",
        type: "number",
        operators: ["equals", "not_equals", "greater_than", "less_than", "greater_than_or_equal", "less_than_or_equal"]
      },
      {
        id: "spent90Days",
        label: "Spent Last 90 Days (EUR)",
        type: "number",
        operators: ["equals", "not_equals", "greater_than", "less_than", "greater_than_or_equal", "less_than_or_equal"]
      },
      {
        id: "spent365Days",
        label: "Spent Last Year (EUR)",
        type: "number",
        operators: ["equals", "not_equals", "greater_than", "less_than", "greater_than_or_equal", "less_than_or_equal"]
      },
      {
        id: "orders30Days",
        label: "Orders Last 30 Days",
        type: "number",
        operators: ["equals", "not_equals", "greater_than", "less_than", "greater_than_or_equal", "less_than_or_equal"]
      },
      {
        id: "orders90Days",
        label: "Orders Last 90 Days",
        type: "number",
        operators: ["equals", "not_equals", "greater_than", "less_than", "greater_than_or_equal", "less_than_or_equal"]
      },
      {
        id: "lastOrderDaysAgo",
        label: "Days Since Last Order",
        type: "number",
        operators: ["equals", "not_equals", "greater_than", "less_than", "greater_than_or_equal", "less_than_or_equal"]
      },
      {
        id: "averageOrderValue",
        label: "Average Order Value (EUR)",
        type: "number",
        operators: ["equals", "not_equals", "greater_than", "less_than", "greater_than_or_equal", "less_than_or_equal"]
      },
      {
        id: "totalPurchases",
        label: "Total Orders (All Time)",
        type: "number",
        operators: ["equals", "not_equals", "greater_than", "less_than", "greater_than_or_equal", "less_than_or_equal"]
      },
      {
        id: "hasPurchased",
        label: "Has Made Purchase",
        type: "boolean",
        operators: ["equals", "not_equals"]
      },
      {
        id: "usedCoupon",
        label: "Has Used Coupon",
        type: "boolean",
        operators: ["equals", "not_equals"]
      },
      {
        id: "couponCode",
        label: "Coupon Code Used",
        type: "string",
        operators: ["equals", "not_equals", "contains", "not_contains"]
      },
      // Abandoned Cart fields
      {
        id: "hasAbandonedCart",
        label: "Has Abandoned Cart",
        type: "boolean",
        operators: ["equals", "not_equals"]
      },
      {
        id: "abandonedCartValue",
        label: "Abandoned Cart Value (EUR)",
        type: "number",
        operators: ["equals", "not_equals", "greater_than", "less_than", "greater_than_or_equal", "less_than_or_equal"]
      },
      {
        id: "abandonedCartAgeHours",
        label: "Abandoned Cart Age (Hours)",
        type: "number",
        operators: ["equals", "not_equals", "greater_than", "less_than", "greater_than_or_equal", "less_than_or_equal"]
      },
      // Opt-out fields
      {
        id: "optOutSource",
        label: "Opt-Out Source",
        type: "string",
        operators: ["equals", "not_equals", "contains", "not_contains", "starts_with", "is_empty", "is_not_empty"]
      },
      {
        id: "optedOutAt",
        label: "Opted Out At",
        type: "date",
        operators: ["equals", "after", "before", "on_or_after", "on_or_before"]
      },
      {
        id: "isOptedOut",
        label: "Is Opted Out",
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

  /**
   * Check if a specific email matches segment rules
   * Returns the count of matching users (0 or 1)
   */
  async evaluateSegmentForEmail(email: string, rules: SegmentRule[]): Promise<number> {
    if (!email || rules.length === 0) {
      return 0;
    }

    try {
      const emailLower = email.toLowerCase();
      const client = new MongoClient(process.env.MONGODB_URI!);
      await client.connect();
      const usersDB = client.db('users');
      
      // Build match conditions from rules
      const nonSpecialRules = rules.filter(r => r.field !== 'source' && r.field !== 'excludeOptouts');
      const conditions = this.buildMongoConditions(nonSpecialRules, 'loyalty');
      
      // Add email filter
      const emailFilter = { 
        $or: [
          { email: emailLower },
          { emailLower: emailLower }
        ]
      };
      
      // Combine with rule conditions
      let finalConditions: any;
      if (Object.keys(conditions).length > 0) {
        finalConditions = { $and: [emailFilter, conditions] };
      } else {
        finalConditions = emailFilter;
      }
      
      // Query all_users_v2 collection
      const count = await usersDB.collection(LOYALTY_COLLECTION).countDocuments(finalConditions);
      
      await client.close();
      return count;
    } catch (error) {
      console.error(`Error evaluating segment for email ${email}:`, error);
      return 0;
    }
  }
}

// Export singleton instance
export const mongoSegmentationService = new MongoSegmentationService();