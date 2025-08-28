import { MongoClient } from 'mongodb';
import { newsletterUserService } from './newsletter-user-service';
import { User } from '../../shared/schema';

export interface AggregatedUser extends User {
  userType: 'SF' | 'Newsletter';
  isNewsletter: boolean;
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
  userType?: 'all' | 'SF' | 'Newsletter';
  dateRange?: string;
}

export class EnhancedUserAggregationService {
  
  async getAggregatedUsers(
    page: number = 0,
    limit: number = 10,
    searchTerm: string = "",
    filters: FilterState = {} as FilterState,
    sortBy: string = "createdAt",
    sortOrder: "asc" | "desc" = "desc"
  ): Promise<UserAggregationResponse> {
    
    const sfUsers = await this.getSFUsers(page, limit, searchTerm, filters, sortBy, sortOrder);
    const newsletterUsers = await this.getNewsletterUsers(page, limit, searchTerm, filters, sortBy, sortOrder);
    
    // Combine and sort users based on userType filter
    let combinedUsers: AggregatedUser[] = [];
    
    if (filters.userType === 'SF') {
      combinedUsers = sfUsers;
    } else if (filters.userType === 'Newsletter') {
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
}

export const enhancedUserAggregationService = new EnhancedUserAggregationService();