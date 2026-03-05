import { db } from '../db';
import { csvExportJobsTable, segmentsTable, usersTable, CsvExportJobRecord } from '@shared/pg-schema';
import { eq, desc, lt, inArray, sql, and } from 'drizzle-orm';
import { segmentationService } from './segmentation-service.js';
import { validateAndFormatPhone } from './phone-validator';
import { nanoid } from 'nanoid';
import * as fs from 'fs';
import * as path from 'path';

const EXPORT_DIR = path.join(process.cwd(), 'exports');

if (!fs.existsSync(EXPORT_DIR)) {
  fs.mkdirSync(EXPORT_DIR, { recursive: true });
}

type LogEntry = {
  timestamp: Date;
  level: 'info' | 'success' | 'warning' | 'error';
  message: string;
};

class CsvExportService {
  private addLog(logs: LogEntry[], level: 'info' | 'success' | 'warning' | 'error', message: string): LogEntry[] {
    return [...logs, { timestamp: new Date(), level, message }];
  }

  private async updateJob(jobId: string, updates: Partial<typeof csvExportJobsTable.$inferInsert>) {
    await db.update(csvExportJobsTable)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(csvExportJobsTable.id, jobId));
  }

  private async getJobById(jobId: string): Promise<CsvExportJobRecord | null> {
    const rows = await db.select().from(csvExportJobsTable).where(eq(csvExportJobsTable.id, jobId));
    return rows[0] || null;
  }

  async startSegmentExport(segmentId: string): Promise<CsvExportJobRecord> {
    const segments = await db.select().from(segmentsTable).where(eq(segmentsTable.id, segmentId));
    const segment = segments[0];
    if (!segment) {
      throw new Error('Segment not found');
    }

    const jobId = nanoid();
    const logs: LogEntry[] = [{
      timestamp: new Date(),
      level: 'info',
      message: `CSV export job created for segment "${segment.name}"`
    }];

    const [job] = await db.insert(csvExportJobsTable).values({
      id: jobId,
      segmentId: segment.id,
      segmentName: segment.name,
      status: 'pending',
      totalUsers: 0,
      processedUsers: 0,
      progress: 0,
      logs: logs as any,
    }).returning();

    this.processSegmentExport(job.id).catch(err => {
      console.error('Background CSV export failed:', err);
    });

    return job;
  }

  async startUsersExport(filters?: Record<string, any>): Promise<CsvExportJobRecord> {
    const jobId = nanoid();
    const logs: LogEntry[] = [{
      timestamp: new Date(),
      level: 'info',
      message: 'CSV export job created for users'
    }];

    const [job] = await db.insert(csvExportJobsTable).values({
      id: jobId,
      status: 'pending',
      totalUsers: 0,
      processedUsers: 0,
      progress: 0,
      logs: logs as any,
    }).returning();

    this.processUsersExport(job.id, filters).catch(err => {
      console.error('Background CSV export failed:', err);
    });

    return job;
  }

  private async processSegmentExport(jobId: string): Promise<void> {
    let logs: LogEntry[] = [];

    try {
      const job = await this.getJobById(jobId);
      if (!job) return;
      logs = (job.logs as LogEntry[]) || [];

      logs = this.addLog(logs, 'info', 'Starting CSV generation...');
      await this.updateJob(jobId, { status: 'processing', startedAt: new Date(), logs: logs as any });

      if (!job.segmentId) throw new Error('Segment ID not set on job');

      const segments = await db.select().from(segmentsTable).where(eq(segmentsTable.id, job.segmentId));
      const segment = segments[0];
      if (!segment) throw new Error('Segment not found');

      logs = this.addLog(logs, 'info', 'Recalculating segment to get latest users...');
      await this.updateJob(jobId, { logs: logs as any });

      const segmentResult = await segmentationService.calculateSegment(segment.rules as any[] || []);

      if (segmentResult.userIds.length === 0) {
        throw new Error('No users found in segment');
      }

      logs = this.addLog(logs, 'info', `Found ${segmentResult.userIds.length} users in segment`);
      await this.updateJob(jobId, { totalUsers: segmentResult.userIds.length, logs: logs as any });

      // Fetch users directly from usersTable
      const users = await this.fetchUsersByIds(segmentResult.userIds);

      logs = this.addLog(logs, 'info', `Fetched ${users.length} enriched user records`);
      await this.updateJob(jobId, { logs: logs as any });

      const segmentName = segment.name || 'segment';
      const fileName = `${segmentName.replace(/[^a-zA-Z0-9]/g, '_')}_${Date.now()}.csv`;
      const filePath = path.join(EXPORT_DIR, fileName);

      await this.generateCsvToFile(users, jobId, logs, filePath);

      const stats = fs.statSync(filePath);

      logs = this.addLog(logs, 'success', `Export completed! ${users.length} users exported to CSV (${(stats.size / 1024).toFixed(2)} KB)`);
      await this.updateJob(jobId, {
        fileUrl: filePath,
        fileName,
        status: 'completed',
        completedAt: new Date(),
        progress: 100,
        processedUsers: users.length,
        logs: logs as any,
      });

      console.log(`CSV export job ${jobId} completed: ${fileName}`);

    } catch (error: any) {
      logs = this.addLog(logs, 'error', `Export failed: ${error.message}`);
      await this.updateJob(jobId, {
        status: 'failed',
        error: error.message,
        logs: logs as any,
      });
      console.error(`CSV export job ${jobId} failed:`, error);
    }
  }

  private async processUsersExport(jobId: string, filters?: Record<string, any>): Promise<void> {
    let logs: LogEntry[] = [];

    try {
      const job = await this.getJobById(jobId);
      if (!job) return;
      logs = (job.logs as LogEntry[]) || [];

      logs = this.addLog(logs, 'info', 'Starting CSV generation for all users...');
      await this.updateJob(jobId, { status: 'processing', startedAt: new Date(), logs: logs as any });

      // Build query conditions based on filters
      const conditions: any[] = [];
      if (filters?.source && filters.source !== 'all') {
        conditions.push(eq(usersTable.source, filters.source));
      }
      if (filters?.userType) {
        conditions.push(eq(usersTable.userType, filters.userType));
      }
      if (filters?.country) {
        conditions.push(eq(usersTable.country, filters.country));
      }

      const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

      // Get total count
      const [countResult] = await db.select({ count: sql<number>`count(*)` })
        .from(usersTable)
        .where(whereClause);
      const total = Number(countResult.count);

      logs = this.addLog(logs, 'info', `Found ${total} users to export`);
      await this.updateJob(jobId, { totalUsers: total, logs: logs as any });

      // Fetch all matching users
      const users = await db.select()
        .from(usersTable)
        .where(whereClause)
        .orderBy(usersTable.email);

      logs = this.addLog(logs, 'info', `Fetched ${users.length} enriched user records`);
      await this.updateJob(jobId, { logs: logs as any });

      const sourceLabel = filters?.source && filters.source !== 'all' ? `-${filters.source}` : '';
      const fileName = `users-export${sourceLabel}_${Date.now()}.csv`;
      const filePath = path.join(EXPORT_DIR, fileName);

      await this.generateCsvToFile(users, jobId, logs, filePath);

      const stats = fs.statSync(filePath);

      logs = this.addLog(logs, 'success', `Export completed! ${users.length} users exported to CSV (${(stats.size / 1024).toFixed(2)} KB)`);
      await this.updateJob(jobId, {
        fileUrl: filePath,
        fileName,
        status: 'completed',
        completedAt: new Date(),
        progress: 100,
        processedUsers: users.length,
        logs: logs as any,
      });

      console.log(`CSV export job ${jobId} completed: ${fileName}`);

    } catch (error: any) {
      logs = this.addLog(logs, 'error', `Export failed: ${error.message}`);
      await this.updateJob(jobId, {
        status: 'failed',
        error: error.message,
        logs: logs as any,
      });
      console.error(`CSV export job ${jobId} failed:`, error);
    }
  }

  private async fetchUsersByIds(userIds: string[]): Promise<any[]> {
    if (userIds.length === 0) return [];

    // Batch fetch to avoid exceeding parameter limits
    const BATCH_SIZE = 5000;
    const allUsers: any[] = [];

    for (let i = 0; i < userIds.length; i += BATCH_SIZE) {
      const batch = userIds.slice(i, i + BATCH_SIZE);
      const users = await db.select()
        .from(usersTable)
        .where(inArray(usersTable.id, batch));
      allUsers.push(...users);
    }

    return allUsers;
  }

  private async generateCsvToFile(users: any[], jobId: string, logs: LogEntry[], filePath: string): Promise<void> {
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
        const progress = Math.round((index / users.length) * 90);
        if (index % 5000 === 0) {
          await this.updateJob(jobId, { processedUsers: index, progress });
        }
      }

      const profile = (user.profile as any) || {};
      const metadata = (user.metadata as any) || {};
      const customFields = (user.customFields as any) || metadata.customFields || {};
      const rawSFData = (user.rawSFData as any) || {};
      const sitefinityProfile = rawSFData.sitefinityProfile || {};
      const profileData = sitefinityProfile.profileData || {};
      const address = (user.address as any) || {};
      const preferences = (user.preferences as any) || {};
      const consentsDetailed = (user.consentsDetailed as any) || {};

      // Country: check multiple paths
      const country = user.country || address.country || customFields.country || sitefinityProfile.country || profileData.country || profile.country;

      // Consent: check flat fields first, then nested paths
      const consent = user.consentEmail !== undefined ? user.consentEmail :
        (consentsDetailed.consent_email !== undefined ? consentsDetailed.consent_email :
        (customFields.consent !== undefined ? customFields.consent :
        (sitefinityProfile.consent !== undefined ? sitefinityProfile.consent : profileData.consent)));
      const consentSms = user.consentSms !== undefined ? user.consentSms :
        (consentsDetailed.consent_sms !== undefined ? consentsDetailed.consent_sms :
        (customFields.consent_sms !== undefined ? customFields.consent_sms :
        (sitefinityProfile.consent_sms || profileData.consent_sms)));

      // Interests: check multiple paths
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
      const rawPhone = (user.phone && user.phone.trim()) ? user.phone : '';
      const phoneValidation = validateAndFormatPhone(rawPhone, userCountry);
      const phone = phoneValidation?.valid ? phoneValidation.formatted : '';

      const language = (country || '').toLowerCase();
      const gdprConsent = (consent === '1' || consent === 1 || consent === true) ? 'Yes' : 'No';
      const smsConsentVal = (consentSms === '1' || consentSms === 1 || consentSms === true) ? 'Yes' : 'No';

      const row = [
        escapeCSV(email),
        escapeCSV(firstName),
        escapeCSV(lastName),
        escapeCSV(phone),
        escapeCSV(language),
        escapeCSV(gdprConsent),
        escapeCSV(smsConsentVal),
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

  async getJob(jobId: string): Promise<CsvExportJobRecord | null> {
    return this.getJobById(jobId);
  }

  async getJobs(options: { limit?: number; offset?: number; status?: string } = {}): Promise<{ jobs: CsvExportJobRecord[]; total: number }> {
    const { limit = 50, offset = 0, status } = options;

    const conditions: any[] = [];
    if (status) {
      conditions.push(eq(csvExportJobsTable.status, status));
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const jobs = await db.select()
      .from(csvExportJobsTable)
      .where(whereClause)
      .orderBy(desc(csvExportJobsTable.createdAt))
      .limit(limit)
      .offset(offset);

    const [countResult] = await db.select({ count: sql<number>`count(*)` })
      .from(csvExportJobsTable)
      .where(whereClause);

    return { jobs, total: Number(countResult.count) };
  }

  getFilePath(job: CsvExportJobRecord): string | null {
    if (job.status !== 'completed' || !job.fileUrl) {
      return null;
    }

    if (!fs.existsSync(job.fileUrl)) {
      return null;
    }

    return job.fileUrl;
  }

  async deleteJob(jobId: string): Promise<boolean> {
    const job = await this.getJobById(jobId);
    if (!job) return false;

    if (job.fileUrl && fs.existsSync(job.fileUrl)) {
      fs.unlinkSync(job.fileUrl);
    }

    await db.delete(csvExportJobsTable).where(eq(csvExportJobsTable.id, jobId));
    return true;
  }

  async cancelJob(jobId: string): Promise<CsvExportJobRecord | null> {
    const job = await this.getJobById(jobId);
    if (!job) return null;

    if (job.status === 'completed' || job.status === 'failed' || job.status === 'cancelled') {
      return job;
    }

    const logs = this.addLog((job.logs as LogEntry[]) || [], 'warning', 'Job cancelled by user');
    await this.updateJob(jobId, { status: 'cancelled', logs: logs as any });

    if (job.fileUrl && fs.existsSync(job.fileUrl)) {
      fs.unlinkSync(job.fileUrl);
    }

    return (await this.getJobById(jobId))!;
  }

  async cleanupExpiredJobs(): Promise<number> {
    // Clean up jobs older than 24 hours
    const expiryDate = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const expiredJobs = await db.select()
      .from(csvExportJobsTable)
      .where(lt(csvExportJobsTable.createdAt, expiryDate));

    let deleted = 0;
    for (const job of expiredJobs) {
      if (job.fileUrl && fs.existsSync(job.fileUrl)) {
        fs.unlinkSync(job.fileUrl);
      }
      await db.delete(csvExportJobsTable).where(eq(csvExportJobsTable.id, job.id));
      deleted++;
    }

    if (deleted > 0) {
      console.log(`Cleaned up ${deleted} expired CSV export jobs`);
    }

    return deleted;
  }
}

export const csvExportService = new CsvExportService();
