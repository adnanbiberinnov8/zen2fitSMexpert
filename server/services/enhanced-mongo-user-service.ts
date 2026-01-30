import type { User } from "@shared/schema";
import { User as UserModel } from "../models/User";
import { connectToMongoDB } from "./mongodb";
import type { PipelineStage } from "mongoose";
import { MongoClient, ObjectId } from "mongodb";

export interface UserListResponse {
  users: User[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export type UserSource = 'loyalty' | 'newsletter' | 'all';

export interface FilterState {
  hasPhone: boolean | null;
  hasName: boolean | null;
  emailConsent: boolean | null;
  smsConsent: boolean | null;
  dateRange: string;
  source: string;
  country: string;
  interest: string;
  hasInterests: boolean | null;
  userSource?: UserSource;
}

export interface DataCoverageStats {
  phoneCoverage: number;
  nameCoverage: number;
  usersWithPhone: number;
  usersWithName: number;
  emailConsentCount: number;
  smsConsentCount: number;
}

export interface UserCountResult {
  total: number;
  loyalty: number;
  newsletter: number;
}

const LOYALTY_COLLECTION = 'all_users_v2';
const NEWSLETTER_COLLECTION = 'all_users_newsletter';

export class EnhancedMongoUserService {
  
  async getUserCount(source: UserSource = 'all'): Promise<number> {
    const client = new MongoClient(process.env.MONGODB_URI!);
    await client.connect();
    const usersDB = client.db('users');
    
    try {
      if (source === 'loyalty') {
        const count = await usersDB.collection(LOYALTY_COLLECTION).countDocuments();
        await client.close();
        return count;
      } else if (source === 'newsletter') {
        const count = await usersDB.collection(NEWSLETTER_COLLECTION).countDocuments();
        await client.close();
        return count;
      } else {
        const [loyaltyCount, newsletterCount] = await Promise.all([
          usersDB.collection(LOYALTY_COLLECTION).countDocuments(),
          usersDB.collection(NEWSLETTER_COLLECTION).countDocuments()
        ]);
        await client.close();
        return loyaltyCount + newsletterCount;
      }
    } catch (error) {
      console.log('ℹ️ Error getting user count:', error);
      await client.close();
      return 0;
    }
  }

  async getUserCounts(): Promise<UserCountResult> {
    const client = new MongoClient(process.env.MONGODB_URI!);
    await client.connect();
    const usersDB = client.db('users');
    
    try {
      const [loyaltyCount, newsletterCount] = await Promise.all([
        usersDB.collection(LOYALTY_COLLECTION).countDocuments(),
        usersDB.collection(NEWSLETTER_COLLECTION).countDocuments()
      ]);
      await client.close();
      return {
        total: loyaltyCount + newsletterCount,
        loyalty: loyaltyCount,
        newsletter: newsletterCount
      };
    } catch (error) {
      console.log('ℹ️ Error getting user counts:', error);
      await client.close();
      return { total: 0, loyalty: 0, newsletter: 0 };
    }
  }

  async getUsersWithFiltering(
    page: number = 0,
    limit: number = 10,
    searchTerm: string = "",
    filters: FilterState = {} as FilterState,
    sortBy: string = "createdAt",
    sortOrder: "asc" | "desc" = "desc"
  ): Promise<UserListResponse> {
    const client = new MongoClient(process.env.MONGODB_URI!);
    await client.connect();
    const usersDB = client.db('users');
    
    // Determine which collections to query based on userSource filter
    const userSource = filters.userSource || 'all';
    console.log(`📊 Querying users with source: ${userSource}`);
    
    // Build match conditions for the enhanced V2 schema
    const matchConditions = this.buildMatchConditionsV2(searchTerm, filters);
    
    const sortDirection = sortOrder === "asc" ? 1 : -1;
    let sortField = sortBy;
    switch (sortBy) {
      case "name":
        sortField = "profile.firstName";
        break;
      case "createdAt":
        sortField = "metadata.createdAt";
        break;
    }
    
    try {
      let allUsers: any[] = [];
      let total = 0;
      
      if (userSource === 'loyalty' || userSource === 'all') {
        const loyaltyPipeline: any[] = [];
        if (Object.keys(matchConditions).length > 0) {
          loyaltyPipeline.push({ $match: matchConditions });
        }
        loyaltyPipeline.push({ $sort: { [sortField]: sortDirection } });
        
        const loyaltyCount = await usersDB.collection(LOYALTY_COLLECTION)
          .aggregate([...loyaltyPipeline.slice(0, -1), { $count: 'total' }]).toArray();
        const loyaltyTotal = loyaltyCount[0]?.total || 0;
        
        if (userSource === 'loyalty') {
          total = loyaltyTotal;
          loyaltyPipeline.push({ $skip: page * limit });
          loyaltyPipeline.push({ $limit: limit });
          const loyaltyUsers = await usersDB.collection(LOYALTY_COLLECTION)
            .aggregate(loyaltyPipeline).toArray();
          allUsers = loyaltyUsers.map(u => ({ ...u, _source: 'loyalty' }));
        } else {
          total += loyaltyTotal;
        }
      }
      
      if (userSource === 'newsletter' || userSource === 'all') {
        const newsletterPipeline: any[] = [];
        if (Object.keys(matchConditions).length > 0) {
          newsletterPipeline.push({ $match: matchConditions });
        }
        newsletterPipeline.push({ $sort: { [sortField]: sortDirection } });
        
        const newsletterCount = await usersDB.collection(NEWSLETTER_COLLECTION)
          .aggregate([...newsletterPipeline.slice(0, -1), { $count: 'total' }]).toArray();
        const newsletterTotal = newsletterCount[0]?.total || 0;
        
        if (userSource === 'newsletter') {
          total = newsletterTotal;
          newsletterPipeline.push({ $skip: page * limit });
          newsletterPipeline.push({ $limit: limit });
          const newsletterUsers = await usersDB.collection(NEWSLETTER_COLLECTION)
            .aggregate(newsletterPipeline).toArray();
          allUsers = newsletterUsers.map(u => ({ ...u, _source: 'newsletter' }));
        } else {
          total += newsletterTotal;
        }
      }
      
      // For 'all' source, we need to handle pagination across both collections
      if (userSource === 'all') {
        const loyaltyCount = await usersDB.collection(LOYALTY_COLLECTION)
          .countDocuments(Object.keys(matchConditions).length > 0 ? matchConditions : {});
        
        const skip = page * limit;
        let remainingSkip = skip;
        let remainingLimit = limit;
        
        // First, try to get users from loyalty collection
        if (remainingSkip < loyaltyCount) {
          const loyaltyPipeline: any[] = [];
          if (Object.keys(matchConditions).length > 0) {
            loyaltyPipeline.push({ $match: matchConditions });
          }
          loyaltyPipeline.push({ $sort: { [sortField]: sortDirection } });
          loyaltyPipeline.push({ $skip: remainingSkip });
          loyaltyPipeline.push({ $limit: remainingLimit });
          
          const loyaltyUsers = await usersDB.collection(LOYALTY_COLLECTION)
            .aggregate(loyaltyPipeline).toArray();
          allUsers = loyaltyUsers.map(u => ({ ...u, _source: 'loyalty' }));
          remainingLimit -= loyaltyUsers.length;
        } else {
          remainingSkip -= loyaltyCount;
        }
        
        // Then, get remaining users from newsletter collection
        if (remainingLimit > 0) {
          const newsletterPipeline: any[] = [];
          if (Object.keys(matchConditions).length > 0) {
            newsletterPipeline.push({ $match: matchConditions });
          }
          newsletterPipeline.push({ $sort: { [sortField]: sortDirection } });
          newsletterPipeline.push({ $skip: Math.max(0, remainingSkip) });
          newsletterPipeline.push({ $limit: remainingLimit });
          
          const newsletterUsers = await usersDB.collection(NEWSLETTER_COLLECTION)
            .aggregate(newsletterPipeline).toArray();
          allUsers = [...allUsers, ...newsletterUsers.map(u => ({ ...u, _source: 'newsletter' }))];
        }
      }
      
      await client.close();
      
      // Transform users to match the expected interface
      const transformedUsers = allUsers.map(user => this.transformUserV2(user));
      
      return {
        users: transformedUsers as User[],
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit)
        }
      };
    } catch (error) {
      await client.close();
      throw error;
    }
  }
  
  private buildMatchConditionsV2(searchTerm: string, filters: FilterState): any {
    const matchConditions: any = {};
    
    if (searchTerm) {
      const searchLower = searchTerm.toLowerCase().trim();
      // Use prefix match on emailLower (indexed) for better performance
      // Fall back to other fields for name/phone search
      matchConditions.$or = [
        { emailLower: { $regex: `^${searchLower}` } },
        { 'profile.firstName': { $regex: `^${searchTerm}`, $options: 'i' } },
        { 'profile.lastName': { $regex: `^${searchTerm}`, $options: 'i' } },
        { 'contact.phone': { $regex: `^${searchTerm}` } }
      ];
    }
    
    if (filters.hasPhone !== null && filters.hasPhone !== undefined) {
      if (filters.hasPhone) {
        matchConditions['contact.phone'] = { $exists: true, $nin: [null, ''] };
      } else {
        matchConditions.$and = (matchConditions.$and || []).concat([{
          $or: [
            { 'contact.phone': { $exists: false } },
            { 'contact.phone': null },
            { 'contact.phone': '' }
          ]
        }]);
      }
    }
    
    if (filters.hasName !== null && filters.hasName !== undefined) {
      if (filters.hasName) {
        matchConditions.$and = (matchConditions.$and || []).concat([
          { 'profile.firstName': { $exists: true, $nin: [null, ''] } },
          { 'profile.lastName': { $exists: true, $nin: [null, ''] } }
        ]);
      }
    }
    
    if (filters.emailConsent !== null && filters.emailConsent !== undefined) {
      matchConditions['consents.consent_email'] = filters.emailConsent;
    }
    
    if (filters.smsConsent !== null && filters.smsConsent !== undefined) {
      matchConditions['consents.consent_sms'] = filters.smsConsent;
    }
    
    if (filters.country && filters.country !== 'all') {
      // Use exact match with uppercase (countries are stored uppercase, indexed)
      matchConditions['address.country'] = filters.country.toUpperCase();
    }
    
    return matchConditions;
  }
  
  private transformUserV2(user: any): any {
    return {
      _id: user._id,
      email: user.email || '',
      username: user.email || '',
      firstName: user.profile?.firstName || '',
      lastName: user.profile?.lastName || '',
      phone: user.contact?.phone || '',
      createdAt: user.metadata?.createdAt || new Date(),
      updatedAt: user.metadata?.updatedAt || new Date(),
      userType: user.userType || user._source || 'unknown',
      _source: user._source,
      rawSFData: user.rawSFData,
      consents: user.consents,
      address: user.address,
      emailEngagement: user.emailEngagement,
      metadata: user.metadata,
      country: user.address?.country || user.country || '',
      currency: user.address?.currency || user.currency || ''
    };
  }

  async getDataCoverageStats(): Promise<DataCoverageStats> {
    const client = new MongoClient(process.env.MONGODB_URI!);
    await client.connect();
    const usersDB = client.db('users');
    
    // Create indexes for better performance
    try {
      await this.ensureIndexes(usersDB);
    } catch (error) {
      console.log('Index creation skipped or failed:', error);
    }
    
    const pipeline = [
      // Join with user profile
      {
        $lookup: {
          from: 'airbyte_raw_sf_user_profile',
          localField: '_airbyte_data.id',
          foreignField: '_airbyte_data.user_id',
          as: 'userProfile'
        }
      },
      // Join with sitefinity profile  
      {
        $lookup: {
          from: 'airbyte_raw_sf_sitefinity_profile',
          localField: 'userProfile._airbyte_data.id',
          foreignField: '_airbyte_data.id',
          as: 'sitefinityProfile'
        }
      },
      {
        $facet: {
          phoneCoverage: [
            {
              $match: {
                "sitefinityProfile._airbyte_data.phone": { $exists: true, $nin: [null, ""] }
              }
            },
            { $count: "count" }
          ],
          nameCoverage: [
            {
              $match: {
                $or: [
                  { "sitefinityProfile._airbyte_data.first_name": { $exists: true, $nin: [null, ""] } },
                  { "sitefinityProfile._airbyte_data.last_name": { $exists: true, $nin: [null, ""] } }
                ]
              }
            },
            { $count: "count" }
          ],
          emailConsent: [
            {
              $match: {
                $or: [
                  { "sitefinityProfile._airbyte_data.consent_email": true },
                  { "sitefinityProfile._airbyte_data.consent": true }
                ]
              }
            },
            { $count: "count" }
          ],
          smsConsent: [
            {
              $match: {
                "sitefinityProfile._airbyte_data.consent_sms": true
              }
            },
            { $count: "count" }
          ],
          totalUsers: [
            { $count: "count" }
          ]
        }
      }
    ];

    const result = await usersDB.collection('airbyte_raw_sf_users').aggregate(pipeline).toArray();
    const stats = result[0];
    
    const totalUsers = stats.totalUsers[0]?.count || 0;
    const usersWithPhone = stats.phoneCoverage[0]?.count || 0;
    const usersWithName = stats.nameCoverage[0]?.count || 0;
    const emailConsentCount = stats.emailConsent[0]?.count || 0;
    const smsConsentCount = stats.smsConsent[0]?.count || 0;

    await client.close();

    return {
      phoneCoverage: totalUsers > 0 ? Math.round((usersWithPhone / totalUsers) * 100) : 0,
      nameCoverage: totalUsers > 0 ? Math.round((usersWithName / totalUsers) * 100) : 0,
      usersWithPhone,
      usersWithName,
      emailConsentCount,
      smsConsentCount
    };
  }

  async searchUsers(query: string, limit: number = 50): Promise<User[]> {
    await connectToMongoDB();

    const searchConditions = {
      $or: [
        { email: { $regex: query, $options: "i" } },
        { username: { $regex: query, $options: "i" } },
        { firstName: { $regex: query, $options: "i" } },
        { lastName: { $regex: query, $options: "i" } },
        { phone: { $regex: query, $options: "i" } }
      ]
    };

    return await UserModel.find(searchConditions).limit(limit).lean() as User[];
  }

  // Create indexes for better query performance
  private async ensureIndexes(usersDB: any): Promise<void> {
    try {
      // Index for all_users collection if it exists
      const allUsersCollection = usersDB.collection('all_users_v2');
      await allUsersCollection.createIndex({ "email": 1 });
      await allUsersCollection.createIndex({ "firstName": 1 });
      await allUsersCollection.createIndex({ "lastName": 1 });
      await allUsersCollection.createIndex({ "phone": 1 });
      await allUsersCollection.createIndex({ "consent_email": 1 });
      await allUsersCollection.createIndex({ "consent_sms": 1 });
      await allUsersCollection.createIndex({ "consent": 1 });
      await allUsersCollection.createIndex({ "country": 1 });
      await allUsersCollection.createIndex({ "createdAt": 1 });
      
      // Compound indexes for common filter combinations
      await allUsersCollection.createIndex({ "consent_email": 1, "consent_sms": 1 });
      await allUsersCollection.createIndex({ "firstName": 1, "lastName": 1 });
      
      console.log('📊 Created performance indexes for all_users collection');
    } catch (error) {
      // Try indexes for raw collections
      try {
        const rawUsersCollection = usersDB.collection('airbyte_raw_sf_users');
        await rawUsersCollection.createIndex({ "_airbyte_data.email": 1 });
        await rawUsersCollection.createIndex({ "_airbyte_data.id": 1 });
        await rawUsersCollection.createIndex({ "_airbyte_data.username": 1 });
        
        const userProfileCollection = usersDB.collection('airbyte_raw_sf_user_profile');
        await userProfileCollection.createIndex({ "_airbyte_data.user_id": 1 });
        await userProfileCollection.createIndex({ "_airbyte_data.id": 1 });
        
        const sitefinityCollection = usersDB.collection('airbyte_raw_sf_sitefinity_profile');
        await sitefinityCollection.createIndex({ "_airbyte_data.id": 1 });
        await sitefinityCollection.createIndex({ "_airbyte_data.consent_email": 1 });
        await sitefinityCollection.createIndex({ "_airbyte_data.consent_sms": 1 });
        await sitefinityCollection.createIndex({ "_airbyte_data.phone": 1 });
        await sitefinityCollection.createIndex({ "_airbyte_data.first_name": 1 });
        await sitefinityCollection.createIndex({ "_airbyte_data.last_name": 1 });
        
        console.log('📊 Created performance indexes for raw SF collections');
      } catch (rawError) {
        console.log('Index creation failed for raw collections:', rawError);
      }
    }
  }

  async getUser(id: string): Promise<User | undefined> {
    const client = new MongoClient(process.env.MONGODB_URI!);
    await client.connect();
    const usersDB = client.db('users');

    try {
      // Try to find user by string ID first (all_users_v2 uses string IDs like sf_<GUID> or nl_<hash>)
      let user = await usersDB.collection(LOYALTY_COLLECTION).findOne({ _id: id });
      
      if (user) {
        await client.close();
        return this.transformUserV2({ ...user, _source: 'loyalty' }) as User;
      }
      
      // Try newsletter collection
      user = await usersDB.collection(NEWSLETTER_COLLECTION).findOne({ _id: id });
      
      if (user) {
        await client.close();
        return this.transformUserV2({ ...user, _source: 'newsletter' }) as User;
      }
      
      // Try with ObjectId if string search failed
      try {
        const objectId = new ObjectId(id);
        user = await usersDB.collection(LOYALTY_COLLECTION).findOne({ _id: objectId });
        
        if (user) {
          await client.close();
          return this.transformUserV2({ ...user, _source: 'loyalty' }) as User;
        }
        
        user = await usersDB.collection(NEWSLETTER_COLLECTION).findOne({ _id: objectId });
        
        if (user) {
          await client.close();
          return this.transformUserV2({ ...user, _source: 'newsletter' }) as User;
        }
      } catch (e) {
        // Not a valid ObjectId, already tried as string
      }
      
      // Try unknown_users collection as fallback (for abandoned cart workflows)
      // First try string ID, then try ObjectId
      let unknownUser = await usersDB.collection('unknown_users').findOne({ _id: id });
      if (!unknownUser) {
        try {
          const objectId = new ObjectId(id);
          unknownUser = await usersDB.collection('unknown_users').findOne({ _id: objectId });
        } catch (e) {
          // Not a valid ObjectId
        }
      }
      
      if (unknownUser) {
        await client.close();
        // Return minimal user object for unknown users (workflows only need email)
        return {
          _id: String(unknownUser._id),
          email: unknownUser.email,
          emailLower: unknownUser.emailLower,
          userType: 'unknown' as any,
          country: unknownUser.country,
          currency: unknownUser.currency
        } as unknown as User;
      }
      
      await client.close();
      return undefined;
    } catch (error) {
      console.log('❌ Error getting user:', error);
      await client.close();
      return undefined;
    }
  }

  async getUserByEmail(email: string): Promise<User | undefined> {
    const client = new MongoClient(process.env.MONGODB_URI!);
    await client.connect();
    const usersDB = client.db('users');
    const emailLower = email.toLowerCase().trim();

    try {
      // Try loyalty collection first (priority)
      let user = await usersDB.collection(LOYALTY_COLLECTION).findOne({ emailLower });
      
      if (user) {
        await client.close();
        return this.transformUserV2({ ...user, _source: 'loyalty' }) as User;
      }
      
      // Try newsletter collection
      user = await usersDB.collection(NEWSLETTER_COLLECTION).findOne({ emailLower });
      
      if (user) {
        await client.close();
        return this.transformUserV2({ ...user, _source: 'newsletter' }) as User;
      }
      
      // Try unknown_users collection as fallback (for abandoned cart workflows)
      const unknownUser = await usersDB.collection('unknown_users').findOne({ emailLower });
      if (unknownUser) {
        await client.close();
        // Return minimal user object for unknown users (workflows only need email)
        return {
          _id: String(unknownUser._id),
          email: unknownUser.email,
          emailLower: unknownUser.emailLower,
          userType: 'unknown' as any,
          country: unknownUser.country,
          currency: unknownUser.currency
        } as unknown as User;
      }
      
      await client.close();
      return undefined;
    } catch (error) {
      console.log('❌ Error getting user by email:', error);
      await client.close();
      return undefined;
    }
  }

  async createFlattenedUsersCollection(forceRecreate: boolean = false): Promise<{ processedUsers: number; collectionName: string }> {
    const client = new MongoClient(process.env.MONGODB_URI!);
    await client.connect();
    const usersDB = client.db('users');

    console.log('🔄 Creating flattened all_users collection from 3-table join');

    try {
      // Drop existing all_users collection if it exists
      try {
        await usersDB.collection('all_users_v2').drop();
        console.log('🗑️ Dropped existing all_users collection');
      } catch (error) {
        console.log('ℹ️ No existing all_users collection to drop');
      }

      // Build aggregation pipeline for complete 3-table join
      const aggregationPipeline = [
        // First join: sf_users → sf_user_profile (connector table)
        {
          $lookup: {
            from: 'airbyte_raw_sf_user_profile',
            localField: '_airbyte_data.id',
            foreignField: '_airbyte_data.user_id',
            as: 'userProfile'
          }
        },
        // Second join: sf_user_profile → sf_sitefinity_profile (enriched data)
        {
          $lookup: {
            from: 'airbyte_raw_sf_sitefinity_profile',
            localField: 'userProfile._airbyte_data.id',
            foreignField: '_airbyte_data.id',
            as: 'sitefinityProfile'
          }
        },
        // Transform data into flattened structure
        {
          $addFields: {
            // Core user fields
            email: '$_airbyte_data.user_name',
            username: '$_airbyte_data.user_name',
            firstName: { $arrayElemAt: ['$sitefinityProfile._airbyte_data.first_name', 0] },
            lastName: { $arrayElemAt: ['$sitefinityProfile._airbyte_data.last_name', 0] },
            phone: { $arrayElemAt: ['$sitefinityProfile._airbyte_data.phone', 0] },
            nickname: { $arrayElemAt: ['$sitefinityProfile._airbyte_data.nickname', 0] },
            
            // Consent fields
            consent_email: { $arrayElemAt: ['$sitefinityProfile._airbyte_data.consent_email', 0] },
            consent_sms: { $arrayElemAt: ['$sitefinityProfile._airbyte_data.consent_sms', 0] },
            consent_promocija_email: { $arrayElemAt: ['$sitefinityProfile._airbyte_data.consent_promocija_email', 0] },
            consent_promocija_sms: { $arrayElemAt: ['$sitefinityProfile._airbyte_data.consent_promocija_s_m_s', 0] },
            consent_ponuda_email: { $arrayElemAt: ['$sitefinityProfile._airbyte_data.consent_ponuda_email', 0] },
            consent_ponuda_sms: { $arrayElemAt: ['$sitefinityProfile._airbyte_data.consent_ponuda_s_m_s', 0] },
            
            // Profile information
            country: { $arrayElemAt: ['$sitefinityProfile._airbyte_data.country', 0] },
            gender: { $arrayElemAt: ['$sitefinityProfile._airbyte_data.gender', 0] },
            birthday: { $arrayElemAt: ['$sitefinityProfile._airbyte_data.birthday', 0] },
            about: { $arrayElemAt: ['$sitefinityProfile._airbyte_data.about', 0] },
            preferred_language: { $arrayElemAt: ['$sitefinityProfile._airbyte_data.preferred_language', 0] },
            interests: { $arrayElemAt: ['$sitefinityProfile._airbyte_data.interest', 0] },
            posts_count: { $arrayElemAt: ['$sitefinityProfile._airbyte_data.posts_count', 0] },
            is_profile_public: { $arrayElemAt: ['$sitefinityProfile._airbyte_data.is_profile_public', 0] },
            
            // Timestamps
            createdAt: {
              $cond: {
                if: { $ne: ['$_airbyte_data.creation_date', null] },
                then: { $dateFromString: { dateString: '$_airbyte_data.creation_date', onError: new Date() } },
                else: new Date()
              }
            },
            lastModified: {
              $cond: {
                if: { $ne: ['$_airbyte_data.last_modified', null] },
                then: { $dateFromString: { dateString: '$_airbyte_data.last_modified', onError: new Date() } },
                else: new Date()
              }
            },
            lastLogin: {
              $cond: {
                if: { $ne: ['$_airbyte_data.last_login_date', null] },
                then: { $dateFromString: { dateString: '$_airbyte_data.last_login_date', onError: new Date() } },
                else: new Date()
              }
            },
            
            // Keep complete raw data for backward compatibility
            rawSFData: {
              sitefinityProfile: { $arrayElemAt: ['$sitefinityProfile._airbyte_data', 0] },
              userProfile: { $arrayElemAt: ['$userProfile._airbyte_data', 0] },
              users: '$_airbyte_data'
            },
            
            // Metadata
            metadata: {
              source: 'SF',
              hasEnrichedData: { $gt: [{ $size: '$sitefinityProfile' }, 0] },
              aggregationDate: new Date()
            }
          }
        },
        // Remove intermediate lookup fields
        {
          $unset: ['userProfile', 'sitefinityProfile', '_airbyte_data']
        },
        // Write to new collection
        {
          $out: 'all_users'
        }
      ];

      console.log('🔄 Executing aggregation pipeline...');
      await usersDB.collection('airbyte_raw_sf_users').aggregate(aggregationPipeline).toArray();

      // Get count of processed users
      const processedUsers = await usersDB.collection('all_users_v2').countDocuments();
      
      console.log(`✅ Successfully created all_users collection with ${processedUsers} users`);
      
      // Create indexes for better query performance
      await usersDB.collection('all_users_v2').createIndexes([
        { key: { email: 1 }, name: 'email_index' },
        { key: { firstName: 1 }, name: 'firstName_index' },
        { key: { lastName: 1 }, name: 'lastName_index' },
        { key: { phone: 1 }, name: 'phone_index' },
        { key: { country: 1 }, name: 'country_index' },
        { key: { consent_email: 1 }, name: 'consent_email_index' },
        { key: { consent_sms: 1 }, name: 'consent_sms_index' },
        { key: { createdAt: 1 }, name: 'createdAt_index' },
        { key: { 'metadata.source': 1 }, name: 'source_index' }
      ]);

      console.log('✅ Created indexes for optimized querying');
      
      await client.close();
      
      return {
        processedUsers,
        collectionName: 'all_users'
      };
      
    } catch (error) {
      console.error('❌ Error creating flattened collection:', error);
      await client.close();
      throw error;
    }
  }

  async getAggregationStats(): Promise<any> {
    const client = new MongoClient(process.env.MONGODB_URI!);
    await client.connect();
    const usersDB = client.db('users');

    try {
      console.log('🔍 Analyzing 3-table join statistics');

      // Get source collection counts
      const [sfUsersCount, sfUserProfileCount, sfSitefinityProfileCount] = await Promise.all([
        usersDB.collection('airbyte_raw_sf_users').countDocuments(),
        usersDB.collection('airbyte_raw_sf_user_profile').countDocuments(),
        usersDB.collection('airbyte_raw_sf_sitefinity_profile').countDocuments()
      ]);

      // Analyze join coverage with aggregation
      const joinAnalysis = await usersDB.collection('airbyte_raw_sf_users').aggregate([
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
          $group: {
            _id: null,
            total: { $sum: 1 },
            usersWithProfile: { $sum: { $cond: [{ $gt: [{ $size: '$userProfile' }, 0] }, 1, 0] } },
            usersWithSitefinity: { $sum: { $cond: [{ $gt: [{ $size: '$sitefinityProfile' }, 0] }, 1, 0] } },
            completeJoinCount: { 
              $sum: { 
                $cond: [
                  { $and: [
                    { $gt: [{ $size: '$userProfile' }, 0] },
                    { $gt: [{ $size: '$sitefinityProfile' }, 0] }
                  ]}, 
                  1, 0
                ] 
              } 
            },
            phoneNumbers: { 
              $sum: { 
                $cond: [
                  { $and: [
                    { $gt: [{ $size: '$sitefinityProfile' }, 0] },
                    { $ne: [{ $arrayElemAt: ['$sitefinityProfile._airbyte_data.phone', 0] }, null] },
                    { $ne: [{ $arrayElemAt: ['$sitefinityProfile._airbyte_data.phone', 0] }, ''] }
                  ]}, 
                  1, 0
                ] 
              } 
            },
            emailConsent: {
              $sum: { 
                $cond: [
                  { $eq: [{ $arrayElemAt: ['$sitefinityProfile._airbyte_data.consent_email', 0] }, true] },
                  1, 0
                ] 
              } 
            },
            smsConsent: {
              $sum: { 
                $cond: [
                  { $eq: [{ $arrayElemAt: ['$sitefinityProfile._airbyte_data.consent_sms', 0] }, true] },
                  1, 0
                ] 
              } 
            }
          }
        }
      ]).toArray();

      const analysis = joinAnalysis[0] || {
        total: 0,
        usersWithProfile: 0,
        usersWithSitefinity: 0,
        completeJoinCount: 0,
        phoneNumbers: 0,
        emailConsent: 0,
        smsConsent: 0
      };

      // Check all_users collection status
      let allUsersCollection = {
        exists: false,
        count: 0,
        lastUpdated: null
      };

      try {
        const allUsersCount = await usersDB.collection('all_users_v2').countDocuments();
        if (allUsersCount > 0) {
          allUsersCollection = {
            exists: true,
            count: allUsersCount,
            lastUpdated: new Date().toISOString()
          };
          console.log(`✅ all_users collection found with ${allUsersCount} users`);
        } else {
          console.log('ℹ️ all_users collection exists but is empty');
        }
      } catch (error) {
        console.log('ℹ️ all_users collection does not exist yet');
      }

      const stats = {
        sourceCollections: {
          sf_users: sfUsersCount,
          sf_user_profile: sfUserProfileCount,
          sf_sitefinity_profile: sfSitefinityProfileCount
        },
        joinStats: {
          usersWithProfile: analysis.usersWithProfile,
          usersWithSitefinity: analysis.usersWithSitefinity,
          completeJoinCount: analysis.completeJoinCount
        },
        all_users_collection: allUsersCollection,
        dataCompleteness: {
          phoneNumbers: analysis.phoneNumbers,
          emailConsent: analysis.emailConsent,
          smsConsent: analysis.smsConsent,
          completeProfiles: analysis.completeJoinCount
        }
      };

      await client.close();
      return stats;

    } catch (error) {
      console.error('❌ Error getting aggregation stats:', error);
      await client.close();
      throw error;
    }
  }

  async processBatch(batchSize: number, startFrom: number): Promise<any> {
    const client = new MongoClient(process.env.MONGODB_URI!);
    await client.connect();
    const usersDB = client.db('users');

    try {
      console.log(`🔄 Processing batch: ${batchSize} users starting from ${startFrom}`);

      // Get total count first
      const totalUsers = await usersDB.collection('airbyte_raw_sf_users').countDocuments();
      
      // Process batch with 3-table join
      const pipeline = [
        { $skip: startFrom },
        { $limit: batchSize },
        // First join: sf_users → sf_user_profile
        {
          $lookup: {
            from: 'airbyte_raw_sf_user_profile',
            localField: '_airbyte_data.id',
            foreignField: '_airbyte_data.user_id',
            as: 'userProfile'
          }
        },
        // Second join: sf_user_profile → sf_sitefinity_profile
        {
          $lookup: {
            from: 'airbyte_raw_sf_sitefinity_profile',
            localField: 'userProfile._airbyte_data.id',
            foreignField: '_airbyte_data.id',
            as: 'sitefinityProfile'
          }
        },
        // Transform to flattened structure
        {
          $addFields: {
            email: '$_airbyte_data.user_name',
            username: '$_airbyte_data.user_name',
            firstName: { $arrayElemAt: ['$sitefinityProfile._airbyte_data.first_name', 0] },
            lastName: { $arrayElemAt: ['$sitefinityProfile._airbyte_data.last_name', 0] },
            phone: { $arrayElemAt: ['$sitefinityProfile._airbyte_data.phone', 0] },
            consent_email: { $arrayElemAt: ['$sitefinityProfile._airbyte_data.consent_email', 0] },
            consent_sms: { $arrayElemAt: ['$sitefinityProfile._airbyte_data.consent_sms', 0] },
            country: { $arrayElemAt: ['$sitefinityProfile._airbyte_data.country', 0] },
            createdAt: {
              $cond: {
                if: { $ne: ['$_airbyte_data.creation_date', null] },
                then: { $dateFromString: { dateString: '$_airbyte_data.creation_date', onError: new Date() } },
                else: new Date()
              }
            },
            rawSFData: {
              sitefinityProfile: { $arrayElemAt: ['$sitefinityProfile._airbyte_data', 0] },
              userProfile: { $arrayElemAt: ['$userProfile._airbyte_data', 0] },
              users: '$_airbyte_data'
            },
            metadata: {
              source: 'SF',
              batchProcessed: true,
              processedAt: new Date()
            }
          }
        },
        {
          $unset: ['userProfile', 'sitefinityProfile', '_airbyte_data']
        }
      ];

      const batchResults = await usersDB.collection('airbyte_raw_sf_users').aggregate(pipeline).toArray();
      
      // Insert batch into all_users collection (create if doesn't exist)
      if (batchResults.length > 0) {
        await usersDB.collection('all_users_v2').insertMany(batchResults);
      }

      const processedUsers = startFrom + batchSize;
      const hasMoreBatches = processedUsers < totalUsers;
      const batchNumber = Math.floor(startFrom / batchSize) + 1;
      const totalBatches = Math.ceil(totalUsers / batchSize);

      const result = {
        batchNumber,
        totalBatches,
        processedUsers: Math.min(processedUsers, totalUsers),
        totalUsers,
        batchSize: batchResults.length,
        hasMoreBatches,
        nextStartFrom: hasMoreBatches ? processedUsers : null
      };

      await client.close();
      return result;

    } catch (error) {
      console.error('❌ Error processing batch:', error);
      await client.close();
      throw error;
    }
  }

  async getUserByEmail(email: string): Promise<User | undefined> {
    await connectToMongoDB();
    return await UserModel.findOne({ email }).lean() as User | undefined;
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    await connectToMongoDB();
    return await UserModel.findOne({ username }).lean() as User | undefined;
  }

  async updateUser(id: string, updates: Partial<User>): Promise<User | undefined> {
    await connectToMongoDB();
    return await UserModel.findByIdAndUpdate(id, updates, { new: true }).lean() as User | undefined;
  }

  async getAllUsers(limit: number = 1000, skip: number = 0): Promise<User[]> {
    await connectToMongoDB();
    return await UserModel.find({}).skip(skip).limit(limit).lean() as User[];
  }
}

// Export singleton instance
export const enhancedMongoUserService = new EnhancedMongoUserService();