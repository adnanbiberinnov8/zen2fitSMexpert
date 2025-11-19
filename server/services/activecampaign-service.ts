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
  private batchSize = 250; // ActiveCampaign best practice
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
   * Poll contact fieldValues to confirm custom fields are persisted
   * This is critical because ActiveCampaign automations need fields to be available
   */
  private async waitForCustomFieldsPersisted(contactId: string, expectedFieldCount: number, maxRetries = 3): Promise<boolean> {
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        console.log(`🔄 Polling contact ${contactId} for custom fields (attempt ${attempt}/${maxRetries})...`);
        
        const response = await this.client.get(`/api/3/contacts/${contactId}/fieldValues`);
        const fieldValues = response.data.fieldValues || [];
        
        console.log(`📊 Found ${fieldValues.length} custom fields, expected ${expectedFieldCount}`);
        
        if (fieldValues.length >= expectedFieldCount) {
          console.log(`✅ Custom fields confirmed persisted for contact ${contactId}`);
          return true;
        }
        
        // Wait before next attempt (2 seconds)
        if (attempt < maxRetries) {
          console.log(`⏳ Waiting 2s before retry...`);
          await new Promise(resolve => setTimeout(resolve, 2000));
        }
      } catch (error: any) {
        console.error(`⚠️  Error polling contact ${contactId}:`, error.response?.data || error.message);
        // Continue to next attempt
      }
    }
    
    console.warn(`⚠️  Custom fields not confirmed after ${maxRetries} attempts for contact ${contactId}`);
    return false;
  }

  /**
   * Sync a single contact to ActiveCampaign
   * IMPORTANT: This method makes 2+ API calls with polling to ensure custom fields are available
   */
  private async syncContact(contact: ActiveCampaignContact): Promise<{ 
    success: boolean; 
    contactId?: string; 
    error?: string;
    dataSent?: any;
    tagApplied?: boolean;
    tagError?: string | null;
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
      
      console.log('📤 Sending to ActiveCampaign:', {
        email: contactData.email,
        fieldValues: contactData.fieldValues
      });

      // First API call: Create or update contact
      const response = await this.client.post('/api/3/contact/sync', {
        contact: contactData
      });

      const contactId = response.data.contact.id;
      console.log(`✅ Contact synced: ${contactData.email} (ID: ${contactId})`);

      // CRITICAL: Wait for custom fields to be persisted before applying tag
      // This ensures automations can access the fields when they trigger
      const expectedFieldCount = fieldValuesWithIds.length;
      if (expectedFieldCount > 0) {
        console.log(`⏳ Waiting for ${expectedFieldCount} custom fields to be persisted...`);
        const fieldsReady = await this.waitForCustomFieldsPersisted(contactId, expectedFieldCount);
        
        if (!fieldsReady) {
          console.warn(`⚠️  Proceeding with tag application despite unconfirmed fields for ${contactData.email}`);
        }
      }

      // Apply "import" tag to contact (this triggers automations)
      let tagApplied = false;
      let tagError = null;
      try {
        const tagId = await this.getOrCreateImportTag();
        console.log('📌 Tag ID retrieved:', tagId);
        
        if (tagId) {
          const tagResponse = await this.client.post('/api/3/contactTags', {
            contactTag: {
              contact: contactId,
              tag: tagId
            }
          });
          console.log('✅ Tag "import" applied successfully to', contactData.email);
          tagApplied = true;
        } else {
          tagError = 'Tag ID is null or undefined';
          console.error('❌ Tag ID is null, cannot apply tag');
        }
      } catch (error: any) {
        tagError = error.response?.data?.message || error.message;
        console.error('❌ Error applying tag to contact:', error.response?.data || error.message);
        console.error('Full error:', JSON.stringify(error.response?.data, null, 2));
        // Don't fail the entire sync if tag fails
      }

      return { 
        success: true, 
        contactId,
        dataSent: contactData,
        tagApplied,
        tagError
      };
    } catch (error: any) {
      const errorMessage = error.response?.data?.message || error.message;
      return { success: false, error: errorMessage };
    }
  }

  /**
   * Process a batch of contacts
   */
  private async processBatch(
    contacts: Array<{ email: string; firstName?: string; lastName?: string; phone?: string; userId?: string }>,
    jobId: string
  ): Promise<BatchResult> {
    const result: BatchResult = {
      successful: 0,
      failed: 0,
      errors: []
    };

    for (const contact of contacts) {
      const syncResult = await this.syncContact(contact);

      if (syncResult.success) {
        result.successful++;
        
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
        const tagStatus = syncResult.tagApplied 
          ? ' ✓ Tag "import" applied' 
          : ` ⚠️ Tag not applied${syncResult.tagError ? ` (${syncResult.tagError})` : ''}`;
        
        await this.addJobLog(jobId, {
          timestamp: new Date(),
          level: 'success',
          message: `Contact synced: ${contact.email}${dataSentStr}${tagStatus}`,
          contactEmail: contact.email,
          contactId: syncResult.contactId
        });
      } else {
        result.failed++;
        result.errors.push({ email: contact.email, error: syncResult.error || 'Unknown error' });
        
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
          message: `Failed to sync contact`,
          contactEmail: contact.email,
          error: syncResult.error
        });
      }

      // Rate limiting: Additional 1 second delay after tag request before next contact
      // Total: 1 sec (sync) + 1 sec (tag) + 1 sec (buffer) = ~0.66 req/sec aggregate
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
   * Export segment contacts to ActiveCampaign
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
      job.startedAt = new Date();
      job.totalContacts = contacts.length;
      await job.save();

      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'info',
        message: `Started export of ${contacts.length} contacts to ActiveCampaign`
      });

      // Ensure import tag exists
      await this.getOrCreateImportTag();

      // Process contacts in batches
      const batches = [];
      for (let i = 0; i < contacts.length; i += this.batchSize) {
        batches.push(contacts.slice(i, i + this.batchSize));
      }

      let totalSuccessful = 0;
      let totalFailed = 0;

      for (let i = 0; i < batches.length; i++) {
        const batch = batches[i];
        
        await this.addJobLog(jobId, {
          timestamp: new Date(),
          level: 'info',
          message: `Processing batch ${i + 1}/${batches.length} (${batch.length} contacts)`
        });

        const batchResult = await this.processBatch(batch, jobId);
        totalSuccessful += batchResult.successful;
        totalFailed += batchResult.failed;

        // Update job progress
        const processedContacts = (i + 1) * this.batchSize;
        const progress = Math.min(Math.round((processedContacts / contacts.length) * 100), 100);
        
        await ExportJob.findByIdAndUpdate(jobId, {
          processedContacts: Math.min(processedContacts, contacts.length),
          successfulContacts: totalSuccessful,
          failedContacts: totalFailed,
          progress
        });

        // Already delayed within processBatch (1sec per contact)
        // No additional delay needed between batches
      }

      // Mark job as completed
      const finalStatus = totalFailed === 0 ? 'completed' : (totalSuccessful > 0 ? 'partial' : 'failed');
      await ExportJob.findByIdAndUpdate(jobId, {
        status: finalStatus,
        completedAt: new Date(),
        processedContacts: contacts.length,
        successfulContacts: totalSuccessful,
        failedContacts: totalFailed,
        progress: 100
      });

      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: finalStatus === 'completed' ? 'success' : 'warning',
        message: `Export completed: ${totalSuccessful} successful, ${totalFailed} failed`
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
        message: `Export failed: ${error.message}`,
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
