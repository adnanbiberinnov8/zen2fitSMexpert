import { mongoose } from '../services/mongodb';

async function examineManualContacts() {
  try {
    // Connect to users database
    let MONGODB_URI = process.env.MONGODB_URI || '';
    const parts = MONGODB_URI.split('/');
    if (parts.length > 3) {
      parts[parts.length - 1] = 'users' + (parts[parts.length - 1].includes('?') ? '?' + parts[parts.length - 1].split('?')[1] : '');
      MONGODB_URI = parts.join('/');
    }
    
    await mongoose.connect(MONGODB_URI);
    
    console.log('Examining manual_raw_contacts collection...');
    
    const manualContactsCollection = mongoose.connection.db.collection('manual_raw_contacts');
    const count = await manualContactsCollection.countDocuments();
    
    console.log(`Found ${count} documents in manual_raw_contacts`);
    
    if (count > 0) {
      const sample = await manualContactsCollection.findOne();
      
      console.log('\n=== Sample manual contact structure ===');
      console.log(JSON.stringify(sample, null, 2));
      
      // Show a few more samples
      console.log('\n=== First 5 manual contact samples ===');
      const samples = await manualContactsCollection.find({}).limit(5).toArray();
      samples.forEach((doc, idx) => {
        console.log(`Contact ${idx + 1}:`);
        console.log(`  Email: ${doc.Email || doc.email || 'N/A'}`);
        console.log(`  Name: ${doc['First Name'] || doc.firstName || ''} ${doc['Last Name'] || doc.lastName || ''}`);
        console.log(`  Phone: ${doc['Phone Number'] || doc.phone || 'N/A'}`);
        console.log(`  Created: ${doc['Date Created'] || doc.dateCreated || 'N/A'}`);
        console.log(`  Fields: ${Object.keys(doc).slice(0, 10).join(', ')}`);
        console.log('');
      });
    } else {
      console.log('Collection is empty or does not exist');
    }
    
    await mongoose.disconnect();
    console.log('Examination complete.');
    
  } catch (error) {
    console.error('Error examining manual contacts data:', error);
  }
}

examineManualContacts();