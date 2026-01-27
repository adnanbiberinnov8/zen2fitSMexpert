import sgMail from '@sendgrid/mail';
import type { User } from '@shared/schema';

const SENDGRID_API_KEY = process.env.SENDGRID_API_KEY || process.env.SENDGRID_KEY;

// Helper function to get FROM_EMAIL at runtime (not module load time)
function getFromEmail(): string {
  return process.env.FROM_EMAIL || 'noreply@yourcompany.com';
}

if (!SENDGRID_API_KEY) {
  console.warn('SENDGRID_API_KEY not found in environment variables');
} else {
  sgMail.setApiKey(SENDGRID_API_KEY);
}

export interface EmailParams {
  to: string;
  from?: string;
  subject: string;
  text?: string;
  html?: string;
}

export interface ContactListData {
  name: string;
  users: User[];
  segmentId?: string;
}

export async function sendEmail(params: EmailParams): Promise<boolean> {
  if (!SENDGRID_API_KEY) {
    throw new Error('SendGrid API key not configured');
  }

  try {
    await sgMail.send({
      to: params.to,
      from: params.from || getFromEmail(),
      subject: params.subject,
      text: params.text,
      html: params.html,
    });
    return true;
  } catch (error) {
    console.error('SendGrid email error:', error);
    return false;
  }
}

export async function createContactList(data: ContactListData): Promise<{ success: boolean; listId?: string; error?: string }> {
  if (!SENDGRID_API_KEY) {
    return { success: false, error: 'SendGrid API key not configured' };
  }

  try {
    // Create list
    const listResponse = await fetch('https://api.sendgrid.com/v3/marketing/lists', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${SENDGRID_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: data.name,
      }),
    });

    if (!listResponse.ok) {
      const error = await listResponse.text();
      throw new Error(`Failed to create list: ${error}`);
    }

    const list = await listResponse.json();
    const listId = list.id;

    // Add contacts to list
    if (data.users.length > 0) {
      const contacts = data.users.map(user => ({
        email: user.email,
        first_name: user.firstName || '',
        last_name: user.lastName || '',
        custom_fields: {
          user_id: user._id,
          username: user.username,
        },
      }));

      const contactsResponse = await fetch('https://api.sendgrid.com/v3/marketing/contacts', {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${SENDGRID_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          list_ids: [listId],
          contacts: contacts,
        }),
      });

      if (!contactsResponse.ok) {
        const error = await contactsResponse.text();
        console.error('Failed to add contacts to list:', error);
      }
    }

    return { success: true, listId };
  } catch (error) {
    console.error('SendGrid contact list creation error:', error);
    return { success: false, error: error instanceof Error ? error.message : 'Unknown error' };
  }
}

export async function getContactLists(): Promise<{ success: boolean; lists?: any[]; error?: string }> {
  if (!SENDGRID_API_KEY) {
    return { success: false, error: 'SendGrid API key not configured' };
  }

  try {
    const response = await fetch('https://api.sendgrid.com/v3/marketing/lists', {
      headers: {
        'Authorization': `Bearer ${SENDGRID_API_KEY}`,
      },
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Failed to fetch lists: ${error}`);
    }

    const data = await response.json();
    return { success: true, lists: data.result };
  } catch (error) {
    console.error('SendGrid lists fetch error:', error);
    return { success: false, error: error instanceof Error ? error.message : 'Unknown error' };
  }
}

export async function testConnection(): Promise<{ success: boolean; error?: string }> {
  if (!SENDGRID_API_KEY) {
    return { success: false, error: 'SendGrid API key not configured' };
  }

  try {
    const response = await fetch('https://api.sendgrid.com/v3/user/account', {
      headers: {
        'Authorization': `Bearer ${SENDGRID_API_KEY}`,
      },
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`SendGrid connection failed: ${error}`);
    }

    return { success: true };
  } catch (error) {
    console.error('SendGrid connection test error:', error);
    return { success: false, error: error instanceof Error ? error.message : 'Unknown error' };
  }
}

export interface TemplateEmailParams {
  to: string;
  templateId: string;
  dynamicTemplateData?: Record<string, any>;
  from?: { email: string; name?: string };
  subject?: string;
  asmGroupId?: number;
}

export async function sendTemplateEmail(params: TemplateEmailParams): Promise<{ success: boolean; messageId?: string; error?: string }> {
  if (!SENDGRID_API_KEY) {
    return { success: false, error: 'SendGrid API key not configured' };
  }

  try {
    const fromAddress = params.from || { email: getFromEmail() };
    
    // Log the from address being used for debugging
    console.log(`📧 SendGrid: Sending to ${params.to} from ${JSON.stringify(fromAddress)} (FROM_EMAIL env: ${process.env.FROM_EMAIL || 'NOT SET'})`);
    
    const msg: any = {
      to: params.to,
      from: fromAddress,
      templateId: params.templateId,
      dynamicTemplateData: params.dynamicTemplateData || {},
    };

    if (params.subject) {
      msg.subject = params.subject;
    }

    if (params.asmGroupId) {
      msg.asm = {
        groupId: params.asmGroupId,
      };
    }

    const response = await sgMail.send(msg);
    
    // Extract message ID from response headers
    const messageId = response?.[0]?.headers?.['x-message-id'] || `wf-${Date.now()}`;
    
    return { success: true, messageId };
  } catch (error: any) {
    console.error('SendGrid template email error:', error);
    const errorMessage = error?.response?.body?.errors?.[0]?.message || error.message || 'Unknown error';
    return { success: false, error: errorMessage };
  }
}
