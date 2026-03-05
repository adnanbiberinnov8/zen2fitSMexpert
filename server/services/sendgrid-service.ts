import sgMail from '@sendgrid/mail';
import { SendGridTemplate } from '../../shared/campaign-schema.js';

export class SendGridService {
  private baseUrl = 'https://api.sendgrid.com/v3';

  private getApiKey(): string {
    return process.env.SENDGRID_API_KEY || process.env.SENDGRID_KEY || '';
  }

  isConfigured(): boolean {
    return !!this.getApiKey();
  }

  private get apiKey(): string {
    const key = this.getApiKey();
    if (key) sgMail.setApiKey(key);
    return key;
  }

  async getTemplates(): Promise<SendGridTemplate[]> {
    if (!this.isConfigured()) {
      // Return mock templates when SendGrid is not configured
      return [
        {
          id: 'template-1',
          name: 'Welcome Email',
          generation: 'dynamic' as const,
          updated_at: new Date().toISOString(),
          versions: [{
            id: 'version-1',
            name: 'Welcome Email v1',
            active: 1,
            updated_at: new Date().toISOString(),
            subject: 'Welcome to our platform!'
          }]
        },
        {
          id: 'template-2', 
          name: 'Newsletter Template',
          generation: 'dynamic' as const,
          updated_at: new Date().toISOString(),
          versions: [{
            id: 'version-2',
            name: 'Newsletter v1',
            active: 1,
            updated_at: new Date().toISOString(),
            subject: 'Monthly Newsletter'
          }]
        }
      ];
    }

    try {
      const response = await fetch(`${this.baseUrl}/templates?generations=dynamic`, {
        headers: {
          'Authorization': `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json'
        }
      });

      if (!response.ok) {
        throw new Error(`SendGrid API error: ${response.status} ${response.statusText}`);
      }

      const data = await response.json();
      
      // Get template versions for each template
      const templatesWithVersions = await Promise.all(
        data.templates.map(async (template: any) => {
          const versionsResponse = await fetch(`${this.baseUrl}/templates/${template.id}/versions`, {
            headers: {
              'Authorization': `Bearer ${this.apiKey}`,
              'Content-Type': 'application/json'
            }
          });

          const versionsData = versionsResponse.ok ? await versionsResponse.json() : { versions: [] };
          
          return {
            ...template,
            versions: versionsData.versions || []
          };
        })
      );

      return templatesWithVersions;
    } catch (error) {
      console.error('Error fetching SendGrid templates:', error);
      throw error;
    }
  }

  async sendBatch(campaignData: {
    templateId: string;
    fromEmail: string;
    fromName: string;
    category: string;
    asmGroupId?: number;
    ipPool?: string;
    personalizations: Array<{
      to: Array<{ email: string }>;
      dynamic_template_data: any;
      custom_args: { campaign_id: string; recipient_id?: string };
      send_at?: number;
    }>;
  }) {
    if (!this.isConfigured()) {
      // Simulate sending when SendGrid is not configured
      console.log('SendGrid not configured - simulating email send for:', {
        templateId: campaignData.templateId,
        recipientCount: campaignData.personalizations.length,
        category: campaignData.category
      });
      
      // Simulate processing delay
      await new Promise(resolve => setTimeout(resolve, 100));
      
      return [{
        statusCode: 202,
        body: {},
        headers: {}
      }];
    }
    try {
      const mailData = {
        from: {
          email: campaignData.fromEmail,
          name: campaignData.fromName
        },
        template_id: campaignData.templateId,
        personalizations: campaignData.personalizations,
        categories: [campaignData.category],
        ...(campaignData.asmGroupId && {
          asm: { group_id: campaignData.asmGroupId }
        }),
        ...(campaignData.ipPool && {
          ip_pool_name: campaignData.ipPool
        })
      };

      const response = await sgMail.send(mailData as any);
      return response;
    } catch (error: any) {
      console.error('SendGrid batch send error:', error);
      
      if (error.code === 429) {
        // Rate limited - extract retry-after if available
        const retryAfter = error.response?.headers?.['retry-after'];
        throw new Error(`Rate limited. Retry after: ${retryAfter || 'unknown'}`);
      }
      
      throw error;
    }
  }

  async verifyWebhookSignature(payload: string, signature: string, timestamp: string): Promise<boolean> {
    try {
      const crypto = await import('crypto');
      let publicKey = process.env.WEBHOOK_PUBLIC_KEY;
      
      if (!publicKey) {
        console.error('WEBHOOK_PUBLIC_KEY not configured');
        return false;
      }

      // Ensure the public key is in proper PEM format for Ed25519
      if (!publicKey.includes('BEGIN PUBLIC KEY')) {
        // Convert base64 key to PEM format if needed
        const base64Key = publicKey.replace(/\s/g, '');
        publicKey = `-----BEGIN PUBLIC KEY-----\n${base64Key}\n-----END PUBLIC KEY-----`;
      }

      // Create verification payload
      const timestampedPayload = timestamp + payload;
      
      // Verify ed25519 signature using Node.js crypto
      const isValid = crypto.verify(
        'Ed25519',
        Buffer.from(timestampedPayload, 'utf8'),
        publicKey,
        Buffer.from(signature, 'base64')
      );
      
      return isValid;
    } catch (error) {
      console.error('Webhook signature verification error:', error);
      return false;
    }
  }

  /**
   * Fetch a specific template version and parse its variables
   */
  async getTemplateVariables(templateId: string): Promise<{ variables: string[], rawHtml?: string }> {
    if (!this.isConfigured()) {
      // Return mock variables for testing
      return {
        variables: ['first_name', 'last_name', 'email', 'unsubscribe_url']
      };
    }

    try {
      // First get the template to find the active version
      const templateResponse = await fetch(`${this.baseUrl}/templates/${templateId}`, {
        headers: {
          'Authorization': `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json'
        }
      });

      if (!templateResponse.ok) {
        throw new Error(`Failed to fetch template: ${templateResponse.status}`);
      }

      const templateData = await templateResponse.json();
      
      // Find the active version
      const activeVersion = templateData.versions?.find((v: any) => v.active === 1);
      if (!activeVersion) {
        return { variables: [] };
      }

      // Fetch the full version content
      const versionResponse = await fetch(`${this.baseUrl}/templates/${templateId}/versions/${activeVersion.id}`, {
        headers: {
          'Authorization': `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json'
        }
      });

      if (!versionResponse.ok) {
        throw new Error(`Failed to fetch template version: ${versionResponse.status}`);
      }

      const versionData = await versionResponse.json();
      
      // Parse Handlebars variables from HTML content, plain content, and subject
      const variables = new Set<string>();
      
      const parseHandlebars = (content: string) => {
        if (!content) return;
        
        // Match {{variable}}, {{#if variable}}, {{#each variable}}, {{variable.nested}}
        const patterns = [
          /\{\{\s*([a-zA-Z_][a-zA-Z0-9_\.]*)\s*\}\}/g,  // {{variable}}
          /\{\{#(?:if|each|unless)\s+([a-zA-Z_][a-zA-Z0-9_\.]*)/g,  // {{#if variable}}
          /\{\{[/>]?\s*([a-zA-Z_][a-zA-Z0-9_\.]*)\s*\}\}/g  // {{/variable}} or {{>partial}}
        ];
        
        for (const pattern of patterns) {
          let match;
          while ((match = pattern.exec(content)) !== null) {
            const varName = match[1];
            // Skip Handlebars built-in helpers
            if (!['if', 'each', 'unless', 'else', 'this', 'with'].includes(varName)) {
              // Extract the root variable name (before any dots)
              const rootVar = varName.split('.')[0];
              variables.add(rootVar);
              // Also add the full path for nested variables
              if (varName.includes('.')) {
                variables.add(varName);
              }
            }
          }
        }
      };
      
      parseHandlebars(versionData.html_content || '');
      parseHandlebars(versionData.plain_content || '');
      parseHandlebars(versionData.subject || '');
      
      // Also check test_data if available for additional hints
      if (versionData.test_data) {
        try {
          const testData = typeof versionData.test_data === 'string' 
            ? JSON.parse(versionData.test_data) 
            : versionData.test_data;
          Object.keys(testData).forEach(key => variables.add(key));
        } catch (e) {
          // Ignore parse errors
        }
      }
      
      // Sanitize and limit variables
      const sanitizedVariables = Array.from(variables)
        .filter(v => /^[a-zA-Z_][a-zA-Z0-9_\.]*$/.test(v)) // Valid Handlebars variable names
        .filter(v => v.length <= 64) // Limit variable name length
        .slice(0, 50) // Limit to 50 variables max
        .sort();
      
      return {
        variables: sanitizedVariables,
        rawHtml: versionData.html_content
      };
    } catch (error) {
      console.error('Error fetching template variables:', error);
      throw error;
    }
  }

  /**
   * Create a SendGrid Dynamic Template
   */
  async createDynamicTemplate(name: string): Promise<{ templateId: string } | null> {
    if (!this.isConfigured()) return null;

    try {
      const response = await fetch(`${this.baseUrl}/templates`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name, generation: 'dynamic' }),
      });

      if (!response.ok) {
        const err = await response.text();
        console.error('[SendGrid] Failed to create template:', err);
        return null;
      }

      const data = await response.json();
      return { templateId: data.id };
    } catch (error) {
      console.error('[SendGrid] Error creating dynamic template:', error);
      return null;
    }
  }

  /**
   * Create or update a version on a SendGrid Dynamic Template
   */
  async upsertTemplateVersion(
    templateId: string,
    versionId: string | null,
    params: { name: string; subject: string; htmlContent: string }
  ): Promise<{ versionId: string } | null> {
    if (!this.isConfigured()) return null;

    try {
      const body = {
        name: params.name,
        subject: params.subject || '{{subject}}',
        html_content: params.htmlContent,
        active: 1,
      };

      let response: Response;

      if (versionId) {
        // Update existing version
        response = await fetch(`${this.baseUrl}/templates/${templateId}/versions/${versionId}`, {
          method: 'PATCH',
          headers: {
            'Authorization': `Bearer ${this.apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(body),
        });
      } else {
        // Create new version
        response = await fetch(`${this.baseUrl}/templates/${templateId}/versions`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${this.apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(body),
        });
      }

      if (!response.ok) {
        const err = await response.text();
        console.error('[SendGrid] Failed to upsert template version:', err);
        return null;
      }

      const data = await response.json();
      return { versionId: data.id };
    } catch (error) {
      console.error('[SendGrid] Error upserting template version:', error);
      return null;
    }
  }

  /**
   * Delete a SendGrid Dynamic Template
   */
  async deleteDynamicTemplate(templateId: string): Promise<boolean> {
    if (!this.isConfigured()) return false;

    try {
      const response = await fetch(`${this.baseUrl}/templates/${templateId}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${this.apiKey}`,
        },
      });
      return response.ok || response.status === 404;
    } catch (error) {
      console.error('[SendGrid] Error deleting template:', error);
      return false;
    }
  }
}

export const sendGridService = new SendGridService();