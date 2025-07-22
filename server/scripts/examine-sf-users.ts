import { mongoose } from '../services/mongodb';

async function examineSfUsers() {
  try {
    // Connect to users database
    let MONGODB_URI = process.env.MONGODB_URI || '';
    const parts = MONGODB_URI.split('/');
    if (parts.length > 3) {
      parts[parts.length - 1] = 'users' + (parts[parts.length - 1].includes('?') ? '?' + parts[parts.length - 1].split('?')[1] : '');
      MONGODB_URI = parts.join('/');
    }
    
    await mongoose.connect(MONGODB_URI);
    
    console.log('Examining airbyte_raw_sf_users collection...');
    
    const sfUsersCollection = mongoose.connection.db.collection('airbyte_raw_sf_users');
    const count = await sfUsersCollection.countDocuments();
    
    console.log(`Found ${count} documents in airbyte_raw_sf_users`);
    
    if (count > 0) {
      const sample = await sfUsersCollection.findOne();
      
      console.log('\n=== Sample document structure ===');
      console.log(JSON.stringify(sample, null, 2));
      
      if (sample && sample._airbyte_data) {
        console.log('\n=== _airbyte_data fields ===');
        const data = sample._airbyte_data;
        Object.keys(data).forEach(key => {
          const value = data[key];
          const type = Array.isArray(value) ? `array[${value.length}]` : typeof value;
          console.log(`- ${key}: ${type} = ${JSON.stringify(value).substring(0, 100)}`);
        });
        
        // Show a few more samples
        console.log('\n=== First 5 user samples ===');
        const samples = await sfUsersCollection.find({}).limit(5).toArray();
        samples.forEach((doc, idx) => {
          if (doc._airbyte_data) {
            const data = doc._airbyte_data;
            console.log(`User ${idx + 1}:`);
            console.log(`  Email: ${data.email || data.Email || 'N/A'}`);
            console.log(`  Name: ${data.firstName || data.FirstName || data.name || 'N/A'} ${data.lastName || data.LastName || ''}`);
            console.log(`  ID: ${data.id || data.Id || data._id || 'N/A'}`);
            console.log(`  Fields: ${Object.keys(data).slice(0, 10).join(', ')}`);
            console.log('');
          }
        });
      }
    } else {
      console.log('Collection is empty or does not exist');
    }
    
    await mongoose.disconnect();
    console.log('Examination complete.');
    
  } catch (error) {
    console.error('Error examining sf_users data:', error);
  }
}

examineSfUsers();