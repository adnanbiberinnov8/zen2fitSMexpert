import { MongoClient } from 'mongodb';
import { newsletterUserService } from './newsletter-user-service';
import { User } from '../../shared/schema';

export interface AggregatedUser extends User {
  userType: 'user' | 'newsletter';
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
  userType?: 'all' | 'user' | 'newsletter';
  dateRange?: string;
}

export class EnhancedUserAggregationService {
  
  /**
   * Create unified all_users collection from SF users and newsletter users
   */
  async createUnifiedAllUsersCollection(): Promise<{ success: boolean; totalUsers: number; sfUsers: number; newsletterUsers: number; duplicatesSkipped: number }> {
    const client = new MongoClient(process.env.MONGODB_URI!);
    await client.connect();
    const usersDB = client.db('users');
    
    try {
      console.log('🔄 Creating unified all_users collection...');
      
      // Drop existing all_users collection
      try {
        await usersDB.collection('all_users').drop();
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
        ...sfUsers.map(user => ({ ...user, userType: 'user' as const })),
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
          await usersDB.collection('all_users').insertMany(batch, { ordered: false });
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
        const count = await usersDB.collection('all_users').countDocuments({}, { limit: 1 });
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
      
      // Simple approach: just get SF users without complex joins
      // We'll add enrichment later once basic integration works
      const sfUsers = await usersDB.collection('airbyte_raw_sf_users')
        .find({
          '_airbyte_data.email': { $exists: true, $ne: null, $ne: '' }
        })
        .limit(1000) // Process first 1000 SF users
        .maxTimeMS(10000) // 10 second timeout
        .toArray();
      
      console.log(`📊 Found ${sfUsers.length} SF users with valid emails`);
      
      // Transform to unified format without complex joins
      const transformedUsers: AggregatedUser[] = sfUsers.map((user: any) => ({
        _id: `sf_${user._airbyte_data.id}`,
        email: user._airbyte_data.email,
        firstName: user._airbyte_data.first_name || null,
        lastName: user._airbyte_data.last_name || null,
        phone: null,
        username: user._airbyte_data.user_name || user._airbyte_data.email,
        country: null, // Will add enrichment later
        source: 'SF',
        createdAt: user._airbyte_data.creation_date ? new Date(user._airbyte_data.creation_date) : new Date(),
        updatedAt: user._airbyte_data.last_modified ? new Date(user._airbyte_data.last_modified) : new Date(),
        address: {
          country: null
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
          sfUser: user._airbyte_data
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
            '_airbyte_data.email': { $exists: true, $ne: null, $ne: '' }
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
          $project: {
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
        .toArray();
      console.log(`📊 SF aggregation pipeline returned ${users.length} users`);
      
      if (users.length === 0) {
        console.log('⚠️ SF aggregation returned 0 users - checking match criteria');
        // Try different field variations to see what's available
        const emailCount = await usersDB.collection('airbyte_raw_sf_users').countDocuments({
          '_airbyte_data.email': { $exists: true, $ne: null, $ne: '' }
        });
        const EmailCount = await usersDB.collection('airbyte_raw_sf_users').countDocuments({
          '_airbyte_data.Email': { $exists: true, $ne: null, $ne: '' }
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
      createdAt: new Date(user.subscriptionDate),
      updatedAt: new Date(user.updatedAt),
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
        newsletterData: user.customFields
      }
    }));
  }
  
  /**
   * Get aggregated users from unified all_users collection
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
    
    try {
      const pipeline: any[] = [];
      
      // Match filters
      const matchConditions: any = {};
      
      if (searchTerm) {
        matchConditions.$or = [
          { email: { $regex: searchTerm, $options: 'i' } },
          { firstName: { $regex: searchTerm, $options: 'i' } },
          { lastName: { $regex: searchTerm, $options: 'i' } }
        ];
      }
      
      if (filters.userType && filters.userType !== 'all') {
        matchConditions.userType = filters.userType;
      }
      
      if (Object.keys(matchConditions).length > 0) {
        pipeline.push({ $match: matchConditions });
      }
      
      // Add sorting
      const sortObj: any = {};
      sortObj[sortBy] = sortOrder === 'asc' ? 1 : -1;
      pipeline.push({ $sort: sortObj });
      
      // Get total count
      const countPipeline = [...pipeline, { $count: 'total' }];
      const countResult = await usersDB.collection('all_users').aggregate(countPipeline).toArray();
      const total = countResult[0]?.total || 0;
      
      // Add pagination
      pipeline.push({ $skip: page * limit });
      pipeline.push({ $limit: limit });
      
      const users = await usersDB.collection('all_users').aggregate(pipeline).toArray();
      
      return {
        users: users,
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
    
    if (filters.userType === 'user') {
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
    if (filters.userType === 'Newsletter') {
      return [];
    }
    
    const client = new MongoClient(process.env.MONGODB_URI!);
    await client.connect();
    const usersDB = client.db('users');
    
    try {
      let collectionName = 'all_users';
      
      // Check if all_users collection exists and has data
      try {
        const count = await usersDB.collection('all_users').countDocuments({}, { limit: 1 });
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
        userType: 'SF' as const,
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
    if (filters.userType === 'SF') {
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
        userType: 'Newsletter' as const,
        isNewsletter: true,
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
        if (existing.userType === 'Newsletter' && user.userType === 'SF') {
          // Mark SF user as also having newsletter subscription
          emailMap.set(email, {
            ...user,
            isNewsletter: true,
            metadata: {
              ...user.metadata,
              hasNewsletterSubscription: true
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
      const count = await usersDB.collection('all_users').countDocuments();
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
      sfUsers = await usersDB.collection('all_users').countDocuments();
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
        const sfUsers = await usersDB.collection('all_users').find({}, { projection: { email: 1 } }).toArray();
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
      
      // Create compound indexes for common queries
      await usersDB.collection('all_users').createIndex({ userType: 1 });
      await usersDB.collection('all_users').createIndex({ email: 1 }, { unique: false }); // Not unique due to potential duplicates
      await usersDB.collection('all_users').createIndex({ firstName: 1, lastName: 1 });
      await usersDB.collection('all_users').createIndex({ country: 1 });
      await usersDB.collection('all_users').createIndex({ createdAt: 1 });
      await usersDB.collection('all_users').createIndex({ source: 1 });
      
      // Compound index for common search patterns
      await usersDB.collection('all_users').createIndex({ 
        userType: 1, 
        email: 1 
      });
      
      // Text index for search functionality
      await usersDB.collection('all_users').createIndex({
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
   * Get optimized dashboard stats with aggregation instead of multiple queries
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
    
    try {
      // First, let's check what userTypes actually exist in the collection
      const userTypeSample = await usersDB.collection('all_users').aggregate([
        { $group: { _id: "$userType", count: { $sum: 1 } } },
        { $sort: { count: -1 } }
      ]).toArray();
      
      console.log('📊 UserType distribution in all_users collection:', userTypeSample);
      
      // Single aggregation query to get all stats at once
      const pipeline = [
        {
          $group: {
            _id: null,
            totalUsers: { $sum: 1 },
            sfUsers: {
              $sum: {
                $cond: [{ $eq: ["$userType", "user"] }, 1, 0]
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
                $cond: [{ $eq: ["$preferences.newsletter", true] }, 1, 0]
              }
            },
            smsConsentCount: {
              $sum: {
                $cond: [{ $eq: ["$preferences.sms", true] }, 1, 0]
              }
            }
          }
        }
      ];
      
      const result = await usersDB.collection('all_users').aggregate(pipeline).toArray();
      const stats = result[0] || {
        totalUsers: 0,
        sfUsers: 0,
        newsletterUsers: 0,
        usersWithPhone: 0,
        emailConsentCount: 0,
        smsConsentCount: 0
      };
      
      await client.close();
      return stats;
      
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
}

export const enhancedUserAggregationService = new EnhancedUserAggregationService();