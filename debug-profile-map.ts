import { MongoClient } from 'mongodb';

async function debugProfileMap() {
  const client = new MongoClient(process.env.MONGODB_URI!);
  await client.connect();
  
  const usersDb = client.db('users');
  
  console.log('\n🔍 DEBUGGING PROFILE_MAP...\n');
  
  // Sample profile_map document
  const sample = await usersDb.collection('profile_map').findOne();
  console.log('Sample profile_map document:');
  console.log(JSON.stringify(sample, null, 2));
  
  // Check if there are ANY documents with normalizedEmail
  const withEmailCount = await usersDb.collection('profile_map').countDocuments({
    normalizedEmail: { $exists: true, $ne: '' }
  });
  console.log(`\n✅ Documents with normalizedEmail: ${withEmailCount}`);
  
  await client.close();
}

debugProfileMap().catch(console.error);
