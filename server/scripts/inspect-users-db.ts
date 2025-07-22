import { mongoose } from '../services/mongodb';

async function inspectUsersDatabase() {
  try {
    // Connect directly to the 'users' database
    let MONGODB_URI = process.env.MONGODB_URI || '';
    
    // Modify URI to point to 'users' database
    const parts = MONGODB_URI.split('/');
    if (parts.length > 3) {
      parts[parts.length - 1] = 'users' + (parts[parts.length - 1].includes('?') ? '?' + parts[parts.length - 1].split('?')[1] : '');
      MONGODB_URI = parts.join('/');
    }
    
    await mongoose.connect(MONGODB_URI);
    
    console.log('Connected to users database. Inspecting collections...');
    console.log('Current database name:', mongoose.connection.db.databaseName);
    
    // List all collections in users database
    const collections = await mongoose.connection.db.listCollections().toArray();
    console.log(`\nCollections in users database:`);
    collections.forEach(col => {
      console.log(`- ${col.name}`);
    });
    
    // Check each collection for data
    for (const col of collections) {
      try {
        const collection = mongoose.connection.db.collection(col.name);
        const count = await collection.countDocuments();
        
        if (count > 0) {
          console.log(`\n--- Collection: ${col.name} (${count} documents) ---`);
          
          // Get a sample document
          const sample = await collection.findOne();
          console.log('Sample document structure:');
          if (sample) {
            Object.keys(sample).forEach(key => {
              const value = sample[key];
              const type = Array.isArray(value) ? `array[${value.length}]` : typeof value;
              console.log(`- ${key}: ${type}`);
            });
            
            // Show first few documents if it looks like user data
            if (sample.user_name || sample.email || sample.username) {
              console.log('\nFirst few user records:');
              const samples = await collection.find({}).limit(3).toArray();
              samples.forEach((doc, idx) => {
                console.log(`${idx + 1}. ${doc.user_name || doc.username || doc.email || doc._id}`);
              });
            }
          }
        }
      } catch (error) {
        console.log(`Error checking collection ${col.name}:`, error.message);
      }
    }
    
    await mongoose.disconnect();
    console.log('\nInspection complete.');
    
  } catch (error) {
    console.error('Error inspecting users database:', error);
  }
}

inspectUsersDatabase();