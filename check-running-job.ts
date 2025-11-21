import mongoose from 'mongoose';

async function checkRunningJob() {
  await mongoose.connect(process.env.MONGODB_URI!);
  
  const SystemJob = mongoose.model('SystemJob', new mongoose.Schema({}, { strict: false, collection: 'systemjobs' }));
  
  console.log('\n📊 Checking running SystemJob...\n');
  
  // Find running jobs
  const runningJobs = await SystemJob.find({ status: 'running' })
    .sort({ createdAt: -1 })
    .limit(5)
    .lean();
  
  if (runningJobs.length === 0) {
    console.log('❌ No running jobs found');
    
    // Check recent jobs
    const recentJobs = await SystemJob.find({})
      .sort({ createdAt: -1 })
      .limit(3)
      .lean();
    
    console.log('\nMost recent jobs:');
    recentJobs.forEach((job, i) => {
      console.log(`${i + 1}. ${job.type} - Status: ${job.status}`);
      console.log(`   Created: ${job.createdAt}`);
      console.log(`   Progress: ${job.progress || 0}%`);
    });
  } else {
    for (const job of runningJobs) {
      console.log(`Running Job: ${job._id}`);
      console.log(`  Type: ${job.type}`);
      console.log(`  Status: ${job.status}`);
      console.log(`  Progress: ${job.progress || 0}%`);
      console.log(`  Started: ${job.startedAt}`);
      
      const now = new Date();
      const started = new Date(job.startedAt);
      const minutesRunning = (now.getTime() - started.getTime()) / 60000;
      console.log(`  Running for: ${minutesRunning.toFixed(1)} minutes`);
      
      if (job.logs && job.logs.length > 0) {
        console.log(`\n  Last 10 logs:`);
        job.logs.slice(-10).forEach((log: any) => {
          const time = new Date(log.timestamp).toLocaleTimeString();
          console.log(`    [${time}] ${log.message}`);
        });
      } else {
        console.log(`  ⚠️  No logs yet!`);
      }
      
      if (job.error) {
        console.log(`\n  ❌ Error: ${job.error}`);
      }
    }
  }
  
  await mongoose.disconnect();
}

checkRunningJob().catch(console.error);
