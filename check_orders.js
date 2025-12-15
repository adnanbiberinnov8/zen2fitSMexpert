const { MongoClient } = require('mongodb');

async function check() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db('users');
  
  // Check orders collection
  const ordersCount = await db.collection('orders').countDocuments();
  console.log(`\n📦 Orders collection: ${ordersCount} documents`);
  
  if (ordersCount > 0) {
    const sample = await db.collection('orders').findOne();
    console.log('Sample order:', JSON.stringify(sample, null, 2).substring(0, 500));
  }
  
  // Check users with activity.totalPurchases > 0
  const usersWithPurchases = await db.collection('all_users_v2').countDocuments({
    'activity.totalPurchases': { $gt: 0 }
  });
  console.log(`\n👥 Users with activity.totalPurchases > 0: ${usersWithPurchases}`);
  
  // Check users with any activity field
  const usersWithActivity = await db.collection('all_users_v2').countDocuments({
    'activity': { $exists: true }
  });
  console.log(`👥 Users with activity field: ${usersWithActivity}`);
  
  // Sample user to see activity structure
  const sampleUser = await db.collection('all_users_v2').findOne(
    { 'activity.totalPurchases': { $gt: 0 } }
  );
  if (sampleUser) {
    console.log('\nSample user activity:', JSON.stringify(sampleUser.activity, null, 2));
  } else {
    // Get any user to see structure
    const anyUser = await db.collection('all_users_v2').findOne();
    console.log('\nAny user activity:', anyUser?.activity ? JSON.stringify(anyUser.activity, null, 2) : 'No activity field');
  }
  
  await client.close();
}

check().catch(console.error);
