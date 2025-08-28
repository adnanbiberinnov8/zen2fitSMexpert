import type {
  User,
  InsertUser,
  Event,
  InsertEvent,
  Purchase,
  InsertPurchase,
  Product,
  InsertProduct,
  Financial,
  InsertFinancial,
  Segment,
  InsertSegment,
  ProfileHistory,
  InsertProfileHistory,
  DashboardStats,
} from '@shared/schema';

import { User as UserModel } from './models/User';
import { Event as EventModel } from './models/Event';
import { Purchase as PurchaseModel } from './models/Purchase';
import { Product as ProductModel } from './models/Product';
import { Financial as FinancialModel } from './models/Financial';
import { Segment as SegmentModel } from './models/Segment';
import { ProfileHistory as ProfileHistoryModel } from './models/ProfileHistory';
import { connectToMongoDB } from './services/mongodb';
import { airbyteContactService } from './services/airbyte-adapter';

export interface IStorage {
  // User methods
  getUser(id: string): Promise<User | undefined>;
  getUserByEmail(email: string): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  searchUsers(query: string, limit?: number): Promise<User[]>;
  createUser(user: InsertUser): Promise<User>;
  updateUser(id: string, updates: Partial<User>): Promise<User | undefined>;
  getAllUsers(limit?: number, skip?: number): Promise<User[]>;

  // Event methods
  createEvent(event: InsertEvent): Promise<Event>;
  getUserEvents(userId: string, limit?: number): Promise<Event[]>;

  // Purchase methods
  createPurchase(purchase: InsertPurchase): Promise<Purchase>;
  getUserPurchases(userId: string, limit?: number): Promise<Purchase[]>;

  // Product methods
  getProduct(productId: string): Promise<Product | undefined>;
  createProduct(product: InsertProduct): Promise<Product>;
  getAllProducts(limit?: number, skip?: number): Promise<Product[]>;

  // Financial methods
  getFinancial(userId: string): Promise<Financial | undefined>;
  updateFinancial(userId: string, financial: Partial<Financial>): Promise<Financial>;

  // Segment methods
  createSegment(segment: InsertSegment): Promise<Segment>;
  getSegment(id: string): Promise<Segment | undefined>;
  getAllSegments(limit?: number, skip?: number): Promise<Segment[]>;
  updateSegment(id: string, updates: Partial<Segment>): Promise<Segment | undefined>;
  deleteSegment(id: string): Promise<boolean>;
  calculateSegmentUsers(rules: any[]): Promise<string[]>;

  // Profile History methods
  createProfileHistory(history: InsertProfileHistory): Promise<ProfileHistory>;
  getUserProfileHistory(userId: string, limit?: number): Promise<ProfileHistory[]>;

  // Dashboard methods
  getDashboardStats(): Promise<DashboardStats>;
  getRecentActivities(): Promise<any[]>;
  getTopPerformingSegments(): Promise<any[]>;
}

export class MongoStorage implements IStorage {
  constructor() {
    // Initialize MongoDB connection
    connectToMongoDB().catch(console.error);
  }

  // User methods
  async getUser(id: string): Promise<User | undefined> {
    return await airbyteContactService.getUser(id);
  }

  async getUserByEmail(email: string): Promise<User | undefined> {
    try {
      const user = await UserModel.findOne({ email }).lean();
      return user ? { ...user, _id: user._id.toString() } : undefined;
    } catch (error) {
      console.error('Error getting user by email:', error);
      return undefined;
    }
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    try {
      const user = await UserModel.findOne({ username }).lean();
      return user ? { ...user, _id: user._id.toString() } : undefined;
    } catch (error) {
      console.error('Error getting user by username:', error);
      return undefined;
    }
  }

  async createUser(userData: InsertUser): Promise<User> {
    try {
      const user = new UserModel(userData);
      const saved = await user.save();
      return { ...saved.toObject(), _id: (saved._id as any).toString() };
    } catch (error) {
      console.error('Error creating user:', error);
      throw error;
    }
  }

  async updateUser(id: string, updates: Partial<User>): Promise<User | undefined> {
    try {
      // Track profile changes
      const existingUser = await UserModel.findById(id);
      if (existingUser) {
        for (const [field, newValue] of Object.entries(updates)) {
          const oldValue = (existingUser as any)[field];
          if (JSON.stringify(oldValue) !== JSON.stringify(newValue)) {
            await this.createProfileHistory({
              userId: id,
              field,
              oldValue,
              newValue,
              changeType: 'update',
              timestamp: new Date(),
            });
          }
        }
      }

      const user = await UserModel.findByIdAndUpdate(id, updates, { new: true }).lean();
      return user ? { ...user, _id: user._id.toString() } : undefined;
    } catch (error) {
      console.error('Error updating user:', error);
      return undefined;
    }
  }

  async searchUsers(query: string, limit = 50): Promise<User[]> {
    try {
      const searchRegex = new RegExp(query, 'i');
      const users = await UserModel.find({
        $or: [
          { username: searchRegex },
          { email: searchRegex },
          { firstName: searchRegex },
          { lastName: searchRegex }
        ]
      }).limit(limit).lean();
      
      return users.map(user => ({ ...user, _id: user._id.toString() }));
    } catch (error) {
      console.error('Error searching users:', error);
      // Fallback to airbyte service
      return await airbyteContactService.searchUsers(query, limit);
    }
  }

  async getAllUsers(limit = 100, skip = 0): Promise<User[]> {
    try {
      // Always use real airbyte data (55K+ users) instead of seeded data
      console.log('Loading real users from airbyte collections...');
      return await airbyteContactService.getAllUsers(limit, skip);
    } catch (error) {
      console.error('Error getting all users:', error);
      // Only fallback to User model if airbyte completely fails
      const users = await UserModel.find({}).skip(skip).limit(limit).lean();
      return users.map(user => ({ ...user, _id: user._id.toString() }));
    }
  }

  // Event methods
  async createEvent(eventData: InsertEvent): Promise<Event> {
    try {
      const event = new EventModel(eventData);
      const saved = await event.save();
      return { ...saved.toObject(), _id: (saved._id as any).toString() };
    } catch (error) {
      console.error('Error creating event:', error);
      throw error;
    }
  }

  async getUserEvents(userId: string, limit = 50): Promise<Event[]> {
    try {
      // Check if userId is in unified format (non-ObjectId string)
      if (userId.startsWith('sf_') || userId.startsWith('newsletter_')) {
        // For unified collection users, events might not exist since they use string IDs
        // Return empty array for now - events system needs to be updated for unified users
        return [];
      }
      
      const events = await EventModel.find({ userId }).sort({ timestamp: -1 }).limit(limit).lean();
      return events.map(event => ({ ...event, _id: event._id.toString() }));
    } catch (error) {
      console.error('Error getting user events:', error);
      return [];
    }
  }

  // Purchase methods
  async createPurchase(purchaseData: InsertPurchase): Promise<Purchase> {
    try {
      const purchase = new PurchaseModel(purchaseData);
      const saved = await purchase.save();
      
      // Update financial data
      await this.updateUserFinancials(purchaseData.userId, saved);
      
      return { ...saved.toObject(), _id: (saved._id as any).toString() };
    } catch (error) {
      console.error('Error creating purchase:', error);
      throw error;
    }
  }

  async getUserPurchases(userId: string, limit = 50): Promise<Purchase[]> {
    try {
      // Check if userId is in unified format (non-ObjectId string)
      if (userId.startsWith('sf_') || userId.startsWith('newsletter_')) {
        // For unified collection users, purchases might not exist since they use string IDs
        // Return empty array for now - purchase system needs to be updated for unified users
        return [];
      }
      
      const purchases = await PurchaseModel.find({ userId }).sort({ purchaseDate: -1 }).limit(limit).lean();
      return purchases.map(purchase => ({ ...purchase, _id: purchase._id.toString() }));
    } catch (error) {
      console.error('Error getting user purchases:', error);
      return [];
    }
  }

  // Product methods
  async getProduct(productId: string): Promise<Product | undefined> {
    try {
      const product = await ProductModel.findOne({ productId }).lean();
      return product ? { ...product, _id: product._id.toString() } : undefined;
    } catch (error) {
      console.error('Error getting product:', error);
      return undefined;
    }
  }

  async createProduct(productData: InsertProduct): Promise<Product> {
    try {
      const product = new ProductModel(productData);
      const saved = await product.save();
      return { ...saved.toObject(), _id: (saved._id as any).toString() };
    } catch (error) {
      console.error('Error creating product:', error);
      throw error;
    }
  }

  async getAllProducts(limit = 100, skip = 0): Promise<Product[]> {
    try {
      const products = await ProductModel.find().skip(skip).limit(limit).lean();
      return products.map(product => ({ ...product, _id: product._id.toString() }));
    } catch (error) {
      console.error('Error getting all products:', error);
      return [];
    }
  }

  // Financial methods
  async getFinancial(userId: string): Promise<Financial | undefined> {
    try {
      const financial = await FinancialModel.findOne({ userId }).lean();
      return financial ? { ...financial, _id: financial._id.toString() } : undefined;
    } catch (error) {
      console.error('Error getting financial:', error);
      return undefined;
    }
  }

  async updateFinancial(userId: string, updates: Partial<Financial>): Promise<Financial> {
    try {
      const financial = await FinancialModel.findOneAndUpdate(
        { userId },
        updates,
        { upsert: true, new: true }
      ).lean();
      return { ...financial, _id: financial._id.toString() };
    } catch (error) {
      console.error('Error updating financial:', error);
      throw error;
    }
  }

  private async updateUserFinancials(userId: string, purchase: any): Promise<void> {
    try {
      const purchases = await PurchaseModel.find({ userId, status: 'completed' });
      const totalSpent = purchases.reduce((sum, p) => sum + p.totalAmount, 0);
      const orderCount = purchases.length;
      const averageOrderValue = orderCount > 0 ? totalSpent / orderCount : 0;
      
      const purchaseDates = purchases.map(p => p.purchaseDate).sort((a, b) => a.getTime() - b.getTime());
      const firstPurchaseDate = purchaseDates[0];
      const lastPurchaseDate = purchaseDates[purchaseDates.length - 1];

      await this.updateFinancial(userId, {
        totalSpent,
        averageOrderValue,
        orderCount,
        firstPurchaseDate,
        lastPurchaseDate,
        lifetimeValue: totalSpent, // Simple LTV calculation
      });
    } catch (error) {
      console.error('Error updating user financials:', error);
    }
  }

  // Segment methods
  async createSegment(segmentData: InsertSegment): Promise<Segment> {
    try {
      const segment = new SegmentModel(segmentData);
      const saved = await segment.save();
      return { ...saved.toObject(), _id: (saved._id as any).toString() };
    } catch (error) {
      console.error('Error creating segment:', error);
      throw error;
    }
  }

  async getSegment(id: string): Promise<Segment | undefined> {
    try {
      const segment = await SegmentModel.findById(id).lean();
      return segment ? { ...segment, _id: segment._id.toString() } : undefined;
    } catch (error) {
      console.error('Error getting segment:', error);
      return undefined;
    }
  }

  async getAllSegments(limit = 100, skip = 0): Promise<Segment[]> {
    try {
      const segments = await SegmentModel.find().skip(skip).limit(limit).lean();
      return segments.map(segment => ({ ...segment, _id: segment._id.toString() }));
    } catch (error) {
      console.error('Error getting all segments:', error);
      return [];
    }
  }

  async updateSegment(id: string, updates: Partial<Segment>): Promise<Segment | undefined> {
    try {
      const segment = await SegmentModel.findByIdAndUpdate(id, updates, { new: true }).lean();
      return segment ? { ...segment, _id: segment._id.toString() } : undefined;
    } catch (error) {
      console.error('Error updating segment:', error);
      return undefined;
    }
  }

  async deleteSegment(id: string): Promise<boolean> {
    try {
      const result = await SegmentModel.findByIdAndDelete(id);
      return !!result;
    } catch (error) {
      console.error('Error deleting segment:', error);
      return false;
    }
  }

  // Profile History methods
  async createProfileHistory(historyData: InsertProfileHistory): Promise<ProfileHistory> {
    try {
      const history = new ProfileHistoryModel(historyData);
      const saved = await history.save();
      return { ...saved.toObject(), _id: (saved._id as any).toString() };
    } catch (error) {
      console.error('Error creating profile history:', error);
      throw error;
    }
  }

  async getUserProfileHistory(userId: string, limit = 100): Promise<ProfileHistory[]> {
    try {
      const history = await ProfileHistoryModel.find({ userId }).sort({ timestamp: -1 }).limit(limit).lean();
      return history.map(h => ({ ...h, _id: h._id.toString() }));
    } catch (error) {
      console.error('Error getting user profile history:', error);
      return [];
    }
  }

  // Segment calculation methods  
  async calculateSegmentUsers(rules: any[]): Promise<string[]> {
    return await airbyteContactService.calculateSegmentUsers(rules);
  }

  // Dashboard methods
  async getDashboardStats(): Promise<DashboardStats> {
    return await airbyteContactService.getDashboardStats();
  }

  async getRecentActivities(): Promise<any[]> {
    return await airbyteContactService.getRecentActivities();
  }

  async getTopPerformingSegments(): Promise<any[]> {
    return await airbyteContactService.getTopPerformingSegments();
  }
}

import { HybridStorage } from "./hybrid-storage";

export const storage = new HybridStorage();
