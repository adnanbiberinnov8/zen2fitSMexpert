import { MongoClient, Db, Collection, Document } from 'mongodb';

export type UserSource = 'loyalty' | 'newsletter' | 'all';

export interface UserQueryOptions {
  source?: UserSource;
  page?: number;
  limit?: number;
  searchTerm?: string;
  filters?: Record<string, any>;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  projection?: Record<string, number>;
}

export interface UserQueryResult {
  users: any[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface UserCountResult {
  total: number;
  loyalty: number;
  newsletter: number;
}

const LOYALTY_COLLECTION = 'all_users_v2';
const NEWSLETTER_COLLECTION = 'all_users_newsletter';

export class UserRepository {
  private client: MongoClient | null = null;
  private db: Db | null = null;

  private async getDb(): Promise<Db> {
    if (!this.db) {
      this.client = new MongoClient(process.env.MONGODB_URI!, {
        serverSelectionTimeoutMS: 30000,
        socketTimeoutMS: 0,
        maxPoolSize: 10,
      });
      await this.client.connect();
      this.db = this.client.db('users');
    }
    return this.db;
  }

  async close(): Promise<void> {
    if (this.client) {
      await this.client.close();
      this.client = null;
      this.db = null;
    }
  }

  async getUserCounts(): Promise<UserCountResult> {
    const db = await this.getDb();
    const [loyaltyCount, newsletterCount] = await Promise.all([
      db.collection(LOYALTY_COLLECTION).countDocuments(),
      db.collection(NEWSLETTER_COLLECTION).countDocuments()
    ]);
    
    return {
      total: loyaltyCount + newsletterCount,
      loyalty: loyaltyCount,
      newsletter: newsletterCount
    };
  }

  async countUsers(source: UserSource = 'all', matchConditions: any = {}): Promise<number> {
    const db = await this.getDb();
    
    if (source === 'loyalty') {
      return await db.collection(LOYALTY_COLLECTION).countDocuments(matchConditions);
    } else if (source === 'newsletter') {
      return await db.collection(NEWSLETTER_COLLECTION).countDocuments(matchConditions);
    } else {
      const [loyaltyCount, newsletterCount] = await Promise.all([
        db.collection(LOYALTY_COLLECTION).countDocuments(matchConditions),
        db.collection(NEWSLETTER_COLLECTION).countDocuments(matchConditions)
      ]);
      return loyaltyCount + newsletterCount;
    }
  }

  async findUsers(options: UserQueryOptions = {}): Promise<UserQueryResult> {
    const {
      source = 'all',
      page = 1,
      limit = 50,
      searchTerm = '',
      filters = {},
      sortBy = 'createdAt',
      sortOrder = 'desc',
      projection = {}
    } = options;

    const db = await this.getDb();
    const matchConditions = this.buildMatchConditions(searchTerm, filters);
    const sortSpec: any = {};
    sortSpec[sortBy === 'createdAt' ? 'metadata.createdAt' : sortBy] = sortOrder === 'asc' ? 1 : -1;

    const skip = (page - 1) * limit;

    if (source === 'loyalty') {
      const [users, total] = await Promise.all([
        db.collection(LOYALTY_COLLECTION)
          .find(matchConditions)
          .project(projection)
          .sort(sortSpec)
          .skip(skip)
          .limit(limit)
          .toArray(),
        db.collection(LOYALTY_COLLECTION).countDocuments(matchConditions)
      ]);
      
      return {
        users: users.map(u => ({ ...u, _source: 'loyalty' })),
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }
      };
    } else if (source === 'newsletter') {
      const [users, total] = await Promise.all([
        db.collection(NEWSLETTER_COLLECTION)
          .find(matchConditions)
          .project(projection)
          .sort(sortSpec)
          .skip(skip)
          .limit(limit)
          .toArray(),
        db.collection(NEWSLETTER_COLLECTION).countDocuments(matchConditions)
      ]);
      
      return {
        users: users.map(u => ({ ...u, _source: 'newsletter' })),
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }
      };
    } else {
      const [loyaltyCount, newsletterCount] = await Promise.all([
        db.collection(LOYALTY_COLLECTION).countDocuments(matchConditions),
        db.collection(NEWSLETTER_COLLECTION).countDocuments(matchConditions)
      ]);
      const total = loyaltyCount + newsletterCount;

      let users: any[] = [];
      let remainingSkip = skip;
      let remainingLimit = limit;

      if (remainingSkip < loyaltyCount) {
        const loyaltyUsers = await db.collection(LOYALTY_COLLECTION)
          .find(matchConditions)
          .project(projection)
          .sort(sortSpec)
          .skip(remainingSkip)
          .limit(remainingLimit)
          .toArray();
        users = loyaltyUsers.map(u => ({ ...u, _source: 'loyalty' }));
        remainingLimit -= loyaltyUsers.length;
      } else {
        remainingSkip -= loyaltyCount;
      }

      if (remainingLimit > 0) {
        const newsletterUsers = await db.collection(NEWSLETTER_COLLECTION)
          .find(matchConditions)
          .project(projection)
          .sort(sortSpec)
          .skip(Math.max(0, remainingSkip))
          .limit(remainingLimit)
          .toArray();
        users = [...users, ...newsletterUsers.map(u => ({ ...u, _source: 'newsletter' }))];
      }

      return {
        users,
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }
      };
    }
  }

  async getUser(userId: string): Promise<any | null> {
    const db = await this.getDb();
    
    let user = await db.collection(LOYALTY_COLLECTION).findOne({ _id: userId });
    if (user) {
      return { ...user, _source: 'loyalty' };
    }
    
    user = await db.collection(NEWSLETTER_COLLECTION).findOne({ _id: userId });
    if (user) {
      return { ...user, _source: 'newsletter' };
    }
    
    return null;
  }

  async getUserByEmail(email: string): Promise<any | null> {
    const db = await this.getDb();
    const emailLower = email.toLowerCase().trim();
    
    let user = await db.collection(LOYALTY_COLLECTION).findOne({ emailLower });
    if (user) {
      return { ...user, _source: 'loyalty' };
    }
    
    user = await db.collection(NEWSLETTER_COLLECTION).findOne({ emailLower });
    if (user) {
      return { ...user, _source: 'newsletter' };
    }
    
    return null;
  }

  async aggregateUsers(
    pipeline: any[], 
    source: UserSource = 'all'
  ): Promise<{ loyaltyResults: any[]; newsletterResults: any[]; combined: any[] }> {
    const db = await this.getDb();
    
    let loyaltyResults: any[] = [];
    let newsletterResults: any[] = [];
    
    if (source === 'loyalty' || source === 'all') {
      loyaltyResults = await db.collection(LOYALTY_COLLECTION).aggregate(pipeline).toArray();
    }
    
    if (source === 'newsletter' || source === 'all') {
      newsletterResults = await db.collection(NEWSLETTER_COLLECTION).aggregate(pipeline).toArray();
    }
    
    return {
      loyaltyResults,
      newsletterResults,
      combined: [...loyaltyResults, ...newsletterResults]
    };
  }

  async findUsersByIds(userIds: string[], source: UserSource = 'all'): Promise<any[]> {
    const db = await this.getDb();
    const users: any[] = [];
    
    if (source === 'loyalty' || source === 'all') {
      const loyaltyUsers = await db.collection(LOYALTY_COLLECTION)
        .find({ _id: { $in: userIds } })
        .toArray();
      users.push(...loyaltyUsers.map(u => ({ ...u, _source: 'loyalty' })));
    }
    
    if (source === 'newsletter' || source === 'all') {
      const newsletterUsers = await db.collection(NEWSLETTER_COLLECTION)
        .find({ _id: { $in: userIds } })
        .toArray();
      users.push(...newsletterUsers.map(u => ({ ...u, _source: 'newsletter' })));
    }
    
    return users;
  }

  async getUsersBySegmentRules(
    matchConditions: any,
    source: UserSource = 'all',
    limit?: number
  ): Promise<{ userIds: string[]; users: any[]; counts: { loyalty: number; newsletter: number } }> {
    const db = await this.getDb();
    const allUsers: any[] = [];
    let loyaltyCount = 0;
    let newsletterCount = 0;

    if (source === 'loyalty' || source === 'all') {
      const pipeline: any[] = [{ $match: matchConditions }];
      if (limit) pipeline.push({ $limit: limit });
      pipeline.push({ $project: { _id: 1, email: 1, emailLower: 1, profile: 1, userType: 1 } });
      
      const loyaltyUsers = await db.collection(LOYALTY_COLLECTION).aggregate(pipeline).toArray();
      loyaltyCount = loyaltyUsers.length;
      allUsers.push(...loyaltyUsers.map(u => ({ ...u, _source: 'loyalty' })));
    }

    if (source === 'newsletter' || source === 'all') {
      const remainingLimit = limit ? Math.max(0, limit - allUsers.length) : undefined;
      if (!limit || remainingLimit! > 0) {
        const pipeline: any[] = [{ $match: matchConditions }];
        if (remainingLimit) pipeline.push({ $limit: remainingLimit });
        pipeline.push({ $project: { _id: 1, email: 1, emailLower: 1, profile: 1, userType: 1 } });
        
        const newsletterUsers = await db.collection(NEWSLETTER_COLLECTION).aggregate(pipeline).toArray();
        newsletterCount = newsletterUsers.length;
        allUsers.push(...newsletterUsers.map(u => ({ ...u, _source: 'newsletter' })));
      }
    }

    return {
      userIds: allUsers.map(u => u._id),
      users: allUsers,
      counts: { loyalty: loyaltyCount, newsletter: newsletterCount }
    };
  }

  private buildMatchConditions(searchTerm: string, filters: Record<string, any>): any {
    const conditions: any = {};

    if (searchTerm) {
      const searchLower = searchTerm.toLowerCase().trim();
      // Use prefix match on emailLower (indexed) for better performance
      conditions.$or = [
        { emailLower: { $regex: `^${searchLower}` } },
        { 'profile.firstName': { $regex: `^${searchTerm}`, $options: 'i' } },
        { 'profile.lastName': { $regex: `^${searchTerm}`, $options: 'i' } },
        { 'contact.phone': { $regex: `^${searchTerm}` } }
      ];
    }

    if (filters.country && filters.country !== 'all') {
      // Use exact match with uppercase (countries are stored uppercase, indexed)
      conditions['address.country'] = filters.country.toUpperCase();
    }

    if (filters.hasPhone !== undefined && filters.hasPhone !== null) {
      if (filters.hasPhone) {
        conditions['contact.phone'] = { $exists: true, $nin: [null, ''] };
      } else {
        conditions.$or = [
          { 'contact.phone': { $exists: false } },
          { 'contact.phone': null },
          { 'contact.phone': '' }
        ];
      }
    }

    if (filters.emailConsent !== undefined && filters.emailConsent !== null) {
      conditions['consents.consent_email'] = filters.emailConsent;
    }

    if (filters.smsConsent !== undefined && filters.smsConsent !== null) {
      conditions['consents.consent_sms'] = filters.smsConsent;
    }

    return conditions;
  }
}

export const userRepository = new UserRepository();
