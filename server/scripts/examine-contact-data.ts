import { mongoose } from '../services/mongodb';

async function examineContactData() {
  try {
    // Connect to users database
    let MONGODB_URI = process.env.MONGODB_URI || '';
    const parts = MONGODB_URI.split('/');
    if (parts.length > 3) {
      parts[parts.length - 1] = 'users' + (parts[parts.length - 1].includes('?') ? '?' + parts[parts.length - 1].split('?')[1] : '');
      MONGODB_URI = parts.join('/');
    }
    
    await mongoose.connect(MONGODB_URI);
    
    console.log('Examining contact data structure...');
    
    // Look at contacts collection first
    const contactsCollection = mongoose.connection.db.collection('airbyte_tmp_etd_contacts');
    const contactSample = await contactsCollection.findOne();
    
    if (contactSample && contactSample._airbyte_data) {
      console.log('\n=== Contact Data Structure ===');
      console.log('Full sample document:');
      console.log(JSON.stringify(contactSample, null, 2));
      
      console.log('\n=== Contact _airbyte_data fields ===');
      const data = contactSample._airbyte_data;
      Object.keys(data).forEach(key => {
        const value = data[key];
        const type = Array.isArray(value) ? `array[${value.length}]` : typeof value;
        console.log(`- ${key}: ${type} = ${JSON.stringify(value).substring(0, 100)}`);
      });
      
      // Show a few more samples
      console.log('\n=== More contact samples ===');
      const moreSamples = await contactsCollection.find({}).limit(5).toArray();
      moreSamples.forEach((doc, idx) => {
        if (doc._airbyte_data) {
          const data = doc._airbyte_data;
          console.log(`Contact ${idx + 1}:`);
          console.log(`  Email: ${data.email || 'N/A'}`);
          console.log(`  Name: ${data.first_name || data.name || 'N/A'} ${data.last_name || ''}`);
          console.log(`  ID: ${data.id || data._id || 'N/A'}`);
          console.log(`  Other fields: ${Object.keys(data).join(', ')}`);
        }
      });
    }
    
    // Also check other potential user collections
    const collections = await mongoose.connection.db.listCollections().toArray();
    const userCollections = collections.filter(col => 
      col.name.includes('contact') || 
      col.name.includes('user') || 
      col.name.includes('customer') ||
      col.name.includes('subscription')
    ).slice(0, 3); // Just check first 3 to avoid too much output
    
    for (const col of userCollections) {
      if (col.name !== 'airbyte_tmp_etd_contacts') {
        console.log(`\n=== Checking ${col.name} ===`);
        const collection = mongoose.connection.db.collection(col.name);
        const sample = await collection.findOne();
        if (sample && sample._airbyte_data) {
          const data = sample._airbyte_data;
          console.log('Available fields:', Object.keys(data).join(', '));
        }
      }
    }
    
    await mongoose.disconnect();
    console.log('\nData examination complete.');
    
  } catch (error) {
    console.error('Error examining contact data:', error);
  }
}

examineContactData();