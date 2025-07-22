import { IStorage, MongoStorage } from "./storage";
import { DatabaseStorage } from "./postgres-storage";
import { User, InsertUser } from "../shared/schema";

/**
 * Hybrid Storage that uses PostgreSQL for user queries and MongoDB for everything else
 * This provides the best of both worlds: fast user queries with enriched profile data
 * from PostgreSQL, and full MongoDB functionality for other operations.
 */
export class HybridStorage implements IStorage {
  private postgresStorage = new DatabaseStorage();
  private mongoStorage = new MongoStorage();

  // User methods - Use PostgreSQL for fast queries with enriched profile data
  async getUser(id: string): Promise<User | undefined> {
    return await this.postgresStorage.getUser(id);
  }

  async getUserByEmail(email: string): Promise<User | undefined> {
    return await this.postgresStorage.getUserByEmail(email);
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    return await this.postgresStorage.getUserByUsername(username);
  }

  async searchUsers(query: string, limit?: number): Promise<User[]> {
    return await this.postgresStorage.searchUsers(query, limit);
  }

  async getAllUsers(limit?: number, skip?: number): Promise<User[]> {
    return await this.postgresStorage.getAllUsers(limit, skip);
  }

  // User write operations - Use MongoDB for now
  async createUser(user: InsertUser): Promise<User> {
    return await this.mongoStorage.createUser(user);
  }

  async updateUser(id: string, updates: Partial<User>): Promise<User | undefined> {
    return await this.mongoStorage.updateUser(id, updates);
  }

  // All other methods - Use MongoDB
  async createEvent(event: any): Promise<any> {
    return await this.mongoStorage.createEvent(event);
  }

  async getUserEvents(userId: string, limit?: number): Promise<any[]> {
    return await this.mongoStorage.getUserEvents(userId, limit);
  }

  async createPurchase(purchase: any): Promise<any> {
    return await this.mongoStorage.createPurchase(purchase);
  }

  async getUserPurchases(userId: string, limit?: number): Promise<any[]> {
    return await this.mongoStorage.getUserPurchases(userId, limit);
  }

  async getProduct(productId: string): Promise<any> {
    return await this.mongoStorage.getProduct(productId);
  }

  async createProduct(product: any): Promise<any> {
    return await this.mongoStorage.createProduct(product);
  }

  async getAllProducts(limit?: number, skip?: number): Promise<any[]> {
    return await this.mongoStorage.getAllProducts(limit, skip);
  }

  async getFinancial(userId: string): Promise<any> {
    return await this.mongoStorage.getFinancial(userId);
  }

  async updateFinancial(userId: string, financial: any): Promise<any> {
    return await this.mongoStorage.updateFinancial(userId, financial);
  }

  async createSegment(segment: any): Promise<any> {
    return await this.mongoStorage.createSegment(segment);
  }

  async getSegment(id: string): Promise<any> {
    return await this.mongoStorage.getSegment(id);
  }

  async getAllSegments(limit?: number, skip?: number): Promise<any[]> {
    return await this.mongoStorage.getAllSegments(limit, skip);
  }

  async updateSegment(id: string, updates: any): Promise<any> {
    return await this.mongoStorage.updateSegment(id, updates);
  }

  async deleteSegment(id: string): Promise<boolean> {
    return await this.mongoStorage.deleteSegment(id);
  }

  async calculateSegmentUsers(rules: any[]): Promise<string[]> {
    return await this.mongoStorage.calculateSegmentUsers(rules);
  }

  async createProfileHistory(history: any): Promise<any> {
    return await this.mongoStorage.createProfileHistory(history);
  }

  async getUserProfileHistory(userId: string, limit?: number): Promise<any[]> {
    return await this.mongoStorage.getUserProfileHistory(userId, limit);
  }

  async getDashboardStats(): Promise<any> {
    return await this.mongoStorage.getDashboardStats();
  }

  async getRecentActivities(): Promise<any[]> {
    return await this.mongoStorage.getRecentActivities();
  }

  async getTopPerformingSegments(): Promise<any[]> {
    return await this.mongoStorage.getTopPerformingSegments();
  }
}