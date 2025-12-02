import mongoose from 'mongoose';

async function investigate() {
  await mongoose.connect(process.env.MONGODB_URI!);
  
  const usersDB = mongoose.connection.useDb('users');
  
  // Check the source data for newer users
  console.log('=== Checking source data (airbyte_raw_sf_users) for recent users ===');
  
  const sourceCollection = usersDB.collection('airbyte_raw_sf_users');
  
  // Check latest creation dates in source
  const latestInSource = await sourceCollection.find({})
    .sort({ '_airbyte_data.creation_date': -1 })
    .limit(10)
    .toArray();
  
  console.log('Latest creation dates in source data:');
  for (const user of latestInSource) {
    console.log(`  - ${user._airbyte_data?.creation_date} - ${user._airbyte_data?.email}`);
  }
  
  // Count users in date range in source
  const usersInRangeSource = await sourceCollection.countDocuments({
    '_airbyte_data.creation_date': {
      $gte: '2025-11-28',
      $lte: '2025-12-02'
    }
  });
  console.log('\nUsers in source with creation_date 2025-11-28 to 2025-12-02:', usersInRangeSource);
  
  // Count ALL users after Nov 25
  const usersAfterNov25 = await sourceCollection.countDocuments({
    '_airbyte_data.creation_date': { $gt: '2025-11-25' }
  });
  console.log('Users in source created after 2025-11-25:', usersAfterNov25);
  
  // Total in source
  const totalSource = await sourceCollection.countDocuments();
  console.log('Total users in source:', totalSource);
  
  // Total in all_users_v2
  const totalAllUsers = await usersDB.collection('all_users_v2').countDocuments();
  console.log('Total users in all_users_v2:', totalAllUsers);
  
  console.log('\n*** CONCLUSION: all_users_v2 needs to be regenerated to include new users ***');
  
  await mongoose.disconnect();
}

investigate().catch(console.error);
