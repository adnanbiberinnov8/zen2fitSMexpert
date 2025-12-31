import { CsvExportJob, ICsvExportJob } from '../models/CsvExportJob';
import { Segment } from '../models/Segment';
import { mongoSegmentationService } from './mongo-segmentation-service';
import { enhancedUserAggregationService } from './enhanced-user-aggregation-service';
import { validateAndFormatPhone } from './phone-validator';
import * as fs from 'fs';
import * as path from 'path';

const EXPORT_DIR = path.join(process.cwd(), 'exports');

if (!fs.existsSync(EXPORT_DIR)) {
  fs.mkdirSync(EXPORT_DIR, { recursive: true });
}

class CsvExportService {
  private addLog(job: ICsvExportJob, level: 'info' | 'success' | 'warning' | 'error', message: string) {
    job.logs.push({
      timestamp: new Date(),
      level,
      message
    });
  }

  async startSegmentExport(segmentId: string): Promise<ICsvExportJob> {
    const segment = await Segment.findById(segmentId);
    if (!segment) {
      throw new Error('Segment not found');
    }

    const job = new CsvExportJob({
      jobType: 'segment_csv',
      segmentId: segment._id.toString(),
      segmentName: segment.name,
      status: 'pending',
      totalUsers: 0,
      processedUsers: 0,
      progress: 0,
      logs: [{
        timestamp: new Date(),
        level: 'info',
        message: `CSV export job created for segment "${segment.name}"`
      }],
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000)
    });

    await job.save();

    this.processSegmentExport(job._id.toString()).catch(err => {
      console.error('Background CSV export failed:', err);
    });

    return job;
  }

  async startUsersExport(filters?: Record<string, any>): Promise<ICsvExportJob> {
    const job = new CsvExportJob({
      jobType: 'users_csv',
      filters,
      status: 'pending',
      totalUsers: 0,
      processedUsers: 0,
      progress: 0,
      logs: [{
        timestamp: new Date(),
        level: 'info',
        message: 'CSV export job created for users'
      }],
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000)
    });

    await job.save();

    this.processUsersExport(job._id.toString()).catch(err => {
      console.error('Background CSV export failed:', err);
    });

    return job;
  }

  private async processSegmentExport(jobId: string): Promise<void> {
    const job = await CsvExportJob.findById(jobId);
    if (!job) return;

    try {
      job.status = 'processing';
      job.startedAt = new Date();
      this.addLog(job, 'info', 'Starting CSV generation...');
      await job.save();

      const segment = await Segment.findById(job.segmentId);
      if (!segment) {
        throw new Error('Segment not found');
      }

      this.addLog(job, 'info', 'Recalculating segment to get latest users...');
      await job.save();

      const segmentResult = await mongoSegmentationService.calculateSegment(segment.rules || []);
      
      if (segmentResult.userIds.length === 0) {
        throw new Error('No users found in segment');
      }

      job.totalUsers = segmentResult.userIds.length;
      this.addLog(job, 'info', `Found ${segmentResult.userIds.length} users in segment`);
      await job.save();

      const users = await enhancedUserAggregationService.getAggregatedUsers(
        0,
        segmentResult.userIds.length,
        '',
        { userIds: segmentResult.userIds },
        'email',
        'asc'
      );

      const enrichedUsers = users.users;
      this.addLog(job, 'info', `Fetched ${enrichedUsers.length} enriched user records`);
      await job.save();

      const fileName = `${segment.name.replace(/[^a-zA-Z0-9]/g, '_')}_${Date.now()}.csv`;
      const filePath = path.join(EXPORT_DIR, fileName);
      
      await this.generateCsvToFile(enrichedUsers, job, filePath);
      
      const stats = fs.statSync(filePath);
      
      job.filePath = filePath;
      job.fileName = fileName;
      job.fileSize = stats.size;
      job.status = 'completed';
      job.completedAt = new Date();
      job.progress = 100;
      job.processedUsers = enrichedUsers.length;
      this.addLog(job, 'success', `Export completed! ${enrichedUsers.length} users exported to CSV (${(stats.size / 1024).toFixed(2)} KB)`);
      await job.save();

      console.log(`✅ CSV export job ${jobId} completed: ${fileName}`);

    } catch (error: any) {
      job.status = 'failed';
      job.error = error.message;
      this.addLog(job, 'error', `Export failed: ${error.message}`);
      await job.save();
      console.error(`❌ CSV export job ${jobId} failed:`, error);
    }
  }

  private async processUsersExport(jobId: string): Promise<void> {
    const job = await CsvExportJob.findById(jobId);
    if (!job) return;

    try {
      job.status = 'processing';
      job.startedAt = new Date();
      this.addLog(job, 'info', 'Starting CSV generation for all users...');
      await job.save();

      const filters = job.filters || {};
      
      const countResult = await enhancedUserAggregationService.getAggregatedUsers(
        0, 1, '', filters, 'email', 'asc'
      );
      
      job.totalUsers = countResult.total;
      this.addLog(job, 'info', `Found ${countResult.total} users to export`);
      await job.save();

      const users = await enhancedUserAggregationService.getAggregatedUsers(
        0,
        countResult.total,
        '',
        filters,
        'email',
        'asc'
      );

      const enrichedUsers = users.users;
      this.addLog(job, 'info', `Fetched ${enrichedUsers.length} enriched user records`);
      await job.save();

      const sourceLabel = filters?.source && filters.source !== 'all' ? `-${filters.source}` : '';
      const fileName = `users-export${sourceLabel}_${Date.now()}.csv`;
      const filePath = path.join(EXPORT_DIR, fileName);
      
      await this.generateCsvToFile(enrichedUsers, job, filePath);
      
      const stats = fs.statSync(filePath);
      
      job.filePath = filePath;
      job.fileName = fileName;
      job.fileSize = stats.size;
      job.status = 'completed';
      job.completedAt = new Date();
      job.progress = 100;
      job.processedUsers = enrichedUsers.length;
      this.addLog(job, 'success', `Export completed! ${enrichedUsers.length} users exported to CSV (${(stats.size / 1024).toFixed(2)} KB)`);
      await job.save();

      console.log(`✅ CSV export job ${jobId} completed: ${fileName}`);

    } catch (error: any) {
      job.status = 'failed';
      job.error = error.message;
      this.addLog(job, 'error', `Export failed: ${error.message}`);
      await job.save();
      console.error(`❌ CSV export job ${jobId} failed:`, error);
    }
  }

  private async generateCsvToFile(users: any[], job: ICsvExportJob, filePath: string): Promise<void> {
    const csvHeaders = 'Email,First Name,Last Name,Phone,Language (Country),GDPR Consent,SMS Consent,Interest';
    
    const escapeCSV = (value: any) => {
      const str = String(value || '');
      if (str.includes(',') || str.includes('"') || str.includes('\n')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const writeStream = fs.createWriteStream(filePath, { encoding: 'utf-8' });
    
    writeStream.write(csvHeaders + '\n');
    
    for (let index = 0; index < users.length; index++) {
      const user = users[index];
      
      if (index % 1000 === 0) {
        job.processedUsers = index;
        job.progress = Math.round((index / users.length) * 90);
        if (index % 5000 === 0) {
          await job.save();
        }
      }

      const profile = user.profile || {};
      const metadata = user.metadata || {};
      const customFields = metadata.customFields || {};
      const rawSFData = user.rawSFData || {};
      const sitefinityProfile = rawSFData.sitefinityProfile || {};
      const profileData = sitefinityProfile.profileData || {};
      const address = user.address || {};
      const preferences = user.preferences || {};
      const consents = user.consents || {};
      
      // Country: check multiple paths including newsletter user path (address.country)
      const country = address.country || customFields.country || sitefinityProfile.country || profileData.country || profile.country;
      
      // Consent: check newsletter path (consents.consent_email) first
      const consent = consents.consent_email !== undefined ? consents.consent_email : 
        (customFields.consent !== undefined ? customFields.consent : 
        (sitefinityProfile.consent !== undefined ? sitefinityProfile.consent : profileData.consent));
      const consentSms = consents.consent_sms !== undefined ? consents.consent_sms :
        (customFields.consent_sms !== undefined ? customFields.consent_sms : 
        (sitefinityProfile.consent_sms || profileData.consent_sms));
      
      // Interests: check newsletter path (preferences.interests) first
      const interests = preferences.interests || customFields.Interests || sitefinityProfile.Interests || profileData.Interests || profile.Interests;
      
      // Map interest values to readable format
      let interestValue = '';
      if (interests === '0' || interests === 0 || interests === '1' || interests === 1) {
        interestValue = 'Both (Women & Men)';
      } else if (interests === '2' || interests === 2) {
        interestValue = 'Women';
      } else if (interests === '3' || interests === 3) {
        interestValue = 'Men';
      } else if (typeof interests === 'string' && interests.length > 0) {
        // Handle ttWomanInterest, ttManInterest format from newsletter forms
        if (interests.includes('ttWomanInterest') && interests.includes('ttManInterest')) {
          interestValue = 'Both (Women & Men)';
        } else if (interests.includes('ttWomanInterest')) {
          interestValue = 'Women';
        } else if (interests.includes('ttManInterest')) {
          interestValue = 'Men';
        } else {
          interestValue = interests;
        }
      }
      
      const email = user.email || '';
      const firstName = profile.firstName || user.firstName || '';
      const lastName = profile.lastName || user.lastName || '';
      
      const userCountry = country || '';
      const contactPhone = user.contact?.phone;
      const userPhone = user.phone;
      const rawPhone = (contactPhone && contactPhone.trim()) ? contactPhone : (userPhone || '');
      const phoneValidation = validateAndFormatPhone(rawPhone, userCountry);
      const phone = phoneValidation?.valid ? phoneValidation.formatted : '';
      
      const language = (country || '').toLowerCase();
      const gdprConsent = (consent === '1' || consent === 1 || consent === true) ? 'Yes' : 'No';
      const smsConsent = (consentSms === '1' || consentSms === 1 || consentSms === true) ? 'Yes' : 'No';
      
      const row = [
        escapeCSV(email),
        escapeCSV(firstName),
        escapeCSV(lastName),
        escapeCSV(phone),
        escapeCSV(language),
        escapeCSV(gdprConsent),
        escapeCSV(smsConsent),
        escapeCSV(interestValue)
      ].join(',');
      
      writeStream.write(row + '\n');
    }
    
    return new Promise((resolve, reject) => {
      writeStream.end();
      writeStream.on('finish', resolve);
      writeStream.on('error', reject);
    });
  }

  async getJob(jobId: string): Promise<ICsvExportJob | null> {
    return CsvExportJob.findById(jobId);
  }

  async getJobs(options: { limit?: number; offset?: number; status?: string } = {}): Promise<{ jobs: ICsvExportJob[]; total: number }> {
    const { limit = 50, offset = 0, status } = options;
    
    const query: any = {};
    if (status) {
      query.status = status;
    }

    const jobs = await CsvExportJob.find(query)
      .sort({ createdAt: -1 })
      .limit(limit)
      .skip(offset)
      .lean();

    const total = await CsvExportJob.countDocuments(query);

    return { jobs: jobs as ICsvExportJob[], total };
  }

  getFilePath(job: ICsvExportJob): string | null {
    if (job.status !== 'completed' || !job.filePath) {
      return null;
    }
    
    if (!fs.existsSync(job.filePath)) {
      return null;
    }
    
    return job.filePath;
  }

  async deleteJob(jobId: string): Promise<boolean> {
    const job = await CsvExportJob.findById(jobId);
    if (!job) return false;

    if (job.filePath && fs.existsSync(job.filePath)) {
      fs.unlinkSync(job.filePath);
    }

    await CsvExportJob.findByIdAndDelete(jobId);
    return true;
  }

  async cancelJob(jobId: string): Promise<ICsvExportJob | null> {
    const job = await CsvExportJob.findById(jobId);
    if (!job) return null;

    if (job.status === 'completed' || job.status === 'failed' || job.status === 'cancelled') {
      return job;
    }

    job.status = 'cancelled';
    this.addLog(job, 'warning', 'Job cancelled by user');
    await job.save();

    if (job.filePath && fs.existsSync(job.filePath)) {
      fs.unlinkSync(job.filePath);
    }

    return job;
  }

  async cleanupExpiredJobs(): Promise<number> {
    const expiredJobs = await CsvExportJob.find({
      expiresAt: { $lt: new Date() }
    });

    let deleted = 0;
    for (const job of expiredJobs) {
      if (job.filePath && fs.existsSync(job.filePath)) {
        fs.unlinkSync(job.filePath);
      }
      await CsvExportJob.findByIdAndDelete(job._id);
      deleted++;
    }

    if (deleted > 0) {
      console.log(`🧹 Cleaned up ${deleted} expired CSV export jobs`);
    }

    return deleted;
  }
}

export const csvExportService = new CsvExportService();
