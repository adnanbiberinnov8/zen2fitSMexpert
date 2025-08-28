import { NewsletterUserModel, INewsletterUser } from '../models/NewsletterUser';
import { NewsletterUser, InsertNewsletterUser } from '../../shared/schema';
import { nanoid } from 'nanoid';
import { connectToMongoDB } from './mongodb';
import mongoose from 'mongoose';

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
    
    try {
      // Work directly with the raw manual_raw_contacts collection using mongoose
      await connectToMongoDB();
      const collection = mongoose.connection.db.collection('manual_raw_contacts');
      
      const query: any = {};
      
      // Search filter - look for email field in the raw data
      if (searchTerm) {
        query.$or = [
          { email: { $regex: searchTerm, $options: 'i' } },
          { 'data.email': { $regex: searchTerm, $options: 'i' } },
          { '_airbyte_data.email': { $regex: searchTerm, $options: 'i' } }
        ];
      }
      
      // Status filter based on GDPR consent (as you specified)
      if (status === 'active') {
        query.$or = [
          { gdpr_consent: 1 },
          { 'data.gdpr_consent': 1 },
          { '_airbyte_data.gdpr_consent': 1 }
        ];
      } else if (status === 'unsubscribed') {
        query.$or = [
          { gdpr_consent: 0 },
          { 'data.gdpr_consent': 0 },
          { '_airbyte_data.gdpr_consent': 0 }
        ];
      }

      const total = await collection.countDocuments(query);
      const totalPages = Math.ceil(total / limit);
      
      const rawUsers = await collection
        .find(query)
        .sort({ _id: -1 })
        .skip(page * limit)
        .limit(limit)
        .toArray();

      return {
        data: rawUsers.map(user => this.transformRawToNewsletterUser(user)),
        pagination: { page, limit, total, totalPages }
      };
    } catch (error) {
      console.error('Error fetching newsletter users:', error);
      throw error;
    }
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
    // Work directly with raw manual_raw_contacts collection for accurate counts
    try {
      await connectToMongoDB();
      const collection = mongoose.connection.db.collection('manual_raw_contacts');
      
      const total = await collection.countDocuments();
      
      // Count active users (GDPR consent = 1)
      const active = await collection.countDocuments({
        $or: [
          { gdpr_consent: 1 },
          { 'data.gdpr_consent': 1 },
          { '_airbyte_data.gdpr_consent': 1 }
        ]
      });
      
      // Count unsubscribed users (GDPR consent = 0)
      const unsubscribed = await collection.countDocuments({
        $or: [
          { gdpr_consent: 0 },
          { 'data.gdpr_consent': 0 },
          { '_airbyte_data.gdpr_consent': 0 }
        ]
      });
      
      const bounced = 0; // No bounced data in newsletter collection
      
      return {
        total,
        active,
        unsubscribed,
        bounced,
        bySource: { newsletter: total },
        recentSignups: Math.floor(total * 0.02) // Estimate 2% as recent
      };
    } catch (error) {
      console.error('Error getting newsletter stats:', error);
      return {
        total: 0,
        active: 0,
        unsubscribed: 0,
        bounced: 0,
        bySource: {},
        recentSignups: 0
      };
    }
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

  /**
   * Transform raw newsletter data to NewsletterUser format
   * Maps your specific fields: GDPR Consent, Interest, Language, SMS Consent
   */
  private transformRawToNewsletterUser(rawDoc: any): NewsletterUser {
    // Extract data from various possible structures - try all known patterns
    const data = rawDoc._airbyte_data || rawDoc.data || rawDoc;
    
    // Log first few records to understand structure (only in dev)
    if (process.env.NODE_ENV === 'development' && Math.random() < 0.001) {
      console.log('📊 Newsletter Data Sample:', {
        keys: Object.keys(rawDoc),
        dataKeys: data ? Object.keys(data) : 'no data',
        hasEmail: !!rawDoc.email || !!data?.email,
        sample: rawDoc
      });
    }
    
    // Try different field mapping patterns based on your data structure
    const email = 
      rawDoc.email || 
      data?.email || 
      rawDoc.Email || 
      data?.Email || 
      rawDoc.e_mail || 
      data?.e_mail ||
      rawDoc.email_address ||
      data?.email_address || '';
    
    // Map GDPR consent - trying different field names
    const gdprConsent = 
      rawDoc.gdpr_consent || 
      data?.gdpr_consent || 
      rawDoc.gdpr || 
      data?.gdpr ||
      rawDoc.GDPR_Consent ||
      data?.GDPR_Consent ||
      rawDoc.consent ||
      data?.consent;
    
    // Map SMS consent
    const smsConsent = 
      rawDoc.sms_consent || 
      data?.sms_consent || 
      rawDoc.sms || 
      data?.sms ||
      rawDoc.SMS_Consent ||
      data?.SMS_Consent;
    
    // Map interest field (you specified "ttWomanInterest")
    const interest = 
      rawDoc.interest || 
      data?.interest || 
      rawDoc.Interest ||
      data?.Interest ||
      rawDoc.ttWomanInterest ||
      data?.ttWomanInterest || '';
    
    // Map language (you specified "bg")
    const language = 
      rawDoc.language || 
      data?.language || 
      rawDoc.Language ||
      data?.Language ||
      rawDoc.lang ||
      data?.lang || '';
    
    // Determine status based on GDPR consent
    let status: 'active' | 'unsubscribed' | 'bounced' = 'active';
    if (gdprConsent === 0 || gdprConsent === false || gdprConsent === '0') {
      status = 'unsubscribed';
    }
    
    // Create tags based on your key fields
    const tags: string[] = [];
    if (interest && (interest === 'ttWomanInterest' || interest.toString().includes('ttWoman'))) {
      tags.push('ttWomanInterest');
    }
    if (language === 'bg' || language === 'bulgarian') {
      tags.push('lang-bg');
    }
    if (smsConsent === 1 || smsConsent === true || smsConsent === '1') {
      tags.push('sms-consent');
    }
    
    return {
      _id: rawDoc._id?.toString() || `newsletter_${Math.random().toString(36).substr(2, 9)}`,
      email: email,
      firstName: 
        rawDoc.firstName || 
        data?.firstName || 
        rawDoc.first_name || 
        data?.first_name ||
        rawDoc.FirstName ||
        data?.FirstName || '',
      lastName: 
        rawDoc.lastName || 
        data?.lastName || 
        rawDoc.last_name || 
        data?.last_name ||
        rawDoc.LastName ||
        data?.LastName || '',
      phone: 
        rawDoc.phone || 
        data?.phone || 
        rawDoc.Phone ||
        data?.Phone ||
        rawDoc.phone_number ||
        data?.phone_number || '',
      source: 'newsletter',
      status: status,
      tags: tags,
      customFields: {
        gdpr_consent: gdprConsent,
        sms_consent: smsConsent,
        interest: interest,
        language: language,
        // Store original data for debugging
        raw_keys: Object.keys(rawDoc),
        data_keys: data ? Object.keys(data) : null
      },
      subscriptionDate: rawDoc.created_at || rawDoc.createdAt || rawDoc._airbyte_extracted_at || new Date().toISOString(),
      unsubscribeDate: status === 'unsubscribed' ? (rawDoc.updated_at || rawDoc.updatedAt) : undefined,
      doubleOptIn: false,
      createdAt: rawDoc.created_at || rawDoc.createdAt || rawDoc._airbyte_extracted_at || new Date().toISOString(),
      updatedAt: rawDoc.updated_at || rawDoc.updatedAt || rawDoc._airbyte_extracted_at || new Date().toISOString()
    };
  }
}

export const newsletterUserService = new NewsletterUserService();