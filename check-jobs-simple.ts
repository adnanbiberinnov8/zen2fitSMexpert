import mongoose from 'mongoose';

async function checkJobs() {
  try {
    await mongoose.connect(process.env.MONGODB_URI!);
    
    const SystemJob = mongoose.model('SystemJob', new mongoose.Schema({}, { strict: false, collection: 'systemjobs' }));
    
    console.log('\n📊 Recent SystemJobs:\n');
    const jobs = await SystemJob.find({})
      .sort({ createdAt: -1 })
      .limit(5)
      .lean();
    
    for (const job of jobs) {
      console.log(`\nJob: ${job._id}`);
      console.log(`  Type: ${job.type}`);
      console.log(`  Status: ${job.status}`);
      console.log(`  Progress: ${job.progress || 0}%`);
      console.log(`  Created: ${job.createdAt}`);
      console.log(`  Started: ${job.startedAt || 'N/A'}`);
      console.log(`  Completed: ${job.completedAt || 'N/A'}`);
      
      if (job.status === 'running') {
        const now = new Date();
        const started = new Date(job.startedAt);
        const minutesRunning = (now.getTime() - started.getTime()) / 60000;
        console.log(`  ⚠️  RUNNING FOR ${minutesRunning.toFixed(1)} MINUTES`);
      }
      
      if (job.logs && job.logs.length > 0) {
        console.log(`  Last log: ${job.logs[job.logs.length - 1].message}`);
      }
      
      if (job.error) {
        console.log(`  ❌ Error: ${job.error}`);
      }
    }
    
    await mongoose.disconnect();
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  }
}

checkJobs();
