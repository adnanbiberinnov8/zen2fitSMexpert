import { MongoClient } from 'mongodb';
import mongoose from 'mongoose';

async function checkJobStatus() {
  const mongooseUri = process.env.MONGODB_URI!;
  await mongoose.connect(mongooseUri);
  
  const client = new MongoClient(mongooseUri);
  await client.connect();
  
  const db = client.db('cdp_admin');
  
  console.log('\n📊 Checking SystemJob status...\n');
  
  // Find all jobs sorted by createdAt desc
  const jobs = await db.collection('systemjobs')
    .find({})
    .sort({ createdAt: -1 })
    .limit(5)
    .toArray();
  
  jobs.forEach((job, i) => {
    console.log(`\n${i + 1}. Job ${job._id}`);
    console.log(`   Type: ${job.type}`);
    console.log(`   Status: ${job.status}`);
    console.log(`   Progress: ${job.progress || 0}%`);
    console.log(`   Created: ${job.createdAt}`);
    console.log(`   Started: ${job.startedAt || 'N/A'}`);
    console.log(`   Completed: ${job.completedAt || 'N/A'}`);
    if (job.error) {
      console.log(`   Error: ${job.error}`);
    }
    if (job.metrics) {
      console.log(`   Metrics:`, JSON.stringify(job.metrics, null, 2).substring(0, 300));
    }
    if (job.logs && job.logs.length > 0) {
      console.log(`   Last 3 logs:`);
      job.logs.slice(-3).forEach((log: any) => {
        console.log(`     [${log.timestamp}] ${log.message}`);
      });
    }
  });
  
  // Check if there's a running job
  const runningJob = await db.collection('systemjobs').findOne({ status: 'running' });
  if (runningJob) {
    console.log('\n⚠️  RUNNING JOB DETECTED:');
    console.log(`   Started: ${runningJob.startedAt}`);
    const now = new Date();
    const started = new Date(runningJob.startedAt);
    const minutesRunning = (now.getTime() - started.getTime()) / 60000;
    console.log(`   Running for: ${minutesRunning.toFixed(2)} minutes`);
  }
  
  await client.close();
  await mongoose.disconnect();
}

checkJobStatus().catch(console.error);
