import { NewsletterUserModel, INewsletterUser } from '../models/NewsletterUser';
import { NewsletterUser, InsertNewsletterUser } from '../../shared/schema';
import { nanoid } from 'nanoid';

export class NewsletterUserService {
  
  async createNewsletterUser(data: InsertNewsletterUser): Promise<NewsletterUser> {
    const newsletterUser = new NewsletterUserModel({
      _id: nanoid(),
      email: data.email,
      firstName: data.firstName || null,
      lastName: data.lastName || null,
      phone: data.phone || null,
      source: data.source || 'manual',
      status: data.status || 'active',
      tags: data.tags || [],
      customFields: data.customFields || {},
      subscriptionDate: data.subscriptionDate || new Date(),
      unsubscribeDate: data.unsubscribeDate || null,
      doubleOptIn: data.doubleOptIn || false
    });

    const saved = await newsletterUser.save();
    return this.transformToNewsletterUser(saved);
  }

  async getNewsletterUsers(
    page: number = 0,
    limit: number = 20,
    status: string = 'all',
    searchTerm: string = '',
    tags: string[] = []
  ): Promise<{ data: NewsletterUser[]; pagination: { page: number; limit: number; total: number; totalPages: number } }> {
    
    const query: any = {};
    
    // Status filter
    if (status !== 'all') {
      query.status = status;
    }
    
    // Search filter
    if (searchTerm) {
      query.$or = [
        { email: { $regex: searchTerm, $options: 'i' } },
        { firstName: { $regex: searchTerm, $options: 'i' } },
        { lastName: { $regex: searchTerm, $options: 'i' } }
      ];
    }
    
    // Tags filter
    if (tags.length > 0) {
      query.tags = { $in: tags };
    }

    const total = await NewsletterUserModel.countDocuments(query);
    const totalPages = Math.ceil(total / limit);
    
    const users = await NewsletterUserModel
      .find(query)
      .sort({ createdAt: -1 })
      .skip(page * limit)
      .limit(limit)
      .exec();

    return {
      data: users.map(user => this.transformToNewsletterUser(user)),
      pagination: { page, limit, total, totalPages }
    };
  }

  async getNewsletterUserById(id: string): Promise<NewsletterUser | null> {
    const user = await NewsletterUserModel.findById(id).exec();
    return user ? this.transformToNewsletterUser(user) : null;
  }

  async updateNewsletterUser(id: string, data: Partial<InsertNewsletterUser>): Promise<NewsletterUser | null> {
    const user = await NewsletterUserModel.findByIdAndUpdate(
      id,
      { ...data, updatedAt: new Date() },
      { new: true }
    ).exec();
    
    return user ? this.transformToNewsletterUser(user) : null;
  }

  async deleteNewsletterUser(id: string): Promise<boolean> {
    const result = await NewsletterUserModel.findByIdAndDelete(id).exec();
    return !!result;
  }

  async unsubscribeUser(email: string): Promise<NewsletterUser | null> {
    const user = await NewsletterUserModel.findOneAndUpdate(
      { email },
      { 
        status: 'unsubscribed',
        unsubscribeDate: new Date(),
        updatedAt: new Date()
      },
      { new: true }
    ).exec();
    
    return user ? this.transformToNewsletterUser(user) : null;
  }

  async bulkImport(users: InsertNewsletterUser[]): Promise<{ success: number; errors: any[] }> {
    const results = { success: 0, errors: [] as any[] };
    
    for (const userData of users) {
      try {
        await this.createNewsletterUser(userData);
        results.success++;
      } catch (error) {
        results.errors.push({
          email: userData.email,
          error: error instanceof Error ? error.message : 'Unknown error'
        });
      }
    }
    
    return results;
  }

  async addTags(userIds: string[], tags: string[]): Promise<number> {
    const result = await NewsletterUserModel.updateMany(
      { _id: { $in: userIds } },
      { 
        $addToSet: { tags: { $each: tags } },
        updatedAt: new Date()
      }
    ).exec();
    
    return result.modifiedCount;
  }

  async removeTags(userIds: string[], tags: string[]): Promise<number> {
    const result = await NewsletterUserModel.updateMany(
      { _id: { $in: userIds } },
      { 
        $pullAll: { tags },
        updatedAt: new Date()
      }
    ).exec();
    
    return result.modifiedCount;
  }

  async getActiveEmailsForSegmentation(): Promise<string[]> {
    const users = await NewsletterUserModel
      .find({ status: 'active' }, { email: 1 })
      .exec();
    
    return users.map(user => user.email);
  }

  async getStats(): Promise<{
    total: number;
    active: number;
    unsubscribed: number;
    bounced: number;
    bySource: Record<string, number>;
    recentSignups: number;
  }> {
    const total = await NewsletterUserModel.countDocuments();
    const active = await NewsletterUserModel.countDocuments({ status: 'active' });
    const unsubscribed = await NewsletterUserModel.countDocuments({ status: 'unsubscribed' });
    const bounced = await NewsletterUserModel.countDocuments({ status: 'bounced' });
    
    // Count by source
    const sourceAggregation = await NewsletterUserModel.aggregate([
      { $group: { _id: '$source', count: { $sum: 1 } } }
    ]);
    
    const bySource: Record<string, number> = {};
    sourceAggregation.forEach(item => {
      bySource[item._id] = item.count;
    });
    
    // Recent signups (last 7 days)
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    const recentSignups = await NewsletterUserModel.countDocuments({
      createdAt: { $gte: sevenDaysAgo }
    });
    
    return {
      total,
      active,
      unsubscribed,
      bounced,
      bySource,
      recentSignups
    };
  }

  private transformToNewsletterUser(user: INewsletterUser): NewsletterUser {
    return {
      _id: user._id,
      email: user.email,
      firstName: user.firstName || undefined,
      lastName: user.lastName || undefined,
      phone: user.phone || undefined,
      source: user.source,
      status: user.status,
      tags: user.tags || [],
      customFields: user.customFields || {},
      subscriptionDate: user.subscriptionDate,
      unsubscribeDate: user.unsubscribeDate || undefined,
      doubleOptIn: user.doubleOptIn,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt
    };
  }
}

export const newsletterUserService = new NewsletterUserService();