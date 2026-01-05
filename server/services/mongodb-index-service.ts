import { MongoClient, IndexSpecification, Db } from "mongodb";

const LOYALTY_COLLECTION = 'all_users_v2';
const NEWSLETTER_COLLECTION = 'all_users_newsletter';

export interface IndexCreationResult {
  collection: string;
  indexName: string;
  status: 'created' | 'exists' | 'failed';
  error?: string;
}

interface IndexDefinition {
  database: string;
  collection: string;
  index: IndexSpecification;
  name: string;
}

export class MongoDBIndexService {
  private client: MongoClient | null = null;

  private async getClient(): Promise<MongoClient> {
    if (!this.client) {
      this.client = new MongoClient(process.env.MONGODB_URI!);
      await this.client.connect();
    }
    return this.client;
  }

  /**
   * Comprehensive index creation for all MongoDB collections
   * This should be called on server startup to ensure query performance
   */
  async createAllIndexes(): Promise<{ success: boolean; results: IndexCreationResult[]; summary: string }> {
    const startTime = Date.now();
    const results: IndexCreationResult[] = [];
    
    try {
      const client = await this.getClient();
      
      const allIndexes: IndexDefinition[] = [
        // ================================================================
        // USERS DATABASE - all_users_v2 (Loyalty Users)
        // ================================================================
        
        // Primary lookup index - CRITICAL for webhook email lookups
        { database: 'users', collection: LOYALTY_COLLECTION, index: { emailLower: 1 } as IndexSpecification, name: 'emailLower_1' },
        { database: 'users', collection: LOYALTY_COLLECTION, index: { email: 1 } as IndexSpecification, name: 'email_1' },
        { database: 'users', collection: LOYALTY_COLLECTION, index: { userType: 1 } as IndexSpecification, name: 'userType_1' },
        
        // Compound indexes for segmentation queries
        { database: 'users', collection: LOYALTY_COLLECTION, index: { userType: 1, emailLower: 1 } as IndexSpecification, name: 'userType_emailLower' },
        { database: 'users', collection: LOYALTY_COLLECTION, index: { userType: 1, 'address.country': 1 } as IndexSpecification, name: 'userType_country' },
        { database: 'users', collection: LOYALTY_COLLECTION, index: { userType: 1, 'activity.lastOrderDaysAgo': 1 } as IndexSpecification, name: 'userType_lastOrderDaysAgo' },
        { database: 'users', collection: LOYALTY_COLLECTION, index: { userType: 1, 'activity.spent90Days': -1 } as IndexSpecification, name: 'userType_spent90Days' },
        { database: 'users', collection: LOYALTY_COLLECTION, index: { userType: 1, 'activity.totalSpentEur': -1 } as IndexSpecification, name: 'userType_totalSpentEur' },
        { database: 'users', collection: LOYALTY_COLLECTION, index: { userType: 1, 'consents.consent_email': 1 } as IndexSpecification, name: 'userType_consent_email' },
        
        // TOP-LEVEL consent fields (documents have both nested and top-level consent fields)
        // Recommended by MongoDB Performance Advisor for 7600ms queries
        { database: 'users', collection: LOYALTY_COLLECTION, index: { consent_email: 1, userType: 1 } as IndexSpecification, name: 'consent_email_userType' },
        { database: 'users', collection: LOYALTY_COLLECTION, index: { consent: 1, userType: 1 } as IndexSpecification, name: 'consent_userType' },
        { database: 'users', collection: LOYALTY_COLLECTION, index: { consent_email: 1 } as IndexSpecification, name: 'consent_email_toplevel' },
        { database: 'users', collection: LOYALTY_COLLECTION, index: { consent: 1 } as IndexSpecification, name: 'consent_toplevel' },
        
        // Activity fields for segment rules
        { database: 'users', collection: LOYALTY_COLLECTION, index: { 'activity.totalPurchases': 1 } as IndexSpecification, name: 'activity_totalPurchases' },
        { database: 'users', collection: LOYALTY_COLLECTION, index: { 'activity.totalSpent': -1 } as IndexSpecification, name: 'activity_totalSpent' },
        { database: 'users', collection: LOYALTY_COLLECTION, index: { 'activity.totalSpentEur': -1 } as IndexSpecification, name: 'activity_totalSpentEur' },
        { database: 'users', collection: LOYALTY_COLLECTION, index: { 'activity.orders30Days': 1 } as IndexSpecification, name: 'activity_orders30Days' },
        { database: 'users', collection: LOYALTY_COLLECTION, index: { 'activity.orders90Days': 1 } as IndexSpecification, name: 'activity_orders90Days' },
        { database: 'users', collection: LOYALTY_COLLECTION, index: { 'activity.spent30Days': -1 } as IndexSpecification, name: 'activity_spent30Days' },
        { database: 'users', collection: LOYALTY_COLLECTION, index: { 'activity.spent90Days': -1 } as IndexSpecification, name: 'activity_spent90Days' },
        { database: 'users', collection: LOYALTY_COLLECTION, index: { 'activity.spent365Days': -1 } as IndexSpecification, name: 'activity_spent365Days' },
        { database: 'users', collection: LOYALTY_COLLECTION, index: { 'activity.lastOrderDaysAgo': 1 } as IndexSpecification, name: 'activity_lastOrderDaysAgo' },
        { database: 'users', collection: LOYALTY_COLLECTION, index: { 'activity.usedCoupon': 1 } as IndexSpecification, name: 'activity_usedCoupon' },
        { database: 'users', collection: LOYALTY_COLLECTION, index: { 'activity.lastPurchaseDate': -1 } as IndexSpecification, name: 'activity_lastPurchaseDate' },
        
        // Address and consent fields
        { database: 'users', collection: LOYALTY_COLLECTION, index: { 'address.country': 1 } as IndexSpecification, name: 'address_country' },
        { database: 'users', collection: LOYALTY_COLLECTION, index: { 'address.city': 1 } as IndexSpecification, name: 'address_city' },
        { database: 'users', collection: LOYALTY_COLLECTION, index: { 'consents.consent_email': 1 } as IndexSpecification, name: 'consents_email' },
        { database: 'users', collection: LOYALTY_COLLECTION, index: { 'consents.consent_sms': 1 } as IndexSpecification, name: 'consents_sms' },
        { database: 'users', collection: LOYALTY_COLLECTION, index: { 'preferences.newsletter': 1 } as IndexSpecification, name: 'preferences_newsletter' },
        
        // Compound for country + consent filtering (common segment pattern)
        { database: 'users', collection: LOYALTY_COLLECTION, index: { 'address.country': 1, 'consents.consent_email': 1 } as IndexSpecification, name: 'country_consent_email' },
        { database: 'users', collection: LOYALTY_COLLECTION, index: { 'address.country': 1, 'activity.totalSpentEur': -1 } as IndexSpecification, name: 'country_totalSpentEur' },
        
        // MongoDB Performance Advisor recommendations - compound indexes for segment queries
        // These reduce 3.9GB disk reads per execution for userType + Active + consent filtering
        { database: 'users', collection: LOYALTY_COLLECTION, index: { 
          userType: 1, 
          'rawSFData.sitefinityProfile.profileData.Active': 1, 
          'rawSFData.sitefinityProfile.profileData.Country': 1, 
          'rawSFData.sitefinityProfile.profileData.NewConsent': 1 
        } as IndexSpecification, name: 'userType_sfActive_sfCountry_sfConsent' },
        { database: 'users', collection: LOYALTY_COLLECTION, index: { 
          userType: 1, 
          'address.country': 1, 
          'rawSFData.sitefinityProfile.profileData.Active': 1, 
          'rawSFData.sitefinityProfile.profileData.NewConsent': 1 
        } as IndexSpecification, name: 'userType_addrCountry_sfActive_sfConsent' },
        { database: 'users', collection: LOYALTY_COLLECTION, index: { 
          userType: 1, 
          'metadata.customFields.Language': 1, 
          'rawSFData.sitefinityProfile.profileData.Active': 1, 
          'rawSFData.sitefinityProfile.profileData.NewConsent': 1 
        } as IndexSpecification, name: 'userType_cfLanguage_sfActive_sfConsent' },
        
        // Source tracking
        { database: 'users', collection: LOYALTY_COLLECTION, index: { source: 1 } as IndexSpecification, name: 'source' },
        { database: 'users', collection: LOYALTY_COLLECTION, index: { 'security.createdAt': -1 } as IndexSpecification, name: 'createdAt' },
        
        // ================================================================
        // USERS DATABASE - all_users_newsletter
        // ================================================================
        { database: 'users', collection: NEWSLETTER_COLLECTION, index: { emailLower: 1 } as IndexSpecification, name: 'emailLower_1' },
        { database: 'users', collection: NEWSLETTER_COLLECTION, index: { email: 1 } as IndexSpecification, name: 'email_1' },
        { database: 'users', collection: NEWSLETTER_COLLECTION, index: { userType: 1 } as IndexSpecification, name: 'userType_1' },
        { database: 'users', collection: NEWSLETTER_COLLECTION, index: { 'address.country': 1 } as IndexSpecification, name: 'address_country' },
        { database: 'users', collection: NEWSLETTER_COLLECTION, index: { 'preferences.newsletter': 1 } as IndexSpecification, name: 'preferences_newsletter' },
        { database: 'users', collection: NEWSLETTER_COLLECTION, index: { source: 1 } as IndexSpecification, name: 'source' },
        
        // ================================================================
        // USERS DATABASE - pixel_orders (e-commerce tracking)
        // ================================================================
        { database: 'users', collection: 'pixel_orders', index: { emailLower: 1 } as IndexSpecification, name: 'emailLower_1' },
        { database: 'users', collection: 'pixel_orders', index: { email: 1 } as IndexSpecification, name: 'email_1' },
        { database: 'users', collection: 'pixel_orders', index: { orderId: 1 } as IndexSpecification, name: 'orderId_1' },
        { database: 'users', collection: 'pixel_orders', index: { dateTime: -1 } as IndexSpecification, name: 'dateTime_-1' },
        { database: 'users', collection: 'pixel_orders', index: { status: 1 } as IndexSpecification, name: 'status_1' },
        { database: 'users', collection: 'pixel_orders', index: { country: 1 } as IndexSpecification, name: 'country_1' },
        { database: 'users', collection: 'pixel_orders', index: { loyaltyUserId: 1 } as IndexSpecification, name: 'loyaltyUserId_1' },
        // Compound index for email + date range queries
        { database: 'users', collection: 'pixel_orders', index: { emailLower: 1, dateTime: -1 } as IndexSpecification, name: 'emailLower_dateTime' },
        { database: 'users', collection: 'pixel_orders', index: { status: 1, dateTime: -1 } as IndexSpecification, name: 'status_dateTime' },
        { database: 'users', collection: 'pixel_orders', index: { country: 1, dateTime: -1 } as IndexSpecification, name: 'country_dateTime' },
        
        // ================================================================
        // USERS DATABASE - pixel_carts
        // ================================================================
        { database: 'users', collection: 'pixel_carts', index: { emailLower: 1 } as IndexSpecification, name: 'emailLower_1' },
        { database: 'users', collection: 'pixel_carts', index: { orderNumber: 1 } as IndexSpecification, name: 'orderNumber_1' },
        { database: 'users', collection: 'pixel_carts', index: { status: 1 } as IndexSpecification, name: 'status_1' },
        { database: 'users', collection: 'pixel_carts', index: { updatedAt: -1 } as IndexSpecification, name: 'updatedAt_-1' },
        
        // ================================================================
        // USERS DATABASE - orders (financial order records)
        // ================================================================
        { database: 'users', collection: 'orders', index: { orderId: 1, source: 1 } as IndexSpecification, name: 'orderId_source' },
        
        // ================================================================
        // USERS DATABASE - optouts (Mongoose pluralizes 'OptOut' to 'optouts')
        // ================================================================
        { database: 'users', collection: 'optouts', index: { email: 1 } as IndexSpecification, name: 'email_1' },
        { database: 'users', collection: 'optouts', index: { country: 1 } as IndexSpecification, name: 'country_1' },
        { database: 'users', collection: 'optouts', index: { source: 1 } as IndexSpecification, name: 'source_1' },
        { database: 'users', collection: 'optouts', index: { optedOutAt: -1 } as IndexSpecification, name: 'optedOutAt_-1' },
        
        // ================================================================
        // USERS DATABASE - user_email_interactions (webhook processing)
        // ================================================================
        { database: 'users', collection: 'user_email_interactions', index: { emailLower: 1 } as IndexSpecification, name: 'emailLower_1' },
        { database: 'users', collection: 'user_email_interactions', index: { 'recentEvents.sgEventId': 1 } as IndexSpecification, name: 'sgEventId_1' },
        // CRITICAL compound index for webhook duplicate detection
        { database: 'users', collection: 'user_email_interactions', index: { emailLower: 1, 'recentEvents.sgEventId': 1 } as IndexSpecification, name: 'emailLower_sgEventId' },
        { database: 'users', collection: 'user_email_interactions', index: { 'metadata.updatedAt': -1 } as IndexSpecification, name: 'updatedAt_-1' },
        { database: 'users', collection: 'user_email_interactions', index: { 'engagement.lastOpenedAt': -1 } as IndexSpecification, name: 'lastOpenedAt_-1' },
        
        // ================================================================
        // USERS DATABASE - campaigns
        // ================================================================
        { database: 'users', collection: 'campaigns', index: { status: 1 } as IndexSpecification, name: 'status_1' },
        { database: 'users', collection: 'campaigns', index: { category: 1 } as IndexSpecification, name: 'category_1' },
        { database: 'users', collection: 'campaigns', index: { send_at: 1 } as IndexSpecification, name: 'send_at_1' },
        { database: 'users', collection: 'campaigns', index: { created_at: -1 } as IndexSpecification, name: 'created_at_-1' },
        { database: 'users', collection: 'campaigns', index: { segment_id: 1 } as IndexSpecification, name: 'segment_id_1' },
        // CRITICAL compound index for scheduler queries
        { database: 'users', collection: 'campaigns', index: { status: 1, send_at: 1 } as IndexSpecification, name: 'status_send_at' },
        { database: 'users', collection: 'campaigns', index: { status: 1, updated_at: -1 } as IndexSpecification, name: 'status_updated_at' },
        
        // ================================================================
        // USERS DATABASE - recipients
        // ================================================================
        { database: 'users', collection: 'recipients', index: { campaign_id: 1 } as IndexSpecification, name: 'campaign_id_1' },
        { database: 'users', collection: 'recipients', index: { status: 1 } as IndexSpecification, name: 'status_1' },
        { database: 'users', collection: 'recipients', index: { email: 1 } as IndexSpecification, name: 'email_1' },
        { database: 'users', collection: 'recipients', index: { emailLower: 1 } as IndexSpecification, name: 'emailLower_1' },
        // CRITICAL compound indexes for campaign sending
        { database: 'users', collection: 'recipients', index: { campaign_id: 1, status: 1 } as IndexSpecification, name: 'campaign_status' },
        { database: 'users', collection: 'recipients', index: { campaign_id: 1, emailLower: 1 } as IndexSpecification, name: 'campaign_emailLower' },
        { database: 'users', collection: 'recipients', index: { segment_id: 1, userType: 1 } as IndexSpecification, name: 'segment_userType' },
        
        // ================================================================
        // USERS DATABASE - campaign_events
        // ================================================================
        { database: 'users', collection: 'campaign_events', index: { campaign_id: 1 } as IndexSpecification, name: 'campaign_id_1' },
        { database: 'users', collection: 'campaign_events', index: { type: 1 } as IndexSpecification, name: 'type_1' },
        { database: 'users', collection: 'campaign_events', index: { email: 1 } as IndexSpecification, name: 'email_1' },
        { database: 'users', collection: 'campaign_events', index: { ts: -1 } as IndexSpecification, name: 'ts_-1' },
        { database: 'users', collection: 'campaign_events', index: { campaign_id: 1, type: 1 } as IndexSpecification, name: 'campaign_type' },
        { database: 'users', collection: 'campaign_events', index: { campaign_id: 1, email: 1, type: 1 } as IndexSpecification, name: 'campaign_email_type' },
        
        // ================================================================
        // USERS DATABASE - segments
        // ================================================================
        { database: 'users', collection: 'segments', index: { name: 1 } as IndexSpecification, name: 'name_1' },
        { database: 'users', collection: 'segments', index: { isActive: 1 } as IndexSpecification, name: 'isActive_1' },
        { database: 'users', collection: 'segments', index: { folder: 1 } as IndexSpecification, name: 'folder_1' },
        
        // ================================================================
        // USERS DATABASE - airbyte_raw_sf_users (source data)
        // ================================================================
        { database: 'users', collection: 'airbyte_raw_sf_users', index: { '_airbyte_data.email': 1 } as IndexSpecification, name: 'email_1' },
        { database: 'users', collection: 'airbyte_raw_sf_users', index: { '_airbyte_data.user_name': 1 } as IndexSpecification, name: 'user_name_1' },
        { database: 'users', collection: 'airbyte_raw_sf_users', index: { '_airbyte_data.id': 1 } as IndexSpecification, name: 'sf_id_1' },
        
        // ================================================================
        // USERS DATABASE - airbyte_raw_profiles (profiles data)
        // ================================================================
        { database: 'users', collection: 'airbyte_raw_profiles', index: { '_airbyte_data.user_id': 1 } as IndexSpecification, name: 'user_id_1' },
        { database: 'users', collection: 'airbyte_raw_profiles', index: { '_airbyte_data.id': 1 } as IndexSpecification, name: 'profile_id_1' },
        
        // ================================================================
        // USERS DATABASE - system_jobs
        // ================================================================
        { database: 'users', collection: 'system_jobs', index: { type: 1 } as IndexSpecification, name: 'type_1' },
        { database: 'users', collection: 'system_jobs', index: { status: 1 } as IndexSpecification, name: 'status_1' },
        { database: 'users', collection: 'system_jobs', index: { createdAt: -1 } as IndexSpecification, name: 'createdAt_-1' },
        { database: 'users', collection: 'system_jobs', index: { type: 1, status: 1 } as IndexSpecification, name: 'type_status' },
        
        // ================================================================
        // USERS DATABASE - unknown_users (unmatched pixel contacts)
        // ================================================================
        { database: 'users', collection: 'unknown_users', index: { email: 1 } as IndexSpecification, name: 'email_1' },
        { database: 'users', collection: 'unknown_users', index: { emailLower: 1 } as IndexSpecification, name: 'emailLower_1' },
        { database: 'users', collection: 'unknown_users', index: { country: 1 } as IndexSpecification, name: 'country_1' },
        { database: 'users', collection: 'unknown_users', index: { currency: 1 } as IndexSpecification, name: 'currency_1' },
        { database: 'users', collection: 'unknown_users', index: { source: 1 } as IndexSpecification, name: 'source_1' },
        { database: 'users', collection: 'unknown_users', index: { lastSeenAt: -1 } as IndexSpecification, name: 'lastSeenAt_-1' },
        { database: 'users', collection: 'unknown_users', index: { createdAt: -1 } as IndexSpecification, name: 'createdAt_-1' },
        // Compound indexes for segmentation queries
        { database: 'users', collection: 'unknown_users', index: { source: 1, country: 1, currency: 1, lastSeenAt: -1 } as IndexSpecification, name: 'source_country_currency_lastSeenAt' },
        { database: 'users', collection: 'unknown_users', index: { country: 1, lastSeenAt: -1 } as IndexSpecification, name: 'country_lastSeenAt' },
        { database: 'users', collection: 'unknown_users', index: { currency: 1, lastSeenAt: -1 } as IndexSpecification, name: 'currency_lastSeenAt' },
        { database: 'users', collection: 'unknown_users', index: { emailLower: 1, country: 1 } as IndexSpecification, name: 'emailLower_country' },
        // Cart tracking
        { database: 'users', collection: 'unknown_users', index: { cartIds: 1 } as IndexSpecification, name: 'cartIds_1' },
        
        // ================================================================
        // USERS DATABASE - workflowruns
        // ================================================================
        { database: 'users', collection: 'workflowruns', index: { workflowId: 1 } as IndexSpecification, name: 'workflowId_1' },
        { database: 'users', collection: 'workflowruns', index: { userId: 1 } as IndexSpecification, name: 'userId_1' },
        { database: 'users', collection: 'workflowruns', index: { userEmail: 1 } as IndexSpecification, name: 'userEmail_1' },
        { database: 'users', collection: 'workflowruns', index: { status: 1 } as IndexSpecification, name: 'status_1' },
        { database: 'users', collection: 'workflowruns', index: { startedAt: -1 } as IndexSpecification, name: 'startedAt_-1' },
        // Compound indexes
        { database: 'users', collection: 'workflowruns', index: { workflowId: 1, status: 1 } as IndexSpecification, name: 'workflowId_status' },
        { database: 'users', collection: 'workflowruns', index: { workflowId: 1, userId: 1 } as IndexSpecification, name: 'workflowId_userId' },
        
        // ================================================================
        // USERS DATABASE - workflowmessages
        // ================================================================
        { database: 'users', collection: 'workflowmessages', index: { workflowId: 1 } as IndexSpecification, name: 'workflowId_1' },
        { database: 'users', collection: 'workflowmessages', index: { workflowRunId: 1 } as IndexSpecification, name: 'workflowRunId_1' },
        { database: 'users', collection: 'workflowmessages', index: { userEmail: 1 } as IndexSpecification, name: 'userEmail_1' },
        { database: 'users', collection: 'workflowmessages', index: { status: 1 } as IndexSpecification, name: 'status_1' },
        { database: 'users', collection: 'workflowmessages', index: { scheduledFor: 1 } as IndexSpecification, name: 'scheduledFor_1' },
        { database: 'users', collection: 'workflowmessages', index: { sentAt: -1 } as IndexSpecification, name: 'sentAt_-1' },
        // CRITICAL compound index for message processing (claim-before-send pattern)
        { database: 'users', collection: 'workflowmessages', index: { status: 1, scheduledFor: 1 } as IndexSpecification, name: 'status_scheduledFor' },
        { database: 'users', collection: 'workflowmessages', index: { workflowId: 1, status: 1 } as IndexSpecification, name: 'workflowId_status' },
        
        // ================================================================
        // USERS DATABASE - workflowprocessedentries
        // ================================================================
        { database: 'users', collection: 'workflowprocessedentries', index: { workflowId: 1 } as IndexSpecification, name: 'workflowId_1' },
        { database: 'users', collection: 'workflowprocessedentries', index: { userId: 1 } as IndexSpecification, name: 'userId_1' },
        { database: 'users', collection: 'workflowprocessedentries', index: { userEmail: 1 } as IndexSpecification, name: 'userEmail_1' },
        { database: 'users', collection: 'workflowprocessedentries', index: { processedAt: -1 } as IndexSpecification, name: 'processedAt_-1' },
        // Compound index for deduplication check
        { database: 'users', collection: 'workflowprocessedentries', index: { workflowId: 1, userId: 1 } as IndexSpecification, name: 'workflowId_userId' },
        
        // ================================================================
        // USERS DATABASE - workflows
        // ================================================================
        { database: 'users', collection: 'workflows', index: { status: 1 } as IndexSpecification, name: 'status_1' },
        { database: 'users', collection: 'workflows', index: { segmentId: 1 } as IndexSpecification, name: 'segmentId_1' },
        { database: 'users', collection: 'workflows', index: { createdAt: -1 } as IndexSpecification, name: 'createdAt_-1' },
        
        // ================================================================
        // USERS DATABASE - pixelqueues (high-volume cart tracking queue)
        // ================================================================
        { database: 'users', collection: 'pixelqueues', index: { status: 1 } as IndexSpecification, name: 'status_1' },
        { database: 'users', collection: 'pixelqueues', index: { createdAt: -1 } as IndexSpecification, name: 'createdAt_-1' },
        { database: 'users', collection: 'pixelqueues', index: { processedAt: -1 } as IndexSpecification, name: 'processedAt_-1' },
        // CRITICAL compound index for batch processing
        { database: 'users', collection: 'pixelqueues', index: { status: 1, attempts: 1, createdAt: 1 } as IndexSpecification, name: 'status_attempts_createdAt' },
        { database: 'users', collection: 'pixelqueues', index: { status: 1, processedAt: -1 } as IndexSpecification, name: 'status_processedAt' },
      ];

      console.log(`\n🔧 MongoDB Index Service: Creating ${allIndexes.length} indexes across all collections...\n`);

      // Group by database for efficient processing
      const indexesByDb = new Map<string, IndexDefinition[]>();
      for (const idx of allIndexes) {
        const list = indexesByDb.get(idx.database) || [];
        list.push(idx);
        indexesByDb.set(idx.database, list);
      }

      for (const [dbName, indexes] of Array.from(indexesByDb.entries())) {
        const db = client.db(dbName);
        
        // Group by collection
        const byCollection = new Map<string, IndexDefinition[]>();
        for (const idx of indexes) {
          const list = byCollection.get(idx.collection) || [];
          list.push(idx);
          byCollection.set(idx.collection, list);
        }
        
        for (const [collName, collIndexes] of Array.from(byCollection.entries())) {
          try {
            const collection = db.collection(collName);
            
            // Get existing indexes
            let existingIndexes: any[] = [];
            try {
              existingIndexes = await collection.indexes();
            } catch (e) {
              // Collection may not exist yet
            }
            
            const existingNames = new Set(existingIndexes.map(idx => idx.name));
            
            for (const def of collIndexes) {
              try {
                if (existingNames.has(def.name)) {
                  results.push({
                    collection: `${dbName}.${def.collection}`,
                    indexName: def.name,
                    status: 'exists'
                  });
                } else {
                  await collection.createIndex(def.index, { 
                    name: def.name,
                    background: true 
                  });
                  console.log(`  ✅ Created: ${dbName}.${collName}.${def.name}`);
                  results.push({
                    collection: `${dbName}.${def.collection}`,
                    indexName: def.name,
                    status: 'created'
                  });
                }
              } catch (error: any) {
                // Error code 85 = IndexOptionsConflict (index exists with different name)
                // Error code 86 = IndexKeySpecsConflict (same key pattern, different options)
                // These mean the index effectively exists, just with a different name
                if (error.code === 85 || error.code === 86 || 
                    error.message?.includes('Index already exists') ||
                    error.message?.includes('already exists with a different name')) {
                  results.push({
                    collection: `${dbName}.${def.collection}`,
                    indexName: def.name,
                    status: 'exists'
                  });
                } else {
                  console.error(`  ❌ Failed: ${dbName}.${collName}.${def.name}: ${error.message}`);
                  results.push({
                    collection: `${dbName}.${def.collection}`,
                    indexName: def.name,
                    status: 'failed',
                    error: error.message
                  });
                }
              }
            }
          } catch (error: any) {
            console.error(`  ❌ Error accessing ${dbName}.${collName}: ${error.message}`);
          }
        }
      }

      const created = results.filter(r => r.status === 'created').length;
      const exists = results.filter(r => r.status === 'exists').length;
      const failed = results.filter(r => r.status === 'failed').length;
      const duration = ((Date.now() - startTime) / 1000).toFixed(1);
      
      const summary = `Index initialization complete in ${duration}s: ${created} created, ${exists} existing, ${failed} failed`;
      console.log(`\n📊 ${summary}\n`);

      return { success: failed === 0, results, summary };
    } catch (error: any) {
      console.error('❌ Critical error in index creation:', error);
      throw error;
    }
  }

  // Legacy method for backwards compatibility
  async createUserCollectionIndexes(): Promise<IndexCreationResult[]> {
    const result = await this.createAllIndexes();
    return result.results;
  }

  async getIndexStats(): Promise<{
    collections: {collection: string; indexes: any[]; indexCount: number}[];
    summary: {
      totalIndexes: number;
      maxIndexesPerCollection: number;
      indexLimit: number;
      warnings: string[];
    };
  }> {
    try {
      const client = await this.getClient();
      const usersDB = client.db('users');
      
      const collections = [
        LOYALTY_COLLECTION, 
        NEWSLETTER_COLLECTION,
        'pixel_orders',
        'pixel_carts',
        'optouts',
        'user_email_interactions',
        'campaigns',
        'recipients',
        'campaign_events',
        'segments'
      ];
      
      const stats: {collection: string; indexes: any[]; indexCount: number}[] = [];
      const warnings: string[] = [];
      const INDEX_LIMIT = 64;
      const WARNING_THRESHOLD = 55;
      
      for (const collName of collections) {
        try {
          const collection = usersDB.collection(collName);
          const indexes = await collection.indexes();
          const indexCount = indexes.length;
          
          stats.push({
            collection: collName,
            indexCount,
            indexes: indexes.map(idx => ({
              name: idx.name,
              key: idx.key,
              unique: idx.unique || false,
              sparse: idx.sparse || false
            }))
          });
          
          // Warn if approaching limit
          if (indexCount >= WARNING_THRESHOLD) {
            warnings.push(`${collName}: ${indexCount}/${INDEX_LIMIT} indexes (${INDEX_LIMIT - indexCount} remaining)`);
          }
        } catch (error) {
          stats.push({
            collection: collName,
            indexCount: 0,
            indexes: []
          });
        }
      }
      
      const totalIndexes = stats.reduce((sum, s) => sum + s.indexCount, 0);
      const maxIndexesPerCollection = Math.max(...stats.map(s => s.indexCount), 0);
      
      return {
        collections: stats,
        summary: {
          totalIndexes,
          maxIndexesPerCollection,
          indexLimit: INDEX_LIMIT,
          warnings
        }
      };
    } catch (error: any) {
      console.error('Error getting index stats:', error);
      throw error;
    }
  }

  /**
   * Check if we can safely create more indexes on a collection
   */
  async checkIndexLimit(collectionName: string): Promise<{
    canCreate: boolean;
    currentCount: number;
    remaining: number;
    warning?: string;
  }> {
    const INDEX_LIMIT = 64;
    const WARNING_THRESHOLD = 55;
    
    try {
      const client = await this.getClient();
      const usersDB = client.db('users');
      const collection = usersDB.collection(collectionName);
      const indexes = await collection.indexes();
      const currentCount = indexes.length;
      const remaining = INDEX_LIMIT - currentCount;
      
      let warning: string | undefined;
      if (currentCount >= INDEX_LIMIT) {
        warning = `Cannot create more indexes: ${collectionName} has reached the ${INDEX_LIMIT} index limit`;
      } else if (currentCount >= WARNING_THRESHOLD) {
        warning = `Warning: ${collectionName} has ${currentCount}/${INDEX_LIMIT} indexes (${remaining} remaining)`;
      }
      
      return {
        canCreate: currentCount < INDEX_LIMIT,
        currentCount,
        remaining,
        warning
      };
    } catch (error: any) {
      console.error(`Error checking index limit for ${collectionName}:`, error);
      return {
        canCreate: false,
        currentCount: 0,
        remaining: 0,
        warning: `Error checking indexes: ${error.message}`
      };
    }
  }

  async close(): Promise<void> {
    if (this.client) {
      await this.client.close();
      this.client = null;
    }
  }

  // ================================================================
  // DYNAMIC SEGMENT INDEX MANAGEMENT
  // ================================================================

  /**
   * Map segment rule field names to MongoDB field paths
   * These are the primary fields used for indexing (not all possible query paths)
   */
  private ruleFieldToMongoPath(field: string): string | null {
    const fieldMap: Record<string, string> = {
      'source': 'userType',
      'email': 'emailLower',
      'firstName': 'profile.firstName',
      'lastName': 'profile.lastName',
      'city': 'address.city',
      'state': 'address.state',
      'country': 'address.country',
      'newsletter': 'preferences.newsletter',
      'marketing': 'preferences.marketing',
      'company': 'profile.company',
      'jobTitle': 'profile.jobTitle',
      'totalSpent': 'activity.totalSpent',
      'lastPurchase': 'activity.lastPurchaseDate',
      'consent_email': 'consents.consent_email',
      'consent_sms': 'consents.consent_sms',
      'consent': 'consents.consent_email',
      'newConsent': 'rawSFData.sitefinityProfile.profileData.NewConsent',
      'kvizConsent': 'rawSFData.sitefinityProfile.profileData.KvizConsent',
      'active': 'rawSFData.sitefinityProfile.profileData.Active',
      'lifetimeValue': 'activity.totalSpentEur',
      'spent30Days': 'activity.spent30Days',
      'spent90Days': 'activity.spent90Days',
      'spent365Days': 'activity.spent365Days',
      'orders30Days': 'activity.orders30Days',
      'orders90Days': 'activity.orders90Days',
      'lastOrderDaysAgo': 'activity.lastOrderDaysAgo',
      'averageOrderValue': 'activity.averageOrderValueEur',
      'totalPurchases': 'activity.totalPurchases',
      'hasPurchased': 'activity.totalPurchases',
      'usedCoupon': 'activity.usedCoupon',
      'interest': 'rawSFData.sitefinityProfile.profileData.Interest',
      'birthday': 'rawSFData.sitefinityProfile.profileData.birthDate',
      'registeredAt': 'rawSFData.sfUser.creation_date',
      'createdAt': 'rawSFData.sfUser.creation_date',
    };
    
    return fieldMap[field] || null;
  }

  /**
   * Extract MongoDB field paths from segment rules
   * Returns sorted array of unique field paths for consistent index naming
   */
  extractFieldPathsFromRules(rules: Array<{ field: string; operator: string; value: any }>): string[] {
    const fieldPaths = new Set<string>();
    
    // Always include userType as first field since most queries filter by it
    fieldPaths.add('userType');
    
    for (const rule of rules) {
      // Skip special fields that don't translate to direct MongoDB paths
      const skipFields = ['excludeOptouts', 'hasAbandonedCart', 'abandonedCartValue', 'abandonedCartAgeHours', 'phone', 'age', 'couponCode'];
      if (skipFields.includes(rule.field)) continue;
      
      const mongoPath = this.ruleFieldToMongoPath(rule.field);
      if (mongoPath) {
        fieldPaths.add(mongoPath);
      }
    }
    
    // Convert to array and sort for consistent naming
    // Keep userType first, then sort the rest alphabetically
    const paths = Array.from(fieldPaths);
    const userTypeIndex = paths.indexOf('userType');
    if (userTypeIndex > 0) {
      paths.splice(userTypeIndex, 1);
      paths.unshift('userType');
    }
    
    // Limit to 6 fields max (MongoDB compound index limit considerations)
    return paths.slice(0, 6);
  }

  /**
   * Generate a consistent index name from field paths
   */
  generateIndexName(fieldPaths: string[]): string {
    // Create a short hash-like name from sorted field paths
    const shortNames = fieldPaths.map(path => {
      // Shorten long paths
      const parts = path.split('.');
      if (parts.length === 1) return parts[0].substring(0, 8);
      // For nested paths, take last part
      return parts[parts.length - 1].substring(0, 8);
    });
    
    return 'seg_' + shortNames.join('_');
  }

  /**
   * Create or reuse a segment index based on rule field combination
   * Returns the index name used (existing or newly created)
   */
  async createOrReuseSegmentIndex(
    rules: Array<{ field: string; operator: string; value: any }>
  ): Promise<{ indexName: string | null; created: boolean; error?: string }> {
    try {
      const fieldPaths = this.extractFieldPathsFromRules(rules);
      
      // Skip if only userType (no useful compound index)
      if (fieldPaths.length <= 1) {
        return { indexName: null, created: false };
      }
      
      const indexName = this.generateIndexName(fieldPaths);
      const client = await this.getClient();
      const usersDB = client.db('users');
      const collection = usersDB.collection(LOYALTY_COLLECTION);
      
      // Check if index already exists
      const existingIndexes = await collection.indexes();
      const indexExists = existingIndexes.some(idx => idx.name === indexName);
      
      if (indexExists) {
        console.log(`📊 Reusing existing index: ${indexName}`);
        return { indexName, created: false };
      }
      
      // Check index count before creating
      if (existingIndexes.length >= 60) {
        console.warn(`⚠️ Approaching MongoDB index limit (${existingIndexes.length}/64). Skipping index creation.`);
        return { indexName: null, created: false, error: 'Index limit approaching' };
      }
      
      // Build index spec
      const indexSpec: Record<string, 1 | -1> = {};
      for (const path of fieldPaths) {
        indexSpec[path] = 1;
      }
      
      // Create index in background
      console.log(`📊 Creating segment index: ${indexName} on fields: ${fieldPaths.join(', ')}`);
      await collection.createIndex(indexSpec, { 
        name: indexName, 
        background: true 
      });
      
      console.log(`✅ Created segment index: ${indexName}`);
      return { indexName, created: true };
      
    } catch (error: any) {
      console.error('Error creating segment index:', error.message);
      return { indexName: null, created: false, error: error.message };
    }
  }

  /**
   * Drop a segment index if no other segments are using it
   */
  async dropSegmentIndexIfUnused(
    indexName: string | null,
    currentSegmentId: string
  ): Promise<{ dropped: boolean; error?: string }> {
    if (!indexName) {
      return { dropped: false };
    }
    
    try {
      // Import Segment model dynamically to avoid circular dependency
      const { Segment } = await import('../models/Segment');
      
      // Check if any other segments use this index
      const otherSegmentsWithIndex = await Segment.countDocuments({
        indexName: indexName,
        _id: { $ne: currentSegmentId }
      });
      
      if (otherSegmentsWithIndex > 0) {
        console.log(`📊 Index ${indexName} still used by ${otherSegmentsWithIndex} other segments, not dropping`);
        return { dropped: false };
      }
      
      // Drop the index
      const client = await this.getClient();
      const usersDB = client.db('users');
      const collection = usersDB.collection(LOYALTY_COLLECTION);
      
      try {
        await collection.dropIndex(indexName);
        console.log(`🗑️ Dropped unused segment index: ${indexName}`);
        return { dropped: true };
      } catch (dropError: any) {
        // Index might not exist
        if (dropError.code === 27 || dropError.message?.includes('index not found')) {
          return { dropped: false };
        }
        throw dropError;
      }
      
    } catch (error: any) {
      console.error('Error dropping segment index:', error.message);
      return { dropped: false, error: error.message };
    }
  }

  /**
   * Analyze all existing segments and create/deduplicate indexes
   * Returns summary of indexes created
   */
  async analyzeAndCreateIndexesForAllSegments(): Promise<{
    segmentsAnalyzed: number;
    uniqueFieldCombinations: number;
    indexesCreated: number;
    indexesReused: number;
    segmentsUpdated: number;
    errors: string[];
  }> {
    const result = {
      segmentsAnalyzed: 0,
      uniqueFieldCombinations: 0,
      indexesCreated: 0,
      indexesReused: 0,
      segmentsUpdated: 0,
      errors: [] as string[]
    };
    
    try {
      const { Segment } = await import('../models/Segment');
      
      // Get all active segments
      const segments = await Segment.find({ isActive: true });
      result.segmentsAnalyzed = segments.length;
      
      // Track unique field combinations
      const indexNameToSegments: Map<string, string[]> = new Map();
      
      for (const segment of segments) {
        try {
          const fieldPaths = this.extractFieldPathsFromRules(segment.rules || []);
          
          if (fieldPaths.length <= 1) {
            // Skip segments with no useful compound index
            continue;
          }
          
          const indexName = this.generateIndexName(fieldPaths);
          
          // Track which segments share this index
          if (!indexNameToSegments.has(indexName)) {
            indexNameToSegments.set(indexName, []);
          }
          indexNameToSegments.get(indexName)!.push(segment._id.toString());
          
        } catch (segmentError: any) {
          result.errors.push(`Segment ${segment.name}: ${segmentError.message}`);
        }
      }
      
      result.uniqueFieldCombinations = indexNameToSegments.size;
      
      // Create indexes and update segments
      for (const [indexName, segmentIds] of indexNameToSegments) {
        try {
          // Get field paths from first segment in group
          const segment = segments.find(s => s._id.toString() === segmentIds[0]);
          if (!segment) continue;
          
          const { created, error } = await this.createOrReuseSegmentIndex(segment.rules || []);
          
          if (error) {
            result.errors.push(`Index ${indexName}: ${error}`);
            continue;
          }
          
          if (created) {
            result.indexesCreated++;
          } else {
            result.indexesReused++;
          }
          
          // Update all segments with this index name
          const updateResult = await Segment.updateMany(
            { _id: { $in: segmentIds } },
            { $set: { indexName: indexName } }
          );
          result.segmentsUpdated += updateResult.modifiedCount;
          
        } catch (indexError: any) {
          result.errors.push(`Creating index ${indexName}: ${indexError.message}`);
        }
      }
      
      console.log(`📊 Segment index analysis complete: ${result.indexesCreated} created, ${result.indexesReused} reused, ${result.segmentsUpdated} segments updated`);
      
      return result;
      
    } catch (error: any) {
      result.errors.push(`Analysis failed: ${error.message}`);
      return result;
    }
  }

  /**
   * Get current index count for the loyalty users collection
   */
  async getIndexCount(): Promise<{ count: number; limit: number; warning: boolean }> {
    try {
      const client = await this.getClient();
      const usersDB = client.db('users');
      const collection = usersDB.collection(LOYALTY_COLLECTION);
      const indexes = await collection.indexes();
      
      return {
        count: indexes.length,
        limit: 64,
        warning: indexes.length >= 55
      };
    } catch (error) {
      return { count: 0, limit: 64, warning: false };
    }
  }
}

export const mongoDBIndexService = new MongoDBIndexService();
