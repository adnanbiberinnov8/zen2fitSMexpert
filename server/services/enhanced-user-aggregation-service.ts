import { MongoClient, ObjectId } from 'mongodb';
import { newsletterUserService } from './newsletter-user-service';
import { User } from '../../shared/schema';

export interface AggregatedUser extends User {
  userType: 'loyalty' | 'newsletter';
  source?: string;
}

export interface UserAggregationResponse {
  users: AggregatedUser[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface FilterState {
  newsletterConsent?: boolean;
  smsConsent?: boolean;
  marketingConsent?: boolean;
  country?: string;
  source?: string;
  userType?: 'all' | 'loyalty' | 'newsletter';
  dateRange?: string;
  userIds?: string[]; // Filter by specific user IDs (for segments)
}

export class EnhancedUserAggregationService {

  /**
   * Create enhanced unified collection with complete SF profile data
   * Stage A: Create profile_map from sf_sitefinity_profile  
   * Stage B: Create sf_users_enriched with complete profiles
   * Stage C: Create all_users_v2 with enhanced structure
   */
  async createEnhancedUnifiedCollection(options?: {
    onProgress?: (progress: number, message: string) => Promise<void>;
    onLog?: (message: string, level?: 'info' | 'success' | 'warning' | 'error') => Promise<void>;
  }): Promise<{ 
    success: boolean; 
    totalUsers: number; 
    loyaltyUsers: number; 
    newsletterUsers: number; 
    profilesEnriched: number;
    duplicatesSkipped: number 
  }> {
    console.log('🔌 Initializing MongoDB connection with timeouts...');
    const client = new MongoClient(process.env.MONGODB_URI!, {
      serverSelectionTimeoutMS: 30000, // 30 second server selection timeout
      connectTimeoutMS: 30000,         // 30 second connection timeout
      socketTimeoutMS: 0,              // No socket timeout for long aggregation operations
      maxPoolSize: 10                  // Connection pool size
    });
    
    console.log('🔗 Connecting to MongoDB Atlas...');
    try {
      const connectStart = Date.now();
      await client.connect();
      console.log(`✅ MongoDB connection established in ${Date.now() - connectStart}ms`);
    } catch (connectError) {
      console.error('❌ MongoDB connection failed:', connectError);
      throw new Error(`MongoDB connection timeout: ${connectError}`);
    }
    
    const usersDB = client.db('users');
    
    try {
      console.log('🚀 Starting enhanced 3-stage aggregation pipeline...');
      await options?.onProgress?.(25, 'Starting enhanced 3-stage aggregation pipeline');
      
      // Stage A: Create sf_users_enriched using batch processing with indexed lookups
      console.log('📋 Stage A: Batch processing SF users with indexed lookups...');
      await options?.onLog?.('Stage A: Batch processing ~110K SF users with indexed lookups (real-time progress every 5s)', 'info');
      const { totalEnrichedUsers, profilesEnriched } = await this.createEnrichedSFUsers(usersDB);
      await options?.onProgress?.(35, `SF users enriched: ${totalEnrichedUsers.toLocaleString()} users, ${profilesEnriched.toLocaleString()} profiles`);
      
      // Stage C: Create all_users_v2 with enhanced structure
      console.log('🎯 Stage C: Creating all_users_v2 with enhanced structure...');
      await options?.onLog?.('Stage C: Creating all_users_v2 with enhanced structure', 'info');
      const { totalUsers, loyaltyUsers, newsletterUsers, duplicatesSkipped } = await this.createFinalUnifiedCollection(usersDB, totalEnrichedUsers, options);
      
      console.log('✅ Enhanced aggregation pipeline completed successfully!');
      console.log(`📊 Results: ${totalUsers} total users (${loyaltyUsers} loyalty, ${newsletterUsers} newsletter)`);
      console.log(`🎨 Profile enrichment: ${profilesEnriched} SF users enriched with complete profiles`);
      
      await options?.onProgress?.(100, `Complete: ${totalUsers.toLocaleString()} total users`);
      await options?.onLog?.(`✅ Pipeline complete: ${totalUsers.toLocaleString()} users (${loyaltyUsers.toLocaleString()} loyalty + ${newsletterUsers.toLocaleString()} newsletter), ${profilesEnriched.toLocaleString()} enriched`, 'success');
      
      return {
        success: true,
        totalUsers,
        loyaltyUsers,
        newsletterUsers,
        profilesEnriched,
        duplicatesSkipped
      };
      
    } finally {
      await client.close();
    }
  }
  
  /**
   * Debug method to inspect database collections and structure
   */
  public async debugCollections(): Promise<any> {
    console.log('[enhanced-debug] starting debugCollections method');
    const client = new MongoClient(process.env.MONGODB_URI as string);
    await client.connect();
    const usersDB = client.db('users');
    
    try {
      // List all collections
      const collections = await usersDB.listCollections().toArray();
      console.log('📋 Available collections:', collections.map(c => c.name));
      
      // Check for SF-related collections
      const sfCollections = collections.filter(c => c.name.includes('sf') || c.name.includes('airbyte'));
      console.log('🔍 SF-related collections:', sfCollections.map(c => c.name));
      
      const results: any = {
        allCollections: collections.map(c => c.name),
        sfCollections: sfCollections.map(c => c.name),
        sampleDocs: {}
      };
      
      // Focus on SF newsletter subscription and user profile collections
      const keyCollections = [
        'airbyte_raw_sf_fm_sf_newslettersubscription',
        'airbyte_raw_sf_users',
        'airbyte_raw_sf_user_profile', 
        'airbyte_raw_sf_sitefinity_profile',
        'manual_raw_contacts'
      ].filter(name => collections.some(c => c.name === name));
      
      console.log('🔍 Key collections to examine:', keyCollections);
      
      // Sample documents from key collections
      for (const collectionName of keyCollections) {
        try {
          const collection = usersDB.collection(collectionName);
          const count = await collection.countDocuments();
          const sampleDoc = await collection.findOne();
          
          if (sampleDoc) {
            results.sampleDocs[collectionName] = {
              fields: Object.keys(sampleDoc),
              sampleData: sampleDoc,
              count
            };
            console.log(`📄 ${collectionName}: ${count} documents, fields: ${Object.keys(sampleDoc).join(', ')}`);
          } else {
            console.log(`📄 ${collectionName}: ${count} documents, no sample data`);
          }
        } catch (e) {
          console.log(`❌ Error sampling ${collectionName}:`, e);
        }
      }
      
      return results;
      
    } finally {
      await client.close();
    }
  }

  // Removed old profile_map methods - now using user-first approach
  
  /**
   * Create sf_users_enriched using USER-FIRST with BATCH PROCESSING
   * Streams through users and does indexed lookups for enrichment
   */
  private async createEnrichedSFUsers(usersDB: any): Promise<{ totalEnrichedUsers: number, profilesEnriched: number }> {
    console.log('🔗 Creating enriched SF users (USER-FIRST with batch processing)...');
    const stageStart = Date.now();
    
    // Drop existing collection to start fresh
    try {
      await usersDB.collection('sf_users_enriched').drop();
      console.log('🗑️  Dropped existing sf_users_enriched collection');
    } catch (e) {
      console.log('⚠️  No existing sf_users_enriched to drop');
    }
    
    // Create indexes for efficient lookups
    console.log('📊 Creating performance indexes for lookup efficiency...');
    await usersDB.collection('airbyte_raw_sf_user_profile').createIndex({ '_airbyte_data.user_id': 1 });
    await usersDB.collection('airbyte_raw_sf_sitefinity_profile').createIndex({ '_airbyte_data.id': 1 });
    
    // Get total count for progress reporting
    const totalUsers = await usersDB.collection('airbyte_raw_sf_users').countDocuments({
      '_airbyte_data': { $exists: true, $ne: null },
      '_airbyte_data.email': { $exists: true, $nin: [null, ''] }
    });
    console.log(`📈 Processing ${totalUsers} users...`);
    
    // Step 1: Load user_profile mappings into memory (userId → profileId)
    console.log('📥 Loading user_profile mappings into memory...');
    const userProfileMap = new Map<string, string>();
    const profileCursor = usersDB.collection('airbyte_raw_sf_user_profile').find({
      '_airbyte_data.user_id': { $exists: true },
      '_airbyte_data.id': { $exists: true }
    });
    
    for await (const profile of profileCursor) {
      const userId = profile._airbyte_data.user_id?.toString().toUpperCase();
      const profileId = profile._airbyte_data.id?.toString().toUpperCase();
      if (userId && profileId) {
        userProfileMap.set(userId, profileId);
      }
    }
    console.log(`✅ Loaded ${userProfileMap.size.toLocaleString()} user→profile mappings`);
    
    // Step 2: Load sitefinity_profile data into memory (profileId → profile data)
    console.log('📥 Loading sitefinity profile data into memory...');
    const sitefinityProfileMap = new Map<string, any>();
    const siteCursor = usersDB.collection('airbyte_raw_sf_sitefinity_profile').find({
      '_airbyte_data.id': { $exists: true }
    });
    
    for await (const profile of siteCursor) {
      const profileId = profile._airbyte_data.id?.toString().toUpperCase();
      if (profileId) {
        sitefinityProfileMap.set(profileId, profile._airbyte_data);
      }
    }
    console.log(`✅ Loaded ${sitefinityProfileMap.size.toLocaleString()} sitefinity profiles`);
    
    // Step 3: Stream users and enrich using in-memory lookups (FAST!)
    const batchSize = 1000;
    let processed = 0;
    let enrichedCount = 0;
    let batch: any[] = [];
    
    const cursor = usersDB.collection('airbyte_raw_sf_users').find({
      '_airbyte_data': { $exists: true, $ne: null },
      '_airbyte_data.email': { $exists: true, $nin: [null, ''] }
    }).batchSize(batchSize);
    
    console.log('🚀 Starting batch processing with in-memory lookups...');
    let lastLogTime = Date.now();
    
    for await (const user of cursor) {
      // Fast in-memory lookup for profileId
      const userId = user._airbyte_data.id?.toString().toUpperCase();
      const profileId = userId ? userProfileMap.get(userId) : null;
      
      // Fast in-memory lookup for sitefinity profile data
      const sitefinityProfile = profileId ? sitefinityProfileMap.get(profileId) : null;
      
      // Build enriched user document
      const enrichedUser = {
        _id: `sf_${user._airbyte_data.id}`,
        source: 'SF',
        userType: 'loyalty',
        normalizedEmail: user._airbyte_data.email.toLowerCase(),
        
        // User fields from airbyte_raw_sf_users
        email: user._airbyte_data.email,
        firstName: user._airbyte_data.first_name,
        lastName: user._airbyte_data.last_name,
        username: user._airbyte_data.user_name || user._airbyte_data.email,
        country: user._airbyte_data.country,
        
        // Enriched fields from sitefinity_profile (using in-memory data)
        phone: sitefinityProfile?.phone || null,
        birthday: sitefinityProfile?.birthday || null,
        gender: sitefinityProfile?.gender || null,
        interests: sitefinityProfile?.interests || null,
        
        // All consent fields from sitefinityProfile
        consent_email: sitefinityProfile?.consent_email || false,
        consent_sms: sitefinityProfile?.consent_sms || false,
        consent: sitefinityProfile?.consent || false,
        consent_promocija_email: sitefinityProfile?.consent_promocija_email || false,
        consent_promocija_sms: sitefinityProfile?.consent_promocija_sms || false,
        consent_ponuda_email: sitefinityProfile?.consent_ponuda_email || false,
        consent_ponuda_sms: sitefinityProfile?.consent_ponuda_sms || false,
        
        // Metadata
        metadata: {
          syncedAt: user._airbyte_emitted_at,
          source: 'SF',
          originalSFId: user._airbyte_data.id,
          hasProfile: !!sitefinityProfile,
          enriched: !!sitefinityProfile
        },
        
        // Raw SF data for audit trail
        rawSFData: {
          sfUser: user._airbyte_data,
          sfSitefinityProfile: sitefinityProfile || null
        },
        
        // Timestamps
        createdAt: new Date(user._airbyte_emitted_at),
        updatedAt: new Date(user._airbyte_emitted_at)
      };
      
      batch.push(enrichedUser);
      if (sitefinityProfile) enrichedCount++;
      processed++;
      
      // Insert batch when full
      if (batch.length >= batchSize) {
        await usersDB.collection('sf_users_enriched').insertMany(batch, { ordered: false });
        batch = [];
        
        // Log progress every 5 seconds
        const now = Date.now();
        if (now - lastLogTime >= 5000) {
          const percentDone = ((processed / totalUsers) * 100).toFixed(1);
          const elapsed = ((now - stageStart) / 1000).toFixed(0);
          console.log(`   ⏳ ${percentDone}% (${processed.toLocaleString()}/${totalUsers.toLocaleString()} users, ${enrichedCount.toLocaleString()} enriched) - ${elapsed}s elapsed`);
          lastLogTime = now;
        }
      }
    }
    
    // Insert remaining batch
    if (batch.length > 0) {
      await usersDB.collection('sf_users_enriched').insertMany(batch, { ordered: false });
    }
    
    const stageTime = ((Date.now() - stageStart) / 1000).toFixed(1);
    console.log(`⏱️  Batch processing completed in ${stageTime}s`);
    
    const totalEnrichedUsers = await usersDB.collection('sf_users_enriched').countDocuments();
    const profilesEnriched = enrichedCount;
    
    console.log(`✅ User-first batch processing results:`);
    console.log(`   📊 Total SF users: ${totalEnrichedUsers.toLocaleString()}`);
    console.log(`   ✨ With profile data: ${profilesEnriched.toLocaleString()} (${((profilesEnriched / totalEnrichedUsers) * 100).toFixed(1)}%)`);
    console.log(`   ⚡ Processing rate: ${(totalEnrichedUsers / parseFloat(stageTime)).toFixed(0)} users/sec`);
    
    if (totalEnrichedUsers === 0) {
      console.warn('⚠️  WARNING: No SF users created! Check airbyte_raw_sf_users collection.');
    }
    
    // Create performance indexes on sf_users_enriched
    try {
      await usersDB.collection('sf_users_enriched').createIndex({ 'normalizedEmail': 1 });
      await usersDB.collection('sf_users_enriched').createIndex({ 'userType': 1 });
      await usersDB.collection('sf_users_enriched').createIndex({ 'metadata.originalSFId': 1 });
      console.log('✅ Created performance indexes on sf_users_enriched');
    } catch (e) {
      console.log('⚠️  SF enriched collection indexes already exist or failed to create');
    }
    
    return { totalEnrichedUsers, profilesEnriched };
  }
  
  /**
   * Stage C: Create final all_users_v2 collection using cursor-based streaming
   */
  private async createFinalUnifiedCollection(
    usersDB: any, 
    sfUsersCount: number,
    options?: {
      onProgress?: (progress: number, message: string) => Promise<void>;
      onLog?: (message: string, level?: 'info' | 'success' | 'warning' | 'error') => Promise<void>;
    }
  ): Promise<{
    totalUsers: number;
    loyaltyUsers: number;
    newsletterUsers: number;
    duplicatesSkipped: number;
  }> {
    console.log('🎯 Creating final all_users_v2 collection...');
    
    // Drop entire collection to avoid duplicate _id errors
    console.log('🗑️  Dropping all_users_v2 collection completely...');
    const startTime = Date.now();
    try {
      await usersDB.collection('all_users_v2').drop();
      console.log(`✅ Dropped all_users_v2 collection in ${Date.now() - startTime}ms`);
      await options?.onLog?.('Dropped all_users_v2 collection to avoid duplicate _id errors', 'info');
    } catch (e) {
      console.log('⚠️  Collection drop failed (may not exist):', (e as Error).message);
    }
    
    // Step 1: Stream SF users using cursor-based processing (no memory loading)
    let totalInserted = 0;
    let duplicatesSkipped = 0;
    let loyaltyUsersInserted = 0; // Track actual SF insertions
    let newsletterUsersInserted = 0;
    const batchSize = 1000; // User-requested batch size for reliability
    const throttleDelayMs = 2000; // 2 second delay between batches
    
    // Step 1: Process SF users with cursor streaming and throttled batches
    if (sfUsersCount > 0) {
      console.log(`📝 Streaming ${sfUsersCount} SF users with cursor-based processing in batches of ${batchSize}...`);
      
      const cursor = usersDB.collection('sf_users_enriched')
        .find({}, { batchSize: batchSize })
        .stream();
      
      let batch: any[] = [];
      let batchNumber = 0;
      const totalBatches = Math.ceil(sfUsersCount / batchSize);
      
      for await (const user of cursor) {
        // Ensure userType is set correctly
        user.userType = 'loyalty';
        batch.push(user);
        
        // Process batch when full or at end
        if (batch.length >= batchSize) {
          batchNumber++;
          const batchStart = Date.now();
          
          try {
            const insertResult = await usersDB.collection('all_users_v2').insertMany(batch, { ordered: false });
            const insertedCount = insertResult.insertedCount || batch.length;
            loyaltyUsersInserted += insertedCount;
            totalInserted += insertedCount;
            const batchTime = Date.now() - batchStart;
            
            console.log(`📝 ✅ SF batch ${batchNumber}/${totalBatches} completed: ${insertedCount} users in ${batchTime}ms`);
            await options?.onLog?.(`SF batch ${batchNumber}/${totalBatches}: ${insertedCount} loyalty users inserted`, 'info');
            
            // Throttle between batches for system stability
            if (batchNumber < totalBatches) {
              console.log(`⏱️  Throttling ${throttleDelayMs}ms before next SF batch...`);
              await new Promise(resolve => setTimeout(resolve, throttleDelayMs));
            }
          } catch (err) {
            const errorMessage = `❌ SF batch ${batchNumber} insertion failed: ${err}`;
            console.error(errorMessage);
            await options?.onLog?.(errorMessage, 'error');
            throw new Error(`Failed to insert SF users batch ${batchNumber}: ${err}`);
          }
          
          batch = []; // Clear batch
        }
      }
      
      // Process remaining users in final batch
      if (batch.length > 0) {
        batchNumber++;
        const batchStart = Date.now();
        
        try {
          const insertResult = await usersDB.collection('all_users_v2').insertMany(batch, { ordered: false });
          const insertedCount = insertResult.insertedCount || batch.length;
          loyaltyUsersInserted += insertedCount;
          totalInserted += insertedCount;
          const batchTime = Date.now() - batchStart;
          console.log(`📝 ✅ SF final batch ${batchNumber}/${totalBatches} completed: ${insertedCount} users in ${batchTime}ms`);
          await options?.onLog?.(`SF final batch: ${insertedCount} loyalty users inserted`, 'info');
        } catch (err) {
          const errorMessage = `❌ SF final batch insertion failed: ${err}`;
          console.error(errorMessage);
          await options?.onLog?.(errorMessage, 'error');
          throw new Error(`Failed to insert SF users final batch: ${err}`);
        }
      }
      
      console.log(`✅ SF user streaming completed: ${loyaltyUsersInserted} users processed in ${batchNumber} batches`);
      await options?.onProgress?.(50, `SF users processed: ${loyaltyUsersInserted} loyalty users`);
      await options?.onLog?.(`✅ SF users completed: ${loyaltyUsersInserted} loyalty users inserted`, 'success');
      
      // Validate that SF users were actually inserted
      if (loyaltyUsersInserted === 0 && sfUsersCount > 0) {
        throw new Error(`CRITICAL: Expected ${sfUsersCount} SF users but inserted 0. Check for duplicate _id errors.`);
      }
      if (loyaltyUsersInserted < sfUsersCount * 0.9) {
        console.warn(`⚠️  WARNING: Only inserted ${loyaltyUsersInserted} of ${sfUsersCount} SF users (${Math.round(loyaltyUsersInserted/sfUsersCount*100)}%)`);
        await options?.onLog?.(`⚠️  Warning: Only ${loyaltyUsersInserted} of ${sfUsersCount} SF users inserted`, 'warning');
      }
    }
    
    // Step 2: Create email lookup for deduplication using aggregation (no memory loading)
    console.log(`🔍 Creating SF email deduplication set from sf_users_enriched...`);
    const sfEmailsResult = await usersDB.collection('sf_users_enriched').aggregate([
      { $match: { 'profile.email': { $exists: true, $ne: null } } },
      { $group: { _id: { $toLower: '$profile.email' } } },
      { $project: { _id: 1 } }
    ]).toArray();
    
    const sfEmails = new Set(sfEmailsResult.map((doc: any) => doc._id));
    console.log(`🔍 Created deduplication set with ${sfEmails.size} SF emails`);
    
    // Step 3: Process newsletter users in chunks to avoid memory issues
    console.log('📧 Processing newsletter users in memory-efficient chunks...');
    await options?.onLog?.('Processing newsletter users in chunks...', 'info');
    let chunkIndex = 0;
    let newsletterUserIndex = 0;
    
    for await (const newsletterChunk of newsletterUserService.getAllNewsletterUsersInChunks(5000)) {
      chunkIndex++;
      console.log(`📦 Processing newsletter chunk ${chunkIndex} with ${newsletterChunk.length} users`);
      
      // Transform to flat format that matches segment service expectations and SF user structure
      const enrichedChunk = newsletterChunk.map(user => ({
        _id: user._id,
        source: 'newsletter',
        userType: 'newsletter',
        
        // Flat fields for segment compatibility (match SF user structure)
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        phone: user.phone,
        country: user.customFields?.country,
        username: user.email?.split('@')[0],
        birthday: null,
        gender: null,
        interests: null,
        
        // All consent fields (match SF user structure)
        consent_email: user.status === 'active',
        consent_sms: user.customFields?.sms_consent === 1,
        consent: user.doubleOptIn || false,
        consent_promocija_email: null,
        consent_promocija_sms: null,
        consent_ponuda_email: null,
        consent_ponuda_sms: null,
        
        // Metadata
        metadata: {
          syncedAt: new Date(),
          source: 'newsletter',
          newsletterSource: user.source,
          newsletterTags: user.tags,
          enriched: false // Newsletter users don't get sitefinityProfile enrichment
        },
        
        // Raw newsletter data
        rawSFData: {
          sfUser: null,
          sfSitefinityProfile: null
        },
        rawNewsletterData: user
      }));
      
      // Filter out duplicates (users that exist in SF)
      const uniqueChunk = enrichedChunk.filter(user => {
        const email = user.email?.toLowerCase();
        if (email && sfEmails.has(email)) {
          duplicatesSkipped++;
          return false;
        }
        return true;
      });
      
      // Update IDs to be unique
      const uniqueChunkWithIds = uniqueChunk.map((user) => ({
        ...user,
        _id: `newsletter_${user._id}_${newsletterUserIndex++}`
      }));
      
      // Insert this chunk with throttling for system stability
      if (uniqueChunkWithIds.length > 0) {
        const insertBatchSize = 1000; // User-requested batch size
        const newsletterThrottleMs = 3000; // 3 seconds between newsletter batches (slower than SF)
        const totalInsertBatches = Math.ceil(uniqueChunkWithIds.length/insertBatchSize);
        
        console.log(`📝 Newsletter chunk ${chunkIndex}: inserting ${uniqueChunkWithIds.length} users in ${totalInsertBatches} batches with ${newsletterThrottleMs}ms throttling`);
        
        for (let i = 0; i < uniqueChunkWithIds.length; i += insertBatchSize) {
          const insertBatch = uniqueChunkWithIds.slice(i, i + insertBatchSize);
          const insertBatchNumber = Math.floor(i/insertBatchSize) + 1;
          
          const insertStart = Date.now();
          await usersDB.collection('all_users_v2').insertMany(insertBatch, { ordered: false });
          const insertTime = Date.now() - insertStart;
          
          const currentNewsletterProgress = newsletterUsersInserted + i + insertBatch.length;
          console.log(`📝 ✅ Newsletter batch ${insertBatchNumber}/${totalInsertBatches} (chunk ${chunkIndex}) completed in ${insertTime}ms`);
          console.log(`📊 Progress: ${currentNewsletterProgress} / ~450k newsletter users processed`);
          
          // Calculate progress (50-90% range for newsletter processing, assuming ~450k users)
          const newsletterProgressPercent = Math.min((currentNewsletterProgress / 450000) * 40, 40); // 40% of total job
          const totalProgress = 50 + newsletterProgressPercent; // Start at 50% (after SF processing)
          await options?.onProgress?.(Math.floor(totalProgress), `Processing newsletter users: ${currentNewsletterProgress.toLocaleString()} / ~450k`);
          
          // Throttle between newsletter batches (except last batch in chunk)
          if (insertBatchNumber < totalInsertBatches) {
            console.log(`⏱️  Throttling ${newsletterThrottleMs}ms before next newsletter batch...`);
            await new Promise(resolve => setTimeout(resolve, newsletterThrottleMs));
          }
        }
        
        newsletterUsersInserted += uniqueChunkWithIds.length;
        totalInserted += uniqueChunkWithIds.length;
        console.log(`✅ Newsletter chunk ${chunkIndex} insertion completed: ${uniqueChunkWithIds.length} users`);
        await options?.onLog?.(`Newsletter chunk ${chunkIndex} completed: ${uniqueChunkWithIds.length} users inserted`, 'info');
      }
      
      console.log(`✅ Chunk ${chunkIndex}: processed ${newsletterChunk.length}, kept ${uniqueChunkWithIds.length}, skipped ${newsletterChunk.length - uniqueChunkWithIds.length} duplicates`);
    }
    
    console.log(`🔄 Total duplicates skipped: ${duplicatesSkipped} newsletter users with duplicate emails`);
    
    console.log('✅ Stage C data ingestion completed - marking job as successful');
    console.log(`📊 Final stats: ${totalInserted} total users (${loyaltyUsersInserted} loyalty, ${newsletterUsersInserted} newsletter)`);
    await options?.onProgress?.(95, `Aggregation complete: ${totalInserted.toLocaleString()} total users`);
    await options?.onLog?.(`✅ Final: ${totalInserted.toLocaleString()} total (${loyaltyUsersInserted.toLocaleString()} loyalty + ${newsletterUsersInserted.toLocaleString()} newsletter)`, 'success');
    
    // Mark job complete before index creation to avoid timeout
    const result = {
      totalUsers: totalInserted,
      loyaltyUsers: loyaltyUsersInserted, // Use actual inserted count, not Stage B count
      newsletterUsers: newsletterUsersInserted,
      duplicatesSkipped
    };
    
    // Build indexes asynchronously after job completion to avoid blocking
    console.log('🔄 Starting asynchronous index creation (non-blocking)');
    this.createIndexesAsync(usersDB).catch(error => {
      console.log('⚠️  Async index creation failed:', error);
    });
    
    return result;
  }
  
  /**
   * Create indexes asynchronously to avoid blocking job completion
   */
  private async createIndexesAsync(usersDB: any): Promise<void> {
    console.log('📊 Creating performance indexes for all_users_v2 collection (async)');
    
    try {
      console.log('🔧 Creating email index (partial to avoid duplicates)...');
      await usersDB.collection('all_users_v2').createIndex(
        { 'profile.email': 1 }, 
        { 
          partialFilterExpression: { 
            'profile.email': { $type: 'string', $ne: '' } 
          },
          background: true 
        }
      );
      console.log('✅ Email index created successfully');
      
      console.log('🔧 Creating userType index...');
      await usersDB.collection('all_users_v2').createIndex(
        { 'userType': 1 }, 
        { background: true }
      );
      console.log('✅ UserType index created successfully');
      
      console.log('🔧 Creating createdAt index...');
      await usersDB.collection('all_users_v2').createIndex(
        { 'security.createdAt': -1 }, 
        { background: true }
      );
      console.log('✅ CreatedAt index created successfully');
      
      console.log('🎉 All async indexes created successfully!');
    } catch (error) {
      console.log('⚠️  Some indexes failed to create (may already exist):', error);
    }
  }
  
  /**
   * Get newsletter users in enhanced v2 format
   */
  private async getEnrichedNewsletterUsersV2(): Promise<any[]> {
    const newsletterUsers = await newsletterUserService.getAllNewsletterUsers();
    
    return newsletterUsers.map(user => ({
      _id: user._id,
      source: 'newsletter',
      userType: 'newsletter',
      originalId: user._id,
      email: user.email,
      emailLower: user.email?.toLowerCase().trim(),

      // Profile
      profile: {
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        phone: user.phone,
        country: user.customFields?.country,
        username: user.email?.split('@')[0]
      },
      
      // Security
      security: {
        accountStatus: user.status === 'active' ? 'active' : 'inactive',
        createdAt: user.subscriptionDate ? new Date(user.subscriptionDate) : new Date(),
        updatedAt: user.updatedAt ? new Date(user.updatedAt) : new Date()
      },
      
      // Preferences
      preferences: {
        newsletter: user.status === 'active',
        marketing: user.doubleOptIn || false,
        channels: {
          email: user.status === 'active',
          sms: user.customFields?.sms_consent === 1
        }
      },
      
      // Consents
      consents: [
        {
          type: 'newsletter',
          status: user.status === 'active',
          source: 'newsletter_signup',
          collectedAt: user.subscriptionDate ? new Date(user.subscriptionDate) : new Date()
        },
        {
          type: 'sms_marketing',
          status: user.customFields?.sms_consent === 1,
          source: 'newsletter_signup', 
          collectedAt: user.subscriptionDate ? new Date(user.subscriptionDate) : new Date()
        }
      ],
      
      // Activity - include order data if available
      activity: {
        lastSeenAt: user.updatedAt ? new Date(user.updatedAt) : new Date(),
        eventsCount: 0,
        purchasesCount: user.orderData?.orderCount || 0,
        lastPurchaseDate: user.orderData?.lastOrderDate || undefined,
        totalSpentEur: user.orderData?.totalSpentEur || 0
      },

      // Order data for segmentation
      orderData: user.orderData || undefined,
      
      // Metadata
      metadata: {
        syncedAt: new Date(),
        dataCompleteness: {
          hasProfile: false, // Newsletter users don't have rich profiles
          hasName: !!(user.firstName || user.lastName),
          hasPhone: !!user.phone
        },
        source: 'newsletter',
        newsletterSource: user.source,
        newsletterTags: user.tags
      },
      
      // Raw data
      raw: {
        sfUser: undefined,
        sfSitefinityProfile: undefined,
        newsletterData: user.customFields
      }
    }));
  }
  
  /**
   * Create unified all_users collection from SF users and newsletter users (Legacy method)
   */
  async createUnifiedAllUsersCollection(): Promise<{ success: boolean; totalUsers: number; sfUsers: number; newsletterUsers: number; duplicatesSkipped: number }> {
    const client = new MongoClient(process.env.MONGODB_URI!);
    await client.connect();
    const usersDB = client.db('users');
    
    try {
      console.log('🔄 Creating unified all_users collection...');
      
      // Drop existing all_users collection
      try {
        await usersDB.collection('all_users_v2').drop();
        console.log('🗑️ Dropped existing all_users collection');
      } catch (e) {
        // Collection doesn't exist, that's fine
      }
      
      // Step 1: Get optimized SF users with 3-table join
      console.log('🔄 Fetching optimized SF users with 3-table joins...');
      const sfUsers = await this.getOptimizedSFUsers();
      console.log(`📊 Retrieved ${sfUsers.length} SF users`);
      
      // Step 2: Get all newsletter users
      const newsletterUsers = await this.getEnrichedNewsletterUsers();
      console.log(`📧 Retrieved ${newsletterUsers.length} newsletter users`);
      
      // Step 3: Create email lookup from SF users for deduplication
      const sfEmails = new Set(sfUsers.map(user => user.email.toLowerCase()));
      
      // Step 4: Filter newsletter users to skip duplicates
      const uniqueNewsletterUsers = newsletterUsers.filter(user => 
        !sfEmails.has(user.email.toLowerCase())
      );
      
      const duplicatesSkipped = newsletterUsers.length - uniqueNewsletterUsers.length;
      console.log(`🔄 Skipped ${duplicatesSkipped} newsletter users with duplicate emails`);
      
      // Step 5: Combine all users with unique IDs
      const allUsers = [
        ...sfUsers.map(user => ({ ...user, userType: 'loyalty' as const })),
        ...uniqueNewsletterUsers.map((user, index) => ({ 
          ...user, 
          _id: `newsletter_${user._id}_${index}`, // Ensure unique ID
          userType: 'newsletter' as const 
        }))
      ];
      
      // Step 6: Insert into all_users collection in batches for better performance
      if (allUsers.length > 0) {
        const batchSize = 1000;
        for (let i = 0; i < allUsers.length; i += batchSize) {
          const batch = allUsers.slice(i, i + batchSize);
          await usersDB.collection('all_users_v2').insertMany(batch.map((u: any) => ({ ...u, _id: undefined })), { ordered: false });
          console.log(`📝 Inserted batch ${Math.floor(i/batchSize) + 1}/${Math.ceil(allUsers.length/batchSize)} (${batch.length} users)`);
        }
        console.log(`✅ Created all_users collection with ${allUsers.length} total users`);
      }
      
      return {
        success: true,
        totalUsers: allUsers.length,
        sfUsers: sfUsers.length,
        newsletterUsers: uniqueNewsletterUsers.length,
        duplicatesSkipped
      };
      
    } finally {
      await client.close();
    }
  }
  
  async getAggregatedUsers(
    page: number = 0,
    limit: number = 10,
    searchTerm: string = "",
    filters: FilterState = {} as FilterState,
    sortBy: string = "createdAt",
    sortOrder: "asc" | "desc" = "desc"
  ): Promise<UserAggregationResponse> {
    
    const client = new MongoClient(process.env.MONGODB_URI!);
    await client.connect();
    const usersDB = client.db('users');
    
    try {
      // Check if all_users collection exists
      let useUnifiedCollection = false;
      try {
        const count = await usersDB.collection('all_users_v2').countDocuments({}, { limit: 1 });
        if (count > 0) {
          useUnifiedCollection = true;
        }
      } catch (e) {
        console.log('all_users collection not found, falling back to separate collections');
      }
      
      if (useUnifiedCollection) {
        return await this.getAggregatedUsersFromUnified(page, limit, searchTerm, filters, sortBy, sortOrder);
      } else {
        return await this.getAggregatedUsersFromSeparate(page, limit, searchTerm, filters, sortBy, sortOrder);
      }
      
    } finally {
      await client.close();
    }
  }
  
  /**
   * Get SF users with simplified approach - NO JOINS for now to avoid timeout
   */
  private async getOptimizedSFUsers(): Promise<AggregatedUser[]> {
    const client = new MongoClient(process.env.MONGODB_URI!);
    await client.connect();
    const usersDB = client.db('users');
    
    try {
      console.log('🔄 Simplified SF Users - fetching without joins to avoid timeout...');
      
      // Simple approach: just get ALL SF users without complex joins
      // We'll add enrichment later once basic integration works
      const sfUsers = await usersDB.collection('airbyte_raw_sf_users')
        .find({
          '_airbyte_data.email': { $exists: true, $nin: [null, ''] }
        })
        .maxTimeMS(60000) // 60 second timeout for all SF users
        .toArray();
      
      console.log(`📊 Found ${sfUsers.length} SF users with valid emails`);
      
      // Transform to unified format without complex joins
      const transformedUsers: AggregatedUser[] = sfUsers.map((user: any) => ({
        _id: `sf_${user._airbyte_data.id}`,
        email: user._airbyte_data.email,
        firstName: user._airbyte_data.first_name || undefined,
        lastName: user._airbyte_data.last_name || undefined,
        phone: undefined,
        username: user._airbyte_data.user_name || user._airbyte_data.email,
        country: undefined, // Will add enrichment later
        source: 'SF',
        userType: 'loyalty' as const,
        createdAt: user._airbyte_data.creation_date ? new Date(user._airbyte_data.creation_date) : new Date(),
        updatedAt: user._airbyte_data.last_modified ? new Date(user._airbyte_data.last_modified) : new Date(),
        address: {
          country: undefined
        },
        preferences: {
          newsletter: user._airbyte_data.is_approved || false,
          marketing: user._airbyte_data.is_approved || false
        },
        metadata: {
          originalSFId: user._airbyte_data.id,
          syncedAt: user._airbyte_emitted_at,
          source: 'SF'
        },
        rawSFData: {
          sfUser: user._airbyte_data,
          sitefinityProfile: undefined,
          userProfile: undefined
        }
      }));
      
      console.log(`✅ SF users transformation completed: ${transformedUsers.length} users processed`);
      return transformedUsers;
      
    } catch (error) {
      console.error('❌ SF user fetch failed:', error);
      return [];
    } finally {
      await client.close();
    }
  }

  /**
   * Get SF users with 3-table join enrichment (legacy method)
   */
  private async getEnrichedSFUsers(): Promise<AggregatedUser[]> {
    const client = new MongoClient(process.env.MONGODB_URI!);
    await client.connect();
    const usersDB = client.db('users');
    
    try {
      // First, check if the collection exists and has data
      const sfCount = await usersDB.collection('airbyte_raw_sf_users').countDocuments({}, { limit: 10 });
      console.log(`📊 Found ${sfCount} documents in airbyte_raw_sf_users collection`);
      
      if (sfCount === 0) {
        console.log('⚠️ No SF users found in airbyte_raw_sf_users collection');
        return [];
      }
      
      // Sample a few documents to check structure
      const samples = await usersDB.collection('airbyte_raw_sf_users').find({}).limit(3).toArray();
      console.log('📋 Sample SF user structure:', JSON.stringify(samples[0], null, 2));
      
      const pipeline = [
        // First match to filter users with valid data
        {
          $match: {
            '_airbyte_data': { $exists: true, $ne: null },
            '_airbyte_data.email': { $exists: true, $nin: [null, ''] }
          }
        },
        // Limit to prevent timeout issues during development
        { $limit: 1000 },
        {
          $lookup: {
            from: 'airbyte_raw_sf_user_profile',
            localField: '_airbyte_data.id',
            foreignField: '_airbyte_data.id',
            as: 'userProfile'
          }
        },
        {
          $lookup: {
            from: 'airbyte_raw_sf_sitefinity_profile',
            localField: '_airbyte_data.id',
            foreignField: '_airbyte_data.id',
            as: 'sitefinityProfile'
          }
        },
        {
          $replaceWith: {
            _id: { $toString: '$_id' },
            email: '$_airbyte_data.email',
            firstName: '$_airbyte_data.first_name',
            lastName: '$_airbyte_data.last_name',
            phone: '$_airbyte_data.phone',
            username: '$_airbyte_data.user_name',
            source: 'SF',
            createdAt: '$_airbyte_data.creation_date',
            updatedAt: '$_airbyte_data.last_modified',
            address: {
              street: '$_airbyte_data.street',
              city: '$_airbyte_data.city',
              state: '$_airbyte_data.state',
              zipCode: '$_airbyte_data.postal_code',
              country: '$_airbyte_data.country'
            },
            preferences: {
              newsletter: { $ifNull: ['$_airbyte_data.is_approved', false] },
              marketing: { $ifNull: ['$_airbyte_data.is_approved', false] }
            },
            metadata: {
              originalSFId: '$_airbyte_data.id',
              syncedAt: '$_airbyte_emitted_at',
              source: 'SF'
            },
            rawSFData: {
              sfUser: '$_airbyte_data',
              userProfile: { $arrayElemAt: ['$userProfile._airbyte_data', 0] },
              sitefinityProfile: { $arrayElemAt: ['$sitefinityProfile._airbyte_data', 0] }
            }
          }
        }
      ];
      
      const users = await usersDB.collection('airbyte_raw_sf_users')
        .aggregate(pipeline)
        .maxTimeMS(30000) // 30 second timeout
        .toArray() as AggregatedUser[];
      console.log(`📊 SF aggregation pipeline returned ${users.length} users`);
      
      if (users.length === 0) {
        console.log('⚠️ SF aggregation returned 0 users - checking match criteria');
        // Try different field variations to see what's available
        const emailCount = await usersDB.collection('airbyte_raw_sf_users').countDocuments({
          '_airbyte_data.email': { $exists: true, $nin: [null, ''] }
        });
        const EmailCount = await usersDB.collection('airbyte_raw_sf_users').countDocuments({
          '_airbyte_data.Email': { $exists: true, $nin: [null, ''] }
        });
        const totalWithData = await usersDB.collection('airbyte_raw_sf_users').countDocuments({
          '_airbyte_data': { $exists: true }
        });
        console.log(`📧 Documents with lowercase email field: ${emailCount}`);
        console.log(`📧 Documents with uppercase Email field: ${EmailCount}`);
        console.log(`📧 Total documents with _airbyte_data: ${totalWithData}`);
      }
      
      return users;
      
    } finally {
      await client.close();
    }
  }
  
  /**
   * Get enriched newsletter users 
   */
  private async getEnrichedNewsletterUsers(): Promise<AggregatedUser[]> {
    const newsletterUsers = await newsletterUserService.getAllNewsletterUsers();
    
    return newsletterUsers.map(user => ({
      _id: user._id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      phone: user.phone,
      username: undefined, // Newsletter users don't have usernames
      country: user.customFields?.country || null, // Map language to country for segmentation
      source: 'newsletter',
      userType: 'newsletter' as const,
      createdAt: user.subscriptionDate ? new Date(user.subscriptionDate) : new Date(),
      updatedAt: user.updatedAt ? new Date(user.updatedAt) : new Date(),
      address: {
        country: user.customFields?.country || null // Keep for consistency
      },
      preferences: {
        newsletter: user.status === 'active',
        marketing: user.status === 'active',
        sms: user.customFields?.sms_consent === 1
      },
      metadata: {
        source: 'newsletter',
        dataCompleteness: {
          hasPhone: !!user.phone,
          hasName: !!(user.firstName || user.lastName)
        }
      },
      profile: {
        company: user.customFields?.organization,
        jobTitle: user.customFields?.job_title,
        language: user.customFields?.language
      },
      interests: user.tags || [],
      rawSFData: {
        sfUser: undefined,
        sitefinityProfile: undefined,
        userProfile: user.customFields
      }
    }));
  }
  
  /**
   * Transform old format user data to Enhanced V2 schema format
   */
  private transformToEnhancedV2Format(user: any): AggregatedUser {
    // Handle preferences: PRESERVE existing interests from user.preferences.interests first
    const interests: string[] = [];
    
    // DEBUG: Log first few users to trace interests
    if (Math.random() < 0.001) { // Log ~0.1% of users
      console.log(`🔍 Transform DEBUG: email=${user.email}, preferences.interests=${user.preferences?.interests}, userType=${user.userType}`);
    }
    
    // First check if user already has preferences.interests (newsletter users from all_users_v2)
    if (user.preferences?.interests) {
      interests.push(user.preferences.interests);
    } else {
      // Try to get interest code from SF data and map it properly
      const interestCode = user.rawSFData?.sitefinityProfile?.interest_code || 
                          user.rawSFData?.userProfile?.interest ||
                          user.rawSFData?.sfUser?.interest_code;
      
      if (interestCode !== undefined && interestCode !== null) {
        // Use proper interest mapping based on SF codes
        const mappedInterest = this.mapInterests(interestCode);
        if (mappedInterest) {
          interests.push(mappedInterest);
        }
      } else {
        // For users with both newsletter and marketing preferences, assume they have both interests
        if (user.preferences?.newsletter && user.preferences?.marketing) {
          // Map users with both newsletter and marketing to both interests (like code '0' or '1')
          interests.push('ttWomanInterest,ttManInterest');
        } else {
          // Fallback to old logic for users without SF interest codes
          if (user.preferences?.newsletter) interests.push('newsletter');
          if (user.preferences?.marketing) interests.push('marketing');
        }
      }
    }
    
    if (user.interests && Array.isArray(user.interests)) {
      interests.push(...user.interests);
    }
    
    // Handle consents: PRESERVE existing consents from user.consents first, then fall back to old paths
    const consents = {
      consent_sms: user.consents?.consent_sms ?? user.preferences?.smsConsent ?? user.smsConsent ?? false,
      consent_email: user.consents?.consent_email ?? user.preferences?.emailConsent ?? user.emailConsent ?? user.preferences?.newsletter ?? false,
      consent: user.consents?.consent ?? user.preferences?.marketing ?? user.generalConsent ?? false,
      request_delete: user.consents?.request_delete ?? user.requestDelete ?? false
    };
    
    // Enhanced V2 format with proper structure
    // Join interests array into comma-separated string (CSV export expects string)
    const interestsString = [...new Set(interests)].join(',');
    
    const enhancedUser: AggregatedUser = {
      ...user,
      preferences: {
        interests: interestsString || user.preferences?.interests || ''
      },
      consents: consents,
      // Ensure metadata includes Enhanced V2 flag
      metadata: {
        ...user.metadata,
        schemaVersion: 'Enhanced V2',
        transformedAt: new Date().toISOString()
      }
    };
    
    return enhancedUser;
  }

  /**
   * Map interest codes to proper interest strings (same as phone-validation.ts)
   */
  private mapInterests(interestCode?: string | number): string {
    const INTEREST_MAPPINGS = {
      '0': 'ttWomanInterest,ttManInterest',
      '1': 'ttWomanInterest,ttManInterest', 
      '2': 'ttWomanInterest',
      '3': 'ttManInterest',
      null: 'ttWomanInterest,ttManInterest',
      undefined: 'ttWomanInterest,ttManInterest',
    } as const;
    
    const code = String(interestCode);
    return INTEREST_MAPPINGS[code as keyof typeof INTEREST_MAPPINGS] || INTEREST_MAPPINGS.null;
  }

  /**
   * Get aggregated users from dual collections (all_users_v2 for loyalty, all_users_newsletter for newsletter)
   * Supports source filtering: 'all', 'loyalty', or 'newsletter'
   * Uses efficient database-level pagination
   */
  private async getAggregatedUsersFromUnified(
    page: number,
    limit: number,
    searchTerm: string,
    filters: FilterState,
    sortBy: string,
    sortOrder: "asc" | "desc"
  ): Promise<UserAggregationResponse> {
    
    const client = new MongoClient(process.env.MONGODB_URI!);
    await client.connect();
    const usersDB = client.db('users');
    
    const LOYALTY_COLLECTION = 'all_users_v2';
    const NEWSLETTER_COLLECTION = 'all_users_newsletter';
    
    try {
      // Build match conditions
      const matchConditions: any = {};
      
      if (searchTerm) {
        matchConditions.$or = [
          { email: { $regex: searchTerm, $options: 'i' } },
          { 'profile.firstName': { $regex: searchTerm, $options: 'i' } },
          { 'profile.lastName': { $regex: searchTerm, $options: 'i' } },
          { emailLower: { $regex: searchTerm.toLowerCase(), $options: 'i' } }
        ];
      }
      
      // Filter by specific user IDs (for segments)
      // Handle both string IDs and ObjectId IDs
      if (filters.userIds && filters.userIds.length > 0) {
        const idValues: any[] = [];
        for (const id of filters.userIds) {
          // Add the string version
          idValues.push(id);
          // If it looks like an ObjectId hex string, also add the ObjectId version
          if (typeof id === 'string' && /^[0-9a-fA-F]{24}$/.test(id)) {
            try {
              idValues.push(new ObjectId(id));
            } catch (e) {
              // Not a valid ObjectId, skip
            }
          }
        }
        matchConditions._id = { $in: idValues };
      }
      
      // Determine which collections to query based on source filter
      const source = filters.source || filters.userType || 'all';
      const queryLoyalty = source === 'all' || source === 'loyalty';
      const queryNewsletter = source === 'all' || source === 'newsletter';
      
      console.log(`📊 Dual-collection query: source=${source}, queryLoyalty=${queryLoyalty}, queryNewsletter=${queryNewsletter}`);
      
      // Map sort field to actual document path
      let sortField = sortBy;
      switch (sortBy) {
        case 'email': sortField = 'emailLower'; break;
        case 'firstName': sortField = 'profile.firstName'; break;
        case 'lastName': sortField = 'profile.lastName'; break;
        case 'createdAt': sortField = 'metadata.createdAt'; break;
        case 'lastModified': sortField = 'metadata.updatedAt'; break;
      }
      const sortDirection = sortOrder === 'asc' ? 1 : -1;
      
      // Check if all_users_v2 contains mixed userTypes (old approach) or only loyalty (new approach)
      const checkMixed = await usersDB.collection(LOYALTY_COLLECTION).findOne({ userType: 'newsletter' });
      const isMixedCollection = !!checkMixed;
      
      // Get counts from collections (with userType filter if using mixed collection)
      let loyaltyTotal = 0;
      let newsletterTotal = 0;
      
      if (queryLoyalty) {
        if (isMixedCollection) {
          const loyaltyMatch = Object.keys(matchConditions).length > 0 
            ? { ...matchConditions, userType: 'loyalty' }
            : { userType: 'loyalty' };
          loyaltyTotal = await usersDB.collection(LOYALTY_COLLECTION).countDocuments(loyaltyMatch);
        } else {
          loyaltyTotal = Object.keys(matchConditions).length > 0 
            ? await usersDB.collection(LOYALTY_COLLECTION).countDocuments(matchConditions)
            : await usersDB.collection(LOYALTY_COLLECTION).estimatedDocumentCount();
        }
      }
      
      if (queryNewsletter) {
        if (isMixedCollection) {
          const newsletterMatch = Object.keys(matchConditions).length > 0 
            ? { ...matchConditions, userType: 'newsletter' }
            : { userType: 'newsletter' };
          newsletterTotal = await usersDB.collection(LOYALTY_COLLECTION).countDocuments(newsletterMatch);
        } else {
          newsletterTotal = Object.keys(matchConditions).length > 0
            ? await usersDB.collection(NEWSLETTER_COLLECTION).countDocuments(matchConditions)
            : await usersDB.collection(NEWSLETTER_COLLECTION).estimatedDocumentCount();
        }
      }
      
      const total = loyaltyTotal + newsletterTotal;
      const skip = page * limit;
      
      let users: any[] = [];
      
      if (isMixedCollection) {
        console.log('📊 Detected mixed collection (old approach) - filtering by userType');
      }
      
      // Single source queries - efficient database pagination
      if (source === 'loyalty') {
        const pipeline: any[] = [];
        // For mixed collection, filter by userType='loyalty'
        const loyaltyMatch = isMixedCollection 
          ? { ...matchConditions, userType: 'loyalty' } 
          : matchConditions;
        if (Object.keys(loyaltyMatch).length > 0) pipeline.push({ $match: loyaltyMatch });
        pipeline.push({ $addFields: { _source: 'loyalty' } });
        pipeline.push({ $sort: { [sortField]: sortDirection } });
        pipeline.push({ $skip: skip });
        pipeline.push({ $limit: limit });
        
        users = await usersDB.collection(LOYALTY_COLLECTION).aggregate(pipeline).toArray();
      } 
      else if (source === 'newsletter') {
        // For newsletter, check if using mixed collection or separate newsletter collection
        if (isMixedCollection) {
          // Query from all_users_v2 with userType='newsletter' filter
          const pipeline: any[] = [];
          const newsletterMatch = { ...matchConditions, userType: 'newsletter' };
          pipeline.push({ $match: newsletterMatch });
          pipeline.push({ $addFields: { _source: 'newsletter' } });
          pipeline.push({ $sort: { [sortField]: sortDirection } });
          pipeline.push({ $skip: skip });
          pipeline.push({ $limit: limit });
          
          users = await usersDB.collection(LOYALTY_COLLECTION).aggregate(pipeline).toArray();
        } else {
          // Query from separate newsletter collection
          const pipeline: any[] = [];
          if (Object.keys(matchConditions).length > 0) pipeline.push({ $match: matchConditions });
          pipeline.push({ $addFields: { _source: 'newsletter' } });
          pipeline.push({ $sort: { [sortField]: sortDirection } });
          pipeline.push({ $skip: skip });
          pipeline.push({ $limit: limit });
          
          users = await usersDB.collection(NEWSLETTER_COLLECTION).aggregate(pipeline).toArray();
        }
      }
      else {
        // For 'all' source - query loyalty first, then newsletter for remaining slots
        // This implements virtual pagination across two collections with loyalty priority
        let remainingSkip = skip;
        let remainingLimit = limit;
        
        // First, get loyalty users
        if (remainingSkip < loyaltyTotal) {
          const loyaltyPipeline: any[] = [];
          const loyaltyMatch = isMixedCollection 
            ? { ...matchConditions, userType: 'loyalty' } 
            : matchConditions;
          if (Object.keys(loyaltyMatch).length > 0) loyaltyPipeline.push({ $match: loyaltyMatch });
          loyaltyPipeline.push({ $addFields: { _source: 'loyalty' } });
          loyaltyPipeline.push({ $sort: { [sortField]: sortDirection } });
          loyaltyPipeline.push({ $skip: remainingSkip });
          loyaltyPipeline.push({ $limit: remainingLimit });
          
          const loyaltyUsers = await usersDB.collection(LOYALTY_COLLECTION).aggregate(loyaltyPipeline).toArray();
          users = users.concat(loyaltyUsers);
          remainingLimit -= loyaltyUsers.length;
        } else {
          remainingSkip -= loyaltyTotal;
        }
        
        // Then, get remaining newsletter users
        if (remainingLimit > 0) {
          const adjustedSkip = Math.max(0, remainingSkip);
          
          if (isMixedCollection) {
            // Query from all_users_v2 with userType='newsletter' filter
            const newsletterPipeline: any[] = [];
            const newsletterMatch = { ...matchConditions, userType: 'newsletter' };
            newsletterPipeline.push({ $match: newsletterMatch });
            newsletterPipeline.push({ $addFields: { _source: 'newsletter' } });
            newsletterPipeline.push({ $sort: { [sortField]: sortDirection } });
            newsletterPipeline.push({ $skip: adjustedSkip });
            newsletterPipeline.push({ $limit: remainingLimit });
            
            const newsletterUsers = await usersDB.collection(LOYALTY_COLLECTION).aggregate(newsletterPipeline).toArray();
            users = users.concat(newsletterUsers);
          } else {
            // Query from separate newsletter collection
            const newsletterPipeline: any[] = [];
            if (Object.keys(matchConditions).length > 0) newsletterPipeline.push({ $match: matchConditions });
            newsletterPipeline.push({ $addFields: { _source: 'newsletter' } });
            newsletterPipeline.push({ $sort: { [sortField]: sortDirection } });
            newsletterPipeline.push({ $skip: adjustedSkip });
            newsletterPipeline.push({ $limit: remainingLimit });
            
            const newsletterUsers = await usersDB.collection(NEWSLETTER_COLLECTION).aggregate(newsletterPipeline).toArray();
            users = users.concat(newsletterUsers);
          }
        }
      }
      
      // Transform to Enhanced V2 format
      const enhancedUsers = users.map(user => this.transformToEnhancedV2Format(user));
      
      console.log(`🔄 Dual-collection query: ${enhancedUsers.length} users (page ${page + 1}, loyalty: ${loyaltyTotal}, newsletter: ${newsletterTotal})`);
      
      return {
        users: enhancedUsers,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit)
        }
      };
      
    } finally {
      await client.close();
    }
  }
  
  /**
   * Helper to get sort value from user object
   */
  private getSortValue(user: any, sortBy: string): any {
    switch (sortBy) {
      case 'email':
        return (user.email || user.emailLower || '').toLowerCase();
      case 'firstName':
        return (user.profile?.firstName || user.firstName || '').toLowerCase();
      case 'lastName':
        return (user.profile?.lastName || user.lastName || '').toLowerCase();
      case 'createdAt':
        return user.metadata?.createdAt || user.createdAt || new Date(0);
      case 'lastModified':
        return user.metadata?.updatedAt || user.lastModified || new Date(0);
      default:
        return user[sortBy] || '';
    }
  }
  
  /**
   * Fallback method for separate collections
   */
  private async getAggregatedUsersFromSeparate(
    page: number,
    limit: number,
    searchTerm: string,
    filters: FilterState,
    sortBy: string,
    sortOrder: "asc" | "desc"
  ): Promise<UserAggregationResponse> {
    
    const sfUsers = await this.getSFUsers(page, limit, searchTerm, filters, sortBy, sortOrder);
    const newsletterUsers = await this.getNewsletterUsers(page, limit, searchTerm, filters, sortBy, sortOrder);
    
    // Combine and sort users based on userType filter
    let combinedUsers: AggregatedUser[] = [];
    
    if (filters.userType === 'loyalty') {
      combinedUsers = sfUsers;
    } else if (filters.userType === 'newsletter') {
      combinedUsers = newsletterUsers;
    } else {
      combinedUsers = [...sfUsers, ...newsletterUsers];
    }
    
    // Remove email duplicates, prioritizing SF users
    const uniqueUsers = this.removeDuplicatesByEmail(combinedUsers);
    
    // Sort the combined results
    const sortedUsers = this.sortUsers(uniqueUsers, sortBy, sortOrder);
    
    // Apply pagination to the combined results
    const startIndex = page * limit;
    const endIndex = startIndex + limit;
    const paginatedUsers = sortedUsers.slice(startIndex, endIndex);
    
    return {
      users: paginatedUsers,
      pagination: {
        page,
        limit,
        total: sortedUsers.length,
        totalPages: Math.ceil(sortedUsers.length / limit)
      }
    };
  }

  private async getSFUsers(
    page: number,
    limit: number,
    searchTerm: string,
    filters: FilterState,
    sortBy: string,
    sortOrder: "asc" | "desc"
  ): Promise<AggregatedUser[]> {
    
    // Skip SF users if specifically filtering for Newsletter users only
    if (filters.userType === 'newsletter') {
      return [];
    }
    
    const client = new MongoClient(process.env.MONGODB_URI!);
    await client.connect();
    const usersDB = client.db('users');
    
    try {
      let collectionName = 'all_users';
      
      // Check if all_users collection exists and has data
      try {
        const count = await usersDB.collection('all_users_v2').countDocuments({}, { limit: 1 });
        if (count === 0) {
          throw new Error('all_users collection is empty');
        }
      } catch (error) {
        console.log('Using raw SF collections for user data');
        collectionName = 'airbyte_raw_sf_users';
      }
      
      const pipeline: any[] = [];
      
      // Search filter
      if (searchTerm) {
        pipeline.push({
          $match: {
            $or: [
              { email: { $regex: searchTerm, $options: 'i' } },
              { firstName: { $regex: searchTerm, $options: 'i' } },
              { lastName: { $regex: searchTerm, $options: 'i' } }
            ]
          }
        });
      }
      
      // Apply additional filters
      const matchConditions: any = {};
      
      if (filters.country && filters.country !== "all") {
        matchConditions.country = { $regex: new RegExp(`^${filters.country}$`, 'i') };
      }
      
      if (Object.keys(matchConditions).length > 0) {
        pipeline.push({ $match: matchConditions });
      }
      
      // Sort
      const sortDirection = sortOrder === "asc" ? 1 : -1;
      let sortField = sortBy === "name" ? "firstName" : sortBy;
      pipeline.push({ $sort: { [sortField]: sortDirection } });
      
      // Get all matching documents (we'll handle pagination later in combined results)
      const users = await usersDB.collection(collectionName).aggregate(pipeline).toArray();
      
      await client.close();
      
      // Transform SF users to AggregatedUser format
      return users.map(user => ({
        _id: user._id?.toString() || user._id,
        email: user.email || '',
        username: user.username || user.email || '',
        firstName: user.firstName || '',
        lastName: user.lastName || '',
        phone: user.phone || '',
        createdAt: user.createdAt || new Date(),
        updatedAt: user.updatedAt || new Date(),
        rawSFData: user.rawSFData || {
          userData: user.userData,
          userProfile: user.userProfile,
          sitefinityProfile: user.sitefinityProfile
        },
        metadata: {
          source: 'SF'
        },
        userType: 'loyalty' as const,
        isNewsletter: false
      }));
      
    } catch (error) {
      await client.close();
      console.error('Error fetching SF users:', error);
      return [];
    }
  }

  private async getNewsletterUsers(
    page: number,
    limit: number,
    searchTerm: string,
    filters: FilterState,
    sortBy: string,
    sortOrder: "asc" | "desc"
  ): Promise<AggregatedUser[]> {
    
    // Skip Newsletter users if specifically filtering for SF users only
    if (filters.userType === 'loyalty') {
      return [];
    }
    
    try {
      // Get all newsletter users (we'll handle pagination later in combined results)
      const result = await newsletterUserService.getNewsletterUsers(0, 10000, 'active', searchTerm);
      
      // Transform newsletter users to AggregatedUser format
      return result.data.map(user => ({
        _id: user._id || '',
        email: user.email,
        username: user.email.split('@')[0],
        firstName: user.firstName,
        lastName: user.lastName,
        phone: user.phone,
        createdAt: user.createdAt || new Date(),
        updatedAt: user.updatedAt || new Date(),
        metadata: {
          source: 'Newsletter',
          newsletterSource: user.source,
          newsletterTags: user.tags
        },
        userType: 'newsletter' as const,
        preferences: {
          newsletter: user.status === 'active',
          marketing: user.doubleOptIn
        }
      }));
      
    } catch (error) {
      console.error('Error fetching newsletter users:', error);
      return [];
    }
  }

  private removeDuplicatesByEmail(users: AggregatedUser[]): AggregatedUser[] {
    const emailMap = new Map<string, AggregatedUser>();
    
    users.forEach(user => {
      const email = user.email.toLowerCase();
      const existing = emailMap.get(email);
      
      if (!existing) {
        emailMap.set(email, user);
      } else {
        // Priority: SF users over Newsletter users
        if (existing.userType === 'newsletter' && user.userType === 'loyalty') {
          // Mark SF user as also having newsletter subscription
          emailMap.set(email, {
            ...user,
            metadata: {
              ...user.metadata,
              source: user.metadata?.source
            }
          });
        }
      }
    });
    
    return Array.from(emailMap.values());
  }

  private sortUsers(users: AggregatedUser[], sortBy: string, sortOrder: "asc" | "desc"): AggregatedUser[] {
    return users.sort((a, b) => {
      let aValue: any;
      let bValue: any;
      
      switch (sortBy) {
        case "name":
          aValue = a.firstName || '';
          bValue = b.firstName || '';
          break;
        case "email":
          aValue = a.email || '';
          bValue = b.email || '';
          break;
        case "createdAt":
          aValue = new Date(a.createdAt || 0);
          bValue = new Date(b.createdAt || 0);
          break;
        default:
          aValue = (a as any)[sortBy] || '';
          bValue = (b as any)[sortBy] || '';
      }
      
      if (aValue < bValue) return sortOrder === "asc" ? -1 : 1;
      if (aValue > bValue) return sortOrder === "asc" ? 1 : -1;
      return 0;
    });
  }

  async getUnifiedUserCount(): Promise<number> {
    const client = new MongoClient(process.env.MONGODB_URI!);
    await client.connect();
    const usersDB = client.db('users');
    
    try {
      // Try to get count from unified all_users collection first
      const count = await usersDB.collection('all_users_v2').countDocuments();
      await client.close();
      return count;
    } catch (error) {
      await client.close();
      // If all_users doesn't exist, fall back to combined count
      const stats = await this.getAggregatedStats();
      return stats.totalUsers;
    }
  }

  async getAggregatedStats(): Promise<{
    totalUsers: number;
    sfUsers: number;
    newsletterUsers: number;
    duplicateEmails: number;
    recentSignups: number;
  }> {
    
    const client = new MongoClient(process.env.MONGODB_URI!);
    await client.connect();
    const usersDB = client.db('users');
    
    let sfUsers = 0;
    try {
      sfUsers = await usersDB.collection('all_users_v2').countDocuments();
    } catch (error) {
      try {
        sfUsers = await usersDB.collection('airbyte_raw_sf_users').countDocuments();
      } catch (fallbackError) {
        console.error('Error counting SF users:', fallbackError);
      }
    }
    
    await client.close();
    
    const newsletterStats = await newsletterUserService.getStats();
    const newsletterUsers = newsletterStats.active;
    
    // Calculate duplicates by comparing email lists
    const duplicateEmails = await this.countDuplicateEmails();
    
    return {
      totalUsers: sfUsers + newsletterUsers - duplicateEmails,
      sfUsers,
      newsletterUsers,
      duplicateEmails,
      recentSignups: newsletterStats.recentSignups
    };
  }

  private async countDuplicateEmails(): Promise<number> {
    try {
      const client = new MongoClient(process.env.MONGODB_URI!);
      await client.connect();
      const usersDB = client.db('users');
      
      // Get SF emails
      const sfEmails = new Set<string>();
      try {
        const sfUsers = await usersDB.collection('all_users_v2').find({}, { projection: { email: 1 } }).toArray();
        sfUsers.forEach(user => {
          if (user.email) sfEmails.add(user.email.toLowerCase());
        });
      } catch (error) {
        console.log('Using raw SF collection for duplicate check');
        const sfUsers = await usersDB.collection('airbyte_raw_sf_users').find({}, { projection: { '_airbyte_data.email': 1 } }).toArray();
        sfUsers.forEach(user => {
          const email = user._airbyte_data?.email;
          if (email) sfEmails.add(email.toLowerCase());
        });
      }
      
      await client.close();
      
      // Get newsletter emails and count overlaps
      const newsletterEmails = await newsletterUserService.getActiveEmailsForSegmentation();
      const duplicateCount = newsletterEmails.filter(email => 
        sfEmails.has(email.toLowerCase())
      ).length;
      
      return duplicateCount;
      
    } catch (error) {
      console.error('Error counting duplicate emails:', error);
      return 0;
    }
  }

  /**
   * Create performance indexes for all_users collection to speed up dashboard stats
   */
  async createAllUsersIndexes(): Promise<void> {
    const client = new MongoClient(process.env.MONGODB_URI!);
    await client.connect();
    const usersDB = client.db('users');
    
    try {
      console.log('📊 Creating performance indexes for all_users collection');
      
      const collection = usersDB.collection('all_users_v2');
      
      // Helper function to create index safely
      const createIndexSafely = async (indexSpec: any, options: any = {}) => {
        try {
          await collection.createIndex(indexSpec, options);
        } catch (error: any) {
          // Ignore if index already exists (code 85 or 86)
          if (error.code !== 85 && error.code !== 86) {
            throw error;
          }
          // Index already exists, skip
        }
      };
      
      // Create compound indexes for common queries
      await createIndexSafely({ userType: 1 });
      await createIndexSafely({ email: 1 }, { unique: false }); // Not unique due to potential duplicates
      await createIndexSafely({ firstName: 1, lastName: 1 });
      await createIndexSafely({ country: 1 });
      await createIndexSafely({ createdAt: 1 });
      await createIndexSafely({ source: 1 });
      
      // Compound index for common search patterns
      await createIndexSafely({ 
        userType: 1, 
        email: 1 
      });
      
      // Text index for search functionality
      await createIndexSafely({
        email: "text",
        firstName: "text", 
        lastName: "text"
      });
      
      console.log('✅ Created performance indexes for all_users collection');
      
    } catch (error) {
      console.error('Error creating indexes:', error);
    } finally {
      await client.close();
    }
  }

  /**
   * Get optimized dashboard stats using index-backed countDocuments queries
   * Much faster than aggregation because it uses indexes instead of full collection scan
   */
  async getOptimizedDashboardStats(): Promise<{
    totalUsers: number;
    sfUsers: number;
    newsletterUsers: number;
    usersWithPhone: number;
    emailConsentCount: number;
    smsConsentCount: number;
  }> {
    const client = new MongoClient(process.env.MONGODB_URI!);
    await client.connect();
    const usersDB = client.db('users');
    const v2Collection = usersDB.collection('all_users_v2');
    const nlCollection = usersDB.collection('all_users_newsletter');
    
    try {
      console.log('📊 Fetching dashboard stats using index-backed counts...');
      const startTime = Date.now();
      
      // Run all counts in parallel for maximum speed
      // These use indexes: userType_1, contact_phone_1, consents_consent_email_1, consents_consent_sms_1
      const [
        totalV2,
        loyaltyCount,
        newsletterInV2Count,
        newsletterCollectionCount,
        usersWithPhoneV2,
        emailConsentV2,
        smsConsentV2
      ] = await Promise.all([
        // Total users in all_users_v2 (uses collection metadata - instant)
        v2Collection.estimatedDocumentCount(),
        // Loyalty users (uses userType_1 index)
        v2Collection.countDocuments({ userType: 'loyalty' }),
        // Newsletter users in v2 (uses userType_1 index)
        v2Collection.countDocuments({ userType: 'newsletter' }),
        // Newsletter users in separate collection
        nlCollection.estimatedDocumentCount().catch(() => 0),
        // Users with phone (uses contact_phone_1 index)
        v2Collection.countDocuments({ 
          'contact.phone': { $exists: true, $ne: null, $ne: '' } 
        }),
        // Email consent (uses consents_consent_email_1 index)
        v2Collection.countDocuments({ 
          $or: [
            { 'consents.consent_email': true },
            { 'preferences.newsletter': true }
          ]
        }),
        // SMS consent (uses consents_consent_sms_1 index)
        v2Collection.countDocuments({ 
          $or: [
            { 'consents.consent_sms': true },
            { 'preferences.sms': true }
          ]
        })
      ]);
      
      // Determine newsletter count - check if in v2 or separate collection
      const newsletterUsers = newsletterInV2Count > 0 ? newsletterInV2Count : newsletterCollectionCount;
      
      // Calculate total including separate newsletter collection if needed
      const totalUsers = newsletterInV2Count > 0 ? totalV2 : totalV2 + newsletterCollectionCount;
      
      const elapsed = Date.now() - startTime;
      console.log(`📊 Dashboard stats fetched in ${elapsed}ms (index-backed): total=${totalUsers}, loyalty=${loyaltyCount}, newsletter=${newsletterUsers}`);
      
      return {
        totalUsers,
        sfUsers: loyaltyCount,
        newsletterUsers,
        usersWithPhone: usersWithPhoneV2,
        emailConsentCount: emailConsentV2,
        smsConsentCount: smsConsentV2
      };
    } catch (error) {
      console.error('Error fetching optimized dashboard stats:', error);
      throw error;
    } finally {
      await client.close();
    }
  }

  /**
   * Legacy method - kept for reference but no longer used
   * @deprecated Use getOptimizedDashboardStats instead
   */
  async getOptimizedDashboardStatsLegacy(): Promise<{
    totalUsers: number;
    sfUsers: number;
    newsletterUsers: number;
    usersWithPhone: number;
    emailConsentCount: number;
    smsConsentCount: number;
  }> {
    const client = new MongoClient(process.env.MONGODB_URI!);
    await client.connect();
    const usersDB = client.db('users');
    
    try {
      // Check what userTypes exist in all_users_v2
      const userTypeSample = await usersDB.collection('all_users_v2').aggregate([
        { $group: { _id: "$userType", count: { $sum: 1 } } },
        { $sort: { count: -1 } }
      ]).toArray();
      
      console.log('📊 UserType distribution in all_users_v2 collection:', userTypeSample);
      
      // Check if we're in mixed mode (newsletter users in all_users_v2) or separated mode
      const hasNewsletterInV2 = userTypeSample.some(t => t._id === 'newsletter');
      const hasLoyaltyInV2 = userTypeSample.some(t => t._id === 'loyalty');
      
      // Get stats from all_users_v2 (main collection)
      const v2Pipeline = [
        {
          $group: {
            _id: null,
            totalUsers: { $sum: 1 },
            sfUsers: {
              $sum: {
                $cond: [{ $eq: ["$userType", "loyalty"] }, 1, 0]
              }
            },
            newsletterUsers: {
              $sum: {
                $cond: [{ $eq: ["$userType", "newsletter"] }, 1, 0]
              }
            },
            usersWithPhone: {
              $sum: {
                $cond: [
                  { $and: [
                    { $ne: ["$phone", null] },
                    { $ne: ["$phone", ""] }
                  ]}, 
                  1, 
                  0
                ]
              }
            },
            emailConsentCount: {
              $sum: {
                $cond: [
                  { $or: [
                    { $eq: ["$consents.consent_email", true] },
                    { $eq: ["$preferences.newsletter", true] }
                  ]}, 
                  1, 
                  0
                ]
              }
            },
            smsConsentCount: {
              $sum: {
                $cond: [
                  { $or: [
                    { $eq: ["$consents.consent_sms", true] },
                    { $eq: ["$preferences.sms", true] }
                  ]}, 
                  1, 
                  0
                ]
              }
            }
          }
        }
      ];
      
      const v2Result = await usersDB.collection('all_users_v2').aggregate(v2Pipeline).toArray();
      const v2Stats = v2Result[0] || {
        totalUsers: 0,
        sfUsers: 0,
        newsletterUsers: 0,
        usersWithPhone: 0,
        emailConsentCount: 0,
        smsConsentCount: 0
      };
      
      // If in separated mode (no newsletter users in v2), also check all_users_newsletter collection
      let newsletterStats = { count: 0, usersWithPhone: 0, emailConsent: 0, smsConsent: 0 };
      if (!hasNewsletterInV2 || v2Stats.newsletterUsers === 0) {
        try {
          const nlResult = await usersDB.collection('all_users_newsletter').aggregate([
            {
              $group: {
                _id: null,
                count: { $sum: 1 },
                usersWithPhone: {
                  $sum: {
                    $cond: [
                      { $and: [
                        { $ne: ["$phone", null] },
                        { $ne: ["$phone", ""] }
                      ]}, 
                      1, 
                      0
                    ]
                  }
                },
                emailConsent: {
                  $sum: {
                    $cond: [
                      { $or: [
                        { $eq: ["$consents.consent_email", true] },
                        { $eq: ["$preferences.newsletter", true] }
                      ]}, 
                      1, 
                      0
                    ]
                  }
                },
                smsConsent: {
                  $sum: {
                    $cond: [
                      { $or: [
                        { $eq: ["$consents.consent_sms", true] },
                        { $eq: ["$preferences.sms", true] }
                      ]}, 
                      1, 
                      0
                    ]
                  }
                }
              }
            }
          ]).toArray();
          
          if (nlResult[0]) {
            newsletterStats = nlResult[0];
            console.log('📊 Newsletter collection stats:', newsletterStats);
          }
        } catch (err) {
          console.log('ℹ️ Newsletter collection not available or empty');
        }
      }
      
      // Combine stats - prefer v2 newsletter count if in mixed mode, otherwise add newsletter collection
      const finalStats = {
        totalUsers: v2Stats.totalUsers + newsletterStats.count,
        sfUsers: v2Stats.sfUsers,
        newsletterUsers: v2Stats.newsletterUsers > 0 ? v2Stats.newsletterUsers : newsletterStats.count,
        usersWithPhone: v2Stats.usersWithPhone + newsletterStats.usersWithPhone,
        emailConsentCount: v2Stats.emailConsentCount + newsletterStats.emailConsent,
        smsConsentCount: v2Stats.smsConsentCount + newsletterStats.smsConsent
      };
      
      console.log('📊 Final dashboard stats:', { 
        sfUsers: finalStats.sfUsers, 
        newsletterUsers: finalStats.newsletterUsers,
        totalUsers: finalStats.totalUsers 
      });
      
      await client.close();
      return finalStats;
      
    } catch (error) {
      await client.close();
      console.error('Error getting optimized stats:', error);
      // Fallback to existing method
      const count = await this.getUnifiedUserCount();
      return {
        totalUsers: count,
        sfUsers: 0,
        newsletterUsers: 0,
        usersWithPhone: 0,
        emailConsentCount: 0,
        smsConsentCount: 0
      };
    }
  }

  /**
   * Create performance indexes for manual_raw_contacts collection
   */
  async createManualContactsIndexes(): Promise<{ success: boolean; indexesCreated: string[]; message: string }> {
    const client = new MongoClient(process.env.MONGODB_URI!);
    await client.connect();
    const usersDB = client.db('users');
    
    try {
      console.log('🔄 Creating indexes for manual_raw_contacts collection...');
      
      const collection = usersDB.collection('manual_raw_contacts');
      const indexesCreated: string[] = [];
      
      // 1. Email index (unique, most common query)
      try {
        await collection.createIndex({ email: 1 }, { unique: true, background: true });
        indexesCreated.push('email_unique');
        console.log('✅ Created unique index on email');
      } catch (error) {
        console.log('ℹ️ Email index already exists or failed to create');
      }
      
      // 2. Status index (for filtering active/inactive)
      try {
        await collection.createIndex({ status: 1 }, { background: true });
        indexesCreated.push('status');
        console.log('✅ Created index on status');
      } catch (error) {
        console.log('ℹ️ Status index already exists');
      }
      
      // 3. Subscription date index (for sorting and date filtering)
      try {
        await collection.createIndex({ subscriptionDate: -1 }, { background: true });
        indexesCreated.push('subscriptionDate_desc');
        console.log('✅ Created index on subscriptionDate (descending)');
      } catch (error) {
        console.log('ℹ️ SubscriptionDate index already exists');
      }
      
      // 4. Updated date index (for recent changes)
      try {
        await collection.createIndex({ updatedAt: -1 }, { background: true });
        indexesCreated.push('updatedAt_desc');
        console.log('✅ Created index on updatedAt (descending)');
      } catch (error) {
        console.log('ℹ️ UpdatedAt index already exists');
      }
      
      // 5. Compound index for common filtering (status + subscription date)
      try {
        await collection.createIndex({ status: 1, subscriptionDate: -1 }, { background: true });
        indexesCreated.push('status_subscriptionDate');
        console.log('✅ Created compound index on status + subscriptionDate');
      } catch (error) {
        console.log('ℹ️ Compound status+subscriptionDate index already exists');
      }
      
      // 6. Text search index for name fields
      try {
        await collection.createIndex({ 
          firstName: "text", 
          lastName: "text", 
          email: "text" 
        }, { background: true });
        indexesCreated.push('text_search');
        console.log('✅ Created text search index on firstName, lastName, email');
      } catch (error) {
        console.log('ℹ️ Text search index already exists');
      }
      
      await client.close();
      
      const message = indexesCreated.length > 0 
        ? `Successfully created ${indexesCreated.length} indexes for manual_raw_contacts collection`
        : 'All indexes already exist for manual_raw_contacts collection';
      
      console.log(`📊 ${message}`);
      
      return {
        success: true,
        indexesCreated,
        message
      };
      
    } catch (error) {
      await client.close();
      console.error('❌ Error creating indexes for manual_raw_contacts:', error);
      throw error;
    }
  }

  /**
   * Get a single user by ID from the unified all_users collection
   */
  async getUserById(userId: string): Promise<AggregatedUser | null> {
    console.log('🔍 Looking up user by ID in all_users collection:', userId);
    const client = new MongoClient(process.env.MONGODB_URI!);
    
    try {
      await client.connect();
      const usersDB = client.db('users');
      const allUsersCollection = usersDB.collection('all_users_v2');
      
      // Search by _id field (which contains the original user ID)
      const user = await allUsersCollection.findOne({ _id: userId });
      
      if (!user) {
        console.log('❌ User not found with ID:', userId);
        return null;
      }
      
      console.log('✅ Found user:', user._id);
      return user as AggregatedUser;
      
    } finally {
      await client.close();
    }
  }
}

export const enhancedUserAggregationService = new EnhancedUserAggregationService();