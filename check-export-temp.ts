import mongoose from 'mongoose';

async function checkCollections() {
  const MONGODB_URI = process.env.MONGODB_URI;
  
  if (!MONGODB_URI) {
    console.log('No MONGODB_URI env var');
    return;
  }
  
  await mongoose.connect(MONGODB_URI);
  
  // List all collections
  const collections = await mongoose.connection.db.listCollections().toArray();
  console.log('=== Collections ===');
  collections.forEach(c => console.log(c.name));
  
  // Try to find export jobs with different collection names
  const possibleNames = ['exportjobs', 'ExportJob', 'ExportJobs', 'export_jobs'];
  
  for (const name of possibleNames) {
    try {
      const count = await mongoose.connection.db.collection(name).countDocuments();
      console.log(`\nCollection '${name}': ${count} documents`);
    } catch (e) {
      // Collection doesn't exist
    }
  }
  
  await mongoose.disconnect();
}

checkCollections().catch(console.error);
