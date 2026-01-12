import axios, { AxiosInstance } from 'axios';
import { ExportJob } from '../models/ExportJob';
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
    const job = await ExportJob.findById(jobId).select('status').lean();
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
      console.log('📋 Fetching ActiveCampaign custom fields...');
      const response = await this.client.get('/api/3/fields', {
        params: { limit: 100 }
      });
      
      const fields = response.data.fields || [];
      fields.forEach((field: any) => {
        this.fieldIdMap.set(field.title, field.id);
      });
      
      console.log('✅ Field mapping initialized:', Array.from(this.fieldIdMap.entries()));
      this.fieldMappingInitialized = true;
    } catch (error: any) {
      console.error('❌ Error fetching custom fields:', error.response?.data || error.message);
      // Don't fail, just log the error
    }
  }
  
  /**
   * Convert field names to field IDs for ActiveCampaign API
   */
  private convertFieldNamesToIds(fieldValues: Array<{ field: string; value: string }>): Array<{ field: string; value: string }> {
    return fieldValues.map(fv => {
      const fieldId = this.fieldIdMap.get(fv.field);
      if (fieldId) {
        console.log(`✅ Mapped field "${fv.field}" to ID ${fieldId}`);
        return { field: fieldId, value: fv.value };
      } else {
        console.warn(`⚠️  No field ID found for "${fv.field}", skipping`);
        return null;
      }
    }).filter(Boolean) as Array<{ field: string; value: string }>;
  }

  /**
   * Get or create the "import" tag
   */
  private async getOrCreateImportTag(): Promise<string> {
    if (this.importTagId) {
      console.log('📌 Using cached tag ID:', this.importTagId);
      return this.importTagId;
    }

    try {
      console.log('🔍 Searching for "import" tag in ActiveCampaign...');
      
      // Search for existing "import" tag
      const response = await this.client.get('/api/3/tags', {
        params: { search: 'import' }
      });

      console.log('📋 Tags search response:', JSON.stringify(response.data, null, 2));

      const existingTag = response.data.tags?.find(
        (tag: any) => tag.tag.toLowerCase() === 'import'
      );

      if (existingTag) {
        console.log('✅ Found existing "import" tag with ID:', existingTag.id);
        this.importTagId = existingTag.id;
        return existingTag.id;
      }

      // Create "import" tag if it doesn't exist
      console.log('➕ Tag not found, creating new "import" tag...');
      const createResponse = await this.client.post('/api/3/tags', {
        tag: {
          tag: 'import',
          tagType: 'contact',
          description: 'Contacts imported from CDP system'
        }
      });

      console.log('✅ Tag created successfully:', JSON.stringify(createResponse.data, null, 2));
      this.importTagId = createResponse.data.tag.id;
      console.log('📌 New tag ID:', this.importTagId);
      
      if (!this.importTagId) {
        throw new Error('Failed to get tag ID from response');
      }
      
      return this.importTagId;
    } catch (error: any) {
      console.error('❌ Error getting/creating import tag:', error.response?.data || error.message);
      console.error('Full error details:', JSON.stringify(error.response?.data, null, 2));
      throw new Error(`Failed to setup import tag: ${error.message}`);
    }
  }

  /**
   * Build payload for bulk import API
   * Up to 250 contacts per batch with custom fields and tags
   */
  private async buildBulkImportPayload(
    contacts: Array<{ email: string; firstName?: string; lastName?: string; phone?: string; userId?: string; fieldValues?: Array<{ field: string; value: string }> }>,
    jobId: string,
    segmentName?: string
  ): Promise<any> {
    // Initialize field mapping
    await this.initializeFieldMapping();
    
    // Get import tag
    const tagId = await this.getOrCreateImportTag();
    
    const bulkContacts = contacts.map(contact => {
      // Sanitize email - remove ALL non-printable/invisible characters
      // This handles: zero-width spaces, non-breaking spaces, control characters, etc.
      const rawEmail = contact.email || '';
      let cleanEmail = rawEmail
        .trim()
        .toLowerCase()
        // Remove zero-width characters (U+200B, U+200C, U+200D, U+FEFF, etc.)
        .replace(/[\u200B-\u200D\uFEFF]/g, '')
        // Replace non-breaking space with regular space, then trim
        .replace(/\u00A0/g, ' ')
        // Remove all control characters (ASCII 0-31 and 127)
        .replace(/[\x00-\x1F\x7F]/g, '')
        // Remove any other invisible Unicode characters
        .replace(/[\u2000-\u200A\u2028\u2029\u202F\u205F\u3000]/g, '')
        .trim(); // Trim again after removing chars
      
      // Log if we changed the email (indicates hidden characters were present)
      if (cleanEmail !== rawEmail.trim().toLowerCase()) {
        console.warn(`⚠️  Cleaned hidden chars from email: "${rawEmail}" -> "${cleanEmail}"`);
      }
      
      // Basic email validation - warn about obvious issues
      if (!cleanEmail || !cleanEmail.includes('@')) {
        console.warn(`⚠️  Invalid email (no @ or empty): "${contact.email}"`);
      } else if (cleanEmail.match(/\.(c0m|c9m|con|comm|cim)$/i)) {
        console.warn(`⚠️  Suspicious email domain typo: ${cleanEmail}`);
      } else if (cleanEmail.match(/\s/)) {
        console.warn(`⚠️  Email contains whitespace: "${contact.email}"`);
      }
      
      // Convert field names to IDs for bulk API
      const fieldValuesWithIds = contact.fieldValues 
        ? this.convertFieldNamesToIds(contact.fieldValues)
        : [];
      
      // Build bulk contact object following ActiveCampaign bulk API format
      const bulkContact: any = {
        email: cleanEmail,
        first_name: (contact.firstName || '').trim(),
        last_name: (contact.lastName || '').trim(),
        phone: (contact.phone || '').trim(),
      };
      
      // Add custom fields in bulk API format: [{ id: fieldId, value: "value" }]
      if (fieldValuesWithIds.length > 0) {
        bulkContact.fields = fieldValuesWithIds
          .filter(fv => {
            const numericId = parseInt(fv.field);
            if (isNaN(numericId)) {
              console.warn(`⚠️  Skipping invalid field ID: "${fv.field}" for ${contact.email}`);
              return false;
            }
            return true;
          })
          .map(fv => ({
            id: parseInt(fv.field), // Bulk API needs numeric ID
            value: fv.value
          }));
      }
      
      // NOTE: Tags are NOT included in bulk import payload
      // They will be applied separately in Phase 3 after custom fields are written
      // This ensures ActiveCampaign has time to persist field updates before tagging
      
      return bulkContact;
    });
    
    // Filter out contacts with invalid emails using strict ActiveCampaign-compatible validation
    // AC requirements: username@domain.tld where:
    // - Username has at least 1 char, no special chars like " ( ) , : ; < > @ [ \ ]
    // - Domain has a dot with at least 2 letters after it
    const skippedEmails: string[] = [];
    const validContacts = bulkContacts.filter(c => {
      if (!c.email) {
        skippedEmails.push('(empty)');
        return false;
      }
      
      // Strict email validation matching ActiveCampaign's requirements
      // 1. Must have @ symbol
      if (!c.email.includes('@')) {
        skippedEmails.push(`${c.email} (no @)`);
        return false;
      }
      
      const [localPart, domain] = c.email.split('@');
      
      // 2. Local part must be at least 1 char
      if (!localPart || localPart.length === 0) {
        skippedEmails.push(`${c.email} (empty username)`);
        return false;
      }
      
      // 3. Domain must exist and have a dot
      if (!domain || !domain.includes('.')) {
        skippedEmails.push(`${c.email} (invalid domain)`);
        return false;
      }
      
      // 4. After the last dot, must have at least 2 letters (TLD)
      const tld = domain.split('.').pop() || '';
      if (tld.length < 2 || !/^[a-z]+$/i.test(tld)) {
        skippedEmails.push(`${c.email} (invalid TLD: ${tld})`);
        return false;
      }
      
      // 5. No forbidden special characters in local part: " ( ) , : ; < > [ \ ] and spaces
      if (/["(),:;<>\[\]\\]/.test(localPart) || /\s/.test(localPart)) {
        skippedEmails.push(`${c.email} (forbidden chars in username)`);
        return false;
      }
      
      // 6. No spaces anywhere
      if (/\s/.test(c.email)) {
        skippedEmails.push(`${c.email} (contains spaces)`);
        return false;
      }
      
      // 7. Check for non-ASCII characters (AC might reject these)
      if (!/^[\x20-\x7E]+$/.test(c.email)) {
        skippedEmails.push(`${c.email} (non-ASCII chars)`);
        return false;
      }
      
      return true;
    });
    
    if (skippedEmails.length > 0) {
      console.log(`📋 Filtered out ${skippedEmails.length} contacts with invalid emails:`);
      skippedEmails.slice(0, 20).forEach(e => console.log(`  - ${e}`));
      if (skippedEmails.length > 20) {
        console.log(`  ... and ${skippedEmails.length - 20} more`);
      }
    }
    
    return {
      contacts: validContacts
    };
  }

  /**
   * Submit a batch to ActiveCampaign bulk import API
   * Returns batchId for status polling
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
      
      // Log first contact for debugging
      if (payload.contacts.length > 0) {
        const firstContact = payload.contacts[0];
        console.log('📋 Sample contact payload:', JSON.stringify({
          email: firstContact.email,
          first_name: firstContact.first_name,
          last_name: firstContact.last_name,
          phone: firstContact.phone,
          fields: firstContact.fields,
          tags: firstContact.tags
        }, null, 2));
        
        // Debug: Log first 3 contacts' emails and their char codes to detect any issues
        console.log('📋 First 3 contact emails with char analysis:');
        payload.contacts.slice(0, 3).forEach((c: any, idx: number) => {
          const emailBytes = Buffer.from(c.email, 'utf8');
          console.log(`  [${idx}] "${c.email}" (${c.email.length} chars, ${emailBytes.length} bytes)`);
          if (c.email.length !== emailBytes.length) {
            console.log(`    ⚠️  Multi-byte chars detected!`);
          }
        });
      }
      
      const response = await this.client.post('/api/3/import/bulk_import', payload);
      
      const batchId = response.data.batchId;
      const queuedContacts = response.data.queued_contacts || 0;
      
      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'success',
        message: `✅ Batch ${batchNumber}/${totalBatches} submitted - BatchID: ${batchId}, Queued: ${queuedContacts} contacts`
      });
      
      return { 
        success: true, 
        batchId,
        queuedContacts
      };
    } catch (error: any) {
      const errorMessage = error.response?.data?.message || error.message;
      const errorDetails = error.response?.data || {};
      const failureReasons = errorDetails.failureReasons || errorDetails.errors || [];
      
      // Parse failure reasons to identify specific problematic contacts
      // ActiveCampaign returns: [{ contact: <index>, failureReason: "message" }, ...]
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
      
      // Log which specific emails are failing
      if (failedContactDetails.length > 0) {
        console.error('❌ Bulk import validation failures:');
        failedContactDetails.slice(0, 10).forEach(fc => {
          console.error(`  - Contact #${fc.index}: ${fc.email} -> ${fc.reason}`);
          // Log email char codes to detect hidden characters
          console.error(`    Email char codes: ${fc.email.split('').map(c => c.charCodeAt(0)).join(',')}`);
        });
        if (failedContactDetails.length > 10) {
          console.error(`  ... and ${failedContactDetails.length - 10} more failures`);
        }
      }
      
      // Enhanced error logging with full details
      console.error('❌ Bulk import submission error:', {
        message: errorMessage,
        failedContactCount: failedContactDetails.length,
        failedContacts: failedContactDetails.slice(0, 5),
        status: error.response?.status
      });
      
      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'error',
        message: `❌ Failed to submit batch ${batchNumber}/${totalBatches}: ${errorMessage}`,
        error: failedContactDetails.length > 0 
          ? `Failed contacts: ${failedContactDetails.slice(0, 5).map(fc => `${fc.email}: ${fc.reason}`).join('; ')}` 
          : `Error details: ${JSON.stringify(errorDetails)}`
      });
      
      // Return failure reasons for caller to handle
      const reasonStrings = failedContactDetails.map(fc => `${fc.email}: ${fc.reason}`);
      return { success: false, error: errorMessage, failureReasons: reasonStrings };
    }
  }

  /**
   * Poll batch status until completed or failed
   * Returns success/failed contact arrays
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
        const response = await this.client.get(`/api/3/import/info?batchId=${batchId}`);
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
        
        // Still processing, wait and retry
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
        
        // Wait before retry
        await new Promise(resolve => setTimeout(resolve, pollInterval));
      }
    }
    
    // Timeout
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
      await ExportJob.findByIdAndUpdate(jobId, {
        $push: { logs: log }
      });
    } catch (error) {
      console.error('Error adding job log:', error);
    }
  }

  /**
   * Build bulk import payload with ONLY tags (for Phase 3 tag application)
   * This creates a lightweight payload to update existing contacts with tags
   */
  private buildTagOnlyBulkImportPayload(
    emails: string[],
    tagNames: string[]
  ): { payload: any; skippedEmails: string[] } {
    const skippedEmails: string[] = [];
    
    const bulkContacts = emails
      .map(rawEmail => {
        // Apply the same email sanitization as buildBulkImportPayload
        let cleanEmail = (rawEmail || '')
          .trim()
          .toLowerCase()
          // Remove zero-width characters (U+200B, U+200C, U+200D, U+FEFF, etc.)
          .replace(/[\u200B-\u200D\uFEFF]/g, '')
          // Replace non-breaking space with regular space, then trim
          .replace(/\u00A0/g, ' ')
          // Remove all control characters (ASCII 0-31 and 127)
          .replace(/[\x00-\x1F\x7F]/g, '')
          // Remove any other invisible Unicode characters
          .replace(/[\u2000-\u200A\u2028\u2029\u202F\u205F\u3000]/g, '')
          .trim();
        
        // Validate email format
        if (!cleanEmail || !cleanEmail.includes('@')) {
          skippedEmails.push(`${rawEmail} (invalid format)`);
          return null;
        }
        
        // Check for whitespace in email (invalid)
        if (cleanEmail.match(/\s/)) {
          skippedEmails.push(`${cleanEmail} (contains whitespace)`);
          return null;
        }
        
        // Check for @ in local part (multiple @)
        const parts = cleanEmail.split('@');
        if (parts.length !== 2 || !parts[0] || !parts[1]) {
          skippedEmails.push(`${cleanEmail} (malformed)`);
          return null;
        }
        
        // Check for valid domain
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
   * Instead of one-by-one tag application, we use the bulk import API again
   * to update existing contacts with tags only
   * 
   * @param emails - Array of contact emails to tag
   * @param tags - Array of tag names to apply
   * @param jobId - Export job ID for logging
   * @returns Success/failure counts
   */
  private async applyTagsToContacts(
    emails: string[],
    tags: string[],
    jobId: string
  ): Promise<{ successCount: number; failedCount: number; failedEmails: string[] }> {
    let successCount = 0;
    let failedCount = 0;
    const failedEmails: string[] = [];

    // Use very small batch size for Phase 3 to avoid position-based validation issues
    // ActiveCampaign's bulk import has issues at unpredictable array positions
    const BATCH_SIZE = 25; // Very small batches to maximize success rate
    
    await this.addJobLog(jobId, {
      timestamp: new Date(),
      level: 'info',
      message: `🏷️  Using Bulk Import API to apply tags to ${emails.length} contacts (batches of ${BATCH_SIZE})`
    });
    const batches: string[][] = [];
    for (let i = 0; i < emails.length; i += BATCH_SIZE) {
      batches.push(emails.slice(i, i + BATCH_SIZE));
    }

    const submittedBatches: Array<{ batchId: string; emails: string[] }> = [];
    const submissionErrors: string[] = [];

    // Submit all tag batches with rate limiting (100 req/min)
    const RATE_LIMIT = 600; // 600ms between requests = 100 req/min
    
    for (let i = 0; i < batches.length; i++) {
      // Check if job was cancelled before processing next tag batch
      await this.checkCancellation(jobId);
      
      const batchEmails = batches[i];
      
      // Build tag-only payload with email sanitization
      const { payload, skippedEmails: batchSkipped } = this.buildTagOnlyBulkImportPayload(batchEmails, tags);
      
      // Log any skipped emails
      if (batchSkipped.length > 0) {
        await this.addJobLog(jobId, {
          timestamp: new Date(),
          level: 'warning',
          message: `⚠️  Batch ${i + 1}/${batches.length}: Skipped ${batchSkipped.length} invalid emails: ${batchSkipped.slice(0, 5).join(', ')}${batchSkipped.length > 5 ? '...' : ''}`
        });
        batchSkipped.forEach(email => failedEmails.push(email.split(' ')[0])); // Extract email before reason
      }
      
      // Skip batch if no valid emails remain
      if (payload.contacts.length === 0) {
        await this.addJobLog(jobId, {
          timestamp: new Date(),
          level: 'warning',
          message: `⚠️  Batch ${i + 1}/${batches.length}: No valid emails, skipping`
        });
        continue;
      }
      
      let result = await this.submitBulkImportBatch(
        payload,
        i + 1,
        batches.length,
        jobId
      );
      
      // RETRY MECHANISM: If batch fails due to validation, extract failing emails and retry
      if (!result.success && result.failureReasons && result.failureReasons.length > 0) {
        // Extract failing emails from error reasons (format: "email@example.com: Field 'email' incorrect format")
        const failingEmails = new Set(result.failureReasons.map(reason => reason.split(':')[0].trim().toLowerCase()));
        
        await this.addJobLog(jobId, {
          timestamp: new Date(),
          level: 'warning',
          message: `🔄 Batch ${i + 1}/${batches.length}: ${failingEmails.size} problematic emails detected, retrying without them...`
        });
        
        // Track the failing emails
        failingEmails.forEach(email => failedEmails.push(email));
        
        // Rebuild payload without the failing emails
        const cleanedContacts = payload.contacts.filter((c: any) => !failingEmails.has(c.email.toLowerCase()));
        
        if (cleanedContacts.length > 0) {
          const retryPayload = { contacts: cleanedContacts };
          result = await this.submitBulkImportBatch(
            retryPayload,
            i + 1,
            batches.length,
            jobId
          );
          
          if (result.success && result.batchId) {
            await this.addJobLog(jobId, {
              timestamp: new Date(),
              level: 'success',
              message: `✅ Batch ${i + 1}/${batches.length} retry succeeded: ${cleanedContacts.length} contacts queued`
            });
          }
        }
      }
      
      if (result.success && result.batchId) {
        submittedBatches.push({
          batchId: result.batchId,
          emails: payload.contacts.filter((c: any) => !failedEmails.includes(c.email.toLowerCase())).map((c: any) => c.email)
        });
      } else if (!result.success) {
        submissionErrors.push(result.error || 'Unknown error');
        // Track failed submissions - log more details if available
        if (result.failureReasons && result.failureReasons.length > 0) {
          await this.addJobLog(jobId, {
            timestamp: new Date(),
            level: 'error',
            message: `❌ Batch ${i + 1}/${batches.length} validation errors: ${result.failureReasons.slice(0, 3).join('; ')}${result.failureReasons.length > 3 ? '...' : ''}`
          });
        }
        // Only mark remaining emails as failed (not already tracked)
        batchEmails.forEach(email => {
          if (!failedEmails.includes(email)) {
            failedEmails.push(email);
          }
        });
      }
      
      // Rate limiting between batch submissions
      if (i < batches.length - 1) {
        await new Promise(resolve => setTimeout(resolve, RATE_LIMIT));
      }
      
      // Update progress (Phase 3 submission is 75-80%)
      const submissionProgress = 75 + Math.round((i + 1) / batches.length * 5);
      await ExportJob.findByIdAndUpdate(jobId, {
        progress: submissionProgress
      });
    }

    await this.addJobLog(jobId, {
      timestamp: new Date(),
      level: 'info',
      message: `📋 Tag batch submission complete: ${submittedBatches.length} batches submitted, ${submissionErrors.length} failed`
    });

    // Poll all tag batches
    await this.addJobLog(jobId, {
      timestamp: new Date(),
      level: 'info',
      message: `⏳ Polling tag batch status...`
    });

    for (let i = 0; i < submittedBatches.length; i++) {
      // Check if job was cancelled before polling next tag batch
      await this.checkCancellation(jobId);
      
      const batch = submittedBatches[i];
      
      const pollResult = await this.pollBatchStatus(batch.batchId, jobId);
      
      if (pollResult.status === 'completed') {
        const batchSuccess = batch.emails.length - pollResult.failure.length;
        successCount += batchSuccess;
        failedCount += pollResult.failure.length;
        
        // Track failed emails
        pollResult.failure.forEach(email => {
          if (!failedEmails.includes(email)) {
            failedEmails.push(email);
          }
        });
        
        await this.addJobLog(jobId, {
          timestamp: new Date(),
          level: 'success',
          message: `✅ Tag batch ${i + 1}/${submittedBatches.length} completed: ${batchSuccess} tagged, ${pollResult.failure.length} failed`
        });
      } else {
        // Batch failed - all emails in this batch failed
        failedCount += batch.emails.length;
        batch.emails.forEach(email => {
          if (!failedEmails.includes(email)) {
            failedEmails.push(email);
          }
        });
        
        await this.addJobLog(jobId, {
          timestamp: new Date(),
          level: 'error',
          message: `❌ Tag batch ${i + 1}/${submittedBatches.length} ${pollResult.status}: ${pollResult.error || 'Unknown error'}`
        });
      }
      
      // Update progress (Phase 3 polling is 80-100%)
      const pollProgress = 80 + Math.round(((i + 1) / submittedBatches.length) * 20);
      await ExportJob.findByIdAndUpdate(jobId, {
        progress: pollProgress
      });
    }

    return { successCount, failedCount, failedEmails };
  }

  /**
   * Export segment contacts to ActiveCampaign using Bulk Import API
   * - Phase 1: Submit batches (250 contacts each) to bulk import API
   * - Phase 2: Poll batch status until all batches complete
   * 
   * This is MUCH faster than individual syncs:
   * - 24k contacts: ~1-2 minutes to submit + ActiveCampaign processing time
   * - vs old approach: 14 hours of individual API calls
   */
  async exportSegmentContacts(
    jobId: string,
    contacts: Array<{ email: string; firstName?: string; lastName?: string; phone?: string; userId?: string; fieldValues?: Array<{ field: string; value: string }> }>,
    segmentName?: string
  ): Promise<void> {
    try {
      const job = await ExportJob.findById(jobId);
      if (!job) {
        throw new Error('Export job not found');
      }

      // Handle empty segments gracefully
      if (contacts.length === 0) {
        await ExportJob.findByIdAndUpdate(jobId, {
          status: 'completed',
          currentPhase: 'completed',
          startedAt: new Date(),
          completedAt: new Date(),
          progress: 100
        });
        
        await this.addJobLog(jobId, {
          timestamp: new Date(),
          level: 'info',
          message: 'Empty segment - nothing to export'
        });
        
        return;
      }

      // Update job status to processing
      job.status = 'processing';
      job.currentPhase = 'sync';
      job.startedAt = new Date();
      job.totalContacts = contacts.length;
      await job.save();

      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'info',
        message: `🚀 Starting BULK export of ${contacts.length} contacts using ActiveCampaign Bulk Import API`
      });

      // ========================================
      // PHASE 1: SUBMIT BULK IMPORT BATCHES
      // ========================================
      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'info',
        message: `📥 PHASE 1: Submitting bulk import batches (250 contacts each)...`
      });

      // Split into batches of 250 (ActiveCampaign bulk API max)
      const bulkBatches = [];
      for (let i = 0; i < contacts.length; i += this.bulkBatchSize) {
        bulkBatches.push(contacts.slice(i, i + this.bulkBatchSize));
      }

      const submittedBatches: BulkImportBatch[] = [];
      const submissionErrors: Array<{ batchNumber: number; error: string }> = [];
      const failedContacts: Array<{ email: string; error: string; userId?: string }> = [];
      let totalSubmitted = 0;

      for (let i = 0; i < bulkBatches.length; i++) {
        // Check if job was cancelled before processing next batch
        await this.checkCancellation(jobId);
        
        const batch = bulkBatches[i];
        
        // Build bulk import payload with segment name tag
        const payload = await this.buildBulkImportPayload(batch, jobId, segmentName);
        
        // Submit batch
        const submitResult = await this.submitBulkImportBatch(payload, i + 1, bulkBatches.length, jobId);
        
        if (submitResult.success && submitResult.batchId) {
          submittedBatches.push({
            batchId: submitResult.batchId,
            contactCount: batch.length,
            status: 'pending',
            contacts: batch // Store the actual contacts for later reference
          });
          totalSubmitted += submitResult.queuedContacts || batch.length;
        } else {
          // Track submission failure
          submissionErrors.push({
            batchNumber: i + 1,
            error: submitResult.error || 'Unknown error'
          });
          
          // Store ALL failed contacts from this batch (regardless of userId)
          batch.forEach(contact => {
            failedContacts.push({
              email: contact.email,
              userId: contact.userId, // May be undefined
              error: `Batch submission failed: ${submitResult.error || 'Unknown error'}`
            });
          });
        }

        // Update progress (Phase 1 is 25% of total)
        const phase1Progress = Math.min(Math.round(((i + 1) / bulkBatches.length) * 25), 25);
        await ExportJob.findByIdAndUpdate(jobId, {
          progress: phase1Progress
        });

        // Rate limiting: 600ms between requests (100 req/min)
        if (i < bulkBatches.length - 1) {
          await new Promise(resolve => setTimeout(resolve, this.bulkApiRateLimit));
        }
      }

      // Check if any batches were successfully submitted
      if (submittedBatches.length === 0) {
        // All submissions failed - persist failed contacts before throwing
        await ExportJob.findByIdAndUpdate(jobId, {
          processedContacts: contacts.length,
          successfulContacts: 0,
          failedContacts: failedContacts.length,
          failedContactDetails: failedContacts.map(fc => ({
            userId: fc.userId || `email:${fc.email}`,
            email: fc.email,
            error: fc.error
          }))
        });
        
        // Now throw the error
        throw new Error(`All batch submissions failed. Errors: ${submissionErrors.map(e => `Batch ${e.batchNumber}: ${e.error}`).join('; ')}`);
      }

      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: submissionErrors.length > 0 ? 'warning' : 'success',
        message: `✅ PHASE 1 COMPLETE: Submitted ${submittedBatches.length}/${bulkBatches.length} bulk import batches (${totalSubmitted} contacts queued)${submissionErrors.length > 0 ? `, ${submissionErrors.length} batches failed` : ''}`
      });

      // ========================================
      // PHASE 2: POLL BATCH STATUS
      // ========================================
      await ExportJob.findByIdAndUpdate(jobId, {
        currentPhase: 'tag'
      });

      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'info',
        message: `⏳ PHASE 2: Polling batch status until ActiveCampaign finishes processing...`
      });

      let totalSuccessful = 0;
      let totalFailed = 0;
      const successfulEmails: string[] = []; // Store successful emails for Phase 3

      for (let i = 0; i < submittedBatches.length; i++) {
        // Check if job was cancelled before polling next batch
        await this.checkCancellation(jobId);
        
        const batch = submittedBatches[i];
        
        await this.addJobLog(jobId, {
          timestamp: new Date(),
          level: 'info',
          message: `[POLL] Polling batch ${i + 1}/${submittedBatches.length} (BatchID: ${batch.batchId})...`
        });

        const pollResult = await this.pollBatchStatus(batch.batchId, jobId);
        
        if (pollResult.status === 'completed') {
          const failureCount = pollResult.failure.length;
          // Calculate success count: total contacts in batch minus failures
          const successCount = batch.contactCount - failureCount;
          
          totalSuccessful += successCount;
          totalFailed += failureCount;
          
          // Store successful contact emails for Phase 3 tagging
          // Normalize failure list for case-insensitive comparison
          const failureSet = new Set(pollResult.failure.map((e: string) => e.toLowerCase().trim()));
          batch.contacts.forEach(contact => {
            const normalizedEmail = contact.email.toLowerCase().trim();
            if (!failureSet.has(normalizedEmail)) {
              successfulEmails.push(contact.email);
            } else {
              console.log(`🚫 Excluding Phase 2 failed email from Phase 3: ${contact.email}`);
            }
          });
          
          // Store ALL failed contacts for retry (regardless of userId)
          // Use the batch's stored contacts for accurate lookup
          pollResult.failure.forEach((email: string) => {
            const contact = batch.contacts.find(c => c.email === email);
            if (contact) {
              failedContacts.push({
                email,
                userId: contact.userId, // May be undefined
                error: 'Bulk import failed (see ActiveCampaign logs)'
              });
            }
          });
          
          await this.addJobLog(jobId, {
            timestamp: new Date(),
            level: 'success',
            message: `✅ Batch ${i + 1}/${submittedBatches.length} completed: ${successCount} successful, ${failureCount} failed`
          });
        } else {
          // Batch failed or timed out - add all contacts from this batch to failed list
          totalFailed += batch.contactCount;
          
          // Use the batch's stored contacts (accurate even when earlier submissions failed)
          batch.contacts.forEach(contact => {
            failedContacts.push({
              email: contact.email,
              userId: contact.userId, // May be undefined
              error: `Batch poll ${pollResult.status}: ${pollResult.error || 'Unknown error'}`
            });
          });
          
          await this.addJobLog(jobId, {
            timestamp: new Date(),
            level: 'error',
            message: `❌ Batch ${i + 1}/${submittedBatches.length} ${pollResult.status}: ${pollResult.error || 'Unknown error'}`,
            error: pollResult.error
          });
        }

        // Update progress (Phase 2 is 50% of total, 25-75%)
        const phase2Progress = 25 + Math.min(Math.round(((i + 1) / submittedBatches.length) * 50), 50);
        await ExportJob.findByIdAndUpdate(jobId, {
          progress: phase2Progress
        });
      }

      // Add submission failures to total failed count
      const submissionFailedCount = failedContacts.filter(fc => fc.error.includes('Batch submission failed')).length;
      totalFailed += submissionFailedCount;

      // Store failed contact details for retry (use email as fallback identifier)
      if (failedContacts.length > 0) {
        await ExportJob.findByIdAndUpdate(jobId, {
          failedContactDetails: failedContacts.map(fc => ({
            userId: fc.userId || `email:${fc.email}`, // Use email as fallback ID
            email: fc.email,
            error: fc.error
          }))
        });
      }

      // ========================================
      // PHASE 3: APPLY TAGS TO SUCCESSFUL CONTACTS
      // ========================================
      // Always apply tags if there are successful contacts (at minimum, the "import" tag)
      let phase3FailedCount = 0;
      if (successfulEmails.length > 0) {
        await this.addJobLog(jobId, {
          timestamp: new Date(),
          level: 'info',
          message: `⏳ PHASE 3: Waiting 5 seconds for ActiveCampaign to persist custom fields...`
        });
        
        await new Promise(resolve => setTimeout(resolve, 5000));
        
        // Build tag list: always include "import", add segment name if present
        const tagsToApply = ['import'];
        if (segmentName) {
          tagsToApply.push(segmentName);
        }
        
        await this.addJobLog(jobId, {
          timestamp: new Date(),
          level: 'info',
          message: `🏷️ Applying tags to ${successfulEmails.length} successful contacts: ${tagsToApply.join(', ')}`
        });
        
        // Apply tags to successful contacts (using Phase 2 results, no re-polling)
        const tagResult = await this.applyTagsToContacts(
          successfulEmails,
          tagsToApply,
          jobId
        );
        
        phase3FailedCount = tagResult.failedCount;
        
        // Adjust totalSuccessful: Remove contacts that failed during tagging
        // These contacts were counted as "successful" in Phase 2, but failed to get tags in Phase 3
        const phase3SuccessCount = tagResult.successCount;
        const contactsAttempted = successfulEmails.length;
        const contactsLostInPhase3 = contactsAttempted - phase3SuccessCount - tagResult.failedCount;
        
        // Update totals: subtract Phase 3 failures from totalSuccessful, add to totalFailed
        totalSuccessful -= tagResult.failedCount;
        totalFailed += tagResult.failedCount;
        
        // Add Phase 3 failures to failedContactDetails
        if (tagResult.failedCount > 0) {
          // Add Phase 3 failed emails to failedContactDetails for retry
          tagResult.failedEmails.forEach(email => {
            failedContacts.push({
              email,
              userId: undefined, // We don't have userId for Phase 3 failures
              error: 'Phase 3: Tag application failed (contact not found or API error)'
            });
          });
          
          // Persist Phase 3 failures to database immediately
          await ExportJob.findByIdAndUpdate(jobId, {
            failedContactDetails: failedContacts.map(fc => ({
              userId: fc.userId || `email:${fc.email}`,
              email: fc.email,
              error: fc.error
            }))
          });
          
          await this.addJobLog(jobId, {
            timestamp: new Date(),
            level: 'warning',
            message: `⚠️  ${tagResult.failedCount} contacts failed during tag application (see logs above for details)`
          });
        }
        
        await this.addJobLog(jobId, {
          timestamp: new Date(),
          level: tagResult.failedCount > 0 ? 'warning' : 'success',
          message: `✅ Tag application complete: ${tagResult.successCount} tagged, ${tagResult.failedCount} failed`
        });
      }

      // ========================================
      // FINALIZE JOB
      // ========================================
      // Determine final status:
      // - completed: all contacts exported successfully (totalFailed === 0)
      // - partial: some succeeded, some failed
      // - failed: no contacts succeeded
      const hadSubmissionFailures = submissionErrors.length > 0;
      const finalStatus = totalFailed === 0 && !hadSubmissionFailures
        ? 'completed'
        : totalSuccessful > 0
          ? 'partial'
          : 'failed';
      
      // Calculate actual processed count (only count contacts from successfully submitted batches)
      const actualProcessed = totalSuccessful + totalFailed;
      
      await ExportJob.findByIdAndUpdate(jobId, {
        status: finalStatus,
        currentPhase: 'completed',
        completedAt: new Date(),
        processedContacts: actualProcessed,
        successfulContacts: totalSuccessful,
        failedContacts: totalFailed,
        progress: 100
      });

      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: finalStatus === 'completed' ? 'success' : 'warning',
        message: `🎉 Bulk export completed: ${totalSuccessful} successful, ${totalFailed} failed`
      });

    } catch (error: any) {
      // Check if this was a cancellation - don't overwrite cancelled status
      if (error instanceof JobCancelledException) {
        console.log(`🛑 Export job ${jobId} was cancelled by user`);
        
        await this.addJobLog(jobId, {
          timestamp: new Date(),
          level: 'warning',
          message: `🛑 Export stopped: Job was cancelled by user`
        });
        
        // Don't throw - cancellation is expected behavior
        return;
      }
      
      console.error('Error exporting contacts:', error);
      
      await ExportJob.findByIdAndUpdate(jobId, {
        status: 'failed',
        completedAt: new Date()
      });

      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'error',
        message: `❌ Export failed: ${error.message}`,
        error: error.stack
      });

      throw error;
    }
  }

  /**
   * Retry failed contacts from a previous export job
   * NOTE: This method is called from routes/activecampaign-export.ts
   * For retry to include full user data with custom fields, the route should 
   * re-fetch users and build contacts with proper field mappings
   */
  async retryFailedContacts(
    originalJobId: string
  ): Promise<string> {
    const originalJob = await ExportJob.findById(originalJobId);
    if (!originalJob) {
      throw new Error('Original job not found');
    }

    if (!originalJob.failedContactDetails || originalJob.failedContactDetails.length === 0) {
      throw new Error('No failed contacts to retry');
    }

    // Create new job for retry
    const retryJob = new ExportJob({
      segmentId: originalJob.segmentId,
      segmentName: `${originalJob.segmentName} (Retry)`,
      status: 'pending',
      totalContacts: 0,
      processedContacts: 0,
      successfulContacts: 0,
      failedContacts: 0,
      progress: 0,
      logs: [],
      failedContactDetails: []
    });

    await retryJob.save();

    // Use stored failed contact details with basic fields
    // Custom fields should be re-fetched in the route if needed for full retry
    const failedContacts = originalJob.failedContactDetails.map(fc => ({
      userId: fc.userId,
      email: fc.email,
      firstName: '',
      lastName: '',
      phone: '',
      fieldValues: [] // Empty for basic retry - route should handle full data fetch
    }));

    // Start export in background
    const jobId = (retryJob as any)._id.toString();
    // Retry with segment name from original job
    const job = await ExportJob.findById(originalJobId);
    const segmentName = job?.segmentName;
    
    this.exportSegmentContacts(jobId, failedContacts, segmentName).catch(err => {
      console.error('Error in retry export:', err);
    });

    return jobId;
  }
}

export const activeCampaignService = new ActiveCampaignService();
