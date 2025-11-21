import { MongoClient } from 'mongodb';

async function investigate() {
  const client = new MongoClient(process.env.MONGODB_URI!);
  await client.connect();
  
  const adminDb = client.db('cdp_admin');
  const usersDb = client.db('users');
  
  console.log('\n📊 INVESTIGATING STUCK JOB...\n');
  
  // Check SystemJobs
  console.log('1️⃣ SystemJobs collection:');
  const jobCount = await adminDb.collection('systemjobs').countDocuments();
  console.log(`   Total jobs: ${jobCount}`);
  
  if (jobCount > 0) {
    const recentJobs = await adminDb.collection('systemjobs')
      .find({})
      .sort({ createdAt: -1 })
      .limit(3)
      .toArray();
    
    for (const job of recentJobs) {
      console.log(`\n   Job ${job._id}:`);
      console.log(`     Type: ${job.type}`);
      console.log(`     Status: ${job.status}`);
      console.log(`     Progress: ${job.progress || 0}%`);
      console.log(`     Created: ${job.createdAt}`);
      
      if (job.status === 'running') {
        const now = new Date();
        const started = new Date(job.startedAt);
        const mins = (now.getTime() - started.getTime()) / 60000;
        console.log(`     ⚠️  RUNNING FOR ${mins.toFixed(1)} MINUTES`);
        
        if (job.logs && job.logs.length > 0) {
          console.log(`     Last 5 logs:`);
          job.logs.slice(-5).forEach((log: any) => {
            console.log(`       [${new Date(log.timestamp).toLocaleTimeString()}] ${log.message}`);
          });
        }
      }
    }
  }
  
  // Check all_users_v2
  console.log('\n2️⃣ all_users_v2 collection:');
  const allUsersCount = await usersDb.collection('all_users_v2').countDocuments();
  console.log(`   Total documents: ${allUsersCount}`);
  
  const userTypeDistribution = await usersDb.collection('all_users_v2')
    .aggregate([
      { $group: { _id: '$userType', count: { $sum: 1 } } },
      { $sort: { _id: 1 } }
    ])
    .toArray();
  
  console.log('   Distribution:', userTypeDistribution);
  
  // Check profile_map
  console.log('\n3️⃣ profile_map collection:');
  const profileMapCount = await usersDb.collection('profile_map').countDocuments();
  console.log(`   Total documents: ${profileMapCount}`);
  
  const withEmail = await usersDb.collection('profile_map').countDocuments({
    normalizedEmail: { $exists: true, $ne: '' }
  });
  console.log(`   With valid email: ${withEmail}`);
  
  // Sample a few emails
  const sampleProfiles = await usersDb.collection('profile_map')
    .find({ normalizedEmail: { $ne: '' } })
    .limit(3)
    .toArray();
  
  if (sampleProfiles.length > 0) {
    console.log('   Sample emails:', sampleProfiles.map((p: any) => p.normalizedEmail));
  }
  
  await client.close();
}

investigate().catch(console.error);
