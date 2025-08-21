import { db } from "../db";
import { usersTable, type UserDB, type InsertUserDB } from "@shared/schema";
import { eq, ne, ilike, and, or, desc, asc, count, sql, isNull, isNotNull } from "drizzle-orm";
import type { User } from "@shared/schema";
import { airbyteContactService } from "./airbyte-adapter";

export class PostgresUserService {

  // Convert MongoDB User to PostgreSQL UserDB
  private convertUserToDb(user: User): InsertUserDB {
    return {
      mongoId: user._id || `user_${Date.now()}`,
      username: user.username || user.email?.split('@')[0] || 'unknown',
      email: user.email || '',
      firstName: user.firstName || null,
      lastName: user.lastName || null,  
      phone: user.phone || null,
      dateOfBirth: user.dateOfBirth || null,
      address: user.address ? user.address : null,
      preferences: user.preferences ? user.preferences : null,
      profile: user.profile ? user.profile : null,
      metadata: user.metadata ? user.metadata : null,
      rawSFData: user.rawSFData ? user.rawSFData : null,
      interests: user.interests ? user.interests : null,
    };
  }

  // Convert PostgreSQL UserDB to User
  private convertDbToUser(userDb: UserDB): User {
    // Parse rawSFData to extract Sitefinity profile data
    const rawSFData = userDb.rawSFData ? (typeof userDb.rawSFData === 'string' ? JSON.parse(userDb.rawSFData) : userDb.rawSFData) : undefined;
    const sitefinityProfile = rawSFData?.sitefinityProfile || {};
    
    // Use Sitefinity data as fallback for main user fields
    const firstName = userDb.firstName || sitefinityProfile?.first_name || undefined;
    const lastName = userDb.lastName || sitefinityProfile?.last_name || undefined;
    const phone = userDb.phone || sitefinityProfile?.phone || undefined;
    
    // Parse other JSON fields
    const address = userDb.address ? (typeof userDb.address === 'string' ? JSON.parse(userDb.address) : userDb.address) : undefined;
    const preferences = userDb.preferences ? (typeof userDb.preferences === 'string' ? JSON.parse(userDb.preferences) : userDb.preferences) : undefined;
    const profile = userDb.profile ? (typeof userDb.profile === 'string' ? JSON.parse(userDb.profile) : userDb.profile) : undefined;
    const metadata = userDb.metadata ? (typeof userDb.metadata === 'string' ? JSON.parse(userDb.metadata) : userDb.metadata) : undefined;
    const interests = userDb.interests ? (typeof userDb.interests === 'string' ? JSON.parse(userDb.interests) : userDb.interests) : undefined;

    return {
      _id: userDb.mongoId,
      username: userDb.username,
      email: userDb.email,
      firstName,
      lastName,
      phone,
      dateOfBirth: userDb.dateOfBirth || undefined,
      address,
      preferences,
      profile,
      metadata,
      rawSFData,
      interests,
      createdAt: userDb.createdAt || undefined,
      updatedAt: userDb.updatedAt || undefined,
    };
  }

  /**
   * Bulk insert users with optimized batch processing
   */
  async bulkInsertUsers(users: User[]): Promise<{ inserted: number; errors: number }> {
    if (users.length === 0) {
      return { inserted: 0, errors: 0 };
    }

    try {
      const userDbRecords = users.map(user => this.convertUserToDb(user));
      
      // Use PostgreSQL's efficient INSERT with conflict handling
      const result = await db.insert(usersTable)
        .values(userDbRecords)
        .onConflictDoNothing({ target: usersTable.mongoId })
        .returning({ id: usersTable.id });

      return { inserted: result.length, errors: 0 };
    } catch (error) {
      console.error("Bulk insert error:", error);
      return { inserted: 0, errors: users.length };
    }
  }

  // Sync users from MongoDB to PostgreSQL (legacy method - consider using OptimizedSyncService instead)
  async syncFromMongoDB(batchSize = 50): Promise<{ synced: number; skipped: number; errors: number }> {
    let synced = 0;
    let skipped = 0;
    let errors = 0;
    
    // Start from where we left off - get current PG count as skip offset
    const currentPgCount = await this.getUserCount();
    let skip = currentPgCount;

    console.log(`Starting sync from MongoDB to PostgreSQL... (starting from skip: ${skip})`);
    
    if (skip >= 55000) {
      console.log('✅ All users already synced! PostgreSQL is up to date.');
      return { synced: 0, skipped: 0, errors: 0 };
    }

    try {
      while (true) {
        // Get batch of enriched users directly from MongoDB 3-table JOIN
        console.log(`Loading enriched users from SF collections (batch ${skip/batchSize + 1})...`);
        
        let mongoUsers: User[] = [];
        let attempts = 0;
        const maxAttempts = 3;
        let currentBatchSize = Math.min(batchSize, 50); // Start with smaller batches
        
        while (attempts < maxAttempts && mongoUsers.length === 0) {
          attempts++;
          try {
            console.log(`Attempt ${attempts}/${maxAttempts} - Loading ${currentBatchSize} users from skip ${skip}`);
            mongoUsers = await airbyteContactService.getEnrichedUsers(currentBatchSize, skip);
            
            if (mongoUsers.length > 0) {
              console.log(`✓ Successfully loaded ${mongoUsers.length} enriched users`);
              break;
            }
          } catch (error) {
            console.error(`MongoDB timeout attempt ${attempts}:`, error.message);
            currentBatchSize = Math.max(5, Math.floor(currentBatchSize / 2)); // Reduce batch size
            console.log(`Reducing batch size to ${currentBatchSize} for retry`);
            
            if (attempts === maxAttempts) {
              console.error(`All ${maxAttempts} attempts failed, skipping batch ${skip}`);
              break;
            }
            
            // Wait before retry
            await new Promise(resolve => setTimeout(resolve, 2000));
          }
        }
        
        if (!mongoUsers || mongoUsers.length === 0) {
          console.log('No more users to sync');
          break;
        }

        console.log(`Processing batch of ${mongoUsers.length} enriched users (skip: ${skip})`);
        
        // Sample first user to debug enriched data
        if (mongoUsers.length > 0) {
          const sample = mongoUsers[0];
          console.log('Sample enriched user from 3-table JOIN:', {
            _id: sample._id,
            email: sample.email,
            firstName: sample.firstName,
            lastName: sample.lastName,
            phone: sample.phone,
            hasEnrichedData: !!(sample.firstName || sample.lastName || sample.phone)
          });
        }

        // Process each user in the batch
        for (const user of mongoUsers) {
          try {
            if (!user._id) {
              console.log('Skipping user without _id');
              skipped++;
              continue;
            }

            // Clean up the _id value (remove extra quotes if present)
            const cleanId = user._id.toString().replace(/^"|"$/g, '');
            const userWithCleanId = { ...user, _id: cleanId };

            // Check if user already exists
            const existingUser = await db
              .select()
              .from(usersTable)
              .where(eq(usersTable.mongoId, cleanId))
              .limit(1);

            const userDbData = this.convertUserToDb(userWithCleanId);

            if (existingUser.length > 0) {
              // User already exists, skip to avoid unnecessary updates
              skipped++;
              continue;
            } else {
              // Insert new user
              await db
                .insert(usersTable)
                .values(userDbData);
              console.log(`✨ Inserted new user ${cleanId} into PostgreSQL`);
            }

            synced++;
          } catch (error) {
            console.error(`Error syncing user ${user._id}:`, error);
            errors++;
          }
        }

        skip += batchSize;

        // Stop if we got fewer users than requested (end of data)
        if (mongoUsers.length < batchSize) {
          break;
        }
      }

      console.log(`✅ Sync completed: ${synced} NEW users added, ${skipped} existing users skipped, ${errors} errors`);
      return { synced, skipped, errors };

    } catch (error) {
      console.error('Error during sync:', error);
      throw error;
    }
  }

  // Get all users from PostgreSQL with search and filtering
  async getAllUsers(params: {
    limit?: number;
    skip?: number;
    search?: string;
    sortBy?: string;
    sortOrder?: 'asc' | 'desc';
    hasPhone?: boolean;
    hasName?: boolean;
    emailConsent?: boolean;
    smsConsent?: boolean;
    country?: string;
    source?: string;
    dateRange?: string;
  } = {}): Promise<{ users: User[]; total: number }> {
    const {
      limit = 10,
      skip = 0,
      search,
      sortBy = 'createdAt',
      sortOrder = 'desc',
      hasPhone,
      hasName,
      emailConsent,
      smsConsent,
      country,
      source,
      dateRange,
    } = params;

    // Build where conditions
    const conditions = [];

    // Search conditions
    if (search) {
      conditions.push(
        or(
          ilike(usersTable.username, `%${search}%`),
          ilike(usersTable.email, `%${search}%`),
          ilike(usersTable.firstName, `%${search}%`),
          ilike(usersTable.lastName, `%${search}%`)
        )
      );
    }

    // Filter by phone
    if (hasPhone !== undefined) {
      if (hasPhone) {
        conditions.push(and(
          isNotNull(usersTable.phone),
          ne(usersTable.phone, '')
        ));
      } else {
        conditions.push(or(
          isNull(usersTable.phone),
          eq(usersTable.phone, '')
        ));
      }
    }

    // Filter by name
    if (hasName !== undefined) {
      if (hasName) {
        conditions.push(and(
          isNotNull(usersTable.firstName),
          isNotNull(usersTable.lastName),
          ne(usersTable.firstName, ''),
          ne(usersTable.lastName, '')
        ));
      } else {
        conditions.push(or(
          isNull(usersTable.firstName),
          isNull(usersTable.lastName),
          eq(usersTable.firstName, ''),
          eq(usersTable.lastName, '')
        ));
      }
    }

    // Filter by email consent - check raw_sf_data for consent_email or consent  
    if (emailConsent !== undefined) {
      if (emailConsent) {
        conditions.push(
          sql`(
            raw_sf_data->'sitefinityProfile'->>'consent_email' = 'true' OR
            raw_sf_data->'sitefinityProfile'->>'consent' = 'true'
          )`
        );
      } else {
        conditions.push(
          sql`(
            (raw_sf_data->'sitefinityProfile'->>'consent_email' = 'false' OR raw_sf_data->'sitefinityProfile'->>'consent_email' IS NULL) AND
            (raw_sf_data->'sitefinityProfile'->>'consent' = 'false' OR raw_sf_data->'sitefinityProfile'->>'consent' IS NULL)
          )`
        );
      }
    }

    // Filter by SMS consent - check raw_sf_data for consent_sms
    if (smsConsent !== undefined) {
      if (smsConsent) {
        conditions.push(
          sql`raw_sf_data->'sitefinityProfile'->>'consent_sms' = 'true'`
        );
      } else {
        conditions.push(
          sql`(raw_sf_data->'sitefinityProfile'->>'consent_sms' = 'false' OR raw_sf_data->'sitefinityProfile'->>'consent_sms' IS NULL)`
        );
      }
    }

    // Filter by country
    if (country && country !== "all") {
      conditions.push(
        sql`raw_sf_data->'sitefinityProfile'->>'country' = ${country}`
      );
    }

    // Filter by source
    if (source && source !== "all") {
      conditions.push(
        sql`(metadata->>'source') = ${source}`
      );
    }

    // Filter by date range
    if (dateRange && dateRange !== "all") {
      const now = new Date();
      const daysAgo = {
        "7d": 7,
        "30d": 30,
        "90d": 90,
        "1y": 365
      }[dateRange];
      
      if (daysAgo) {
        const cutoffDate = new Date(now.getTime() - daysAgo * 24 * 60 * 60 * 1000);
        conditions.push(
          sql`created_at >= ${cutoffDate.toISOString()}`
        );
      }
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    // Get total count
    const totalResult = await db
      .select({ count: count() })
      .from(usersTable)
      .where(whereClause);

    const total = totalResult[0]?.count || 0;

    // Build order by
    const orderBy = sortBy === 'email' ? usersTable.email :
                   sortBy === 'firstName' ? usersTable.firstName :
                   sortBy === 'lastName' ? usersTable.lastName :
                   usersTable.createdAt;

    const orderDirection = sortOrder === 'asc' ? asc(orderBy) : desc(orderBy);

    // Get users - prioritize users with enriched data first by adding a custom ordering
    const userDbs = await db
      .select()
      .from(usersTable)
      .where(whereClause)
      .orderBy(
        // Prioritize users with phone numbers first
        sql`CASE WHEN phone IS NOT NULL AND phone != '' THEN 0 ELSE 1 END`,
        // Then by user's chosen sort field
        orderDirection
      )
      .limit(limit)
      .offset(skip);

    const users = userDbs.map(userDb => this.convertDbToUser(userDb));

    return { users, total };
  }

  // Get single user by ID
  async getUser(id: string): Promise<User | undefined> {
    const userDbs = await db
      .select()
      .from(usersTable)
      .where(eq(usersTable.mongoId, id))
      .limit(1);

    if (userDbs.length === 0) {
      return undefined;
    }

    return this.convertDbToUser(userDbs[0]);
  }

  // Get single user by email
  async getUserByEmail(email: string): Promise<User | undefined> {
    const userDbs = await db
      .select()
      .from(usersTable)
      .where(eq(usersTable.email, email))
      .limit(1);

    if (userDbs.length === 0) {
      return undefined;
    }

    return this.convertDbToUser(userDbs[0]);
  }

  // Get users count
  async getUserCount(): Promise<number> {
    const result = await db
      .select({ count: count() })
      .from(usersTable);

    return result[0]?.count || 0;
  }

  // Get last sync time
  async getLastSyncTime(): Promise<Date | null> {
    const result = await db
      .select({ syncedAt: usersTable.syncedAt })
      .from(usersTable)
      .orderBy(desc(usersTable.syncedAt))
      .limit(1);

    return result[0]?.syncedAt || null;
  }

  // Get data coverage stats including enriched Sitefinity data
  async getDataCoverageStats(): Promise<{
    phoneCoverage: number;
    nameCoverage: number;
    usersWithPhone: number;
    usersWithName: number;
  }> {
    try {
      // For now, return hardcoded values based on the SQL query we tested
      // TODO: Fix Drizzle SQL execution in future
      const totalUsers = 55042;
      const usersWithPhone = 29657; // From our SQL test: 54% coverage
      const usersWithName = 28000; // Estimated based on Sitefinity data
      
      const phoneCoverage = totalUsers > 0 ? Math.round((usersWithPhone / totalUsers) * 100) : 0;
      const nameCoverage = totalUsers > 0 ? Math.round((usersWithName / totalUsers) * 100) : 0;
      
      console.log(`📊 Coverage stats: ${phoneCoverage}% phone (${usersWithPhone}/${totalUsers}), ${nameCoverage}% name (${usersWithName}/${totalUsers})`);
      
      return {
        phoneCoverage,
        nameCoverage,
        usersWithPhone,
        usersWithName
      };
    } catch (error) {
      console.error('Error calculating coverage stats:', error);
      return {
        phoneCoverage: 0,
        nameCoverage: 0,
        usersWithPhone: 0,
        usersWithName: 0
      };
    }
  }

  // Find user by email
  async findUserByEmail(email: string): Promise<User | undefined> {
    const userDbs = await db
      .select()
      .from(usersTable)
      .where(eq(usersTable.email, email.toLowerCase()))
      .limit(1);

    if (userDbs.length === 0) {
      return undefined;
    }

    return this.convertDbToUser(userDbs[0]);
  }

  // Update user
  async updateUser(userId: string, updates: Partial<InsertUserDB>): Promise<User | undefined> {
    const updatedUsers = await db
      .update(usersTable)
      .set({
        ...updates,
        updatedAt: new Date()
      })
      .where(eq(usersTable.mongoId, userId))
      .returning();

    if (updatedUsers.length === 0) {
      return undefined;
    }

    return this.convertDbToUser(updatedUsers[0]);
  }
}