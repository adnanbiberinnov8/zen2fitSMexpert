import mongoose from 'mongoose';
import { UnknownUser } from '../server/models/UnknownUser';

async function check() {
  await mongoose.connect(process.env.MONGODB_URI as string);
  
  const users = await UnknownUser.find({}).lean();
  console.log('Unknown users in DB:');
  users.forEach(u => {
    console.log(`  - email: ${u.email}, emailLower: ${u.emailLower}, source: ${u.source}`);
  });
  
  // Test query with specific emails
  const testEmails = ["bruno+testiram@innovate.si", "artur+testiram@m-point.si"];
  const found = await UnknownUser.find({ emailLower: { $in: testEmails } }).lean();
  console.log('\nQuery for test emails found:', found.length);
  
  await mongoose.disconnect();
}

check().catch(console.error);
