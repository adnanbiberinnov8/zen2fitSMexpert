import type { User } from "@shared/schema";
import { User as UserModel } from "../models/User";
import { connectToMongoDB } from "./mongodb";
import type { PipelineStage } from "mongoose";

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
    await connectToMongoDB();
    return await UserModel.countDocuments();
  }

  async getUsersWithFiltering(
    page: number = 0,
    limit: number = 10,
    searchTerm: string = "",
    filters: FilterState = {} as FilterState,
    sortBy: string = "createdAt",
    sortOrder: "asc" | "desc" = "desc"
  ): Promise<UserListResponse> {
    await connectToMongoDB();

    // Build MongoDB aggregation pipeline
    const pipeline: PipelineStage[] = [];

    // Match stage for search and filtering
    const matchConditions: any = {};

    // Search functionality
    if (searchTerm) {
      matchConditions.$or = [
        { email: { $regex: searchTerm, $options: "i" } },
        { username: { $regex: searchTerm, $options: "i" } },
        { firstName: { $regex: searchTerm, $options: "i" } },
        { lastName: { $regex: searchTerm, $options: "i" } },
        { phone: { $regex: searchTerm, $options: "i" } }
      ];
    }

    // Apply filters
    if (filters.hasPhone === true) {
      matchConditions.$or = [
        { phone: { $exists: true, $ne: null, $ne: "" } },
        { "rawSFData.sitefinityProfile.phone": { $exists: true, $ne: null, $ne: "" } }
      ];
    } else if (filters.hasPhone === false) {
      matchConditions.$and = [
        { 
          $or: [
            { phone: { $exists: false } },
            { phone: null },
            { phone: "" }
          ]
        },
        {
          $or: [
            { "rawSFData.sitefinityProfile.phone": { $exists: false } },
            { "rawSFData.sitefinityProfile.phone": null },
            { "rawSFData.sitefinityProfile.phone": "" }
          ]
        }
      ];
    }

    if (filters.hasName === true) {
      matchConditions.$or = [
        ...(matchConditions.$or || []),
        { firstName: { $exists: true, $ne: null, $ne: "" } },
        { lastName: { $exists: true, $ne: null, $ne: "" } },
        { "rawSFData.sitefinityProfile.first_name": { $exists: true, $ne: null, $ne: "" } },
        { "rawSFData.sitefinityProfile.last_name": { $exists: true, $ne: null, $ne: "" } }
      ];
    }

    // Email consent filtering
    if (filters.emailConsent === true) {
      matchConditions.$or = [
        ...(matchConditions.$or || []),
        { "rawSFData.sitefinityProfile.consent_email": true },
        { "rawSFData.sitefinityProfile.consent": true }
      ];
    } else if (filters.emailConsent === false) {
      matchConditions.$and = [
        ...(matchConditions.$and || []),
        {
          $and: [
            { "rawSFData.sitefinityProfile.consent_email": { $ne: true } },
            { "rawSFData.sitefinityProfile.consent": { $ne: true } }
          ]
        }
      ];
    }

    // SMS consent filtering
    if (filters.smsConsent === true) {
      matchConditions["rawSFData.sitefinityProfile.consent_sms"] = true;
    } else if (filters.smsConsent === false) {
      matchConditions["rawSFData.sitefinityProfile.consent_sms"] = { $ne: true };
    }

    // Country filtering
    if (filters.country && filters.country !== "all") {
      matchConditions.$or = [
        ...(matchConditions.$or || []),
        { "rawSFData.sitefinityProfile.nationality": filters.country.toUpperCase() },
        { "address.country": filters.country.toUpperCase() }
      ];
    }

    // Interest filtering
    if (filters.hasInterests === true) {
      matchConditions.interests = { $exists: true, $ne: [], $not: { $size: 0 } };
    }

    if (filters.interest && filters.interest !== "all") {
      matchConditions.interests = { $in: [filters.interest] };
    }

    // Date range filtering
    if (filters.dateRange && filters.dateRange !== "all") {
      const now = new Date();
      let startDate: Date;

      switch (filters.dateRange) {
        case "today":
          startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
          break;
        case "week":
          startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
          break;
        case "month":
          startDate = new Date(now.getFullYear(), now.getMonth(), 1);
          break;
        case "year":
          startDate = new Date(now.getFullYear(), 0, 1);
          break;
        default:
          startDate = new Date(0);
      }

      matchConditions.createdAt = { $gte: startDate };
    }

    // Source filtering
    if (filters.source && filters.source !== "all") {
      matchConditions["metadata.source"] = filters.source;
    }

    // Add match stage if we have conditions
    if (Object.keys(matchConditions).length > 0) {
      pipeline.push({ $match: matchConditions });
    }

    // Sort stage
    const sortDirection = sortOrder === "asc" ? 1 : -1;
    let sortField = sortBy;

    // Map sort fields to actual document fields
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
    const countResult = await UserModel.aggregate(countPipeline);
    const total = countResult[0]?.total || 0;

    // Add pagination
    pipeline.push({ $skip: page * limit });
    pipeline.push({ $limit: limit });

    // Execute the aggregation
    const users = await UserModel.aggregate(pipeline);

    return {
      users: users as User[],
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit)
      }
    };
  }

  async getDataCoverageStats(): Promise<DataCoverageStats> {
    await connectToMongoDB();

    const pipeline = [
      {
        $project: {
          hasPhone: {
            $or: [
              { $and: [{ $ne: ["$phone", null] }, { $ne: ["$phone", ""] }] },
              { $and: [{ $ne: ["$rawSFData.sitefinityProfile.phone", null] }, { $ne: ["$rawSFData.sitefinityProfile.phone", ""] }] }
            ]
          },
          hasName: {
            $or: [
              { $and: [{ $ne: ["$firstName", null] }, { $ne: ["$firstName", ""] }] },
              { $and: [{ $ne: ["$lastName", null] }, { $ne: ["$lastName", ""] }] },
              { $and: [{ $ne: ["$rawSFData.sitefinityProfile.first_name", null] }, { $ne: ["$rawSFData.sitefinityProfile.first_name", ""] }] },
              { $and: [{ $ne: ["$rawSFData.sitefinityProfile.last_name", null] }, { $ne: ["$rawSFData.sitefinityProfile.last_name", ""] }] }
            ]
          }
        }
      },
      {
        $group: {
          _id: null,
          totalUsers: { $sum: 1 },
          usersWithPhone: { $sum: { $cond: ["$hasPhone", 1, 0] } },
          usersWithName: { $sum: { $cond: ["$hasName", 1, 0] } }
        }
      }
    ];

    const result = await UserModel.aggregate(pipeline);
    const stats = result[0] || { totalUsers: 0, usersWithPhone: 0, usersWithName: 0 };

    return {
      phoneCoverage: stats.totalUsers > 0 ? (stats.usersWithPhone / stats.totalUsers) * 100 : 0,
      nameCoverage: stats.totalUsers > 0 ? (stats.usersWithName / stats.totalUsers) * 100 : 0,
      usersWithPhone: stats.usersWithPhone,
      usersWithName: stats.usersWithName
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
    await connectToMongoDB();
    return await UserModel.findById(id).lean() as User | undefined;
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