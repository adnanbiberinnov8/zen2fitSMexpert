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

interface BatchResult {
  successful: number;
  failed: number;
  errors: Array<{ email: string; error: string }>;
}

export class ActiveCampaignService {
  private client: AxiosInstance;
  private batchSize = 1000; // Process in larger batches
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
   * Sync a single contact to ActiveCampaign (Phase 1: Sync only, no tagging)
   * This is now much faster as we don't poll or tag
   */
  private async syncContact(contact: ActiveCampaignContact): Promise<{ 
    success: boolean; 
    contactId?: string; 
    error?: string;
    dataSent?: any;
  }> {
    try {
      // Initialize field mapping if not already done
      await this.initializeFieldMapping();
      
      // Convert field names to IDs
      const fieldValuesWithIds = contact.fieldValues 
        ? this.convertFieldNamesToIds(contact.fieldValues)
        : [];
      
      const contactData = {
        email: contact.email,
        firstName: contact.firstName || '',
        lastName: contact.lastName || '',
        phone: contact.phone || '',
        fieldValues: fieldValuesWithIds
      };

      // Create or update contact with custom fields
      const response = await this.client.post('/api/3/contact/sync', {
        contact: contactData
      });

      const contactId = response.data.contact.id;

      return { 
        success: true, 
        contactId,
        dataSent: contactData
      };
    } catch (error: any) {
      const errorMessage = error.response?.data?.message || error.message;
      return { success: false, error: errorMessage };
    }
  }

  /**
   * Apply "import" tag to a contact (Phase 2: Tagging)
   */
  private async applyImportTagToContact(contactId: string, email: string): Promise<{ 
    success: boolean; 
    error?: string;
  }> {
    try {
      const tagId = await this.getOrCreateImportTag();
      
      if (!tagId) {
        return { success: false, error: 'Tag ID is null or undefined' };
      }
      
      await this.client.post('/api/3/contactTags', {
        contactTag: {
          contact: contactId,
          tag: tagId
        }
      });

      return { success: true };
    } catch (error: any) {
      const errorMessage = error.response?.data?.message || error.message;
      return { success: false, error: errorMessage };
    }
  }

  /**
   * Process a batch of contacts - Phase 1: Sync only
   */
  private async processSyncBatch(
    contacts: Array<{ email: string; firstName?: string; lastName?: string; phone?: string; userId?: string }>,
    jobId: string
  ): Promise<{ successful: number; failed: number; contactIds: Array<{ email: string; contactId: string }> }> {
    const result = {
      successful: 0,
      failed: 0,
      contactIds: [] as Array<{ email: string; contactId: string }>
    };

    for (const contact of contacts) {
      const syncResult = await this.syncContact(contact);

      if (syncResult.success && syncResult.contactId) {
        result.successful++;
        result.contactIds.push({ email: contact.email, contactId: syncResult.contactId });
        
        // Create detailed log message showing all data sent to ActiveCampaign
        const dataSentParts = [
          `firstName: "${syncResult.dataSent?.firstName || '(empty)'}"`,
          `lastName: "${syncResult.dataSent?.lastName || '(empty)'}"`,
          `phone: "${syncResult.dataSent?.phone || '(empty)'}"`
        ];
        
        // Add custom fields to log if present
        const fieldValues = syncResult.dataSent?.fieldValues || [];
        if (fieldValues.length > 0) {
          const customFieldsStr = fieldValues
            .map((fv: any) => `${fv.field}: "${fv.value}"`)
            .join(', ');
          dataSentParts.push(`CustomFields: {${customFieldsStr}}`);
        }
        
        const dataSentStr = ` [Sent: ${dataSentParts.join(', ')}]`;
        
        await this.addJobLog(jobId, {
          timestamp: new Date(),
          level: 'success',
          message: `[SYNC] Contact synced: ${contact.email}${dataSentStr}`,
          contactEmail: contact.email,
          contactId: syncResult.contactId
        });
      } else {
        result.failed++;
        
        // Store failed contact details for retry
        if (contact.userId) {
          await ExportJob.findByIdAndUpdate(jobId, {
            $push: {
              failedContactDetails: {
                userId: contact.userId,
                email: contact.email,
                error: syncResult.error || 'Unknown error'
              }
            }
          });
        }
        
        await this.addJobLog(jobId, {
          timestamp: new Date(),
          level: 'error',
          message: `[SYNC] Failed to sync contact`,
          contactEmail: contact.email,
          error: syncResult.error
        });
      }

      // Rate limiting: 1 second delay between syncs
      await new Promise(resolve => setTimeout(resolve, 1000));
    }

    return result;
  }

  /**
   * Process a batch of contacts - Phase 2: Tag only
   */
  private async processTagBatch(
    contactIds: Array<{ email: string; contactId: string }>,
    contactsMap: Map<string, { userId?: string; email: string }>,
    jobId: string
  ): Promise<{ successful: number; failed: number }> {
    const result = {
      successful: 0,
      failed: 0
    };

    for (const { email, contactId } of contactIds) {
      const tagResult = await this.applyImportTagToContact(contactId, email);

      if (tagResult.success) {
        result.successful++;
        
        await this.addJobLog(jobId, {
          timestamp: new Date(),
          level: 'success',
          message: `[TAG] Tag "import" applied to ${email}`,
          contactEmail: email,
          contactId
        });
      } else {
        result.failed++;
        
        // Store failed tag details for retry (like we do for sync failures)
        const contactInfo = contactsMap.get(email);
        if (contactInfo?.userId) {
          await ExportJob.findByIdAndUpdate(jobId, {
            $push: {
              failedContactDetails: {
                userId: contactInfo.userId,
                email: email,
                error: `Tag failed: ${tagResult.error || 'Unknown error'}`
              }
            }
          });
        }
        
        await this.addJobLog(jobId, {
          timestamp: new Date(),
          level: 'error',
          message: `[TAG] Failed to apply tag`,
          contactEmail: email,
          contactId,
          error: tagResult.error
        });
      }

      // Rate limiting: 1 second delay between tags
      await new Promise(resolve => setTimeout(resolve, 1000));
    }

    return result;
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
   * Export segment contacts to ActiveCampaign using two-phase approach:
   * Phase 1: Sync all contacts with custom fields (no tagging)
   * Phase 2: Apply "import" tag to all synced contacts
   * 
   * This approach is much faster as we don't poll after each contact.
   * By the time Phase 1 completes, all custom fields are persisted.
   */
  async exportSegmentContacts(
    jobId: string,
    contacts: Array<{ email: string; firstName?: string; lastName?: string; phone?: string; userId?: string }>
  ): Promise<void> {
    try {
      const job = await ExportJob.findById(jobId);
      if (!job) {
        throw new Error('Export job not found');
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
        message: `🚀 Started two-phase export of ${contacts.length} contacts to ActiveCampaign`
      });

      // Ensure import tag exists and field mapping is initialized
      await this.getOrCreateImportTag();

      // ========================================
      // PHASE 1: SYNC ALL CONTACTS
      // ========================================
      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'info',
        message: `📥 PHASE 1: Syncing ${contacts.length} contacts with custom fields...`
      });

      // Process contacts in batches of 1000
      const syncBatches = [];
      for (let i = 0; i < contacts.length; i += this.batchSize) {
        syncBatches.push(contacts.slice(i, i + this.batchSize));
      }

      let totalSynced = 0;
      let totalSyncFailed = 0;
      const allContactIds: Array<{ email: string; contactId: string }> = [];

      for (let i = 0; i < syncBatches.length; i++) {
        const batch = syncBatches[i];
        
        await this.addJobLog(jobId, {
          timestamp: new Date(),
          level: 'info',
          message: `[SYNC] Processing batch ${i + 1}/${syncBatches.length} (${batch.length} contacts)`
        });

        const batchResult = await this.processSyncBatch(batch, jobId);
        totalSynced += batchResult.successful;
        totalSyncFailed += batchResult.failed;
        allContactIds.push(...batchResult.contactIds);

        // Update job progress (Phase 1 is 50% of total progress)
        const processedContacts = (i + 1) * this.batchSize;
        const phase1Progress = Math.min(Math.round((processedContacts / contacts.length) * 50), 50);
        
        await ExportJob.findByIdAndUpdate(jobId, {
          processedContacts: Math.min(processedContacts, contacts.length),
          successfulContacts: totalSynced,
          failedContacts: totalSyncFailed,
          progress: phase1Progress,
          syncedContactIds: allContactIds.map(c => c.contactId)
        });
      }

      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'success',
        message: `✅ PHASE 1 COMPLETE: ${totalSynced} contacts synced, ${totalSyncFailed} failed`
      });

      // ========================================
      // PHASE 2: TAG ALL SYNCED CONTACTS
      // ========================================
      if (allContactIds.length === 0) {
        // Empty segment or all syncs failed - complete gracefully
        const finalStatus = totalSyncFailed === 0 ? 'completed' : 'failed';
        await ExportJob.findByIdAndUpdate(jobId, {
          status: finalStatus,
          currentPhase: 'completed',
          completedAt: new Date(),
          processedContacts: contacts.length,
          successfulContacts: 0,
          failedContacts: totalSyncFailed,
          progress: 100
        });

        await this.addJobLog(jobId, {
          timestamp: new Date(),
          level: totalSyncFailed === 0 ? 'info' : 'warning',
          message: `Export completed with no contacts to tag (${totalSyncFailed} failed to sync)`
        });

        return;
      }

      await ExportJob.findByIdAndUpdate(jobId, {
        currentPhase: 'tag'
      });

      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'info',
        message: `🏷️  PHASE 2: Applying "import" tag to ${allContactIds.length} synced contacts...`
      });

      // Create a map of email -> contact info for tag failure tracking
      const contactsMap = new Map<string, { userId?: string; email: string }>();
      contacts.forEach(c => {
        contactsMap.set(c.email, { userId: c.userId, email: c.email });
      });

      // Process tags in batches of 1000
      const tagBatches = [];
      for (let i = 0; i < allContactIds.length; i += this.batchSize) {
        tagBatches.push(allContactIds.slice(i, i + this.batchSize));
      }

      let totalTagged = 0;
      let totalTagFailed = 0;

      for (let i = 0; i < tagBatches.length; i++) {
        const batch = tagBatches[i];
        
        await this.addJobLog(jobId, {
          timestamp: new Date(),
          level: 'info',
          message: `[TAG] Processing batch ${i + 1}/${tagBatches.length} (${batch.length} contacts)`
        });

        const batchResult = await this.processTagBatch(batch, contactsMap, jobId);
        totalTagged += batchResult.successful;
        totalTagFailed += batchResult.failed;

        // Update job progress (Phase 2 is the remaining 50% of progress)
        const processedTags = (i + 1) * this.batchSize;
        const phase2Progress = 50 + Math.min(Math.round((processedTags / allContactIds.length) * 50), 50);
        
        await ExportJob.findByIdAndUpdate(jobId, {
          progress: phase2Progress
        });
      }

      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'success',
        message: `✅ PHASE 2 COMPLETE: ${totalTagged} contacts tagged, ${totalTagFailed} failed`
      });

      // ========================================
      // FINALIZE JOB
      // ========================================
      const totalFailed = totalSyncFailed + totalTagFailed;
      const totalSuccessful = totalTagged; // Only count as successful if both synced AND tagged
      const finalStatus = totalFailed === 0 ? 'completed' : (totalSuccessful > 0 ? 'partial' : 'failed');
      
      await ExportJob.findByIdAndUpdate(jobId, {
        status: finalStatus,
        currentPhase: 'completed',
        completedAt: new Date(),
        processedContacts: contacts.length,
        successfulContacts: totalSuccessful,
        failedContacts: totalFailed,
        progress: 100
      });

      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: finalStatus === 'completed' ? 'success' : 'warning',
        message: `🎉 Export completed: ${totalSuccessful} successful, ${totalFailed} failed (Sync: ${totalSyncFailed}, Tag: ${totalTagFailed})`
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
    this.exportSegmentContacts(jobId, failedContacts).catch(err => {
      console.error('Error in retry export:', err);
    });

    return jobId;
  }
}

export const activeCampaignService = new ActiveCampaignService();
