import { User } from '../models/User';
import { AirbyteContactService } from '../services/airbyte-adapter';
import { mongoose } from '../services/mongodb';

export async function syncSFUsersToDatabase(batchSize = 100, totalLimit = 1000): Promise<void> {
  console.log('Starting SF users sync to application database...');
  
  try {
    await mongoose.connect(process.env.MONGODB_URI!);
    
    const airbyteService = new AirbyteContactService();
    
    // Clear existing users from app database
    console.log('Clearing existing users...');
    await User.deleteMany({});
    
    let synced = 0;
    let skip = 0;
    
    while (synced < totalLimit) {
      const remainingUsers = totalLimit - synced;
      const currentBatchSize = Math.min(batchSize, remainingUsers);
      
      console.log(`Fetching batch ${Math.floor(skip / batchSize) + 1}: ${currentBatchSize} users (skip: ${skip})`);
      
      // Get enriched users from SF collections
      const sfUsers = await airbyteService.getAllUsers(currentBatchSize, skip);
      
      if (sfUsers.length === 0) {
        console.log('No more users found, ending sync');
        break;
      }
      
      // Transform SF users to app User model format
      const appUsers = sfUsers.map(sfUser => ({
        username: sfUser.username,
        email: sfUser.email,
        firstName: sfUser.firstName,
        lastName: sfUser.lastName,
        phone: sfUser.phone,
        dateOfBirth: sfUser.dateOfBirth,
        address: sfUser.address,
        preferences: sfUser.preferences,
        // Store original SF data for reference
        metadata: {
          originalSFId: sfUser._id,
          syncedAt: new Date(),
          source: sfUser.rawData?.source || 'sf_enriched_sync'
        }
      }));
      
      // Bulk insert to app database
      await User.insertMany(appUsers);
      
      synced += sfUsers.length;
      skip += currentBatchSize;
      
      console.log(`Synced ${synced} users so far...`);
      
      // Small delay to prevent overwhelming the database
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    
    console.log(`✅ Sync completed! ${synced} SF users saved to application database`);
    
  } catch (error) {
    console.error('❌ Error syncing SF users:', error);
    throw error;
  }
}