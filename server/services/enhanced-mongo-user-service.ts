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
}

export class EnhancedMongoUserService {
  
  async getUserCount(): Promise<number> {
    // Connect to the 'users' database to get SF collection count
    const client = new MongoClient(process.env.MONGODB_URI!);
    await client.connect();
    const usersDB = client.db('users');
    
    // Get count from raw SF users collection (main source)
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
    // Connect directly to the 'users' database with SF collections
    const client = new MongoClient(process.env.MONGODB_URI!);
    await client.connect();
    const usersDB = client.db('users');

    // Build pipeline to get users and join with profile data
    const pipeline: any[] = [];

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

    // Build match conditions for filtering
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
      matchConditions.$or = [
        ...(matchConditions.$or || []),
        { firstName: { $exists: true, $ne: null, $ne: "" } },
        { lastName: { $exists: true, $ne: null, $ne: "" } }
      ];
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

    // Country filtering
    if (filters.country && filters.country !== "all") {
      matchConditions.country = filters.country.toLowerCase();
    }

    // Add match stage if we have conditions
    if (Object.keys(matchConditions).length > 0) {
      pipeline.push({ $match: matchConditions });
    }

    // Sort stage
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
    const countResult = await usersDB.collection('airbyte_raw_sf_users').aggregate(countPipeline).toArray();
    const total = countResult[0]?.total || 0;

    // Add pagination
    pipeline.push({ $skip: page * limit });
    pipeline.push({ $limit: limit });

    // Execute the aggregation from the main sf_users collection
    const users = await usersDB.collection('airbyte_raw_sf_users').aggregate(pipeline).toArray();

    await client.close();

    // Transform the data to match User interface
    const transformedUsers = users.map(user => ({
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
    }));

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

    await client.close();

    return {
      phoneCoverage: totalUsers > 0 ? Math.round((usersWithPhone / totalUsers) * 100) : 0,
      nameCoverage: totalUsers > 0 ? Math.round((usersWithName / totalUsers) * 100) : 0,
      usersWithPhone,
      usersWithName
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

  async getUser(id: string): Promise<User | undefined> {
    const client = new MongoClient(process.env.MONGODB_URI!);
    await client.connect();
    const usersDB = client.db('users');

    // Build aggregation pipeline to get user with complete SF data joining 3 tables
    let objectId;
    try {
      objectId = new ObjectId(id);
    } catch (error) {
      console.log('❌ Invalid ObjectId format:', id);
      await client.close();
      return undefined;
    }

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