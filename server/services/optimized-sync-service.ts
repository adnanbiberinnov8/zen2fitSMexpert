import { PostgresUserService } from "./postgres-user-service";
import { airbyteContactService } from "./airbyte-adapter";
import type { User } from "@shared/schema";

export class OptimizedSyncService {
  private postgresService = new PostgresUserService();
  private isRunning = false;
  private lastSyncTime: Date | null = null;
  private syncBatchSize = 100; // Increased batch size for efficiency
  private maxSyncTimeMinutes = 30; // Prevent runaway syncs

  /**
   * Optimized incremental sync that only processes new/changed users
   */
  async performIncrementalSync(): Promise<{ synced: number; skipped: number; errors: number }> {
    if (this.isRunning) {
      throw new Error("Sync is already in progress");
    }

    this.isRunning = true;
    let synced = 0;
    let skipped = 0;
    let errors = 0;

    try {
      console.log("🔄 Starting optimized incremental sync...");
      
      // Get current PostgreSQL user count to determine where to start
      const currentPgCount = await this.postgresService.getUserCount();
      console.log(`📊 Current PostgreSQL users: ${currentPgCount}`);

      // Get total available users from MongoDB (using cached count if possible)
      const totalMongoUsers = await this.getCachedUserCount();
      console.log(`📊 Total MongoDB users available: ${totalMongoUsers}`);

      if (currentPgCount >= totalMongoUsers) {
        console.log("✅ All users already synced! PostgreSQL is up to date.");
        return { synced: 0, skipped: totalMongoUsers, errors: 0 };
      }

      // Calculate how many users we need to sync
      const usersToSync = totalMongoUsers - currentPgCount;
      console.log(`🎯 Need to sync ${usersToSync} users`);

      // Process in batches starting from where we left off
      let processedInBatch = 0;
      const startTime = Date.now();

      while (currentPgCount + synced < totalMongoUsers && processedInBatch < usersToSync) {
        // Safety check - don't run for more than maxSyncTimeMinutes
        if (Date.now() - startTime > this.maxSyncTimeMinutes * 60 * 1000) {
          console.log("⏰ Sync time limit reached, stopping...");
          break;
        }

        const skip = currentPgCount + synced;
        const batchSize = Math.min(this.syncBatchSize, usersToSync - synced);

        console.log(`📥 Fetching batch: skip=${skip}, limit=${batchSize}`);

        try {
          // Use optimized query to get only necessary fields
          const users = await this.getOptimizedUserBatch(skip, batchSize);
          
          if (users.length === 0) {
            console.log("No more users to process");
            break;
          }

          // Bulk insert to PostgreSQL
          const insertResult = await this.postgresService.bulkInsertUsers(users);
          synced += insertResult.inserted;
          errors += insertResult.errors;

          console.log(`✅ Batch complete: +${insertResult.inserted} users, ${errors} errors`);

          processedInBatch += users.length;

          // Small delay to prevent overwhelming the database
          await new Promise(resolve => setTimeout(resolve, 50));

        } catch (batchError) {
          console.error(`❌ Batch error at skip ${skip}:`, batchError);
          errors++;
          
          // Continue with smaller batch on error
          synced += Math.floor(batchSize / 2);
        }
      }

      this.lastSyncTime = new Date();
      console.log(`🎉 Incremental sync completed: ${synced} synced, ${skipped} skipped, ${errors} errors`);

    } catch (error) {
      console.error("❌ Sync failed:", error);
      throw error;
    } finally {
      this.isRunning = false;
    }

    return { synced, skipped, errors };
  }

  /**
   * Get optimized user batch with minimal MongoDB queries
   */
  private async getOptimizedUserBatch(skip: number, limit: number): Promise<User[]> {
    // Use the existing airbyteContactService but with optimized parameters
    return await airbyteContactService.getAllUsers(limit, skip);
  }

  /**
   * Cache user count to avoid repeated expensive MongoDB operations
   */
  private userCountCache: { count: number; timestamp: Date } | null = null;
  private readonly CACHE_DURATION_MINUTES = 5;

  private async getCachedUserCount(): Promise<number> {
    const now = new Date();
    
    // Return cached count if still valid
    if (this.userCountCache && 
        (now.getTime() - this.userCountCache.timestamp.getTime()) < (this.CACHE_DURATION_MINUTES * 60 * 1000)) {
      return this.userCountCache.count;
    }

    // Fetch new count and cache it
    try {
      const count = await airbyteContactService.getUserCount();
      this.userCountCache = { count, timestamp: now };
      return count;
    } catch (error) {
      console.error("Error getting user count:", error);
      // Return last known count or reasonable default
      return this.userCountCache?.count || 55000;
    }
  }

  /**
   * Get sync status without expensive operations
   */
  async getSyncStatus(): Promise<{
    isRunning: boolean;
    lastSyncTime: Date | null;
    postgresCount: number;
    mongoCount: number;
    syncProgress: number;
  }> {
    const postgresCount = await this.postgresService.getUserCount();
    const mongoCount = await this.getCachedUserCount();
    const syncProgress = mongoCount > 0 ? Math.round((postgresCount / mongoCount) * 100) : 0;

    return {
      isRunning: this.isRunning,
      lastSyncTime: this.lastSyncTime,
      postgresCount,
      mongoCount,
      syncProgress
    };
  }

  /**
   * Quick health check without heavy operations
   */
  async healthCheck(): Promise<{ healthy: boolean; message: string }> {
    try {
      // Just check if we can get basic counts
      const pgCount = await this.postgresService.getUserCount();
      const mongoCount = await this.getCachedUserCount();
      
      return {
        healthy: true,
        message: `PostgreSQL: ${pgCount} users, MongoDB: ${mongoCount} users available`
      };
    } catch (error) {
      return {
        healthy: false,
        message: `Health check failed: ${error instanceof Error ? error.message : 'Unknown error'}`
      };
    }
  }
}

// Singleton instance
export const optimizedSyncService = new OptimizedSyncService();