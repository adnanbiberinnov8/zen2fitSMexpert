import { IStorage } from "./storage";
import { User, InsertUser, Event, InsertEvent, Purchase, InsertPurchase, Product, InsertProduct, Financial, Segment, InsertSegment, ProfileHistory, InsertProfileHistory, DashboardStats } from "../shared/schema";
import { db } from "./db";
import { usersTable } from "../shared/schema";
import { eq, like, desc, or } from "drizzle-orm";

export class DatabaseStorage implements IStorage {
  
  // User methods - using PostgreSQL
  async getUser(id: string): Promise<User | undefined> {
    try {
      const [user] = await db.select().from(usersTable).where(eq(usersTable.mongoId, id));
      if (!user) return undefined;
      
      // Convert PostgreSQL user back to User schema format
      return {
        _id: user.mongoId,
        username: user.username,
        email: user.email,
        firstName: user.firstName || '',
        lastName: user.lastName || '',
        phone: user.phone || '',
        dateOfBirth: user.dateOfBirth,
        address: user.address || {
          street: '',
          city: '',
          state: '',
          zipCode: '',
          country: ''
        },
        preferences: user.preferences || {
          categories: [],
          newsletter: false,
          marketing: false
        },
        profile: user.profile || {
          company: '',
          jobTitle: '',
          industry: '',
          language: 'en',
          bio: ''
        },
        metadata: user.metadata,
        rawSFData: user.rawSFData,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt
      };
    } catch (error) {
      console.error('Error getting user:', error);
      return undefined;
    }
  }

  async getUserByEmail(email: string): Promise<User | undefined> {
    try {
      const [user] = await db.select().from(usersTable).where(eq(usersTable.email, email));
      if (!user) return undefined;
      
      return {
        _id: user.mongoId,
        username: user.username,
        email: user.email,
        firstName: user.firstName || '',
        lastName: user.lastName || '',
        phone: user.phone || '',
        dateOfBirth: user.dateOfBirth,
        address: user.address || {
          street: '',
          city: '',
          state: '',
          zipCode: '',
          country: ''
        },
        preferences: user.preferences || {
          categories: [],
          newsletter: false,
          marketing: false
        },
        profile: user.profile || {
          company: '',
          jobTitle: '',
          industry: '',
          language: 'en',
          bio: ''
        },
        metadata: user.metadata,
        rawSFData: user.rawSFData,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt
      };
    } catch (error) {
      console.error('Error getting user by email:', error);
      return undefined;
    }
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    try {
      const [user] = await db.select().from(usersTable).where(eq(usersTable.username, username));
      if (!user) return undefined;
      
      return {
        _id: user.mongoId,
        username: user.username,
        email: user.email,
        firstName: user.firstName || '',
        lastName: user.lastName || '',
        phone: user.phone || '',
        dateOfBirth: user.dateOfBirth,
        address: user.address || {
          street: '',
          city: '',
          state: '',
          zipCode: '',
          country: ''
        },
        preferences: user.preferences || {
          categories: [],
          newsletter: false,
          marketing: false
        },
        profile: user.profile || {
          company: '',
          jobTitle: '',
          industry: '',
          language: 'en',
          bio: ''
        },
        metadata: user.metadata,
        rawSFData: user.rawSFData,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt
      };
    } catch (error) {
      console.error('Error getting user by username:', error);
      return undefined;
    }
  }

  async searchUsers(query: string, limit = 50): Promise<User[]> {
    try {
      const dbUsers = await db.select().from(usersTable)
        .where(
          or(
            like(usersTable.email, `%${query}%`),
            like(usersTable.username, `%${query}%`),
            like(usersTable.firstName, `%${query}%`),
            like(usersTable.lastName, `%${query}%`)
          )
        )
        .limit(limit);

      return dbUsers.map(user => ({
        _id: user.mongoId,
        username: user.username,
        email: user.email,
        firstName: user.firstName || '',
        lastName: user.lastName || '',
        phone: user.phone || '',
        dateOfBirth: user.dateOfBirth,
        address: user.address || {
          street: '',
          city: '',
          state: '',
          zipCode: '',
          country: ''
        },
        preferences: user.preferences || {
          categories: [],
          newsletter: false,
          marketing: false
        },
        profile: user.profile || {
          company: '',
          jobTitle: '',
          industry: '',
          language: 'en',
          bio: ''
        },
        metadata: user.metadata,
        rawSFData: user.rawSFData,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt
      }));
    } catch (error) {
      console.error('Error searching users:', error);
      return [];
    }
  }

  async createUser(user: InsertUser): Promise<User> {
    // For now, delegate to MongoDB for complex operations
    throw new Error('Create user not implemented for PostgreSQL storage');
  }

  async updateUser(id: string, updates: Partial<User>): Promise<User | undefined> {
    // For now, delegate to MongoDB for complex operations
    throw new Error('Update user not implemented for PostgreSQL storage');
  }

  async getAllUsers(limit = 50, skip = 0): Promise<User[]> {
    try {
      const dbUsers = await db.select().from(usersTable)
        .orderBy(desc(usersTable.createdAt))
        .limit(limit)
        .offset(skip);

      return dbUsers.map(user => ({
        _id: user.mongoId,
        username: user.username,
        email: user.email,
        firstName: user.firstName || '',
        lastName: user.lastName || '',
        phone: user.phone || '',
        dateOfBirth: user.dateOfBirth,
        address: user.address || {
          street: '',
          city: '',
          state: '',
          zipCode: '',
          country: ''
        },
        preferences: user.preferences || {
          categories: [],
          newsletter: false,
          marketing: false
        },
        profile: user.profile || {
          company: '',
          jobTitle: '',
          industry: '',
          language: 'en',
          bio: ''
        },
        metadata: user.metadata,
        rawSFData: user.rawSFData,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt
      }));
    } catch (error) {
      console.error('Error getting all users:', error);
      return [];
    }
  }

  // Stub implementations for other methods - delegate to MongoDB storage for now
  async createEvent(event: InsertEvent): Promise<Event> {
    throw new Error('Not implemented - use MongoDB storage');
  }

  async getUserEvents(userId: string, limit?: number): Promise<Event[]> {
    throw new Error('Not implemented - use MongoDB storage');
  }

  async createPurchase(purchase: InsertPurchase): Promise<Purchase> {
    throw new Error('Not implemented - use MongoDB storage');
  }

  async getUserPurchases(userId: string, limit?: number): Promise<Purchase[]> {
    throw new Error('Not implemented - use MongoDB storage');
  }

  async getProduct(productId: string): Promise<Product | undefined> {
    throw new Error('Not implemented - use MongoDB storage');
  }

  async createProduct(product: InsertProduct): Promise<Product> {
    throw new Error('Not implemented - use MongoDB storage');
  }

  async getAllProducts(limit?: number, skip?: number): Promise<Product[]> {
    throw new Error('Not implemented - use MongoDB storage');
  }

  async getFinancial(userId: string): Promise<Financial | undefined> {
    throw new Error('Not implemented - use MongoDB storage');
  }

  async updateFinancial(userId: string, financial: Partial<Financial>): Promise<Financial> {
    throw new Error('Not implemented - use MongoDB storage');
  }

  async createSegment(segment: InsertSegment): Promise<Segment> {
    throw new Error('Not implemented - use MongoDB storage');
  }

  async getSegment(id: string): Promise<Segment | undefined> {
    throw new Error('Not implemented - use MongoDB storage');
  }

  async getAllSegments(limit?: number, skip?: number): Promise<Segment[]> {
    throw new Error('Not implemented - use MongoDB storage');
  }

  async updateSegment(id: string, updates: Partial<Segment>): Promise<Segment | undefined> {
    throw new Error('Not implemented - use MongoDB storage');
  }

  async deleteSegment(id: string): Promise<boolean> {
    throw new Error('Not implemented - use MongoDB storage');
  }

  async calculateSegmentUsers(rules: any[]): Promise<string[]> {
    throw new Error('Not implemented - use MongoDB storage');
  }

  async createProfileHistory(history: InsertProfileHistory): Promise<ProfileHistory> {
    throw new Error('Not implemented - use MongoDB storage');
  }

  async getUserProfileHistory(userId: string, limit?: number): Promise<ProfileHistory[]> {
    throw new Error('Not implemented - use MongoDB storage');
  }

  async getDashboardStats(): Promise<DashboardStats> {
    throw new Error('Not implemented - use MongoDB storage');
  }

  async getRecentActivities(): Promise<any[]> {
    throw new Error('Not implemented - use MongoDB storage');
  }

  async getTopPerformingSegments(): Promise<any[]> {
    throw new Error('Not implemented - use MongoDB storage');
  }
}