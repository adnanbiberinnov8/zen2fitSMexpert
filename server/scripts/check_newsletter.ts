import mongoose from 'mongoose';

async function check() {
  await mongoose.connect(process.env.MONGODB_URI as string);
  
  // Switch to the 'users' database explicitly
  const db = mongoose.connection.client.db('users');
  
  // Check manual_raw_contacts count and sample
  const rawCount = await db.collection('manual_raw_contacts').countDocuments();
  console.log('📊 manual_raw_contacts total count:', rawCount);
  
  // Get sample documents to see field structure
  const samples = await db.collection('manual_raw_contacts').find({}).limit(3).toArray();
  console.log('\n📋 Sample document fields:', Object.keys(samples[0] || {}));
  console.log('\n📄 Sample documents:');
  for (const sample of samples) {
    console.log(JSON.stringify(sample, null, 2));
    console.log('---');
  }
  
  // Check all_users_newsletter count
  const newsletterCount = await db.collection('all_users_newsletter').countDocuments();
  console.log('\n📊 all_users_newsletter count:', newsletterCount);
  
  // Check duplicates skipped info
  const loyaltyCount = await db.collection('all_users_v2').countDocuments({ userType: 'loyalty' });
  console.log('📊 all_users_v2 loyalty count:', loyaltyCount);
  
  // Check if there are emails in both
  const nlSample = await db.collection('all_users_newsletter').findOne({});
  console.log('\n📋 Newsletter collection sample fields:', nlSample ? Object.keys(nlSample) : 'empty');
  if (nlSample) {
    console.log('📄 Newsletter sample:');
    console.log(JSON.stringify(nlSample, null, 2));
  }
  
  await mongoose.disconnect();
  process.exit(0);
}

check().catch(console.error);
