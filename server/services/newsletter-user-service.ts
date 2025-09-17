import { NewsletterUserModel, INewsletterUser } from '../models/NewsletterUser';
import { NewsletterUser, InsertNewsletterUser } from '../../shared/schema';
import { nanoid } from 'nanoid';
import { connectToMongoDB } from './mongodb';
import mongoose from 'mongoose';

export class NewsletterUserService {
  private loggedSample = false;
  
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

  async getAllNewsletterUsers(): Promise<NewsletterUser[]> {
    await connectToMongoDB();
    const collection = mongoose.connection.db?.collection('manual_raw_contacts');
    if (!collection) {
      throw new Error('Unable to connect to MongoDB collection');
    }
    const rawUsers = await collection.find({}).toArray();
    
    return rawUsers.map(raw => this.transformRawToNewsletterUser(raw));
  }

  /**
   * Process newsletter users in chunks using cursor-based pagination for performance
   * This method yields batches of users instead of loading all into memory
   * Uses cursor-based approach to avoid O(N^2) performance issues with large skip values
   */
  async *getAllNewsletterUsersInChunks(chunkSize: number = 5000): AsyncGenerator<NewsletterUser[], void, unknown> {
    await connectToMongoDB();
    const collection = mongoose.connection.db?.collection('manual_raw_contacts');
    if (!collection) {
      throw new Error('Unable to connect to MongoDB collection');
    }

    let lastSeenId = null;
    let hasMore = true;
    let processedCount = 0;
    
    console.log('🔄 Using cursor-based pagination for efficient newsletter processing...');

    while (hasMore) {
      // Cursor-based query: get records with _id > lastSeenId
      const query = lastSeenId ? { _id: { $gt: lastSeenId } } : {};
      
      const rawUsers = await collection
        .find(query)
        .sort({ _id: 1 })  // Sort by _id ascending for consistent cursor
        .limit(chunkSize)
        .toArray();

      if (rawUsers.length === 0) {
        hasMore = false;
        break;
      }

      // Update cursor for next iteration
      lastSeenId = rawUsers[rawUsers.length - 1]._id;
      processedCount += rawUsers.length;
      
      const transformedUsers = rawUsers.map(raw => this.transformRawToNewsletterUser(raw));
      
      // Log progress for monitoring
      console.log(`📊 Newsletter chunk: processed ${processedCount} users, current batch: ${rawUsers.length}`);
      
      yield transformedUsers;

      hasMore = rawUsers.length === chunkSize;
    }
    
    console.log(`✅ Newsletter processing completed: ${processedCount} total users processed`);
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
    
    // Always log first record to understand structure
    if (process.env.NODE_ENV === 'development' && !this.loggedSample) {
      this.loggedSample = true;
      console.log('📊 RAW NEWSLETTER DATA STRUCTURE:');
      console.log('🔍 Main Document Keys:', Object.keys(rawDoc));
      console.log('🔍 _airbyte_data Keys:', rawDoc._airbyte_data ? Object.keys(rawDoc._airbyte_data) : 'none');
      console.log('🔍 data Keys:', rawDoc.data ? Object.keys(rawDoc.data) : 'none');
      console.log('🔍 Full Sample Document:', JSON.stringify(rawDoc, null, 2));
    }
    
    // Map email field - use correct field name "Email" (capital E)
    const email = rawDoc.Email || rawDoc.email || '';
    
    // Map GDPR consent - use correct field name "*GDPR Consent/$numberInt"
    const gdprConsentRaw = rawDoc['*GDPR Consent/$numberInt'] || rawDoc['*GDPR Consent'];
    const gdprConsent = parseInt(gdprConsentRaw) || 0;
    
    // Map SMS consent - use correct field name "*SMS Consent/$numberInt"
    const smsConsentRaw = rawDoc['*SMS Consent/$numberInt'] || rawDoc['*SMS Consent'];
    const smsConsent = parseInt(smsConsentRaw) || 0;
    
    // Map interest field - use correct field name "*Interest"
    const interest = rawDoc['*Interest'] || '';
    
    // Map language field - use correct field name "*Language"
    const language = rawDoc['*Language'] || '';
    
    // Extract country from language field (as you requested)
    let country = '';
    if (language) {
      const langUpper = language.toUpperCase();
      // Match your language codes
      if (langUpper === 'BG' || langUpper.includes('BULGARIAN')) {
        country = 'BG';
      } else if (langUpper === 'RS' || langUpper.includes('SERBIAN')) {
        country = 'RS';
      } else if (langUpper === 'HR' || langUpper.includes('CROATIAN')) {
        country = 'HR';
      } else if (langUpper === 'SI' || langUpper.includes('SLOVENIAN')) {
        country = 'SI';
      } else if (langUpper === 'EN' || langUpper.includes('ENGLISH')) {
        country = 'EN';
      } else if (langUpper === 'TT') {
        country = 'TT'; // Tom Tailor specific code
      } else {
        country = langUpper; // Use language code as country if no mapping found
      }
    }
    
    // Determine status based on GDPR consent (1 = active, 0 = unsubscribed)
    let status: 'active' | 'unsubscribed' | 'bounced' = 'unsubscribed'; // Default to unsubscribed
    if (gdprConsent === 1) {
      status = 'active';
    }
    
    // Create tags based on your key fields
    const tags: string[] = [];
    if (interest === 'ttWomanInterest') {
      tags.push('ttWomanInterest');
    }
    if (country) {
      tags.push(`country-${country}`);
    }
    if (language) {
      tags.push(`lang-${language}`);
    }
    if (smsConsent === 1) {
      tags.push('sms-consent');
    }
    
    return {
      _id: rawDoc._id?.toString() || `newsletter_${Math.random().toString(36).substr(2, 9)}`,
      email: email,
      firstName: rawDoc['First Name'] || '',
      lastName: rawDoc['Last Name'] || '',
      phone: rawDoc['Phone Number/$numberLong'] || rawDoc['Phone Number'] || '',
      source: 'newsletter',
      status: status,
      tags: tags,
      customFields: {
        gdpr_consent: gdprConsent,
        sms_consent: smsConsent,
        interest: interest,
        language: language,
        country: country,
        date_created: rawDoc['Date Created'] || '',
        ip_address: rawDoc['IP Address'] || '',
        user_agent: rawDoc['User Agent'] || '',
        organization: rawDoc['Organization'] || rawDoc['Account (previously Organization)'] || '',
        job_title: rawDoc['Job Title'] || ''
      },
      subscriptionDate: rawDoc['Date Created'] || new Date().toISOString(),
      unsubscribeDate: status === 'unsubscribed' ? rawDoc['Date Created'] : undefined,
      doubleOptIn: false,
      createdAt: rawDoc['Date Created'] || new Date().toISOString(),
      updatedAt: rawDoc['Date Created'] || new Date().toISOString()
    };
  }
}

export const newsletterUserService = new NewsletterUserService();