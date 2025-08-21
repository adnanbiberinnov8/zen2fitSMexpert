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
}

export interface DataCoverageStats {
  phoneCoverage: number;
  nameCoverage: number;
  usersWithPhone: number;
  usersWithName: number;
  emailConsentCount: number;
  smsConsentCount: number;
}

export class EnhancedMongoUserService {
  
  async getUserCount(): Promise<number> {
    // Connect to the 'users' database to get count from aggregated collection
    const client = new MongoClient(process.env.MONGODB_URI!);
    await client.connect();
    const usersDB = client.db('users');
    
    try {
      // Try to get count from all_users collection first (optimized)
      const allUsersCount = await usersDB.collection('all_users').countDocuments();
      if (allUsersCount > 0) {
        await client.close();
        return allUsersCount;
      }
    } catch (error) {
      console.log('ℹ️ all_users collection not available, falling back to raw collection');
    }
    
    // Fallback to raw SF users collection if all_users doesn't exist
    const count = await usersDB.collection('airbyte_raw_sf_users').countDocuments();
    await client.close();
    
    return count;
  }

  async getUsersWithFiltering(
    page: number = 0,
    limit: number = 10,
    searchTerm: string = "",
    filters: FilterState = {} as FilterState,
    sortBy: string = "createdAt",
    sortOrder: "asc" | "desc" = "desc"
  ): Promise<UserListResponse> {
    // Connect directly to the 'users' database
    const client = new MongoClient(process.env.MONGODB_URI!);
    await client.connect();
    const usersDB = client.db('users');

    let collectionName = 'all_users';
    let useAggregatedData = true;

    // Check if all_users collection exists and has data
    try {
      const allUsersCount = await usersDB.collection('all_users').countDocuments();
      if (allUsersCount > 0) {
        console.log(`✅ Using all_users collection with ${allUsersCount} users`);
        // Keep using all_users collection
      } else {
        useAggregatedData = false;
        collectionName = 'airbyte_raw_sf_users';
        console.log('ℹ️ all_users collection empty, using raw SF data with joins');
      }
    } catch (error) {
      useAggregatedData = false;
      collectionName = 'airbyte_raw_sf_users';
      console.log('ℹ️ all_users collection not available, using raw SF data with joins');
    }

    // Build pipeline for either aggregated or raw data
    const pipeline: any[] = [];

    if (useAggregatedData) {
      // Optimized path: Use flattened all_users collection
      console.log('✅ Using optimized all_users collection for queries');
      
      // Search and filtering for aggregated data
      const matchConditions: any = {};

      // Search functionality
      if (searchTerm) {
        matchConditions.$or = [
          { email: { $regex: searchTerm, $options: 'i' } },
          { username: { $regex: searchTerm, $options: 'i' } },
          { firstName: { $regex: searchTerm, $options: 'i' } },
          { lastName: { $regex: searchTerm, $options: 'i' } },
          { phone: { $regex: searchTerm, $options: 'i' } }
        ];
      }

      // Filters
      if (filters.hasPhone !== null) {
        if (filters.hasPhone) {
          matchConditions.phone = { $ne: null, $ne: '' };
        } else {
          matchConditions.$and = (matchConditions.$and || []).concat([{
            $or: [
              { phone: { $exists: false } },
              { phone: null },
              { phone: '' }
            ]
          }]);
        }
      }

      if (filters.hasName !== null) {
        if (filters.hasName) {
          matchConditions.$and = (matchConditions.$and || []).concat([
            { firstName: { $ne: null, $ne: '' } },
            { lastName: { $ne: null, $ne: '' } }
          ]);
        } else {
          matchConditions.$and = (matchConditions.$and || []).concat([{
            $or: [
              { firstName: { $exists: false } },
              { firstName: null },
              { firstName: '' },
              { lastName: { $exists: false } },
              { lastName: null },
              { lastName: '' }
            ]
          }]);
        }
      }

      if (filters.emailConsent !== null) {
        matchConditions.consent_email = filters.emailConsent;
      }

      if (filters.smsConsent !== null) {
        matchConditions.consent_sms = filters.smsConsent;
      }

      if (filters.country && filters.country !== 'all') {
        // Handle both ISO codes and full country names
        const countryQuery = filters.country.length === 2 ? 
          { $regex: new RegExp(`^${filters.country}$`, 'i') } :
          { $regex: new RegExp(filters.country, 'i') };
        matchConditions.country = countryQuery;
      }

      if (Object.keys(matchConditions).length > 0) {
        pipeline.push({ $match: matchConditions });
      }

    } else {
      // Legacy path: Use raw SF collections with joins
      // First join: sf_users → sf_user_profile (connector table)
      pipeline.push({
        $lookup: {
          from: 'airbyte_raw_sf_user_profile',
          localField: '_airbyte_data.id',
          foreignField: '_airbyte_data.user_id',
          as: 'userProfile'
        }
      });

      // Second join: sf_user_profile → sf_sitefinity_profile (enriched data)
      pipeline.push({
        $lookup: {
          from: 'airbyte_raw_sf_sitefinity_profile',
          localField: 'userProfile._airbyte_data.id',
          foreignField: '_airbyte_data.id',
          as: 'sitefinityProfile'
        }
      });

      // Add computed fields from the 3-table join
      pipeline.push({
        $addFields: {
          firstName: { $arrayElemAt: ['$sitefinityProfile._airbyte_data.first_name', 0] },
          lastName: { $arrayElemAt: ['$sitefinityProfile._airbyte_data.last_name', 0] },
          phone: { $arrayElemAt: ['$sitefinityProfile._airbyte_data.phone', 0] },
          email: '$_airbyte_data.email',
          username: '$_airbyte_data.user_name',
          consent_email: { $arrayElemAt: ['$sitefinityProfile._airbyte_data.consent_email', 0] },
          consent_sms: { $arrayElemAt: ['$sitefinityProfile._airbyte_data.consent_sms', 0] },
          country: { $arrayElemAt: ['$sitefinityProfile._airbyte_data.country', 0] },
          createdAt: { $dateFromString: { dateString: '$_airbyte_data.creation_date', onError: new Date() } },
          // Store all raw SF data for profile display
          rawSFData: {
            userData: '$_airbyte_data',
            userProfile: { $arrayElemAt: ['$userProfile._airbyte_data', 0] },
            sitefinityProfile: { $arrayElemAt: ['$sitefinityProfile._airbyte_data', 0] }
          }
        }
      });

      // Build match conditions for filtering (after computed fields are added)
      const matchConditions: any = {};

      // Search functionality
      if (searchTerm) {
        matchConditions.$or = [
          { email: { $regex: searchTerm, $options: "i" } },
          { firstName: { $regex: searchTerm, $options: "i" } },
          { lastName: { $regex: searchTerm, $options: "i" } },
          { phone: { $regex: searchTerm, $options: "i" } }
        ];
      }

      // Apply filters
      if (filters.hasPhone === true) {
        matchConditions.phone = { $exists: true, $ne: null, $ne: "" };
      } else if (filters.hasPhone === false) {
        matchConditions.$or = [
          { phone: { $exists: false } },
          { phone: null },
          { phone: "" }
        ];
      }

      if (filters.hasName === true) {
        matchConditions.$and = (matchConditions.$and || []).concat([
          { firstName: { $exists: true, $ne: null, $ne: "" } },
          { lastName: { $exists: true, $ne: null, $ne: "" } }
        ]);
      }

      // Email consent filtering
      if (filters.emailConsent === true) {
        matchConditions.consent_email = true;
      } else if (filters.emailConsent === false) {
        matchConditions.consent_email = { $ne: true };
      }

      // SMS consent filtering  
      if (filters.smsConsent === true) {
        matchConditions.consent_sms = true;
      } else if (filters.smsConsent === false) {
        matchConditions.consent_sms = { $ne: true };
      }

      // Country filtering - handles both ISO codes and full names
      if (filters.country && filters.country !== "all") {
        const countryQuery = filters.country.length === 2 ? 
          { $regex: new RegExp(`^${filters.country}$`, 'i') } :
          { $regex: new RegExp(filters.country, 'i') };
        matchConditions.country = countryQuery;
      }

      // Add match stage if we have conditions
      if (Object.keys(matchConditions).length > 0) {
        pipeline.push({ $match: matchConditions });
      }
    }

    // Sort stage (applies to both paths)
    const sortDirection = sortOrder === "asc" ? 1 : -1;
    let sortField = sortBy;

    switch (sortBy) {
      case "name":
        sortField = "firstName";
        break;
      case "createdAt":
        sortField = "createdAt";
        break;
      default:
        sortField = sortBy;
    }

    pipeline.push({ $sort: { [sortField]: sortDirection } });

    // Get total count for pagination
    const countPipeline = [...pipeline, { $count: "total" }];
    const countResult = await usersDB.collection(collectionName).aggregate(countPipeline).toArray();
    const total = countResult[0]?.total || 0;

    // Add pagination
    pipeline.push({ $skip: page * limit });
    pipeline.push({ $limit: limit });

    // Execute the aggregation from the appropriate collection
    const users = await usersDB.collection(collectionName).aggregate(pipeline).toArray();

    await client.close();

    // Transform the data to match User interface
    const transformedUsers = users.map(user => {
      if (useAggregatedData) {
        // For all_users collection, data is already flattened
        return {
          _id: user._id,
          email: user.email || '',
          username: user.username || user.email || '',
          firstName: user.firstName || '',
          lastName: user.lastName || '',
          phone: user.phone || '',
          createdAt: user.createdAt || new Date(),
          updatedAt: new Date(),
          rawSFData: user.rawSFData || {
            userData: user.userData,
            userProfile: user.userProfile,
            sitefinityProfile: user.sitefinityProfile
          },
          metadata: {
            source: 'SF'
          }
        };
      } else {
        // For raw SF collections, use the existing transformation logic
        return {
          _id: user._id,
          email: user.email || '',
          username: user.username || user.email || '',
          firstName: user.firstName || '',
          lastName: user.lastName || '',
          phone: user.phone || '',
          createdAt: user.createdAt || new Date(),
          updatedAt: new Date(),
          rawSFData: user.rawSFData,
          metadata: {
            source: 'SF'
          }
        };
      }
    });

    return {
      users: transformedUsers as User[],
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit)
      }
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
                "sitefinityProfile._airbyte_data.phone": { $exists: true, $ne: null, $ne: "" }
              }
            },
            { $count: "count" }
          ],
          nameCoverage: [
            {
              $match: {
                $or: [
                  { "sitefinityProfile._airbyte_data.first_name": { $exists: true, $ne: null, $ne: "" } },
                  { "sitefinityProfile._airbyte_data.last_name": { $exists: true, $ne: null, $ne: "" } }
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
      const allUsersCollection = usersDB.collection('all_users');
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

    let objectId;
    try {
      objectId = new ObjectId(id);
    } catch (error) {
      console.log('❌ Invalid ObjectId format:', id);
      await client.close();
      return undefined;
    }

    // Check if all_users collection exists and has data
    let useAggregatedData = true;
    let collectionName = 'all_users';
    
    try {
      const allUsersCount = await usersDB.collection('all_users').countDocuments();
      if (allUsersCount === 0) {
        useAggregatedData = false;
        collectionName = 'airbyte_raw_sf_users';
        console.log('ℹ️ all_users collection empty, using raw SF data with joins');
      }
    } catch (error) {
      useAggregatedData = false;
      collectionName = 'airbyte_raw_sf_users';
      console.log('ℹ️ all_users collection not available, using raw SF data with joins');
    }

    if (useAggregatedData) {
      console.log('✅ Using optimized all_users collection for getUser');
      
      // Simple lookup in flattened collection
      const user = await usersDB.collection('all_users').findOne({ "_id": objectId });
      
      if (!user) {
        await client.close();
        return undefined;
      }

      await client.close();

      // Transform the flattened all_users data to User interface
      return {
        _id: user._id,
        email: user.email || '',
        username: user.username || user.email || '',
        firstName: user.firstName || '',
        lastName: user.lastName || '',
        phone: user.phone || '',
        createdAt: user.createdAt || new Date(),
        updatedAt: new Date(),
        rawSFData: user.rawSFData || {
          userData: user.userData,
          userProfile: user.userProfile,
          sitefinityProfile: user.sitefinityProfile
        },
        metadata: {
          source: 'SF'
        }
      } as User;
    }

    // Legacy path: Use raw SF collections with joins
    const pipeline = [
      {
        $match: { "_id": objectId }
      },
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
      {
        $addFields: {
          // Extract fields from main SF users table
          firstName: '$_airbyte_data.first_name',
          lastName: '$_airbyte_data.last_name',
          email: '$_airbyte_data.user_name',
          phone: '$_airbyte_data.phone',
          createdAt: '$_airbyte_data.last_modified',
          
          // Include complete SF profile data for the modal
          rawSFData: {
            sitefinityProfile: { $arrayElemAt: ['$sitefinityProfile._airbyte_data', 0] },
            userProfile: { $arrayElemAt: ['$userProfile._airbyte_data', 0] },
            users: '$_airbyte_data'
          }
        }
      }
    ];

    console.log('🔍 MongoDB getUser pipeline for ID:', id);
    
    try {
      const result = await usersDB.collection('airbyte_raw_sf_users').aggregate(pipeline).toArray();
      await client.close();

      if (result.length === 0) {
        console.log('❌ User not found for ID:', id);
        return undefined;
      }

      const userData = result[0];
      console.log('✅ Found user with SF data:', {
        id: userData._id,
        email: userData.email,
        hasSitefinityProfile: !!userData.rawSFData?.sitefinityProfile
      });

      return {
        _id: userData._id.toString(),
        email: userData.email || '',
        username: userData.email || '',
        firstName: userData.firstName || '',
        lastName: userData.lastName || '',
        phone: userData.phone || '',
        createdAt: userData.createdAt ? new Date(userData.createdAt) : new Date(),
        updatedAt: new Date(),
        rawSFData: userData.rawSFData,
        metadata: {
          source: 'SF'
        }
      } as User;
    } catch (error) {
      console.error('❌ Error in getUser MongoDB query:', error);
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
        await usersDB.collection('all_users').drop();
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
      const processedUsers = await usersDB.collection('all_users').countDocuments();
      
      console.log(`✅ Successfully created all_users collection with ${processedUsers} users`);
      
      // Create indexes for better query performance
      await usersDB.collection('all_users').createIndexes([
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
        const allUsersStats = await usersDB.collection('all_users').stats();
        const allUsersCount = await usersDB.collection('all_users').countDocuments();
        allUsersCollection = {
          exists: true,
          count: allUsersCount,
          lastUpdated: new Date().toISOString()
        };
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
        await usersDB.collection('all_users').insertMany(batchResults);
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