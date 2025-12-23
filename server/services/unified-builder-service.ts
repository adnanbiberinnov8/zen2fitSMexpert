import { MongoClient, Collection, Db } from 'mongodb';
import { nanoid } from 'nanoid';

interface EnhancedUserV2 {
  _id: string;
  userId: string;
  email: string;
  emailLower: string;
  userType: 'loyalty' | 'newsletter';
  profile: {
    firstName: string;
    lastName: string;
    displayName: string;
    dateOfBirth?: string;
    gender?: string;
    title?: string;
    preferredLanguage?: string;
    avatar?: { url?: string; uploadedAt?: string; };
  };
  contact: {
    phone?: string;
    phoneNormalized?: string;
    alternativeEmail?: string;
    socialProfiles?: { platform: string; profileId: string; url?: string; }[];
  };
  address: {
    street?: string;
    city?: string;
    state?: string;
    country?: string;
    postalCode?: string;
    region?: string;
  };
  security: {
    emailVerified: boolean;
    phoneVerified: boolean;
    twoFactorEnabled: boolean;
    lastLoginAt?: string;
    registrationDate?: string;
    accountStatus: 'active' | 'inactive' | 'suspended';
  };
  preferences: { interests?: string; };
  consents: {
    consent_sms?: boolean;
    consent_email?: boolean;
    consent?: boolean;
    request_delete?: boolean;
    detailed?: any[];
  };
  activity: {
    totalPurchases: number;
    lastPurchaseDate?: string;
    totalSpent: number;
    totalSpentEur: number;
    averageOrderValue: number;
    averageOrderValueEur: number;
    loyaltyPoints?: number;
    engagementScore: number;
    lastActivityDate?: string;
    eventsCount: number;
    favoriteCategories: string[];
    spent30Days: number;
    spent90Days: number;
    spent365Days: number;
    orders30Days: number;
    orders90Days: number;
    lastOrderDaysAgo?: number;
    usedCoupon: boolean;
    couponCodes: string[];
  };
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
  };
  pixelOrders?: {
    totalOrders: number;
    totalRevenue: number;
    totalRevenueEur: number;
    totalDiscount: number;
    totalItems: number;
    avgOrderValue: number;
    avgOrderValueEur: number;
    firstOrderDate?: string;
    lastOrderDate?: string;
    currencies: string[];
    countries: string[];
    couponsUsed: string[];
    spent30Days: number;
    spent90Days: number;
    spent365Days: number;
    orders30Days: number;
    orders90Days: number;
  };
  metadata: {
    source: 'sf' | 'newsletter' | 'manual';
    createdAt: string;
    updatedAt: string;
    version: string;
    tags: string[];
    notes?: string;
    customFields: Record<string, any>;
    rawSFData?: Record<string, any>;
    enrichmentStatus: 'pending' | 'complete' | 'partial' | 'failed';
  };
  rawSFData?: any;
}

interface JobProgress {
  processed: number;
  total: number;
  stage: string;
  enriched: number;
  duplicatesSkipped: number;
  errors: number;
}

const BATCH_SIZE = 10000;
const WRITE_BATCH_SIZE = 5000;

export class UnifiedBuilderService {
  private db!: Db;
  private client: MongoClient;
  private mongoUri: string;
  private heartbeatInterval?: NodeJS.Timeout;
  private isConnected = false;
  private cachedProfileMap: Map<string, any> | null = null;
  private profileMapLastBuilt: Date | null = null;
  private debugProfileLogged = false;
  
  constructor(mongoUri: string) {
    this.mongoUri = mongoUri;
    this.client = new MongoClient(mongoUri, {
      serverSelectionTimeoutMS: 60000,
      socketTimeoutMS: 0,
      maxPoolSize: 20,
      minPoolSize: 5,
      maxIdleTimeMS: 300000,
      connectTimeoutMS: 30000,
      retryWrites: true,
      retryReads: true,
      heartbeatFrequencyMS: 10000,
    });
  }

  async connect(): Promise<void> {
    await this.client.connect();
    this.db = this.client.db('users');
    this.isConnected = true;
    console.log('✅ UnifiedBuilderService connected to MongoDB (optimized)');
  }

  async disconnect(): Promise<void> {
    if (this.heartbeatInterval) clearInterval(this.heartbeatInterval);
    this.isConnected = false;
    await this.client.close();
  }

  private async ensureConnection(): Promise<void> {
    try {
      await this.db.command({ ping: 1 });
    } catch (error) {
      console.log('⚠️ Connection lost, reconnecting...');
      await this.client.close().catch(() => {});
      this.client = new MongoClient(this.mongoUri, {
        serverSelectionTimeoutMS: 60000,
        socketTimeoutMS: 0,
        maxPoolSize: 20,
        minPoolSize: 5,
      });
      await this.client.connect();
      this.db = this.client.db('users');
      console.log('✅ Reconnected to MongoDB');
    }
  }

  private async withRetry<T>(operation: () => Promise<T>, name: string, maxRetries = 3): Promise<T> {
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        await this.ensureConnection();
        return await operation();
      } catch (error: any) {
        const isRetryable = error.code === 'ECONNREFUSED' || error.name === 'MongoNetworkError' || 
                           error.message?.includes('connection') || error.message?.includes('topology');
        if (isRetryable && attempt < maxRetries) {
          const delay = Math.min(1000 * Math.pow(2, attempt), 30000);
          console.log(`⚠️ ${name} failed (attempt ${attempt}), retrying in ${delay}ms...`);
          await new Promise(r => setTimeout(r, delay));
        } else {
          throw error;
        }
      }
    }
    throw new Error(`${name} failed after ${maxRetries} attempts`);
  }

  private startHeartbeat(jobId: string): void {
    this.heartbeatInterval = setInterval(async () => {
      try {
        await this.ensureConnection();
      } catch (e) {
        console.warn('Heartbeat failed:', e);
      }
    }, 30000);
  }

  private async updateProgress(jobId: string, progress: JobProgress, totalEstimate: number = 0): Promise<void> {
    try {
      const pct = totalEstimate > 0 ? Math.min(Math.round((progress.processed / totalEstimate) * 100), 99) : 50;
      await this.db.collection('system_jobs').updateOne(
        { _id: jobId } as any,
        { $set: { progress: pct, currentPhase: progress.stage, updatedAt: new Date() } }
      );
    } catch (e) {}
  }

  private normalizeEmail(email: string): string {
    return (email || '').toLowerCase().trim();
  }

  private normalizeGuid(guid: string): string {
    return (guid || '').toLowerCase().replace(/-/g, '');
  }

  private normalizeCountryCode(value: string | undefined): string | undefined {
    if (!value) return undefined;
    const upper = value.toUpperCase().trim();
    // Map language codes to ISO country codes
    // Handle all variants: sr, SR, rs, RS -> RS (Serbia)
    if (upper === 'SR' || upper === 'RS') return 'RS'; // Serbian -> Serbia
    if (upper === 'HR') return 'HR'; // Croatian -> Croatia
    if (upper === 'SI') return 'SI'; // Slovenian -> Slovenia
    if (upper === 'BG') return 'BG'; // Bulgarian -> Bulgaria
    if (upper === 'EN') return 'EN'; // English
    if (upper === 'ME') return 'ME'; // Montenegro
    if (upper === 'BA') return 'BA'; // Bosnia
    if (upper === 'MK') return 'MK'; // North Macedonia
    if (upper === 'XK') return 'XK'; // Kosovo
    return upper;
  }

  private normalizeInterest(value: string | number | null | undefined): string {
    // Map interest codes to readable values
    // 0 or 1 = Women and Men (both)
    // 2 = Women only
    // 3 = Men only
    // null/undefined = Women and Men (default)
    if (value === null || value === undefined || value === '') {
      return 'Women and Men';
    }
    
    const strValue = String(value).trim();
    
    if (strValue === '0' || strValue === '1') return 'Women and Men';
    if (strValue === '2') return 'Women';
    if (strValue === '3') return 'Men';
    
    // If it's already a readable value, normalize it
    const lower = strValue.toLowerCase();
    if (lower.includes('woman') && lower.includes('man')) return 'Women and Men';
    if (lower.includes('woman') || lower.includes('women') || lower.includes('female')) return 'Women';
    if (lower.includes('man') || lower.includes('men') || lower.includes('male')) return 'Men';
    
    // Return original if no mapping found
    return strValue || 'Women and Men';
  }

  private normalizePhone(phone: string): string {
    return (phone || '').replace(/\D/g, '');
  }

  // ============================================
  // CACHED PROFILE MAP - Build once, reuse
  // ============================================
  
  async buildAndCacheProfileMap(forceRebuild = false): Promise<number> {
    const cacheCol = this.db.collection('sf_profiles_map_cached');
    
    if (!forceRebuild) {
      const cacheInfo = await cacheCol.findOne({ _id: '_cache_metadata' } as any);
      if (cacheInfo && cacheInfo.builtAt) {
        const ageHours = (Date.now() - new Date(cacheInfo.builtAt).getTime()) / (1000 * 60 * 60);
        if (ageHours < 24) {
          console.log(`📋 Using cached profile map (built ${ageHours.toFixed(1)}h ago)`);
          return cacheInfo.totalProfiles || 0;
        }
      }
    }

    console.log('🔧 Building fresh SF profile map cache...');
    const startTime = Date.now();
    
    // Clear existing cache completely
    try {
      await cacheCol.drop();
      console.log('  ✓ Dropped existing cache collection');
    } catch (e) {
      // Collection might not exist, that's fine
      console.log('  ℹ No existing cache to drop');
    }
    
    // Small delay to ensure drop completes
    await new Promise(resolve => setTimeout(resolve, 500));
    
    // Step 1: Load linking table into memory
    console.log('📋 Step 1: Loading linking table...');
    const linkingMap = new Map<string, string>();
    let skip = 0;
    
    while (true) {
      const batch = await this.withRetry(async () => {
        return await this.db.collection('airbyte_raw_sf_user_profile')
          .find({}).skip(skip).limit(BATCH_SIZE).toArray();
      }, `Load linking batch ${skip}`);
      
      if (batch.length === 0) break;
      
      for (const doc of batch) {
        const data = doc._airbyte_data || doc;
        if (data.user_id && data.id) {
          linkingMap.set(this.normalizeGuid(data.id), this.normalizeGuid(data.user_id));
        }
      }
      skip += BATCH_SIZE;
      if (skip % 50000 === 0) console.log(`  Linking: ${skip} records...`);
    }
    console.log(`✅ Loaded ${linkingMap.size} profile-to-user mappings`);

    // Step 2: Process profiles and save to cache
    console.log('📋 Step 2: Processing and caching profiles...');
    let profilesProcessed = 0;
    let profilesLinked = 0;
    let duplicatesSkipped = 0;
    let batch: any[] = [];
    const seenProfileIds = new Set<string>(); // Track to avoid duplicates
    skip = 0;
    
    while (true) {
      const profiles = await this.withRetry(async () => {
        return await this.db.collection('airbyte_raw_sf_sitefinity_profile')
          .find({}).skip(skip).limit(BATCH_SIZE).toArray();
      }, `Load profiles batch ${skip}`);
      
      if (profiles.length === 0) break;
      
      for (const doc of profiles) {
        profilesProcessed++;
        const data = doc._airbyte_data || doc;
        const profileId = this.normalizeGuid(data.id);
        
        // Skip if we've already seen this profile ID
        if (seenProfileIds.has(profileId)) {
          duplicatesSkipped++;
          continue;
        }
        
        const userId = linkingMap.get(profileId);
        
        if (userId) {
          seenProfileIds.add(profileId);
          profilesLinked++;
          batch.push({
            updateOne: {
              filter: { _id: profileId },
              update: { $set: { profileId, userId, profileData: data } },
              upsert: true
            }
          });
          
          if (batch.length >= WRITE_BATCH_SIZE) {
            await this.withRetry(async () => {
              await cacheCol.bulkWrite(batch, { ordered: false });
            }, 'Upsert profile cache batch');
            batch = [];
          }
        }
      }
      
      skip += BATCH_SIZE;
      if (skip % 50000 === 0) {
        console.log(`  Profiles: ${profilesProcessed} processed, ${profilesLinked} linked, ${duplicatesSkipped} dups skipped...`);
        await this.ensureConnection();
      }
    }
    
    if (batch.length > 0) {
      await cacheCol.bulkWrite(batch, { ordered: false });
    }
    
    if (duplicatesSkipped > 0) {
      console.log(`  ℹ Skipped ${duplicatesSkipped} duplicate profile IDs`);
    }
    
    // Store cache metadata (use upsert to avoid duplicate key error)
    await cacheCol.updateOne(
      { _id: '_cache_metadata' } as any,
      { $set: {
        builtAt: new Date(),
        totalProfiles: profilesLinked,
        buildTimeMs: Date.now() - startTime
      }},
      { upsert: true }
    );
    
    await cacheCol.createIndex({ userId: 1 });
    
    const buildTime = ((Date.now() - startTime) / 1000).toFixed(1);
    console.log(`✅ Profile map cached: ${profilesLinked} profiles in ${buildTime}s`);
    
    return profilesLinked;
  }

  private async loadCachedProfileMap(): Promise<Map<string, any>> {
    if (this.cachedProfileMap && this.profileMapLastBuilt) {
      const ageMinutes = (Date.now() - this.profileMapLastBuilt.getTime()) / (1000 * 60);
      if (ageMinutes < 60) {
        console.log(`📋 Using in-memory profile map (${ageMinutes.toFixed(0)}min old)`);
        return this.cachedProfileMap;
      }
    }

    console.log('📋 Loading profile map from cache...');
    const startTime = Date.now();
    const profileMap = new Map<string, any>();
    const cacheCol = this.db.collection('sf_profiles_map_cached');
    let skip = 0;
    
    while (true) {
      const batch = await this.withRetry(async () => {
        return await cacheCol.find({ _id: { $ne: '_cache_metadata' } } as any)
          .skip(skip).limit(BATCH_SIZE).toArray();
      }, `Load cached profiles ${skip}`);
      
      if (batch.length === 0) break;
      
      for (const doc of batch) {
        if (doc.userId) profileMap.set(doc.userId, doc);
      }
      skip += BATCH_SIZE;
    }
    
    this.cachedProfileMap = profileMap;
    this.profileMapLastBuilt = new Date();
    
    console.log(`✅ Loaded ${profileMap.size} profiles in ${((Date.now() - startTime) / 1000).toFixed(1)}s`);
    return profileMap;
  }

  // ============================================
  // LOYALTY USERS GENERATION (Phase 1)
  // ============================================
  
  async generateLoyaltyUsers(jobId: string): Promise<{ success: boolean; stats: any }> {
    console.log(`🚀 Starting Loyalty Users generation (job ${jobId})`);
    this.startHeartbeat(jobId);
    const startTime = Date.now();
    
    try {
      // Ensure profile map cache exists
      await this.buildAndCacheProfileMap(false);
      const profileMap = await this.loadCachedProfileMap();
      
      // Load email interactions for enrichment
      const emailInteractionsMap = await this.loadEmailInteractions();
      
      // Load pixel order stats for enrichment
      const pixelOrdersMap = await this.loadPixelOrderStats();
      
      const allUsersCol = this.db.collection('all_users_v2');
      
      // Create comprehensive indexes if they don't exist
      console.log('📊 Creating performance indexes for loyalty collection...');
      await allUsersCol.createIndex({ emailLower: 1 }).catch(() => {});
      await allUsersCol.createIndex({ userType: 1 }).catch(() => {});
      await allUsersCol.createIndex({ 'address.country': 1 }).catch(() => {});
      await allUsersCol.createIndex({ 'profile.email': 1 }).catch(() => {});
      await allUsersCol.createIndex({ 'security.createdAt': -1 }).catch(() => {});
      await allUsersCol.createIndex({ 'preferences.newsletter': 1 }).catch(() => {});
      await allUsersCol.createIndex({ source: 1 }).catch(() => {});
      await allUsersCol.createIndex({ 'activity.totalPurchases': 1 }).catch(() => {});
      await allUsersCol.createIndex({ 'activity.totalSpent': 1 }).catch(() => {});
      await allUsersCol.createIndex({ 'activity.totalSpentEur': 1 }).catch(() => {});
      await allUsersCol.createIndex({ 'activity.orders30Days': 1 }).catch(() => {});
      await allUsersCol.createIndex({ 'activity.orders90Days': 1 }).catch(() => {});
      await allUsersCol.createIndex({ 'activity.spent30Days': 1 }).catch(() => {});
      await allUsersCol.createIndex({ 'activity.spent90Days': 1 }).catch(() => {});
      await allUsersCol.createIndex({ 'activity.spent365Days': 1 }).catch(() => {});
      await allUsersCol.createIndex({ 'activity.lastOrderDaysAgo': 1 }).catch(() => {});
      await allUsersCol.createIndex({ 'activity.usedCoupon': 1 }).catch(() => {});
      console.log('✅ Loyalty indexes created (including activity fields)');
      
      // Clear existing loyalty users
      console.log('🗑️ Removing existing loyalty users...');
      await this.withRetry(async () => {
        await allUsersCol.deleteMany({ userType: 'loyalty' });
      }, 'Delete existing loyalty users');
      
      let progress: JobProgress = {
        processed: 0, total: 0, stage: 'loyalty_users',
        enriched: 0, duplicatesSkipped: 0, errors: 0
      };
      
      // Track seen emails in memory to skip duplicates (faster than DB lookups)
      const seenEmails = new Set<string>();
      
      // Process SF users in batches
      console.log('📝 Processing SF users...');
      let skip = 0;
      let batch: any[] = [];
      
      while (true) {
        const sfBatch = await this.withRetry(async () => {
          return await this.db.collection('airbyte_raw_sf_users')
            .find({}).skip(skip).limit(BATCH_SIZE).toArray();
        }, `Fetch SF users ${skip}`);
        
        if (sfBatch.length === 0) break;
        
        for (const rawSF of sfBatch) {
          try {
            const user = this.transformSFUserToV2(rawSF, profileMap);
            
            // Skip duplicate emails (in-memory deduplication)
            if (seenEmails.has(user.emailLower)) {
              progress.duplicatesSkipped++;
              continue;
            }
            seenEmails.add(user.emailLower);
            
            // Enrich with email engagement
            const emailData = emailInteractionsMap.get(user.emailLower);
            if (emailData) {
              user.emailEngagement = this.buildEmailEngagement(emailData);
            }
            
            // Enrich with pixel order stats
            const orderStats = pixelOrdersMap.get(user.emailLower);
            if (orderStats) {
              user.activity.totalPurchases = orderStats.totalOrders;
              user.activity.totalSpent = orderStats.totalRevenue;
              user.activity.totalSpentEur = orderStats.totalRevenueEur;
              user.activity.averageOrderValue = orderStats.avgOrderValue;
              user.activity.averageOrderValueEur = orderStats.avgOrderValueEur;
              user.activity.lastPurchaseDate = orderStats.lastOrderDate?.toISOString();
              user.activity.spent30Days = orderStats.spent30Days;
              user.activity.spent90Days = orderStats.spent90Days;
              user.activity.spent365Days = orderStats.spent365Days;
              user.activity.orders30Days = orderStats.orders30Days;
              user.activity.orders90Days = orderStats.orders90Days;
              user.activity.lastOrderDaysAgo = orderStats.lastOrderDaysAgo;
              user.activity.usedCoupon = orderStats.couponsUsed.length > 0;
              user.activity.couponCodes = orderStats.couponsUsed;
              user.pixelOrders = {
                totalOrders: orderStats.totalOrders,
                totalRevenue: orderStats.totalRevenue,
                totalRevenueEur: orderStats.totalRevenueEur,
                totalDiscount: orderStats.totalDiscount,
                totalItems: orderStats.totalItems,
                avgOrderValue: orderStats.avgOrderValue,
                avgOrderValueEur: orderStats.avgOrderValueEur,
                firstOrderDate: orderStats.firstOrderDate?.toISOString(),
                lastOrderDate: orderStats.lastOrderDate?.toISOString(),
                currencies: orderStats.currencies,
                countries: orderStats.countries,
                couponsUsed: orderStats.couponsUsed,
                spent30Days: orderStats.spent30Days,
                spent90Days: orderStats.spent90Days,
                spent365Days: orderStats.spent365Days,
                orders30Days: orderStats.orders30Days,
                orders90Days: orderStats.orders90Days
              };
            }
            
            batch.push(user);
            
            if (user.metadata.enrichmentStatus === 'complete') progress.enriched++;
            
            if (batch.length >= WRITE_BATCH_SIZE) {
              await this.insertUserBatch(allUsersCol, batch, 'loyalty');
              progress.processed += batch.length;
              batch = [];
              console.log(`  ✓ Loyalty: ${progress.processed} users, ${progress.enriched} enriched, ${progress.duplicatesSkipped} duplicates skipped`);
              await this.updateProgress(jobId, progress, 110000);
            }
          } catch (e) {
            progress.errors++;
          }
        }
        
        skip += BATCH_SIZE;
        if (skip % 50000 === 0) await this.ensureConnection();
      }
      
      // Insert remaining
      if (batch.length > 0) {
        await this.insertUserBatch(allUsersCol, batch, 'loyalty');
        progress.processed += batch.length;
      }
      
      // Promote unknown users: remove from unknown_users if they now exist as loyalty users
      console.log('🔄 Promoting unknown users: checking for matches with new loyalty users...');
      try {
        const { UnknownUser } = await import('../models/UnknownUser.js');
        const seenEmailsArray = Array.from(seenEmails);
        const promoted = await UnknownUser.deleteMany({ emailLower: { $in: seenEmailsArray } });
        if (promoted.deletedCount > 0) {
          console.log(`👤 Promoted ${promoted.deletedCount} unknown users (now registered as loyalty users)`);
        }
      } catch (err: any) {
        console.log('⚠️ Could not check unknown users for promotion:', err.message);
      }
      
      if (this.heartbeatInterval) clearInterval(this.heartbeatInterval);
      
      const duration = ((Date.now() - startTime) / 1000 / 60).toFixed(1);
      console.log(`✅ Loyalty generation complete: ${progress.processed} users in ${duration} minutes`);
      
      return {
        success: true,
        stats: {
          loyaltyUsers: progress.processed,
          enriched: progress.enriched,
          errors: progress.errors,
          durationMinutes: parseFloat(duration)
        }
      };
    } catch (error) {
      if (this.heartbeatInterval) clearInterval(this.heartbeatInterval);
      console.error('❌ Loyalty generation failed:', error);
      throw error;
    }
  }

  // ============================================
  // NEWSLETTER USERS GENERATION (Phase 2)
  // ============================================
  
  async generateNewsletterUsers(jobId: string): Promise<{ success: boolean; stats: any }> {
    console.log(`🚀 Starting Newsletter Users generation (job ${jobId})`);
    this.startHeartbeat(jobId);
    const startTime = Date.now();
    
    try {
      // Load email interactions for enrichment
      const emailInteractionsMap = await this.loadEmailInteractions();
      
      const loyaltyCol = this.db.collection('all_users_v2');
      const newsletterCol = this.db.collection('all_users_newsletter');
      
      // Create comprehensive indexes on newsletter collection (matching all_users_v2 structure)
      console.log('📊 Creating performance indexes for newsletter collection...');
      await newsletterCol.createIndex({ emailLower: 1 }).catch(() => {});
      await newsletterCol.createIndex({ 'address.country': 1 }).catch(() => {});
      await newsletterCol.createIndex({ 'profile.email': 1 }).catch(() => {});
      await newsletterCol.createIndex({ userType: 1 }).catch(() => {});
      await newsletterCol.createIndex({ 'security.createdAt': -1 }).catch(() => {});
      await newsletterCol.createIndex({ 'preferences.newsletter': 1 }).catch(() => {});
      await newsletterCol.createIndex({ source: 1 }).catch(() => {});
      console.log('✅ Newsletter indexes created');
      
      // Get existing LOYALTY emails to skip duplicates (only userType: 'loyalty', not newsletter users)
      console.log('📋 Loading existing loyalty emails for deduplication...');
      const existingEmails = new Set<string>();
      let skip = 0;
      
      while (true) {
        const batch = await this.withRetry(async () => {
          // IMPORTANT: Only load loyalty users, not newsletter users that may be in mixed collection
          return await loyaltyCol.find({ userType: 'loyalty' }, { projection: { emailLower: 1 } })
            .skip(skip).limit(BATCH_SIZE).toArray();
        }, `Load loyalty emails ${skip}`);
        
        if (batch.length === 0) break;
        for (const doc of batch) existingEmails.add(doc.emailLower);
        skip += BATCH_SIZE;
      }
      console.log(`✅ Loaded ${existingEmails.size} loyalty emails for dedup`);
      
      // Clear existing newsletter collection completely
      console.log('🗑️ Clearing newsletter collection...');
      await this.withRetry(async () => {
        await newsletterCol.deleteMany({});
      }, 'Clear newsletter collection');
      
      let progress: JobProgress = {
        processed: 0, total: 0, stage: 'newsletter_users',
        enriched: 0, duplicatesSkipped: 0, errors: 0
      };
      
      // Process newsletter users in batches
      console.log('📝 Processing newsletter users...');
      skip = 0;
      let batch: any[] = [];
      
      while (true) {
        const nlBatch = await this.withRetry(async () => {
          return await this.db.collection('manual_raw_contacts')
            .find({}).skip(skip).limit(BATCH_SIZE).toArray();
        }, `Fetch newsletter ${skip}`);
        
        if (nlBatch.length === 0) break;
        
        for (const rawNL of nlBatch) {
          try {
            const user = this.transformNewsletterUserToV2(rawNL);
            
            // Skip if loyalty user with same email exists
            if (existingEmails.has(user.emailLower)) {
              progress.duplicatesSkipped++;
              continue;
            }
            
            // Enrich with email engagement
            const emailData = emailInteractionsMap.get(user.emailLower);
            if (emailData) {
              user.emailEngagement = this.buildEmailEngagement(emailData);
            }
            
            batch.push(user);
            
            if (batch.length >= WRITE_BATCH_SIZE) {
              await this.insertUserBatch(newsletterCol, batch, 'newsletter');
              progress.processed += batch.length;
              batch = [];
              console.log(`  ✓ Newsletter: ${progress.processed} users, ${progress.duplicatesSkipped} skipped`);
              await this.updateProgress(jobId, progress, 450000);
            }
          } catch (e) {
            progress.errors++;
          }
        }
        
        skip += BATCH_SIZE;
        if (skip % 50000 === 0) await this.ensureConnection();
      }
      
      // Insert remaining
      if (batch.length > 0) {
        await this.insertUserBatch(newsletterCol, batch, 'newsletter');
        progress.processed += batch.length;
      }
      
      if (this.heartbeatInterval) clearInterval(this.heartbeatInterval);
      
      const duration = ((Date.now() - startTime) / 1000 / 60).toFixed(1);
      console.log(`✅ Newsletter generation complete: ${progress.processed} users in ${duration} minutes`);
      
      return {
        success: true,
        stats: {
          newsletterUsers: progress.processed,
          duplicatesSkipped: progress.duplicatesSkipped,
          errors: progress.errors,
          durationMinutes: parseFloat(duration)
        }
      };
    } catch (error) {
      if (this.heartbeatInterval) clearInterval(this.heartbeatInterval);
      console.error('❌ Newsletter generation failed:', error);
      throw error;
    }
  }

  // ============================================
  // FULL GENERATION (Both phases sequentially)
  // ============================================
  
  async buildUnifiedCollection(jobId: string): Promise<{ success: boolean; stats: any }> {
    console.log(`🚀 Starting FULL unified collection build (job ${jobId})`);
    const startTime = Date.now();
    
    try {
      // Phase 1: Generate loyalty users
      const loyaltyResult = await this.generateLoyaltyUsers(jobId);
      
      // Phase 2: Generate newsletter users
      const newsletterResult = await this.generateNewsletterUsers(jobId);
      
      const duration = ((Date.now() - startTime) / 1000 / 60).toFixed(1);
      
      // Get final counts
      const allUsersCol = this.db.collection('all_users_v2');
      const distribution = await allUsersCol.aggregate([
        { $group: { _id: '$userType', count: { $sum: 1 } } }
      ]).toArray();
      
      console.log(`✅ Full generation complete in ${duration} minutes`);
      console.log('📊 Final distribution:', distribution);
      
      return {
        success: true,
        stats: {
          loyaltyUsers: loyaltyResult.stats.loyaltyUsers,
          newsletterUsers: newsletterResult.stats.newsletterUsers,
          totalUsers: loyaltyResult.stats.loyaltyUsers + newsletterResult.stats.newsletterUsers,
          enriched: loyaltyResult.stats.enriched,
          duplicatesSkipped: newsletterResult.stats.duplicatesSkipped,
          durationMinutes: parseFloat(duration)
        }
      };
    } catch (error) {
      console.error('❌ Full generation failed:', error);
      throw error;
    }
  }

  // ============================================
  // HELPER METHODS
  // ============================================

  private async loadEmailInteractions(): Promise<Map<string, any>> {
    console.log('📧 Loading email interactions...');
    const map = new Map<string, any>();
    let skip = 0;
    
    while (true) {
      const batch = await this.withRetry(async () => {
        return await this.db.collection('user_email_interactions')
          .find({}).skip(skip).limit(BATCH_SIZE).toArray();
      }, `Load email interactions ${skip}`);
      
      if (batch.length === 0) break;
      for (const doc of batch) map.set(doc.emailLower, doc);
      skip += BATCH_SIZE;
    }
    
    console.log(`✅ Loaded ${map.size} email interactions`);
    return map;
  }

  private async loadPixelOrderStats(): Promise<Map<string, any>> {
    console.log('📦 Loading pixel order stats with EUR conversion and period-based metrics...');
    const map = new Map<string, any>();
    
    const now = new Date();
    const days30Ago = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const days90Ago = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
    const days365Ago = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000);
    
    try {
      const orderStats = await this.db.collection('orders').aggregate([
        {
          $addFields: {
            totalPriceEur: {
              $multiply: [
                '$totalPrice',
                {
                  $switch: {
                    branches: [
                      { case: { $eq: ['$currency', 'EUR'] }, then: 1 },
                      { case: { $eq: ['$currency', 'RON'] }, then: 0.20 },
                      { case: { $eq: ['$currency', 'RSD'] }, then: 0.0085 },
                      { case: { $eq: ['$currency', 'HRK'] }, then: 0.13 },
                      { case: { $eq: ['$currency', 'HUF'] }, then: 0.0025 },
                      { case: { $eq: ['$currency', 'BGN'] }, then: 0.51 }
                    ],
                    default: 1
                  }
                }
              ]
            },
            isWithin30Days: { $gte: ['$dateTime', days30Ago] },
            isWithin90Days: { $gte: ['$dateTime', days90Ago] },
            isWithin365Days: { $gte: ['$dateTime', days365Ago] }
          }
        },
        {
          $group: {
            _id: '$emailLower',
            totalOrders: { $sum: 1 },
            totalRevenue: { $sum: '$totalPrice' },
            totalRevenueEur: { $sum: '$totalPriceEur' },
            totalDiscount: { $sum: '$discount' },
            totalItems: { $sum: '$quantity' },
            lastOrderDate: { $max: '$dateTime' },
            firstOrderDate: { $min: '$dateTime' },
            currencies: { $addToSet: '$currency' },
            countries: { $addToSet: '$country' },
            allCoupons: { $push: '$coupons' },
            spent30Days: { $sum: { $cond: ['$isWithin30Days', '$totalPriceEur', 0] } },
            spent90Days: { $sum: { $cond: ['$isWithin90Days', '$totalPriceEur', 0] } },
            spent365Days: { $sum: { $cond: ['$isWithin365Days', '$totalPriceEur', 0] } },
            orders30Days: { $sum: { $cond: ['$isWithin30Days', 1, 0] } },
            orders90Days: { $sum: { $cond: ['$isWithin90Days', 1, 0] } },
            orders365Days: { $sum: { $cond: ['$isWithin365Days', 1, 0] } }
          }
        }
      ]).toArray();
      
      for (const stat of orderStats) {
        if (stat._id) {
          const flatCoupons = (stat.allCoupons || []).flat().filter((c: string) => c);
          const uniqueCoupons = Array.from(new Set(flatCoupons)) as string[];
          
          const lastOrderDaysAgo = stat.lastOrderDate 
            ? Math.floor((now.getTime() - new Date(stat.lastOrderDate).getTime()) / (24 * 60 * 60 * 1000))
            : undefined;
          
          map.set(stat._id, {
            totalOrders: stat.totalOrders || 0,
            totalRevenue: stat.totalRevenue || 0,
            totalRevenueEur: Math.round((stat.totalRevenueEur || 0) * 100) / 100,
            totalDiscount: stat.totalDiscount || 0,
            totalItems: stat.totalItems || 0,
            avgOrderValue: stat.totalOrders > 0 ? stat.totalRevenue / stat.totalOrders : 0,
            avgOrderValueEur: stat.totalOrders > 0 ? Math.round((stat.totalRevenueEur / stat.totalOrders) * 100) / 100 : 0,
            lastOrderDate: stat.lastOrderDate,
            firstOrderDate: stat.firstOrderDate,
            currencies: stat.currencies || [],
            countries: stat.countries || [],
            couponsUsed: uniqueCoupons,
            spent30Days: Math.round((stat.spent30Days || 0) * 100) / 100,
            spent90Days: Math.round((stat.spent90Days || 0) * 100) / 100,
            spent365Days: Math.round((stat.spent365Days || 0) * 100) / 100,
            orders30Days: stat.orders30Days || 0,
            orders90Days: stat.orders90Days || 0,
            lastOrderDaysAgo
          });
        }
      }
      
      console.log(`✅ Loaded order stats for ${map.size} customers (with EUR conversion and period metrics)`);
    } catch (error) {
      console.log('⚠️ No pixel orders found or error loading:', error);
    }
    
    return map;
  }

  private buildEmailEngagement(data: any): any {
    const stats = data.stats || {};
    const engagement = data.engagement || {};
    const campaigns = data.campaigns || {};
    
    let engagementLevel: 'high' | 'medium' | 'low' | 'none' = 'none';
    const openRate = engagement.openRate || 0;
    if (openRate >= 0.3) engagementLevel = 'high';
    else if (openRate >= 0.15) engagementLevel = 'medium';
    else if (openRate > 0) engagementLevel = 'low';
    
    return {
      totalOpens: stats.totalOpens || 0,
      totalClicks: stats.totalClicks || 0,
      uniqueOpens: stats.uniqueOpens || 0,
      uniqueClicks: stats.uniqueClicks || 0,
      bounces: stats.bounces || 0,
      spamReports: stats.spamReports || 0,
      totalDelivered: stats.totalDelivered || 0,
      openRate: engagement.openRate || 0,
      clickRate: engagement.clickRate || 0,
      lastOpenedAt: engagement.lastOpenedAt,
      lastClickedAt: engagement.lastClickedAt,
      lastDeliveredAt: engagement.lastDeliveredAt,
      engagementLevel,
      campaignsOpened: campaigns.opened || [],
      campaignsClicked: campaigns.clicked || []
    };
  }

  private async insertUserBatch(collection: Collection, users: any[], type: string): Promise<void> {
    // Use insertOne for fast batch inserts (deduplication done in-memory before calling this)
    const operations = users.map(user => ({
      insertOne: { document: user }
    }));
    
    await this.withRetry(async () => {
      await collection.bulkWrite(operations, { ordered: false });
    }, `Insert ${type} batch`);
  }

  private transformSFUserToV2(rawSF: any, profileMap: Map<string, any>): EnhancedUserV2 {
    const data = rawSF._airbyte_data || rawSF;
    const email = data.email || data.Email || data.user_name || '';
    const emailLower = this.normalizeEmail(email);
    const normalizedUserId = this.normalizeGuid(data.id);
    const profile = profileMap.get(normalizedUserId);
    const profileData = profile?.profileData || {};
    
    // Debug: Log first user's profile fields to identify correct field names
    if (!this.debugProfileLogged && Object.keys(profileData).length > 0) {
      console.log('🔍 DEBUG: Sample profileData fields:', Object.keys(profileData).join(', '));
      console.log('🔍 DEBUG: Sample profileData values for country/interest:', {
        Country: profileData.Country,
        country: profileData.country,
        Interest: profileData.Interest,
        interest: profileData.interest,
        allKeys: Object.keys(profileData).filter(k => 
          k.toLowerCase().includes('country') || 
          k.toLowerCase().includes('interest') ||
          k.toLowerCase().includes('drzava') ||
          k.toLowerCase().includes('interes')
        )
      });
      this.debugProfileLogged = true;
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
        displayName: data.DisplayName || profileData.DisplayName || 
          `${data.FirstName || profileData.first_name || ''} ${data.LastName || profileData.last_name || ''}`.trim(),
        dateOfBirth: profileData.DateOfBirth || profileData.BirthDate || profileData.birthday,
        gender: profileData.Gender || profileData.gender,
        title: profileData.Title || profileData.title,
        preferredLanguage: data.Language || profileData.PreferredLanguage || 'en',
        avatar: { url: profileData.AvatarUrl, uploadedAt: profileData.AvatarUploadedAt }
      },
      contact: {
        phone: data.Phone || profileData.Phone || profileData.phone,
        phoneNormalized: this.normalizePhone(data.Phone || profileData.Phone || ''),
        alternativeEmail: profileData.AlternativeEmail,
        socialProfiles: []
      },
      address: {
        street: data.Address || profileData.Address || profileData.address,
        city: data.City || profileData.City || profileData.city,
        state: data.State || profileData.State || profileData.state,
        country: this.normalizeCountryCode(data.Country || profileData.Country || profileData.country || profileData.Drzava || profileData.drzava),
        postalCode: data.PostalCode || profileData.PostalCode || profileData.postalCode,
        region: data.Region || profileData.Region || profileData.region
      },
      security: {
        emailVerified: Boolean(data.EmailVerified || profileData.IsEmailVerified),
        phoneVerified: Boolean(profileData.IsPhoneVerified),
        twoFactorEnabled: Boolean(profileData.TwoFactorEnabled),
        lastLoginAt: data.LastLoginDate,
        registrationDate: data.RegistrationDate || data.CreatedDate,
        accountStatus: (data.IsActive === false || profileData.Active === false) ? 'inactive' : 'active'
      },
      preferences: {
        interests: this.normalizeInterest(profileData.Interests ?? profileData.interests ?? profileData.Interest ?? profileData.interest ?? profileData.Interes ?? profileData.interes)
      },
      consents: {
        consent_sms: profileData.consent_sms,
        consent_email: profileData.consent_email,
        consent: profileData.consent,
        request_delete: profileData.request_delete
      },
      activity: {
        totalPurchases: parseInt(data.TotalOrders || '0'),
        lastPurchaseDate: data.LastOrderDate,
        totalSpent: parseFloat(data.TotalSpent || '0'),
        totalSpentEur: 0,
        averageOrderValue: parseFloat(data.AverageOrderValue || '0'),
        averageOrderValueEur: 0,
        loyaltyPoints: parseInt(data.LoyaltyPoints || '0'),
        engagementScore: 0,
        lastActivityDate: data.LastActivityDate,
        eventsCount: 0,
        favoriteCategories: [],
        spent30Days: 0,
        spent90Days: 0,
        spent365Days: 0,
        orders30Days: 0,
        orders90Days: 0,
        usedCoupon: false,
        couponCodes: []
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
      rawSFData: { sfUser: data, sitefinityProfile: profile }
    };
  }

  private transformNewsletterUserToV2(rawNL: any): EnhancedUserV2 {
    const data = rawNL._airbyte_data || rawNL;
    
    // Handle both formats: CSV import (with spaces) and legacy formats
    const email = data.Email || data.email || '';
    const emailLower = this.normalizeEmail(email);
    
    // Map field names - CSV import uses "First Name", "Last Name", etc.
    const firstName = data['First Name'] || data.first_name || data.firstName || '';
    const lastName = data['Last Name'] || data.last_name || data.lastName || '';
    const phone = data['Phone Number'] || data.phone || '';
    const dateCreated = data['Date Created'] || data.created_at || data.subscribed_at || '';
    
    // Consent fields from CSV use "*" prefix
    const gdprConsent = data['*GDPR Consent'] ?? data.gdpr_consent ?? 0;
    const smsConsent = data['*SMS Consent'] ?? data.sms_consent ?? 0;
    const interest = data['*Interest'] || data.interest || data.interests || '';
    const language = data['*Language'] || data.language || '';
    
    // Map language code to country using normalization
    const country = this.normalizeCountryCode(language) || '';
    
    // Tags field
    const tags = data.Tags || data.tags || '';
    
    return {
      _id: nanoid(),
      userId: nanoid(),
      email,
      emailLower,
      userType: 'newsletter',
      profile: {
        firstName,
        lastName,
        displayName: `${firstName} ${lastName}`.trim() || email.split('@')[0],
        preferredLanguage: language || 'en'
      },
      contact: {
        phone: phone ? String(phone) : undefined,
        phoneNormalized: this.normalizePhone(String(phone || '')),
        socialProfiles: []
      },
      address: {
        country,
        city: data.city,
        region: data.region
      },
      security: {
        emailVerified: Boolean(data.email_verified || data.confirmed),
        phoneVerified: false,
        twoFactorEnabled: false,
        registrationDate: dateCreated,
        accountStatus: gdprConsent === 0 ? 'inactive' : 'active'
      },
      preferences: {
        interests: this.normalizeInterest(interest)
      },
      consents: {
        consent_sms: smsConsent === 1,
        consent_email: gdprConsent === 1,
        consent: gdprConsent === 1,
        request_delete: Boolean(data.request_delete)
      },
      activity: {
        totalPurchases: 0,
        totalSpent: 0,
        totalSpentEur: 0,
        averageOrderValue: 0,
        averageOrderValueEur: 0,
        engagementScore: 0,
        eventsCount: 0,
        favoriteCategories: [],
        spent30Days: 0,
        spent90Days: 0,
        spent365Days: 0,
        orders30Days: 0,
        orders90Days: 0,
        usedCoupon: false,
        couponCodes: []
      },
      metadata: {
        source: 'newsletter',
        createdAt: dateCreated || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        version: '2.0',
        tags: tags ? tags.split(',').map((t: string) => t.trim()) : [],
        customFields: data,
        enrichmentStatus: 'complete'
      }
    };
  }

  // ============================================
  // CACHE MANAGEMENT
  // ============================================
  
  async rebuildProfileCache(): Promise<number> {
    return await this.buildAndCacheProfileMap(true);
  }

  async getCacheStatus(): Promise<any> {
    const cacheCol = this.db.collection('sf_profiles_map_cached');
    const metadata = await cacheCol.findOne({ _id: '_cache_metadata' } as any);
    
    if (!metadata) {
      return { cached: false, message: 'No cache exists' };
    }
    
    const ageHours = (Date.now() - new Date(metadata.builtAt).getTime()) / (1000 * 60 * 60);
    return {
      cached: true,
      builtAt: metadata.builtAt,
      ageHours: ageHours.toFixed(1),
      totalProfiles: metadata.totalProfiles,
      buildTimeMs: metadata.buildTimeMs
    };
  }
}
