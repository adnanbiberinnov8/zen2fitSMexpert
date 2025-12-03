import { MongoClient, Collection, Db } from 'mongodb';
import { nanoid } from 'nanoid';

// Enhanced User v2 Schema Interface
interface EnhancedUserV2 {
  _id: string;
  userId: string;
  email: string;
  emailLower: string; // Normalized key for deduplication
  userType: 'loyalty' | 'newsletter';
  
  // Profile section (rich for SF users, basic for newsletter)
  profile: {
    firstName: string;
    lastName: string;
    displayName: string;
    dateOfBirth?: string;
    gender?: string;
    title?: string;
    preferredLanguage?: string;
    avatar?: {
      url?: string;
      uploadedAt?: string;
    };
  };
  
  // Contact information
  contact: {
    phone?: string;
    phoneNormalized?: string;
    alternativeEmail?: string;
    socialProfiles?: {
      platform: string;
      profileId: string;
      url?: string;
    }[];
  };
  
  // Address information
  address: {
    street?: string;
    city?: string;
    state?: string;
    country?: string;
    postalCode?: string;
    region?: string;
  };
  
  // Security and authentication
  security: {
    emailVerified: boolean;
    phoneVerified: boolean;
    twoFactorEnabled: boolean;
    lastLoginAt?: string;
    registrationDate?: string;
    accountStatus: 'active' | 'inactive' | 'suspended';
  };
  
  // Preferences - interests only
  preferences: {
    interests?: string;
  };
  
  // Consents - consent related fields only
  consents: {
    // Legacy flat structure for backward compatibility
    consent_sms?: boolean;
    consent_email?: boolean;
    consent?: boolean;
    request_delete?: boolean;
    
    // New detailed consent structure
    detailed?: Array<{
      type: "Membership Newsletter" | "Membership Loyalty" | "Channel Email" | "Channel SMS" | "Tracking";
      legalBasis: "acceptance of Terms&Conditions" | "un-subscribe" | "legitimate interest" | "contract";
      status: boolean;
      sources: string[];
      metadata?: {
        activeCampaign?: string;
        oldSitefinity?: string;
        facebookAPI?: string;
        source?: string;
        timestamp?: Date;
      };
    }>;
  };
  
  // Activity and engagement
  activity: {
    totalPurchases: number;
    lastPurchaseDate?: string;
    totalSpent: number;
    averageOrderValue: number;
    loyaltyPoints?: number;
    engagementScore: number;
    lastActivityDate?: string;
    eventsCount: number;
    favoriteCategories: string[];
  };
  
  // Email engagement (from user_email_interactions collection)
  emailEngagement?: {
    totalOpens: number;
    totalClicks: number;
    uniqueOpens: number;
    uniqueClicks: number;
    bounces: number;
    spamReports: number;
    totalDelivered: number;
    openRate: number;
    clickRate: number;
    lastOpenedAt?: string;
    lastClickedAt?: string;
    lastDeliveredAt?: string;
    engagementLevel: 'high' | 'medium' | 'low' | 'none';
    campaignsOpened: string[];
    campaignsClicked: string[];
  };
  
  // Metadata and system fields
  metadata: {
    source: 'sf' | 'newsletter' | 'manual';
    createdAt: string;
    updatedAt: string;
    version: string;
    tags: string[];
    notes?: string;
    customFields: Record<string, any>;
    rawSFData?: Record<string, any>; // Preserve original SF data
    enrichmentStatus: 'pending' | 'complete' | 'partial' | 'failed';
  };
}

interface SFProfile {
  emailLower: string;
  sfUserId?: string;
  profileData: Record<string, any>;
}

interface JobProgress {
  processed: number;
  total: number;
  stage: string;
  enriched: number;
  duplicatesSkipped: number;
  errors: number;
}

export class UnifiedBuilderService {
  private db!: Db;
  private client: MongoClient;
  private mongoUri: string;
  private heartbeatInterval?: NodeJS.Timeout;
  private lastHeartbeat = Date.now();
  private isConnected = false;
  
  constructor(mongoUri: string) {
    this.mongoUri = mongoUri;
    this.client = new MongoClient(mongoUri, {
      serverSelectionTimeoutMS: 60000, // Increased from 30s to 60s
      socketTimeoutMS: 0, // No socket timeout for long operations
      maxPoolSize: 10,
      minPoolSize: 2, // Keep minimum connections alive
      maxIdleTimeMS: 120000, // Keep connections for 2 minutes
      connectTimeoutMS: 30000,
      retryWrites: true,
      retryReads: true,
      heartbeatFrequencyMS: 10000, // Check connection every 10s
    });
  }

  async connect(): Promise<void> {
    await this.client.connect();
    this.db = this.client.db('users');
    this.isConnected = true;
    console.log('✅ UnifiedBuilderService connected to MongoDB with resilient settings');
  }

  async disconnect(): Promise<void> {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
    }
    this.isConnected = false;
    await this.client.close();
  }

  // Reconnect if connection was lost
  private async ensureConnection(): Promise<void> {
    try {
      // Try a simple ping to check connection
      await this.db.command({ ping: 1 });
    } catch (error) {
      console.log('⚠️ Connection lost, attempting to reconnect...');
      try {
        await this.client.close().catch(() => {});
        this.client = new MongoClient(this.mongoUri, {
          serverSelectionTimeoutMS: 60000,
          socketTimeoutMS: 0,
          maxPoolSize: 10,
          minPoolSize: 2,
          maxIdleTimeMS: 120000,
          connectTimeoutMS: 30000,
          retryWrites: true,
          retryReads: true,
        });
        await this.client.connect();
        this.db = this.client.db('users');
        this.isConnected = true;
        console.log('✅ Successfully reconnected to MongoDB');
      } catch (reconnectError) {
        console.error('❌ Failed to reconnect:', reconnectError);
        throw reconnectError;
      }
    }
  }

  // Retry wrapper for database operations
  private async withRetry<T>(
    operation: () => Promise<T>,
    operationName: string,
    maxRetries: number = 3
  ): Promise<T> {
    let lastError: Error | null = null;
    
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        await this.ensureConnection();
        return await operation();
      } catch (error: any) {
        lastError = error;
        const isRetryable = 
          error.code === 'ECONNREFUSED' ||
          error.code === 'ENOTFOUND' ||
          error.code === 'ETIMEDOUT' ||
          error.name === 'MongoNetworkError' ||
          error.name === 'MongoServerSelectionError' ||
          error.message?.includes('connection') ||
          error.message?.includes('topology');
        
        if (isRetryable && attempt < maxRetries) {
          const delay = Math.min(1000 * Math.pow(2, attempt), 30000); // Exponential backoff, max 30s
          console.log(`⚠️ ${operationName} failed (attempt ${attempt}/${maxRetries}), retrying in ${delay}ms...`);
          await new Promise(resolve => setTimeout(resolve, delay));
        } else if (!isRetryable) {
          throw error; // Non-retryable error
        }
      }
    }
    
    throw lastError || new Error(`${operationName} failed after ${maxRetries} attempts`);
  }

  // Normalize email for consistent deduplication
  private normalizeEmail(email: string): string {
    if (!email) return '';
    return email.toLowerCase().trim();
  }

  // Normalize GUID for consistent matching (remove hyphens, braces, lowercase)
  private normalizeGuid(guid: string): string {
    if (!guid) return '';
    return guid.toLowerCase()
               .replace(/[{}\-\s]/g, '') // Remove braces, hyphens, spaces
               .trim();
  }

  // Normalize phone number (basic implementation)
  private normalizePhone(phone: string): string {
    if (!phone) return '';
    return phone.replace(/\D/g, ''); // Remove non-digits
  }

  // Start heartbeat to prevent watchdog timeouts
  private startHeartbeat(jobId: string): void {
    this.heartbeatInterval = setInterval(async () => {
      this.lastHeartbeat = Date.now();
      try {
        await this.db.collection('jobs').updateOne(
          { _id: jobId as any },
          { 
            $set: { 
              lastHeartbeat: new Date(),
              status: 'running'
            } 
          },
          { upsert: true }
        );
      } catch (error) {
        console.warn('⚠️ Heartbeat update failed:', error);
      }
    }, 30000); // Every 30 seconds
  }

  // Update progress in database
  private async updateProgress(jobId: string, progress: JobProgress): Promise<void> {
    try {
      await this.db.collection('jobs').updateOne(
        { _id: jobId as any },
        { 
          $set: { 
            progress: progress,
            lastHeartbeat: new Date(),
            status: 'running'
          } 
        },
        { upsert: true }
      );
    } catch (error) {
      console.warn('⚠️ Progress update failed:', error);
    }
  }

  // Check existing processed data in all_users collection
  async checkExistingData(): Promise<void> {
    console.log('🔍 Checking existing processed data...');
    
    const allUsersCount = await this.db.collection('all_users_v2').countDocuments();
    console.log(`📊 all_users collection: ${allUsersCount} documents`);
    
    if (allUsersCount > 0) {
      // Check distribution
      const distribution = await this.db.collection('all_users_v2').aggregate([
        { $group: { _id: '$userType', count: { $sum: 1 } } },
        { $sort: { count: -1 } }
      ]).toArray();
      
      console.log('📊 Existing data distribution:', distribution);
      
      // Sample document
      const sample = await this.db.collection('all_users_v2').findOne();
      console.log('📄 Sample document structure:', Object.keys(sample || {}));
      
      // Check raw source collections anyway
      const sfUsersCount = await this.db.collection('airbyte_raw_sf_users').countDocuments();
      const newsletterCount = await this.db.collection('manual_raw_contacts').countDocuments(); 
      console.log(`📊 Raw source data - SF: ${sfUsersCount}, Newsletter: ${newsletterCount}`);
    }
  }

  // Build SF profile map for efficient lookups
  async buildSFProfileMap(): Promise<number> {
    console.log('🗂️ Building SF profile map for efficient lookups...');
    
    // Check existing data first  
    await this.checkExistingData();
    
    // Force raw processing to get enhanced v2 schema (ignore existing old schema data)
    console.log('🚀 Processing raw source data to generate enhanced v2 schema...');
    
    // Test direct collection access
    console.log('🧪 Testing direct collection access...');
    const sfUsersCount = await this.db.collection('airbyte_raw_sf_users').countDocuments();
    const newsletterCount = await this.db.collection('manual_raw_contacts').countDocuments();
    const profilesCount = await this.db.collection('airbyte_raw_sf_sitefinity_profile').countDocuments();
    
    console.log(`📊 airbyte_raw_sf_users count: ${sfUsersCount}`);
    console.log(`📊 manual_raw_contacts count: ${newsletterCount}`);
    console.log(`📊 airbyte_raw_sf_sitefinity_profile count: ${profilesCount}`);
    
    const sfSample = await this.db.collection('airbyte_raw_sf_users').findOne();
    console.log('🔍 SF Users Sample - ALL FIELDS:', Object.keys(sfSample._airbyte_data || sfSample));
    
    const profileSample = await this.db.collection('airbyte_raw_sf_sitefinity_profile').findOne();
    console.log('🔍 SF Profile Sample - ALL FIELDS:', Object.keys(profileSample._airbyte_data || profileSample));
    
    // Look for potential linking fields
    const sfUserData = sfSample._airbyte_data || sfSample;
    const profileData = profileSample._airbyte_data || profileSample;
    
    console.log('🔗 Potential SF User linking fields:', {
      id: sfUserData.id,
      userId: sfUserData.user_id,
      managerInfo: sfUserData.manager_info,
      profileId: sfUserData.profile_id,
      userIdGuid: sfUserData.user_id_guid
    });
    
    console.log('🔗 Potential SF Profile linking fields:', {
      id: profileData.id,
      userId: profileData.user_id,
      ownerUserId: profileData.owner_user_id,
      userIdGuid: profileData.user_id_guid
    });
    
    const sfProfilesCol = this.db.collection('sf_profiles_map');
    
    // Clear existing map and drop old indexes
    await sfProfilesCol.drop().catch(() => {}); // Drop entire collection to remove old indexes
    
    // Step 1: Load linking table (airbyte_raw_sf_user_profile) - CORRECTED!
    // Using batched fetching to avoid cursor timeouts
    console.log('📋 Step 1: Loading linking table (SF User Profile)...');
    const linkingMap = new Map<string, string>(); // ProfileId -> UserId
    
    let linkingRecords = 0;
    let linkingSkip = 0;
    const linkingBatchSize = 10000;
    let hasMoreLinking = true;
    
    while (hasMoreLinking) {
      const linkingBatch = await this.withRetry(async () => {
        return await this.db.collection('airbyte_raw_sf_user_profile')
          .find({})
          .skip(linkingSkip)
          .limit(linkingBatchSize)
          .toArray();
      }, `Fetch linking batch at offset ${linkingSkip}`);
      
      if (linkingBatch.length === 0) {
        hasMoreLinking = false;
        break;
      }
      
      for (const rawLinking of linkingBatch) {
        linkingRecords++;
        const data = rawLinking._airbyte_data || rawLinking;
        
        const userId = data.user_id;     // Links to SF Users
        const profileId = data.id;       // Links to SF Sitefinity Profile
        
        if (userId && profileId) {
          linkingMap.set(this.normalizeGuid(profileId), this.normalizeGuid(userId));
        }
        
        // Diagnostic logging for first few linking records
        if (linkingRecords <= 5) {
          console.log(`🔗 Linking record ${linkingRecords}:`, {
            userId: userId ? userId.substring(0, 8) + '...' : undefined,
            profileId: profileId ? profileId.substring(0, 8) + '...' : undefined,
            keys: Object.keys(data).slice(0, 10)
          });
        }
      }
      
      linkingSkip += linkingBatchSize;
      
      if (linkingSkip % 50000 === 0) {
        console.log(`📋 Linking progress: ${linkingRecords} records processed...`);
      }
    }
    
    console.log(`📋 Loaded ${linkingMap.size} profile-to-user mappings from ${linkingRecords} linking records`);
    
    // Step 2: Load actual profile data (airbyte_raw_sf_sitefinity_profile) - CORRECTED!
    // Using batched fetching with skip/limit to avoid cursor timeouts on long operations
    console.log('👤 Step 2: Loading actual profile data (SF Sitefinity Profile)...');
    
    let profiles: SFProfile[] = [];
    let totalProfiles = 0;
    let enrichedProfiles = 0;
    let recordsChecked = 0;
    const batchSize = 1000;
    const fetchBatchSize = 5000; // Fetch 5000 at a time with fresh cursors
    let hasMore = true;
    let skip = 0;
    
    while (hasMore) {
      // Use withRetry for each batch to handle connection issues
      const batch = await this.withRetry(async () => {
        return await this.db.collection('airbyte_raw_sf_sitefinity_profile')
          .find({})
          .skip(skip)
          .limit(fetchBatchSize)
          .toArray();
      }, `Fetch profiles batch at offset ${skip}`);
      
      if (batch.length === 0) {
        hasMore = false;
        break;
      }
      
      for (const rawProfile of batch) {
        recordsChecked++;
        const data = rawProfile._airbyte_data || rawProfile;
        
        const profileId = data.id;
        const normalizedProfileId = this.normalizeGuid(profileId);
        
        // Find corresponding userId from linking table
        const linkedUserId = linkingMap.get(normalizedProfileId);
        
        // Diagnostic logging for first few profiles
        if (recordsChecked <= 5) {
          console.log(`👤 Profile record ${recordsChecked}:`, {
            profileId: profileId ? profileId.substring(0, 8) + '...' : undefined,
            linkedUserId: linkedUserId ? linkedUserId.substring(0, 8) + '...' : undefined,
            hasLinking: !!linkedUserId,
            firstName: data.first_name,
            lastName: data.last_name,
            keys: Object.keys(data).slice(0, 10)
          });
        }
        
        if (profileId && linkedUserId) {
          enrichedProfiles++;
          const profile = {
            profileId: normalizedProfileId,
            userId: linkedUserId,  // From linking table
            profileData: data      // Actual profile data
          };
          
          profiles.push(profile as any);
          
          if (profiles.length >= batchSize) {
            await this.withRetry(async () => {
              await sfProfilesCol.insertMany(profiles as any[], { ordered: false });
            }, 'Insert profile batch');
            totalProfiles += profiles.length;
            profiles = [];
            console.log(`📝 Profile map: ${totalProfiles} profiles processed, ${enrichedProfiles}/${recordsChecked} successfully linked`);
          }
        }
      }
      
      skip += fetchBatchSize;
      
      // Check connection health periodically
      if (skip % 20000 === 0) {
        await this.ensureConnection();
      }
    }
    
    console.log(`📊 Profile processing complete: ${enrichedProfiles}/${recordsChecked} profiles successfully linked via 3-table join`);
    
    // Insert remaining profiles
    if (profiles.length > 0) {
      await sfProfilesCol.insertMany(profiles as any[], { ordered: false });
      totalProfiles += profiles.length;
    }
    
    // Create indexes for efficient lookups
    await sfProfilesCol.createIndex({ profileId: 1 }, { unique: true });
    await sfProfilesCol.createIndex({ userId: 1 });  // Link to SF Users
    
    console.log(`✅ SF profile map built: ${totalProfiles} profiles total, ${enrichedProfiles} successfully linked via 3-table join`);
    return totalProfiles;
  }

  // Transform SF user to enhanced v2 format with profile enrichment
  private async transformSFUserToV2(rawSF: any, profileMap: Map<string, any>): Promise<EnhancedUserV2> {
    const data = rawSF._airbyte_data || rawSF;
    const email = data.email || data.Email || data.user_name || '';
    const emailLower = this.normalizeEmail(email);
    
    // 3-table join profile lookup using normalized User ID 
    const normalizedUserId = this.normalizeGuid(data.id); // SF User's primary key
    const profile = profileMap.get(normalizedUserId);
    const profileData = profile?.profileData || {};
    
    // Enhanced diagnostic logging for enrichment coverage analysis
    const userId = data.id || data.user_id;
    if (Math.random() < 0.02) { // Log 2% of users for better coverage analysis
      console.log(`🔍 SF User enrichment attempt:`, {
        userId: userId?.substring(0, 8) + '...',
        hasProfile: !!profile,
        matchedBy: profile ? '3-table-join' : 'none',
        profileKeys: profile ? Object.keys(profileData).slice(0, 5) : [],
        enrichmentStatus: profile ? 'complete' : 'partial'
      });
    }
    
    return {
      _id: nanoid(),
      userId: data.UserId || data.Id || nanoid(),
      email,
      emailLower,
      userType: 'loyalty',
      
      profile: {
        firstName: data.FirstName || profileData.FirstName || profileData.first_name || '',
        lastName: data.LastName || profileData.LastName || profileData.last_name || '',
        displayName: data.DisplayName || profileData.DisplayName || `${data.FirstName || profileData.first_name || ''} ${data.LastName || profileData.last_name || ''}`.trim(),
        dateOfBirth: profileData.DateOfBirth || profileData.BirthDate || profileData.birthday,
        gender: profileData.Gender || profileData.gender,
        title: profileData.Title || profileData.title,
        preferredLanguage: data.Language || profileData.PreferredLanguage || profileData.preferred_language || 'en',
        avatar: {
          url: profileData.AvatarUrl || profileData.ProfileImageUrl,
          uploadedAt: profileData.AvatarUploadedAt
        }
      },
      
      contact: {
        phone: data.Phone || profileData.Phone || profileData.phone,
        phoneNormalized: this.normalizePhone(data.Phone || profileData.Phone || profileData.phone || ''),
        alternativeEmail: profileData.AlternativeEmail || profileData.SecondaryEmail,
        socialProfiles: []
      },
      
      address: {
        street: data.Address || profileData.Address,
        city: data.City || profileData.City,
        state: data.State || profileData.State,
        country: data.Country || profileData.Country,
        postalCode: data.PostalCode || data.ZipCode || profileData.PostalCode,
        region: data.Region || profileData.Region
      },
      
      security: {
        emailVerified: Boolean(data.EmailVerified || profileData.IsEmailVerified),
        phoneVerified: Boolean(data.PhoneVerified || profileData.IsPhoneVerified),
        twoFactorEnabled: Boolean(profileData.TwoFactorEnabled),
        lastLoginAt: data.LastLoginDate || profileData.LastLoginAt,
        registrationDate: data.RegistrationDate || data.CreatedDate || profileData.CreatedAt,
        // Check both data.IsActive AND profileData.Active (Sitefinity Aktiv field)
        // profileData.Active is boolean (true/false)
        accountStatus: (data.IsActive === false || profileData.Active === false) ? 'inactive' : 'active'
      },
      
      preferences: {
        interests: profileData.interest || profileData.interests || profileData.Interest || profileData.Interests
      },
      
      consents: {
        // Legacy flat structure for backward compatibility
        consent_sms: profileData.consent_sms,
        consent_email: profileData.consent_email,
        consent: profileData.consent,
        request_delete: profileData.request_delete,
        
        // New detailed consent structure
        detailed: this.generateDetailedConsents('loyalty', profileData, data)
      },
      
      activity: {
        totalPurchases: parseInt(data.TotalOrders || profileData.OrderCount || '0'),
        lastPurchaseDate: data.LastOrderDate || profileData.LastPurchaseDate,
        totalSpent: parseFloat(data.TotalSpent || profileData.TotalRevenue || '0'),
        averageOrderValue: parseFloat(data.AverageOrderValue || '0'),
        loyaltyPoints: parseInt(data.LoyaltyPoints || profileData.Points || '0'),
        engagementScore: parseFloat(profileData.EngagementScore || '0'),
        lastActivityDate: data.LastActivityDate || profileData.LastSeenAt,
        eventsCount: parseInt(profileData.EventCount || '0'),
        favoriteCategories: []
      },
      
      metadata: {
        source: 'sf',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        version: '2.0',
        tags: [],
        customFields: profileData,
        rawSFData: { sfUser: data, sitefinityProfile: profile },
        enrichmentStatus: profile ? 'complete' : 'partial'
      },
      
      // Keep rawSFData at top level for UI backward compatibility
      rawSFData: {
        sfUser: data,
        sitefinityProfile: profile
      }
    };
  }

  /**
   * Generate detailed consent structure based on user type and data
   */
  private generateDetailedConsents(userType: 'loyalty' | 'newsletter', profileData: any, sfData?: any): any[] {
    const consents: any[] = [];
    const now = new Date();
    
    if (userType === 'loyalty') {
      // 1. Membership Newsletter (for loyalty users who also have newsletter consent)
      consents.push({
        type: "Membership Newsletter",
        legalBasis: "acceptance of Terms&Conditions",
        status: Boolean(profileData.newsletter_consent),
        sources: ["newsletter_signup_form"],
        destinations: ["ActiveCampaign", "Old_Sitefinity", "Sitefinity"],
        timestamp: now
      });

      // 2. Membership Loyalty
      consents.push({
        type: "Membership Loyalty",
        legalBasis: "acceptance of Terms&Conditions",
        status: Boolean(profileData.consent || sfData?.IsActive !== false),
        sources: ["loyalty_signup_form"],
        destinations: ["Sitefinity"],
        timestamp: now
      });
      
      // 3. Channel: Email (consent)
      consents.push({
        type: "Channel: Email",
        legalBasis: "acceptance of Terms&Conditions",
        status: Boolean(profileData.consent_email),
        sources: ["newsletter_signup_form", "loyalty_signup_form"],
        destinations: ["Old_sitefinity", "ActiveCampaign", "Meta API"],
        timestamp: now
      });
      
      // 4. Channel: SMS (consent)
      consents.push({
        type: "Channel: SMS",
        legalBasis: "acceptance of Terms&Conditions", 
        status: Boolean(profileData.consent_sms),
        sources: ["newsletter_signup_form", "loyalty_signup_form"],
        destinations: ["sitefinity", "activecampaign", "meta api"],
        timestamp: now
      });

      // 5. Channel: Email (un-subscribe)
      consents.push({
        type: "Channel: Email",
        legalBasis: "un-subscribe",
        status: Boolean(!profileData.unsubscribe_email),
        sources: ["User_Profile"],
        destinations: ["Unsubscribe_form_email"],
        timestamp: now
      });

      // 6. Channel: SMS (un-subscribe)
      consents.push({
        type: "Channel: SMS",
        legalBasis: "un-subscribe",
        status: Boolean(!profileData.unsubscribe_sms),
        sources: ["User_Profile"],
        destinations: ["Unsubscribe_form_sms", "Infoip Unsubscribe"],
        timestamp: now
      });
      
      // 7. Tracking
      consents.push({
        type: "Tracking",
        legalBasis: "acceptance of Terms&Conditions",
        status: Boolean(profileData.consent && !profileData.request_delete),
        sources: ["loyalty_signup_form"],
        destinations: ["Analytics", "Tracking System"],
        timestamp: now
      });
      
    } else if (userType === 'newsletter') {
      // 1. Membership Newsletter
      consents.push({
        type: "Membership Newsletter", 
        legalBasis: "acceptance of Terms&Conditions",
        status: profileData.status !== 'unsubscribed',
        sources: ["newsletter_signup_form"],
        destinations: ["ActiveCampaign", "Old_Sitefinity", "Sitefinity"],
        timestamp: now
      });

      // 2. Membership Loyalty (false for newsletter users)
      consents.push({
        type: "Membership Loyalty",
        legalBasis: "acceptance of Terms&Conditions",
        status: false,
        sources: ["loyalty_signup_form"],
        destinations: ["Sitefinity"],
        timestamp: now
      });
      
      // 3. Channel: Email (consent)
      consents.push({
        type: "Channel: Email",
        legalBasis: "acceptance of Terms&Conditions",
        status: profileData.status !== 'unsubscribed',
        sources: ["newsletter_signup_form", "loyalty_signup_form"],
        destinations: ["Old_sitefinity", "ActiveCampaign", "Meta API"],
        timestamp: now
      });

      // 4. Channel: SMS (consent)
      consents.push({
        type: "Channel: SMS",
        legalBasis: "acceptance of Terms&Conditions",
        status: Boolean(profileData.sms_consent),
        sources: ["newsletter_signup_form", "loyalty_signup_form"],
        destinations: ["sitefinity", "activecampaign", "meta api"],
        timestamp: now
      });

      // 5. Channel: Email (un-subscribe)
      consents.push({
        type: "Channel: Email",
        legalBasis: "un-subscribe",
        status: Boolean(profileData.status !== 'unsubscribed'),
        sources: ["User_Profile"],
        destinations: ["Unsubscribe_form_email"],
        timestamp: now
      });

      // 6. Channel: SMS (un-subscribe)
      consents.push({
        type: "Channel: SMS",
        legalBasis: "un-subscribe",
        status: Boolean(!profileData.sms_unsubscribed),
        sources: ["User_Profile"],
        destinations: ["Unsubscribe_form_sms", "Infoip Unsubscribe"],
        timestamp: now
      });

      // 7. Tracking (basic for newsletter users)
      consents.push({
        type: "Tracking",
        legalBasis: "acceptance of Terms&Conditions",
        status: Boolean(profileData.status === 'subscribed'),
        sources: ["loyalty_signup_form"],
        destinations: ["Analytics", "Tracking System"],
        timestamp: now
      });
    }
    
    return consents;
  }

  // Transform newsletter user to enhanced v2 format
  private transformNewsletterUserToV2(rawNewsletter: any): EnhancedUserV2 {
    const data = rawNewsletter._airbyte_data || rawNewsletter;
    const email = data.email || data.Email || '';
    const emailLower = this.normalizeEmail(email);
    
    return {
      _id: nanoid(),
      userId: nanoid(),
      email,
      emailLower,
      userType: 'newsletter',
      
      profile: {
        firstName: data.first_name || data.firstName || '',
        lastName: data.last_name || data.lastName || '',
        displayName: `${data.first_name || ''} ${data.last_name || ''}`.trim() || email.split('@')[0],
        preferredLanguage: 'en'
      },
      
      contact: {
        phone: data.phone,
        phoneNormalized: this.normalizePhone(data.phone || ''),
        socialProfiles: []
      },
      
      address: {
        country: data.country,
        city: data.city,
        region: data.region
      },
      
      security: {
        emailVerified: Boolean(data.email_verified || data.confirmed),
        phoneVerified: false,
        twoFactorEnabled: false,
        registrationDate: data.created_at || data.subscribed_at,
        accountStatus: data.status === 'unsubscribed' ? 'inactive' : 'active'
      },
      
      preferences: {
        interests: data.interests || data.interest
      },
      
      consents: {
        // Legacy flat structure for backward compatibility
        consent_sms: Boolean(data.sms_consent),
        consent_email: data.status !== 'unsubscribed',
        consent: data.status !== 'unsubscribed',
        request_delete: Boolean(data.request_delete),
        
        // New detailed consent structure
        detailed: this.generateDetailedConsents('newsletter', data)
      },
      
      activity: {
        totalPurchases: 0,
        totalSpent: 0,
        averageOrderValue: 0,
        engagementScore: 0,
        eventsCount: 0,
        favoriteCategories: []
      },
      
      metadata: {
        source: 'newsletter',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        version: '2.0',
        tags: data.tags ? data.tags.split(',').map((t: string) => t.trim()) : [],
        customFields: data,
        enrichmentStatus: 'complete'
      }
    };
  }

  // Main build method - creates unified collection
  async buildUnifiedCollection(jobId: string): Promise<{ success: boolean; stats: any }> {
    console.log(`🚀 Starting unified collection build for job ${jobId}`);
    
    this.startHeartbeat(jobId);
    
    try {
      // Step 1: Build SF profile map
      const profileCount = await this.buildSFProfileMap();
      
      // Step 2: Create temporary collection
      const tempCollectionName = `unified_v2_tmp_${Date.now()}`;
      const tempCol = this.db.collection(tempCollectionName);
      
      // Create performance indexes (no unique constraints to allow upsert logic)
      await tempCol.createIndex({ emailLower: 1 });  // Non-unique for dedup filtering
      await tempCol.createIndex({ userType: 1 });
      await tempCol.createIndex({ 'preferences.newsletter': 1 });
      await tempCol.createIndex({ 'metadata.source': 1 });
      await tempCol.createIndex({ 'address.country': 1 });
      
      let progress: JobProgress = {
        processed: 0,
        total: 0,
        stage: 'sf_users',
        enriched: 0,
        duplicatesSkipped: 0,
        errors: 0
      };
      
      // Step 3: Process SF users first (Pass A)
      console.log('📝 Pass A: Processing SF users with profile enrichment...');
      
      // Load profile map into memory using 3-table join results (batched to avoid cursor timeout)
      const profileMapMem = new Map<string, any>();
      let profilesWithUserId = 0;
      let totalProfilesLoaded = 0;
      let profileSkip = 0;
      const profileFetchSize = 10000;
      let hasMoreProfiles = true;
      
      while (hasMoreProfiles) {
        const profileBatch = await this.withRetry(async () => {
          return await this.db.collection('sf_profiles_map')
            .find({})
            .skip(profileSkip)
            .limit(profileFetchSize)
            .toArray();
        }, `Fetch profile map batch at offset ${profileSkip}`);
        
        if (profileBatch.length === 0) {
          hasMoreProfiles = false;
          break;
        }
        
        for (const profile of profileBatch) {
          totalProfilesLoaded++;
          if (profile.userId) {
            profileMapMem.set(profile.userId, profile);
            profilesWithUserId++;
          }
        }
        
        profileSkip += profileFetchSize;
        if (profileSkip % 50000 === 0) {
          console.log(`📋 Profile map loading: ${totalProfilesLoaded} profiles loaded...`);
          await this.ensureConnection();
        }
      }
      
      console.log(`📋 Loaded ${totalProfilesLoaded} profiles: ${profilesWithUserId} have userId links from 3-table join`);
      
      // Process SF users with batched fetching to avoid cursor timeout
      let sfUsers: EnhancedUserV2[] = [];
      const batchSize = 1000;
      const sfFetchSize = 5000;
      let sfSkip = 0;
      let hasMoreSF = true;
      
      while (hasMoreSF) {
        const sfBatch = await this.withRetry(async () => {
          return await this.db.collection('airbyte_raw_sf_users')
            .find({})
            .skip(sfSkip)
            .limit(sfFetchSize)
            .toArray();
        }, `Fetch SF users batch at offset ${sfSkip}`);
        
        if (sfBatch.length === 0) {
          hasMoreSF = false;
          break;
        }
        
        for (const rawSF of sfBatch) {
          try {
            const enhancedUser = await this.transformSFUserToV2(rawSF, profileMapMem);
            sfUsers.push(enhancedUser);
            
            if (enhancedUser.metadata.enrichmentStatus === 'complete') {
              progress.enriched++;
            }
            
            if (sfUsers.length >= batchSize) {
              // Bulk upsert SF users with retry logic
              const batchToProcess = [...sfUsers];
              sfUsers = [];
              
              const operations = batchToProcess.map(user => ({
                replaceOne: {
                  filter: { emailLower: user.emailLower },
                  replacement: user,
                  upsert: true
                }
              }));
              
              await this.withRetry(
                () => tempCol.bulkWrite(operations, { ordered: false }),
                `SF batch insert (${progress.processed} users)`
              );
              progress.processed += batchToProcess.length;
              
              console.log(`📝 SF batch completed: ${progress.processed} users processed, ${progress.enriched} enriched`);
              await this.updateProgress(jobId, progress);
            }
          } catch (error) {
            progress.errors++;
            console.warn('⚠️ Error processing SF user:', error);
          }
        }
        
        sfSkip += sfFetchSize;
        
        // Check connection health periodically
        if (sfSkip % 20000 === 0) {
          await this.ensureConnection();
        }
      }
      
      // Process remaining SF users with retry logic
      if (sfUsers.length > 0) {
        const operations = sfUsers.map(user => ({
          replaceOne: {
            filter: { emailLower: user.emailLower },
            replacement: user,
            upsert: true
          }
        }));
        
        await this.withRetry(
          () => tempCol.bulkWrite(operations, { ordered: false }),
          `SF final batch insert (${sfUsers.length} users)`
        );
        progress.processed += sfUsers.length;
      }
      
      console.log(`✅ SF users completed: ${progress.processed} processed, ${progress.enriched} enriched`);
      
      // Step 4: Process newsletter users (Pass B)
      console.log('📝 Pass B: Processing newsletter users...');
      progress.stage = 'newsletter_users';
      
      // Process newsletter users with batched fetching to avoid cursor timeout
      let newsletterUsers: EnhancedUserV2[] = [];
      const nlFetchSize = 10000;
      let nlSkip = 0;
      let hasMoreNL = true;
      
      while (hasMoreNL) {
        const nlBatch = await this.withRetry(async () => {
          return await this.db.collection('manual_raw_contacts')
            .find({})
            .skip(nlSkip)
            .limit(nlFetchSize)
            .toArray();
        }, `Fetch newsletter batch at offset ${nlSkip}`);
        
        if (nlBatch.length === 0) {
          hasMoreNL = false;
          break;
        }
        
        for (const rawNewsletter of nlBatch) {
          try {
            const enhancedUser = this.transformNewsletterUserToV2(rawNewsletter);
            newsletterUsers.push(enhancedUser);
            
            if (newsletterUsers.length >= batchSize) {
              // Bulk upsert newsletter users with retry logic
              const batchToProcess = [...newsletterUsers];
              newsletterUsers = [];
              
              const operations = batchToProcess.map(user => ({
                updateOne: {
                  filter: { 
                    emailLower: user.emailLower
                  },
                  update: { $setOnInsert: user },
                  upsert: true
                }
              }));
              
              const result = await this.withRetry(
                () => tempCol.bulkWrite(operations, { ordered: false }),
                `Newsletter batch insert (${progress.processed} users)`
              );
              progress.processed += batchToProcess.length;
              progress.duplicatesSkipped += (batchToProcess.length - result.upsertedCount);
              
              console.log(`📝 Newsletter batch completed: ${progress.processed} processed, ${progress.duplicatesSkipped} duplicates skipped`);
              await this.updateProgress(jobId, progress);
            }
          } catch (error) {
            progress.errors++;
            console.warn('⚠️ Error processing newsletter user:', error);
          }
        }
        
        nlSkip += nlFetchSize;
        
        // Check connection health periodically
        if (nlSkip % 50000 === 0) {
          await this.ensureConnection();
        }
      }
      
      // Process remaining newsletter users
      if (newsletterUsers.length > 0) {
        const operations = newsletterUsers.map(user => ({
          updateOne: {
            filter: { 
              emailLower: user.emailLower
            },
            update: { $setOnInsert: user },
            upsert: true
          }
        }));
        
        const result = await tempCol.bulkWrite(operations, { ordered: false });
        progress.processed += newsletterUsers.length;
        progress.duplicatesSkipped += (newsletterUsers.length - result.upsertedCount);
      }
      
      console.log(`✅ Newsletter users completed: ${progress.processed} processed, ${progress.duplicatesSkipped} duplicates skipped`);
      
      // Step 5: Enrich with email engagement data from user_email_interactions
      console.log('📧 Enriching users with email engagement data...');
      progress.stage = 'email_engagement_enrichment';
      await this.updateProgress(jobId, progress);
      
      const emailInteractionsCol = this.db.collection('user_email_interactions');
      const interactionsCount = await emailInteractionsCol.countDocuments();
      console.log(`📊 Found ${interactionsCount} email interaction records to enrich`);
      
      if (interactionsCount > 0) {
        // Load all email interactions into memory for efficient lookup (batched to avoid cursor timeout)
        const emailInteractionsMap = new Map<string, any>();
        let intSkip = 0;
        const intFetchSize = 10000;
        let hasMoreInt = true;
        
        while (hasMoreInt) {
          const intBatch = await this.withRetry(async () => {
            return await emailInteractionsCol
              .find({})
              .skip(intSkip)
              .limit(intFetchSize)
              .toArray();
          }, `Fetch email interactions batch at offset ${intSkip}`);
          
          if (intBatch.length === 0) {
            hasMoreInt = false;
            break;
          }
          
          for (const interaction of intBatch) {
            emailInteractionsMap.set(interaction.emailLower, interaction);
          }
          
          intSkip += intFetchSize;
        }
        
        console.log(`📋 Loaded ${emailInteractionsMap.size} email interactions into memory`);
        
        // Update users in batches with email engagement data
        let enrichedCount = 0;
        let batchOps: any[] = [];
        const enrichBatchSize = 500;
        
        for (const [emailLower, interaction] of emailInteractionsMap) {
          const opens = interaction.stats?.totalOpens || 0;
          const clicks = interaction.stats?.totalClicks || 0;
          
          // Determine engagement level
          let engagementLevel: 'high' | 'medium' | 'low' | 'none' = 'none';
          if (clicks > 0) {
            engagementLevel = 'high';
          } else if (opens > 2) {
            engagementLevel = 'medium';
          } else if (opens > 0) {
            engagementLevel = 'low';
          }
          
          const emailEngagement = {
            totalOpens: interaction.stats?.totalOpens || 0,
            totalClicks: interaction.stats?.totalClicks || 0,
            uniqueOpens: interaction.stats?.uniqueOpens || 0,
            uniqueClicks: interaction.stats?.uniqueClicks || 0,
            bounces: interaction.stats?.bounces || 0,
            spamReports: interaction.stats?.spamReports || 0,
            totalDelivered: interaction.stats?.totalDelivered || 0,
            openRate: interaction.engagement?.openRate || 0,
            clickRate: interaction.engagement?.clickRate || 0,
            lastOpenedAt: interaction.engagement?.lastOpenedAt?.toISOString?.() || interaction.engagement?.lastOpenedAt,
            lastClickedAt: interaction.engagement?.lastClickedAt?.toISOString?.() || interaction.engagement?.lastClickedAt,
            lastDeliveredAt: interaction.engagement?.lastDeliveredAt?.toISOString?.() || interaction.engagement?.lastDeliveredAt,
            engagementLevel,
            campaignsOpened: interaction.campaigns?.opened || [],
            campaignsClicked: interaction.campaigns?.clicked || []
          };
          
          batchOps.push({
            updateOne: {
              filter: { emailLower },
              update: { $set: { emailEngagement } }
            }
          });
          
          if (batchOps.length >= enrichBatchSize) {
            await this.withRetry(
              () => tempCol.bulkWrite(batchOps, { ordered: false }),
              `Email engagement enrichment batch (${enrichedCount} users)`
            );
            enrichedCount += batchOps.length;
            batchOps = [];
            console.log(`📧 Enriched ${enrichedCount} users with email engagement data`);
          }
        }
        
        // Process remaining batch
        if (batchOps.length > 0) {
          await this.withRetry(
            () => tempCol.bulkWrite(batchOps, { ordered: false }),
            `Email engagement enrichment final batch`
          );
          enrichedCount += batchOps.length;
        }
        
        console.log(`✅ Email engagement enrichment completed: ${enrichedCount} users enriched`);
      } else {
        console.log('⚠️ No email interactions found, skipping enrichment');
      }
      
      // Step 6: Get final stats (updated to Step 7)
      const finalStats = await tempCol.aggregate([
        {
          $group: {
            _id: '$userType',
            count: { $sum: 1 },
            enriched: { 
              $sum: { 
                $cond: [{ $eq: ['$metadata.enrichmentStatus', 'complete'] }, 1, 0] 
              }
            },
            withEmailEngagement: {
              $sum: {
                $cond: [{ $gt: ['$emailEngagement.totalDelivered', 0] }, 1, 0]
              }
            }
          }
        }
      ]).toArray();
      
      // Step 6: Atomic rename to final collection
      console.log('🔄 Performing atomic collection swap...');
      await this.db.renameCollection(tempCollectionName, 'all_users_v2', { dropTarget: true });
      
      // Clear heartbeat
      if (this.heartbeatInterval) {
        clearInterval(this.heartbeatInterval);
      }
      
      const stats = {
        totalProcessed: progress.processed,
        sfUsersEnriched: progress.enriched,
        duplicatesSkipped: progress.duplicatesSkipped,
        errors: progress.errors,
        profileMapSize: profileCount,
        finalDistribution: finalStats
      };
      
      console.log('🎉 Unified collection build completed successfully!');
      console.log('📊 Final stats:', JSON.stringify(stats, null, 2));
      
      return { success: true, stats };
      
    } catch (error) {
      console.error('❌ Unified collection build failed:', error);
      
      // Clear heartbeat
      if (this.heartbeatInterval) {
        clearInterval(this.heartbeatInterval);
      }
      
      throw error;
    }
  }

  /**
   * Get paginated users from Enhanced V2 collection with detailed consent structure
   */
  async getEnhancedV2Users(
    page: number = 0, 
    limit: number = 10, 
    search: string = "",
    filters: any = {},
    sortBy: string = "createdAt",
    sortOrder: "asc" | "desc" = "desc"
  ): Promise<{
    users: EnhancedUserV2[];
    pagination: {
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    };
  }> {
    console.log(`🔍 Enhanced V2 Users API: page=${page}, limit=${limit}, search="${search}", filters:`, JSON.stringify(filters, null, 2));
    
    // Build MongoDB query
    const query: any = {};
    
    // Search across multiple fields
    if (search) {
      query.$or = [
        { 'profile.firstName': { $regex: search, $options: 'i' } },
        { 'profile.lastName': { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
        { 'profile.displayName': { $regex: search, $options: 'i' } }
      ];
    }
    
    // Apply filters
    if (filters.hasPhone === true) query['contact.phone'] = { $exists: true, $nin: [null, ''] };
    if (filters.hasPhone === false) query.$or = [
      { 'contact.phone': { $exists: false } },
      { 'contact.phone': null },
      { 'contact.phone': '' }
    ];
    
    if (filters.hasName === true) {
      query.$and = query.$and || [];
      query.$and.push({
        $or: [
          { 'profile.firstName': { $exists: true, $nin: [null, ''] } },
          { 'profile.lastName': { $exists: true, $nin: [null, ''] } }
        ]
      });
    }
    
    if (filters.emailConsent === true) query['consents.consent_email'] = true;
    if (filters.emailConsent === false) query['consents.consent_email'] = { $ne: true };
    
    if (filters.smsConsent === true) query['consents.consent_sms'] = true;
    if (filters.smsConsent === false) query['consents.consent_sms'] = { $ne: true };
    
    if (filters.source && filters.source !== "all") {
      query.userType = filters.source;
    }
    
    if (filters.country && filters.country !== "all") {
      query['address.country'] = filters.country;
    }
    
    // Build sort criteria
    const sortCriteria: any = {};
    if (sortBy === "createdAt") {
      sortCriteria['metadata.createdAt'] = sortOrder === 'asc' ? 1 : -1;
    } else if (sortBy === "email") {
      sortCriteria.email = sortOrder === 'asc' ? 1 : -1;
    } else if (sortBy === "name") {
      sortCriteria['profile.displayName'] = sortOrder === 'asc' ? 1 : -1;
    }
    
    try {
      // Get total count
      const total = await this.db.collection('all_users_v2').countDocuments(query);
      
      // Get paginated results
      const users = await this.db.collection('all_users_v2')
        .find(query)
        .sort(sortCriteria)
        .skip(page * limit)
        .limit(limit)
        .toArray();
      
      console.log(`✅ Enhanced V2 Users API result: ${users.length} users, total: ${total}`);
      
      return {
        users: users as EnhancedUserV2[],
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit)
        }
      };
    } catch (error) {
      console.error('❌ Error fetching Enhanced V2 users:', error);
      throw new Error(`Failed to fetch Enhanced V2 users: ${error}`);
    }
  }
}

// Export factory function to avoid connection issues at import time
let unifiedBuilderInstance: UnifiedBuilderService | null = null;

export const unifiedBuilderService = {
  getInstance(): UnifiedBuilderService {
    if (!unifiedBuilderInstance) {
      unifiedBuilderInstance = new UnifiedBuilderService();
    }
    return unifiedBuilderInstance;
  },
  
  async getEnhancedV2Users(page: number = 0, limit: number = 10, search: string = "", filters: any = {}, sortBy: string = "createdAt", sortOrder: "asc" | "desc" = "desc") {
    return this.getInstance().getEnhancedV2Users(page, limit, search, filters, sortBy, sortOrder);
  }
};