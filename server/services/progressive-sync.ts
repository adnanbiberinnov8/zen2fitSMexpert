import { db } from "../db";
import { usersTable } from "@shared/schema";
import { airbyteContactService } from "./airbyte-adapter";
import { eq, sql, count } from "drizzle-orm";

export class ProgressiveSyncService {
  private isRunning = false;
  private syncProgress = {
    totalSynced: 0,
    totalSkipped: 0,
    totalErrors: 0,
    currentBatch: 0,
    lastSuccessfulSkip: 0,
    status: 'idle' as 'idle' | 'running' | 'paused' | 'completed'
  };

  async startProgressiveSync(initialBatchSize = 10): Promise<{
    success: boolean;
    message: string;
    progress: typeof this.syncProgress;
  }> {
    if (this.isRunning) {
      return {
        success: false,
        message: 'Sync is already running',
        progress: this.syncProgress
      };
    }

    this.isRunning = true;
    this.syncProgress.status = 'running';
    console.log('🚀 Starting progressive sync with enriched profile data...');

    try {
      // Start background sync process
      this.runProgressiveSync(initialBatchSize).catch((error: any) => {
        console.error('Progressive sync error:', error);
        this.isRunning = false;
        this.syncProgress.status = 'paused';
      });

      return {
        success: true,
        message: 'Progressive sync started successfully',
        progress: this.syncProgress
      };
    } catch (error) {
      this.isRunning = false;
      this.syncProgress.status = 'idle';
      return {
        success: false,
        message: `Failed to start sync: ${(error as Error).message}`,
        progress: this.syncProgress
      };
    }
  }

  private async runProgressiveSync(batchSize: number) {
    let skip = this.syncProgress.lastSuccessfulSkip;
    let consecutiveFailures = 0;
    const maxConsecutiveFailures = 5;

    while (this.isRunning && consecutiveFailures < maxConsecutiveFailures) {
      this.syncProgress.currentBatch++;
      console.log(`\n📦 Progressive Sync - Batch ${this.syncProgress.currentBatch} (skip: ${skip})`);

      try {
        // Try with very small batch size for stability
        const currentBatchSize = Math.max(3, Math.min(batchSize, 10)); 
        console.log(`Loading ${currentBatchSize} enriched users from MongoDB...`);
        
        const enrichedUsers = await airbyteContactService.getEnrichedUsers(currentBatchSize, skip);

        if (!enrichedUsers || enrichedUsers.length === 0) {
          console.log('✅ No more users found - sync completed!');
          this.syncProgress.status = 'completed';
          break;
        }

        console.log(`📝 Processing ${enrichedUsers.length} users for PostgreSQL sync`);

        // Process each user individually to avoid bulk operation issues
        let batchSynced = 0;
        let batchErrors = 0;

        for (const user of enrichedUsers) {
          try {
            if (!user._id) {
              this.syncProgress.totalSkipped++;
              continue;
            }

            const cleanId = user._id.toString().replace(/^"|"$/g, '');

            // Check if user exists
            const existingUser = await db
              .select({ mongoId: usersTable.mongoId })
              .from(usersTable)
              .where(eq(usersTable.mongoId, cleanId))
              .limit(1);

            const userDbData = {
              mongoId: cleanId,
              username: user.username || user.email?.split('@')[0] || 'unknown',
              email: user.email || '',
              firstName: user.firstName || null,
              lastName: user.lastName || null,
              phone: user.phone || null,
              dateOfBirth: user.dateOfBirth || null,
              address: user.address || null,
              preferences: user.preferences || null,
              profile: user.profile || null,
              metadata: user.metadata || null,
              rawSFData: user.rawSFData || null,
              syncedAt: new Date()
            };

            if (existingUser.length > 0) {
              await db
                .update(usersTable)
                .set({ ...userDbData, updatedAt: new Date() })
                .where(eq(usersTable.mongoId, cleanId));
            } else {
              await db.insert(usersTable).values(userDbData);
            }

            batchSynced++;
            this.syncProgress.totalSynced++;

            // Log enriched data samples
            if (user.firstName || user.lastName || user.phone) {
              console.log(`✅ Synced enriched user: ${user.firstName} ${user.lastName} (${user.phone})`);
            }

          } catch (userError) {
            console.error(`❌ Error syncing user ${user._id}:`, (userError as Error).message);
            batchErrors++;
            this.syncProgress.totalErrors++;
          }
        }

        console.log(`✅ Batch ${this.syncProgress.currentBatch} completed: ${batchSynced} synced, ${batchErrors} errors`);
        
        // Update successful progress
        skip += enrichedUsers.length;
        this.syncProgress.lastSuccessfulSkip = skip;
        consecutiveFailures = 0;

        // Short pause between batches to prevent overwhelming MongoDB
        await new Promise(resolve => setTimeout(resolve, 1000));

      } catch (error) {
        consecutiveFailures++;
        console.error(`❌ Batch ${this.syncProgress.currentBatch} failed (attempt ${consecutiveFailures}/${maxConsecutiveFailures}):`, (error as Error).message);
        
        if (consecutiveFailures < maxConsecutiveFailures) {
          console.log(`⏳ Retrying after 5 seconds...`);
          await new Promise(resolve => setTimeout(resolve, 5000));
          // Try smaller batch size on retry
          batchSize = Math.max(2, Math.floor(batchSize / 2));
        }
      }
    }

    this.isRunning = false;
    
    if (consecutiveFailures >= maxConsecutiveFailures) {
      this.syncProgress.status = 'paused';
      console.log(`⏸️ Sync paused after ${maxConsecutiveFailures} consecutive failures`);
    } else {
      this.syncProgress.status = 'completed';
      console.log('🎉 Progressive sync completed successfully!');
    }

    console.log(`\n📊 Final Results:
    - Total Synced: ${this.syncProgress.totalSynced}
    - Total Skipped: ${this.syncProgress.totalSkipped}
    - Total Errors: ${this.syncProgress.totalErrors}
    - Batches Processed: ${this.syncProgress.currentBatch}
    `);
  }

  getProgress() {
    return this.syncProgress;
  }

  async stopSync() {
    this.isRunning = false;
    this.syncProgress.status = 'paused';
    console.log('🛑 Progressive sync stopped by user');
  }

  async resetProgress() {
    if (this.isRunning) {
      throw new Error('Cannot reset progress while sync is running');
    }
    
    this.syncProgress = {
      totalSynced: 0,
      totalSkipped: 0,
      totalErrors: 0,
      currentBatch: 0,
      lastSuccessfulSkip: 0,
      status: 'idle'
    };
    
    console.log('🔄 Progress reset successfully');
  }
}

export const progressiveSyncService = new ProgressiveSyncService();