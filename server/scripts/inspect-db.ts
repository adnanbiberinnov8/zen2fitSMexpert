import { connectToMongoDB, mongoose } from '../services/mongodb';

async function inspectDatabase() {
  try {
    await connectToMongoDB();
    
    console.log('Connected to MongoDB. Inspecting database...');
    console.log('Current database name:', mongoose.connection.db.databaseName);
    
    // List all databases
    const admin = mongoose.connection.db.admin();
    const databases = await admin.listDatabases();
    console.log('\nAvailable databases:');
    databases.databases.forEach(db => {
      console.log(`- ${db.name} (${(db.sizeOnDisk / 1024 / 1024).toFixed(2)} MB)`);
    });
    
    // List all collections in current database
    const collections = await mongoose.connection.db.listCollections().toArray();
    console.log(`\nCollections in current database (${mongoose.connection.db.databaseName}):`);
    collections.forEach(col => {
      console.log(`- ${col.name}`);
    });
    
    // Check all collections for data
    const allCollectionNames = collections.map(col => col.name);
    
    for (const collectionName of allCollectionNames) {
      try {
        const collection = mongoose.connection.db.collection(collectionName);
        const count = await collection.countDocuments();
        
        if (count > 0) {
          console.log(`\n--- Collection: ${collectionName} (${count} documents) ---`);
          
          // Get a sample document
          const sample = await collection.findOne();
          console.log('Sample document:');
          console.log(JSON.stringify(sample, null, 2));
          
          // Show the structure
          if (sample) {
            console.log('\nFields available:');
            Object.keys(sample).forEach(key => {
              console.log(`- ${key}: ${typeof sample[key]}`);
            });
          }
        }
      } catch (error) {
        // Collection doesn't exist, continue
      }
    }
    
    await mongoose.disconnect();
    console.log('\nInspection complete.');
    
  } catch (error) {
    console.error('Error inspecting database:', error);
  }
}

inspectDatabase();