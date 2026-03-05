import axios, { AxiosInstance } from 'axios';
import { db } from '../db';
import { exportJobsTable } from '@shared/pg-schema';
import { eq, sql } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import type { ExportJobLog } from '@shared/schema';

interface ActiveCampaignContact {
  email: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
  fieldValues?: Array<{
    field: string;
    value: string;
  }>;
}

interface BulkImportBatch {
  batchId: string;
  contactCount: number;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  contacts: Array<{ email: string; firstName?: string; lastName?: string; phone?: string; userId?: string; fieldValues?: Array<{ field: string; value: string }> }>;
}

class JobCancelledException extends Error {
  constructor(jobId: string) {
    super(`Job ${jobId} was cancelled`);
    this.name = 'JobCancelledException';
  }
}

export class ActiveCampaignService {
  private client: AxiosInstance | null = null;
  private bulkBatchSize = 250; // ActiveCampaign bulk API max
  private bulkApiRateLimit = 600; // 100 req/min = 600ms between requests
  private importTagId: string | null = null;
  private fieldIdMap: Map<string, string> = new Map(); // Map field names to IDs
  private fieldMappingInitialized = false;
  private configured = false;

  /**
   * Check if a job has been cancelled by the user
   */
  private async isJobCancelled(jobId: string): Promise<boolean> {
    const [job] = await db
      .select({ status: exportJobsTable.status })
      .from(exportJobsTable)
      .where(eq(exportJobsTable.id, jobId))
      .limit(1);
    return job?.status === 'cancelled';
  }

  /**
   * Throws JobCancelledException if job was cancelled
   */
  private async checkCancellation(jobId: string): Promise<void> {
    if (await this.isJobCancelled(jobId)) {
      throw new JobCancelledException(jobId);
    }
  }

  constructor() {
    const apiKey = process.env.ACTIVECAMPAIGN_API_KEY;
    const apiUrl = process.env.ACTIVECAMPAIGN_API_URL;

    if (!apiKey || !apiUrl) {
      console.warn('ActiveCampaign API credentials not configured - service will be unavailable');
      return;
    }

    this.configured = true;
    this.client = axios.create({
      baseURL: apiUrl,
      headers: {
        'Api-Token': apiKey,
        'Content-Type': 'application/json',
      },
      timeout: 30000,
    });
  }

  isConfigured(): boolean {
    return this.configured;
  }

  private ensureConfigured(): void {
    if (!this.configured || !this.client) {
      throw new Error('ActiveCampaign API credentials not configured');
    }
  }

  /**
   * Fetch all custom fields from ActiveCampaign and create name-to-ID mapping
   */
  private async initializeFieldMapping() {
    if (this.fieldMappingInitialized) {
      return;
    }

    try {
      console.log('Fetching ActiveCampaign custom fields...');
      const response = await this.client!.get('/api/3/fields', {
        params: { limit: 100 }
      });

      const fields = response.data.fields || [];
      fields.forEach((field: any) => {
        this.fieldIdMap.set(field.title, field.id);
      });

      console.log('Field mapping initialized:', Array.from(this.fieldIdMap.entries()));
      this.fieldMappingInitialized = true;
    } catch (error: any) {
      console.error('Error fetching custom fields:', error.response?.data || error.message);
    }
  }

  /**
   * Convert field names to field IDs for ActiveCampaign API
   */
  private convertFieldNamesToIds(fieldValues: Array<{ field: string; value: string }>): Array<{ field: string; value: string }> {
    return fieldValues.map(fv => {
      const fieldId = this.fieldIdMap.get(fv.field);
      if (fieldId) {
        return { field: fieldId, value: fv.value };
      } else {
        console.warn(`No field ID found for "${fv.field}", skipping`);
        return null;
      }
    }).filter(Boolean) as Array<{ field: string; value: string }>;
  }

  /**
   * Get or create the "import" tag
   */
  private async getOrCreateImportTag(): Promise<string> {
    if (this.importTagId) {
      return this.importTagId;
    }

    try {
      const response = await this.client!.get('/api/3/tags', {
        params: { search: 'import' }
      });

      const existingTag = response.data.tags?.find(
        (tag: any) => tag.tag.toLowerCase() === 'import'
      );

      if (existingTag) {
        this.importTagId = existingTag.id;
        return existingTag.id;
      }

      const createResponse = await this.client!.post('/api/3/tags', {
        tag: {
          tag: 'import',
          tagType: 'contact',
          description: 'Contacts imported from CDP system'
        }
      });

      this.importTagId = createResponse.data.tag.id;

      if (!this.importTagId) {
        throw new Error('Failed to get tag ID from response');
      }

      return this.importTagId;
    } catch (error: any) {
      console.error('Error getting/creating import tag:', error.response?.data || error.message);
      throw new Error(`Failed to setup import tag: ${error.message}`);
    }
  }

  /**
   * Build payload for bulk import API
   */
  private async buildBulkImportPayload(
    contacts: Array<{ email: string; firstName?: string; lastName?: string; phone?: string; userId?: string; fieldValues?: Array<{ field: string; value: string }> }>,
    jobId: string,
    segmentName?: string
  ): Promise<any> {
    await this.initializeFieldMapping();
    const tagId = await this.getOrCreateImportTag();

    const bulkContacts = contacts.map(contact => {
      const rawEmail = contact.email || '';
      let cleanEmail = rawEmail
        .trim()
        .toLowerCase()
        .replace(/[\u200B-\u200D\uFEFF]/g, '')
        .replace(/\u00A0/g, ' ')
        .replace(/[\x00-\x1F\x7F]/g, '')
        .replace(/[\u2000-\u200A\u2028\u2029\u202F\u205F\u3000]/g, '')
        .trim();

      if (cleanEmail !== rawEmail.trim().toLowerCase()) {
        console.warn(`Cleaned hidden chars from email: "${rawEmail}" -> "${cleanEmail}"`);
      }

      const fieldValuesWithIds = contact.fieldValues
        ? this.convertFieldNamesToIds(contact.fieldValues)
        : [];

      const bulkContact: any = {
        email: cleanEmail,
        first_name: (contact.firstName || '').trim(),
        last_name: (contact.lastName || '').trim(),
        phone: (contact.phone || '').trim(),
      };

      if (fieldValuesWithIds.length > 0) {
        bulkContact.fields = fieldValuesWithIds
          .filter(fv => {
            const numericId = parseInt(fv.field);
            if (isNaN(numericId)) {
              return false;
            }
            return true;
          })
          .map(fv => ({
            id: parseInt(fv.field),
            value: fv.value
          }));
      }

      return bulkContact;
    });

    const skippedEmails: string[] = [];
    const validContacts = bulkContacts.filter(c => {
      if (!c.email) {
        skippedEmails.push('(empty)');
        return false;
      }
      if (!c.email.includes('@')) {
        skippedEmails.push(`${c.email} (no @)`);
        return false;
      }
      const [localPart, domain] = c.email.split('@');
      if (!localPart || localPart.length === 0) {
        skippedEmails.push(`${c.email} (empty username)`);
        return false;
      }
      if (!domain || !domain.includes('.')) {
        skippedEmails.push(`${c.email} (invalid domain)`);
        return false;
      }
      const tld = domain.split('.').pop() || '';
      if (tld.length < 2 || !/^[a-z]+$/i.test(tld)) {
        skippedEmails.push(`${c.email} (invalid TLD: ${tld})`);
        return false;
      }
      if (/["(),:;<>\[\]\\]/.test(localPart) || /\s/.test(localPart)) {
        skippedEmails.push(`${c.email} (forbidden chars in username)`);
        return false;
      }
      if (/\s/.test(c.email)) {
        skippedEmails.push(`${c.email} (contains spaces)`);
        return false;
      }
      if (!/^[\x20-\x7E]+$/.test(c.email)) {
        skippedEmails.push(`${c.email} (non-ASCII chars)`);
        return false;
      }
      return true;
    });

    if (skippedEmails.length > 0) {
      console.log(`Filtered out ${skippedEmails.length} contacts with invalid emails`);
    }

    return { contacts: validContacts };
  }

  /**
   * Submit a batch to ActiveCampaign bulk import API
   */
  private async submitBulkImportBatch(
    payload: any,
    batchNumber: number,
    totalBatches: number,
    jobId: string
  ): Promise<{ success: boolean; batchId?: string; error?: string; queuedContacts?: number; failureReasons?: string[] }> {
    try {
      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'info',
        message: `[SUBMIT] Submitting batch ${batchNumber}/${totalBatches} (${payload.contacts.length} contacts) to bulk import API...`
      });

      const response = await this.client!.post('/api/3/import/bulk_import', payload);

      const batchId = response.data.batchId;
      const queuedContacts = response.data.queued_contacts || 0;

      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'success',
        message: `Batch ${batchNumber}/${totalBatches} submitted - BatchID: ${batchId}, Queued: ${queuedContacts} contacts`
      });

      return { success: true, batchId, queuedContacts };
    } catch (error: any) {
      const errorMessage = error.response?.data?.message || error.message;
      const errorDetails = error.response?.data || {};
      const failureReasons = errorDetails.failureReasons || errorDetails.errors || [];

      const failedContactDetails: Array<{ index: number; email: string; reason: string }> = [];
      if (Array.isArray(failureReasons)) {
        for (const failure of failureReasons) {
          if (typeof failure === 'object' && failure.contact !== undefined) {
            const contactIndex = failure.contact;
            const failedContact = payload.contacts[contactIndex];
            failedContactDetails.push({
              index: contactIndex,
              email: failedContact?.email || 'unknown',
              reason: failure.failureReason || 'Unknown reason'
            });
          }
        }
      }

      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'error',
        message: `Failed to submit batch ${batchNumber}/${totalBatches}: ${errorMessage}`,
        error: failedContactDetails.length > 0
          ? `Failed contacts: ${failedContactDetails.slice(0, 5).map(fc => `${fc.email}: ${fc.reason}`).join('; ')}`
          : `Error details: ${JSON.stringify(errorDetails)}`
      });

      const reasonStrings = failedContactDetails.map(fc => `${fc.email}: ${fc.reason}`);
      return { success: false, error: errorMessage, failureReasons: reasonStrings };
    }
  }

  /**
   * Poll batch status until completed or failed
   */
  private async pollBatchStatus(
    batchId: string,
    jobId: string,
    maxAttempts = 60,
    pollInterval = 5000
  ): Promise<{
    status: string;
    success: string[];
    failure: string[];
    error?: string;
  }> {
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const response = await this.client!.get(`/api/3/import/info?batchId=${batchId}`);
        const status = response.data.status;

        if (status === 'completed' || status === 'failed') {
          const successIds = response.data.success || [];
          const failureEmails = response.data.failure || [];

          return {
            status,
            success: successIds,
            failure: failureEmails
          };
        }

        if (attempt < maxAttempts) {
          await new Promise(resolve => setTimeout(resolve, pollInterval));
        }

      } catch (error: any) {
        console.error(`Error polling batch ${batchId}:`, error.message);

        if (attempt === maxAttempts) {
          return {
            status: 'error',
            success: [],
            failure: [],
            error: error.message
          };
        }

        await new Promise(resolve => setTimeout(resolve, pollInterval));
      }
    }

    return {
      status: 'timeout',
      success: [],
      failure: [],
      error: `Polling timed out after ${maxAttempts} attempts`
    };
  }


  /**
   * Add log entry to export job
   */
  private async addJobLog(jobId: string, log: ExportJobLog): Promise<void> {
    try {
      await db
        .update(exportJobsTable)
        .set({
          logs: sql`${exportJobsTable.logs} || ${JSON.stringify([log])}::jsonb`,
          updatedAt: new Date(),
        })
        .where(eq(exportJobsTable.id, jobId));
    } catch (error) {
      console.error('Error adding job log:', error);
    }
  }

  /**
   * Build bulk import payload with ONLY tags (for Phase 3 tag application)
   */
  private buildTagOnlyBulkImportPayload(
    emails: string[],
    tagNames: string[]
  ): { payload: any; skippedEmails: string[] } {
    const skippedEmails: string[] = [];

    const bulkContacts = emails
      .map(rawEmail => {
        let cleanEmail = (rawEmail || '')
          .trim()
          .toLowerCase()
          .replace(/[\u200B-\u200D\uFEFF]/g, '')
          .replace(/\u00A0/g, ' ')
          .replace(/[\x00-\x1F\x7F]/g, '')
          .replace(/[\u2000-\u200A\u2028\u2029\u202F\u205F\u3000]/g, '')
          .trim();

        if (!cleanEmail || !cleanEmail.includes('@')) {
          skippedEmails.push(`${rawEmail} (invalid format)`);
          return null;
        }
        if (cleanEmail.match(/\s/)) {
          skippedEmails.push(`${cleanEmail} (contains whitespace)`);
          return null;
        }
        const parts = cleanEmail.split('@');
        if (parts.length !== 2 || !parts[0] || !parts[1]) {
          skippedEmails.push(`${cleanEmail} (malformed)`);
          return null;
        }
        if (!parts[1].includes('.') || parts[1].endsWith('.')) {
          skippedEmails.push(`${cleanEmail} (invalid domain)`);
          return null;
        }

        return {
          email: cleanEmail,
          first_name: '',
          last_name: '',
          tags: tagNames
        };
      })
      .filter(Boolean);

    return {
      payload: { contacts: bulkContacts },
      skippedEmails
    };
  }

  /**
   * Apply tags to contacts using Bulk Import API (Phase 3)
   */
  private async applyTagsToContacts(
    emails: string[],
    tags: string[],
    jobId: string
  ): Promise<{ successCount: number; failedCount: number; failedEmails: string[] }> {
    let successCount = 0;
    let failedCount = 0;
    const failedEmails: string[] = [];

    const BATCH_SIZE = 25;

    await this.addJobLog(jobId, {
      timestamp: new Date(),
      level: 'info',
      message: `Using Bulk Import API to apply tags to ${emails.length} contacts (batches of ${BATCH_SIZE})`
    });
    const batches: string[][] = [];
    for (let i = 0; i < emails.length; i += BATCH_SIZE) {
      batches.push(emails.slice(i, i + BATCH_SIZE));
    }

    const submittedBatches: Array<{ batchId: string; emails: string[] }> = [];
    const submissionErrors: string[] = [];

    const RATE_LIMIT = 600;

    for (let i = 0; i < batches.length; i++) {
      await this.checkCancellation(jobId);

      const batchEmails = batches[i];
      const { payload, skippedEmails: batchSkipped } = this.buildTagOnlyBulkImportPayload(batchEmails, tags);

      if (batchSkipped.length > 0) {
        await this.addJobLog(jobId, {
          timestamp: new Date(),
          level: 'warning',
          message: `Batch ${i + 1}/${batches.length}: Skipped ${batchSkipped.length} invalid emails`
        });
        batchSkipped.forEach(email => failedEmails.push(email.split(' ')[0]));
      }

      if (payload.contacts.length === 0) {
        continue;
      }

      let result = await this.submitBulkImportBatch(payload, i + 1, batches.length, jobId);

      // RETRY MECHANISM
      if (!result.success && result.failureReasons && result.failureReasons.length > 0) {
        const failingEmails = new Set(result.failureReasons.map(reason => reason.split(':')[0].trim().toLowerCase()));

        failingEmails.forEach(email => failedEmails.push(email));

        const cleanedContacts = payload.contacts.filter((c: any) => !failingEmails.has(c.email.toLowerCase()));

        if (cleanedContacts.length > 0) {
          const retryPayload = { contacts: cleanedContacts };
          result = await this.submitBulkImportBatch(retryPayload, i + 1, batches.length, jobId);
        }
      }

      if (result.success && result.batchId) {
        submittedBatches.push({
          batchId: result.batchId,
          emails: payload.contacts.filter((c: any) => !failedEmails.includes(c.email.toLowerCase())).map((c: any) => c.email)
        });
      } else if (!result.success) {
        submissionErrors.push(result.error || 'Unknown error');
        batchEmails.forEach(email => {
          if (!failedEmails.includes(email)) {
            failedEmails.push(email);
          }
        });
      }

      if (i < batches.length - 1) {
        await new Promise(resolve => setTimeout(resolve, RATE_LIMIT));
      }

      const submissionProgress = 75 + Math.round((i + 1) / batches.length * 5);
      await db
        .update(exportJobsTable)
        .set({ progress: submissionProgress, updatedAt: new Date() })
        .where(eq(exportJobsTable.id, jobId));
    }

    // Poll all tag batches
    for (let i = 0; i < submittedBatches.length; i++) {
      await this.checkCancellation(jobId);

      const batch = submittedBatches[i];
      const pollResult = await this.pollBatchStatus(batch.batchId, jobId);

      if (pollResult.status === 'completed') {
        const batchSuccess = batch.emails.length - pollResult.failure.length;
        successCount += batchSuccess;
        failedCount += pollResult.failure.length;

        pollResult.failure.forEach(email => {
          if (!failedEmails.includes(email)) {
            failedEmails.push(email);
          }
        });
      } else {
        failedCount += batch.emails.length;
        batch.emails.forEach(email => {
          if (!failedEmails.includes(email)) {
            failedEmails.push(email);
          }
        });
      }

      const pollProgress = 80 + Math.round(((i + 1) / submittedBatches.length) * 20);
      await db
        .update(exportJobsTable)
        .set({ progress: pollProgress, updatedAt: new Date() })
        .where(eq(exportJobsTable.id, jobId));
    }

    return { successCount, failedCount, failedEmails };
  }

  /**
   * Export segment contacts to ActiveCampaign using Bulk Import API
   */
  async exportSegmentContacts(
    jobId: string,
    contacts: Array<{ email: string; firstName?: string; lastName?: string; phone?: string; userId?: string; fieldValues?: Array<{ field: string; value: string }> }>,
    segmentName?: string
  ): Promise<void> {
    try {
      const [job] = await db
        .select()
        .from(exportJobsTable)
        .where(eq(exportJobsTable.id, jobId))
        .limit(1);

      if (!job) {
        throw new Error('Export job not found');
      }

      // Handle empty segments gracefully
      if (contacts.length === 0) {
        await db
          .update(exportJobsTable)
          .set({
            status: 'completed',
            currentPhase: 'completed',
            startedAt: new Date(),
            completedAt: new Date(),
            progress: 100,
            updatedAt: new Date(),
          })
          .where(eq(exportJobsTable.id, jobId));

        await this.addJobLog(jobId, {
          timestamp: new Date(),
          level: 'info',
          message: 'Empty segment - nothing to export'
        });

        return;
      }

      // Update job status to processing
      await db
        .update(exportJobsTable)
        .set({
          status: 'processing',
          currentPhase: 'sync',
          startedAt: new Date(),
          totalContacts: contacts.length,
          updatedAt: new Date(),
        })
        .where(eq(exportJobsTable.id, jobId));

      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'info',
        message: `Starting BULK export of ${contacts.length} contacts using ActiveCampaign Bulk Import API`
      });

      // ========================================
      // PHASE 1: SUBMIT BULK IMPORT BATCHES
      // ========================================
      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'info',
        message: `PHASE 1: Submitting bulk import batches (250 contacts each)...`
      });

      const bulkBatches = [];
      for (let i = 0; i < contacts.length; i += this.bulkBatchSize) {
        bulkBatches.push(contacts.slice(i, i + this.bulkBatchSize));
      }

      const submittedBatches: BulkImportBatch[] = [];
      const submissionErrors: Array<{ batchNumber: number; error: string }> = [];
      const failedContacts: Array<{ email: string; error: string; userId?: string }> = [];
      let totalSubmitted = 0;

      for (let i = 0; i < bulkBatches.length; i++) {
        await this.checkCancellation(jobId);

        const batch = bulkBatches[i];
        const payload = await this.buildBulkImportPayload(batch, jobId, segmentName);
        const submitResult = await this.submitBulkImportBatch(payload, i + 1, bulkBatches.length, jobId);

        if (submitResult.success && submitResult.batchId) {
          submittedBatches.push({
            batchId: submitResult.batchId,
            contactCount: batch.length,
            status: 'pending',
            contacts: batch
          });
          totalSubmitted += submitResult.queuedContacts || batch.length;
        } else {
          submissionErrors.push({
            batchNumber: i + 1,
            error: submitResult.error || 'Unknown error'
          });

          batch.forEach(contact => {
            failedContacts.push({
              email: contact.email,
              userId: contact.userId,
              error: `Batch submission failed: ${submitResult.error || 'Unknown error'}`
            });
          });
        }

        const phase1Progress = Math.min(Math.round(((i + 1) / bulkBatches.length) * 25), 25);
        await db
          .update(exportJobsTable)
          .set({ progress: phase1Progress, updatedAt: new Date() })
          .where(eq(exportJobsTable.id, jobId));

        if (i < bulkBatches.length - 1) {
          await new Promise(resolve => setTimeout(resolve, this.bulkApiRateLimit));
        }
      }

      if (submittedBatches.length === 0) {
        await db
          .update(exportJobsTable)
          .set({
            processedContacts: contacts.length,
            successfulContacts: 0,
            failedContacts: failedContacts.length,
            failedContactDetails: failedContacts.map(fc => ({
              userId: fc.userId || `email:${fc.email}`,
              email: fc.email,
              error: fc.error
            })),
            updatedAt: new Date(),
          })
          .where(eq(exportJobsTable.id, jobId));

        throw new Error(`All batch submissions failed. Errors: ${submissionErrors.map(e => `Batch ${e.batchNumber}: ${e.error}`).join('; ')}`);
      }

      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: submissionErrors.length > 0 ? 'warning' : 'success',
        message: `PHASE 1 COMPLETE: Submitted ${submittedBatches.length}/${bulkBatches.length} bulk import batches (${totalSubmitted} contacts queued)${submissionErrors.length > 0 ? `, ${submissionErrors.length} batches failed` : ''}`
      });

      // ========================================
      // PHASE 2: POLL BATCH STATUS
      // ========================================
      await db
        .update(exportJobsTable)
        .set({ currentPhase: 'tag', updatedAt: new Date() })
        .where(eq(exportJobsTable.id, jobId));

      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'info',
        message: `PHASE 2: Polling batch status until ActiveCampaign finishes processing...`
      });

      let totalSuccessful = 0;
      let totalFailed = 0;
      const successfulEmails: string[] = [];

      for (let i = 0; i < submittedBatches.length; i++) {
        await this.checkCancellation(jobId);

        const batch = submittedBatches[i];

        const pollResult = await this.pollBatchStatus(batch.batchId, jobId);

        if (pollResult.status === 'completed') {
          const failureCount = pollResult.failure.length;
          const successCount = batch.contactCount - failureCount;

          totalSuccessful += successCount;
          totalFailed += failureCount;

          const failureSet = new Set(pollResult.failure.map((e: string) => e.toLowerCase().trim()));
          batch.contacts.forEach(contact => {
            const normalizedEmail = contact.email.toLowerCase().trim();
            if (!failureSet.has(normalizedEmail)) {
              successfulEmails.push(contact.email);
            }
          });

          pollResult.failure.forEach((email: string) => {
            const contact = batch.contacts.find(c => c.email === email);
            if (contact) {
              failedContacts.push({
                email,
                userId: contact.userId,
                error: 'Bulk import failed (see ActiveCampaign logs)'
              });
            }
          });

          await this.addJobLog(jobId, {
            timestamp: new Date(),
            level: 'success',
            message: `Batch ${i + 1}/${submittedBatches.length} completed: ${successCount} successful, ${failureCount} failed`
          });
        } else {
          totalFailed += batch.contactCount;

          batch.contacts.forEach(contact => {
            failedContacts.push({
              email: contact.email,
              userId: contact.userId,
              error: `Batch poll ${pollResult.status}: ${pollResult.error || 'Unknown error'}`
            });
          });

          await this.addJobLog(jobId, {
            timestamp: new Date(),
            level: 'error',
            message: `Batch ${i + 1}/${submittedBatches.length} ${pollResult.status}: ${pollResult.error || 'Unknown error'}`,
            error: pollResult.error
          });
        }

        const phase2Progress = 25 + Math.min(Math.round(((i + 1) / submittedBatches.length) * 50), 50);
        await db
          .update(exportJobsTable)
          .set({ progress: phase2Progress, updatedAt: new Date() })
          .where(eq(exportJobsTable.id, jobId));
      }

      const submissionFailedCount = failedContacts.filter(fc => fc.error.includes('Batch submission failed')).length;
      totalFailed += submissionFailedCount;

      if (failedContacts.length > 0) {
        await db
          .update(exportJobsTable)
          .set({
            failedContactDetails: failedContacts.map(fc => ({
              userId: fc.userId || `email:${fc.email}`,
              email: fc.email,
              error: fc.error
            })),
            updatedAt: new Date(),
          })
          .where(eq(exportJobsTable.id, jobId));
      }

      // ========================================
      // PHASE 3: APPLY TAGS TO SUCCESSFUL CONTACTS
      // ========================================
      let phase3FailedCount = 0;
      if (successfulEmails.length > 0) {
        await this.addJobLog(jobId, {
          timestamp: new Date(),
          level: 'info',
          message: `PHASE 3: Waiting 5 seconds for ActiveCampaign to persist custom fields...`
        });

        await new Promise(resolve => setTimeout(resolve, 5000));

        const tagsToApply = ['import'];
        if (segmentName) {
          tagsToApply.push(segmentName);
        }

        await this.addJobLog(jobId, {
          timestamp: new Date(),
          level: 'info',
          message: `Applying tags to ${successfulEmails.length} successful contacts: ${tagsToApply.join(', ')}`
        });

        const tagResult = await this.applyTagsToContacts(
          successfulEmails,
          tagsToApply,
          jobId
        );

        phase3FailedCount = tagResult.failedCount;

        totalSuccessful -= tagResult.failedCount;
        totalFailed += tagResult.failedCount;

        if (tagResult.failedCount > 0) {
          tagResult.failedEmails.forEach(email => {
            failedContacts.push({
              email,
              userId: undefined,
              error: 'Phase 3: Tag application failed (contact not found or API error)'
            });
          });

          await db
            .update(exportJobsTable)
            .set({
              failedContactDetails: failedContacts.map(fc => ({
                userId: fc.userId || `email:${fc.email}`,
                email: fc.email,
                error: fc.error
              })),
              updatedAt: new Date(),
            })
            .where(eq(exportJobsTable.id, jobId));
        }

        await this.addJobLog(jobId, {
          timestamp: new Date(),
          level: tagResult.failedCount > 0 ? 'warning' : 'success',
          message: `Tag application complete: ${tagResult.successCount} tagged, ${tagResult.failedCount} failed`
        });
      }

      // ========================================
      // FINALIZE JOB
      // ========================================
      const hadSubmissionFailures = submissionErrors.length > 0;
      const finalStatus = totalFailed === 0 && !hadSubmissionFailures
        ? 'completed'
        : totalSuccessful > 0
          ? 'partial'
          : 'failed';

      const actualProcessed = totalSuccessful + totalFailed;

      await db
        .update(exportJobsTable)
        .set({
          status: finalStatus,
          currentPhase: 'completed',
          completedAt: new Date(),
          processedContacts: actualProcessed,
          successfulContacts: totalSuccessful,
          failedContacts: totalFailed,
          progress: 100,
          updatedAt: new Date(),
        })
        .where(eq(exportJobsTable.id, jobId));

      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: finalStatus === 'completed' ? 'success' : 'warning',
        message: `Bulk export completed: ${totalSuccessful} successful, ${totalFailed} failed`
      });

    } catch (error: any) {
      if (error instanceof JobCancelledException) {
        console.log(`Export job ${jobId} was cancelled by user`);

        await this.addJobLog(jobId, {
          timestamp: new Date(),
          level: 'warning',
          message: `Export stopped: Job was cancelled by user`
        });

        return;
      }

      console.error('Error exporting contacts:', error);

      await db
        .update(exportJobsTable)
        .set({
          status: 'failed',
          completedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(exportJobsTable.id, jobId));

      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'error',
        message: `Export failed: ${error.message}`,
        error: error.stack
      });

      throw error;
    }
  }

  /**
   * Retry failed contacts from a previous export job
   */
  async retryFailedContacts(
    originalJobId: string
  ): Promise<string> {
    const [originalJob] = await db
      .select()
      .from(exportJobsTable)
      .where(eq(exportJobsTable.id, originalJobId))
      .limit(1);

    if (!originalJob) {
      throw new Error('Original job not found');
    }

    const failedDetails = originalJob.failedContactDetails as any[];
    if (!failedDetails || failedDetails.length === 0) {
      throw new Error('No failed contacts to retry');
    }

    // Create new job for retry
    const retryJobId = nanoid();
    await db.insert(exportJobsTable).values({
      id: retryJobId,
      segmentId: originalJob.segmentId,
      segmentName: `${originalJob.segmentName} (Retry)`,
      status: 'pending',
      totalContacts: 0,
      processedContacts: 0,
      successfulContacts: 0,
      failedContacts: 0,
      progress: 0,
      logs: [],
      failedContactDetails: [],
    });

    const failedContacts = failedDetails.map((fc: any) => ({
      userId: fc.userId,
      email: fc.email,
      firstName: '',
      lastName: '',
      phone: '',
      fieldValues: []
    }));

    const segmentName = originalJob.segmentName;

    this.exportSegmentContacts(retryJobId, failedContacts, segmentName).catch(err => {
      console.error('Error in retry export:', err);
    });

    return retryJobId;
  }
}

export const activeCampaignService = new ActiveCampaignService();
