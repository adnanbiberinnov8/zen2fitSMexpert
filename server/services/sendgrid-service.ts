import sgMail from '@sendgrid/mail';
import { SendGridTemplate } from '../../shared/campaign-schema.js';

export class SendGridService {
  private apiKey: string;
  private baseUrl = 'https://api.sendgrid.com/v3';

  constructor() {
    this.apiKey = process.env.SENDGRID_API_KEY || '';
    if (this.apiKey) {
      sgMail.setApiKey(this.apiKey);
    }
  }

  isConfigured(): boolean {
    return !!this.apiKey;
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
      custom_args: { campaign_id: string; recipient_id: string };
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
}

export const sendGridService = new SendGridService();