import mongoose from 'mongoose';
import { ExportJob } from './models/ExportJob';

async function getAllRecentJobs() {
  try {
    await mongoose.connect(process.env.MONGODB_URI || '');
    console.log('✅ Connected to MongoDB');
    
    // Get all recent jobs (last 20), especially looking for retry jobs
    const jobs = await ExportJob.find()
      .sort({ createdAt: -1 })
      .limit(20);
    
    console.log(`\n📊 Last ${jobs.length} export jobs:\n`);
    
    jobs.forEach((job, idx) => {
      console.log(`${idx + 1}. Job ID: ${job._id}`);
      console.log(`   Segment: ${job.segmentName}`);
      console.log(`   Status: ${job.status}`);
      console.log(`   Total: ${job.totalContacts}, Processed: ${job.processedContacts}`);
      console.log(`   Successful: ${job.successfulContacts}, Failed: ${job.failedContacts}`);
      console.log(`   Progress: ${job.progress}%`);
      console.log(`   Created: ${job.createdAt}`);
      console.log('');
    });
    
    // Find job with failures
    const jobWithFailures = jobs.find(j => j.failedContacts > 0);
    
    if (jobWithFailures) {
      console.log('\n🔍 Detailed view of job with failures:');
      console.log('Job ID:', jobWithFailures._id);
      console.log('Segment:', jobWithFailures.segmentName);
      console.log('Status:', jobWithFailures.status);
      console.log('Failed Contacts:', jobWithFailures.failedContacts);
      
      console.log('\n📝 Last 20 log entries:');
      const lastLogs = jobWithFailures.logs.slice(-20);
      lastLogs.forEach((log: any) => {
        const icon = log.level === 'error' ? '❌' : log.level === 'warning' ? '⚠️' : log.level === 'success' ? '✅' : 'ℹ️';
        console.log(`${icon} [${log.level.toUpperCase()}] ${log.message}`);
        if (log.error) {
          console.log(`   Error details: ${log.error.substring(0, 200)}`);
        }
      });
      
      console.log('\n❌ Failed Contact Details (first 15):');
      const failedContacts = jobWithFailures.failedContactDetails.slice(0, 15);
      failedContacts.forEach((fc: any, idx: number) => {
        console.log(`${idx + 1}. ${fc.email} (${fc.userId}) - ${fc.error}`);
      });
      
      if (jobWithFailures.failedContactDetails.length > 15) {
        console.log(`   ... and ${jobWithFailures.failedContactDetails.length - 15} more failed contacts`);
      }
    }
    
    await mongoose.disconnect();
  } catch (error: any) {
    console.error('❌ Error:', error.message);
    console.error(error.stack);
    process.exit(1);
  }
}

getAllRecentJobs();
