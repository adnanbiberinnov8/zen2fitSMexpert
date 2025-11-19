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

export class ActiveCampaignService {
  private client: AxiosInstance;
  private bulkBatchSize = 250; // ActiveCampaign bulk API max
  private bulkApiRateLimit = 600; // 100 req/min = 600ms between requests
  private importTagId: string | null = null;
  private fieldIdMap: Map<string, string> = new Map(); // Map field names to IDs
  private fieldMappingInitialized = false;

  constructor() {
    const apiKey = process.env.ACTIVECAMPAIGN_API_KEY;
    const apiUrl = process.env.ACTIVECAMPAIGN_API_URL;

    if (!apiKey || !apiUrl) {
      throw new Error('ActiveCampaign API credentials not configured');
    }

    this.client = axios.create({
      baseURL: apiUrl,
      headers: {
        'Api-Token': apiKey,
        'Content-Type': 'application/json',
      },
      timeout: 30000,
    });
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
      // Basic email validation - warn about obvious typos
      if (contact.email && !contact.email.includes('@')) {
        console.warn(`⚠️  Invalid email (no @): ${contact.email}`);
      } else if (contact.email && contact.email.match(/\.(c0m|c9m|con|comm|cim)$/i)) {
        console.warn(`⚠️  Suspicious email domain typo: ${contact.email}`);
      }
      
      // Convert field names to IDs for bulk API
      const fieldValuesWithIds = contact.fieldValues 
        ? this.convertFieldNamesToIds(contact.fieldValues)
        : [];
      
      // Build bulk contact object following ActiveCampaign bulk API format
      const bulkContact: any = {
        email: contact.email,
        first_name: contact.firstName || '',
        last_name: contact.lastName || '',
        phone: contact.phone || '',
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
    
    return {
      contacts: bulkContacts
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
  ): Promise<{ success: boolean; batchId?: string; error?: string; queuedContacts?: number }> {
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
      
      // Enhanced error logging
      console.error('❌ Bulk import submission error:', {
        message: errorMessage,
        details: errorDetails,
        status: error.response?.status,
        sampleContact: payload.contacts[0]
      });
      
      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'error',
        message: `❌ Failed to submit batch ${batchNumber}/${totalBatches}`,
        error: `${errorMessage}${errorDetails.failureReasons ? ` | Reasons: ${JSON.stringify(errorDetails.failureReasons)}` : ''}`
      });
      
      return { success: false, error: errorMessage };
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
   * Apply tags to contacts via ActiveCampaign API
   * Phase 3 of export: Apply tags AFTER custom fields have been persisted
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

    // Pre-fetch and cache all tag IDs (outside the contact loop)
    const tagIdMap = new Map<string, string>();
    const tagFetchErrors: string[] = [];
    
    for (const tagName of tags) {
      try {
        const tagResponse = await this.client.get('/api/3/tags', {
          params: { search: tagName }
        });
        
        let tagId = tagResponse.data.tags?.find(
          (t: any) => t.tag.toLowerCase() === tagName.toLowerCase()
        )?.id;
        
        if (!tagId) {
          // Create tag if it doesn't exist
          const createResponse = await this.client.post('/api/3/tags', {
            tag: { tag: tagName, tagType: 'contact' }
          });
          tagId = createResponse.data.tag.id;
        }
        
        if (tagId) {
          tagIdMap.set(tagName, tagId);
        } else {
          tagFetchErrors.push(`Failed to get/create tag "${tagName}": No ID returned`);
        }
      } catch (error: any) {
        const errorMsg = `Error fetching/creating tag "${tagName}": ${error.message}`;
        console.error(errorMsg);
        tagFetchErrors.push(errorMsg);
      }
    }

    // Verify all requested tags have IDs
    if (tagIdMap.size !== tags.length) {
      const missingTags = tags.filter(t => !tagIdMap.has(t));
      
      for (const error of tagFetchErrors) {
        await this.addJobLog(jobId, {
          timestamp: new Date(),
          level: 'error',
          message: `❌ ${error}`
        });
      }
      
      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'error',
        message: `❌ Phase 3 failed: Unable to resolve tag IDs for: ${missingTags.join(', ')}`
      });
      
      return { successCount: 0, failedCount: emails.length, failedEmails: emails };
    }

    await this.addJobLog(jobId, {
      timestamp: new Date(),
      level: 'info',
      message: `🏷️  Cached ${tagIdMap.size} tag IDs: ${Array.from(tagIdMap.keys()).join(', ')}`
    });

    // Fetch all contacts by email to get their IDs (with rate limiting)
    const contactIds: Map<string, string> = new Map();
    const contactLookupRateLimit = 3000; // 20 req/min = 3 seconds between requests
    const contactLookupErrors: string[] = [];
    
    for (let i = 0; i < emails.length; i++) {
      const email = emails[i];
      try {
        const response = await this.client.get('/api/3/contacts', {
          params: { email, limit: 1 }
        });
        
        const contact = response.data.contacts?.[0];
        if (contact) {
          contactIds.set(email, contact.id);
        } else {
          // Contact not found in ActiveCampaign - count as failure
          failedCount++;
          failedEmails.push(email);
          contactLookupErrors.push(`Contact not found: ${email}`);
        }
        
        // Rate limiting for contact lookups
        if (i < emails.length - 1) {
          await new Promise(resolve => setTimeout(resolve, contactLookupRateLimit));
        }
      } catch (error: any) {
        const errorMsg = `Error fetching contact ${email}: ${error.message}`;
        console.error(errorMsg);
        contactLookupErrors.push(errorMsg);
        failedCount++;
        failedEmails.push(email);
      }
    }

    // Log contact lookup failures
    if (contactLookupErrors.length > 0) {
      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'error',
        message: `⚠️  ${contactLookupErrors.length} contacts could not be found for tagging`
      });
    }

    await this.addJobLog(jobId, {
      timestamp: new Date(),
      level: contactIds.size === 0 ? 'error' : 'info',
      message: `📋 Found ${contactIds.size} contacts to tag (${emails.length - contactIds.size} not found)`
    });

    // If no contacts were found, abort Phase 3
    if (contactIds.size === 0) {
      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'error',
        message: `❌ Phase 3 failed: No contacts found in ActiveCampaign`
      });
      
      return { successCount: 0, failedCount, failedEmails };
    }

    // Apply tags to each contact
    // Rate limit: 20 req/min for single contact operations (3000ms between requests)
    const tagRateLimit = 3000; // 3 seconds between requests
    
    let processed = 0;
    let apiCallCount = 0;
    
    for (const [email, contactId] of contactIds.entries()) {
      let contactHadError = false;
      let contactTagsApplied = 0;
      
      // Apply each tag to this contact
      for (const [tagName, tagId] of tagIdMap.entries()) {
        try {
          await this.client.post('/api/3/contactTags', {
            contactTag: {
              contact: contactId,
              tag: tagId
            }
          });
          
          apiCallCount++;
          contactTagsApplied++;
          
          // Rate limiting BETWEEN every API call
          await new Promise(resolve => setTimeout(resolve, tagRateLimit));
          
        } catch (error: any) {
          // Check if it's a duplicate tag error (which is OK)
          if (error.response?.data?.errors?.[0]?.title?.includes('already tagged')) {
            // Duplicate tag is fine - count as successfully applied
            contactTagsApplied++;
          } else {
            console.error(`Error tagging contact ${email} with tag "${tagName}":`, error.message);
            contactHadError = true;
          }
          
          // Still rate limit after errors
          await new Promise(resolve => setTimeout(resolve, tagRateLimit));
        }
      }
      
      // Count this contact as success ONLY if all tags were applied
      if (contactTagsApplied === tagIdMap.size) {
        successCount++;
      } else {
        // If any tag failed for this contact, count as failure
        failedCount++;
        failedEmails.push(email);
      }
      
      processed++;
      
      // Update progress (Phase 3 is 75-100%)
      const phase3Progress = 75 + Math.round((processed / contactIds.size) * 25);
      await ExportJob.findByIdAndUpdate(jobId, {
        progress: phase3Progress
      });
    }

    await this.addJobLog(jobId, {
      timestamp: new Date(),
      level: 'info',
      message: `📊 Tag application stats: ${apiCallCount} API calls made, rate: ${(apiCallCount * 3000 / 60000).toFixed(1)} req/min`
    });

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
          batch.contacts.forEach(contact => {
            if (!pollResult.failure.includes(contact.email)) {
              successfulEmails.push(contact.email);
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
