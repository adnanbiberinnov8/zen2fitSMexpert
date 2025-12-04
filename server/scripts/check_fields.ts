import mongoose from 'mongoose';

async function check() {
  await mongoose.connect(process.env.MONGODB_URI as string);
  const db = mongoose.connection.client.db('users');
  
  // Get a sample document from manual_raw_contacts
  const sample = await db.collection('manual_raw_contacts').findOne({});
  console.log('📋 Actual field names in manual_raw_contacts:');
  console.log(JSON.stringify(Object.keys(sample || {}), null, 2));
  
  // Also check the _airbyte_data structure if present
  if (sample && sample._airbyte_data) {
    console.log('\n📋 Fields inside _airbyte_data:');
    console.log(JSON.stringify(Object.keys(sample._airbyte_data), null, 2));
  }
  
  // Print a sample to see exact field casing
  console.log('\n📄 Sample document (first 10 fields):');
  const keys = Object.keys(sample || {}).slice(0, 15);
  const partialSample: any = {};
  for (const key of keys) {
    partialSample[key] = sample?.[key];
  }
  console.log(JSON.stringify(partialSample, null, 2));
  
  await mongoose.disconnect();
  process.exit(0);
}

check().catch(console.error);
