/**
 * Agent Context Service
 * Provides page-specific context for the AI agent to give relevant assistance
 */

export interface PageContext {
  page: string;
  description: string;
  capabilities: string[];
  relevantConcepts: string[];
  quickActions: QuickAction[];
}

export interface QuickAction {
  id: string;
  label: string;
  prompt: string;
  icon?: string;
}

// CDP system knowledge that applies to all pages
const CDP_SYSTEM_KNOWLEDGE = `
You are the CDP (Customer Data Platform) Assistant, an AI expert embedded in this application.

## About the CDP
This platform manages ~560,000 customer profiles from:
- Sitefinity CRM (loyalty users with purchase history)
- Newsletter subscriptions (subscribers without accounts)

## Key Concepts

### User Types
- **Loyalty Users**: Have Sitefinity profiles, purchase history, full data
- **Newsletter Users**: Email subscribers only, limited data
- **Unknown Users**: Tracked via cookies before identification

### Segmentation Engine
- Uses AND/OR logic between rules
- Supports field operators: equals, contains, greater than, less than, between, is empty, etc.
- Can filter by user type (loyalty, newsletter, unknown)
- Consent fields: email consent, SMS consent
- Activity fields: purchase count, total spent, last order date

### Campaigns
- Email campaigns via SendGrid integration
- States: draft, scheduled, sending, paused, completed, failed
- Support A/B testing, scheduling, and segment targeting

### Workflows
- Automation triggers based on events
- 60-minute grace period for duplicate prevention
- Steps: delays, conditions, email sends

### Email Builder
- 8 module types: Hero, Text, Two-Column, Product Grid, Footer, Spacer, Button, Image
- Multi-language support with detachable versions
- UTM parameter configuration

## Response Guidelines
- Be concise and practical
- Reference specific features when relevant
- Suggest next steps when appropriate
- If asked about data, explain where it comes from
- For technical issues, suggest debugging steps
`;

// Page-specific contexts
const PAGE_CONTEXTS: Record<string, PageContext> = {
  dashboard: {
    page: 'dashboard',
    description: 'Overview dashboard showing key metrics and recent activity',
    capabilities: ['View user statistics', 'Monitor system health', 'See recent activities'],
    relevantConcepts: ['User counts', 'Email consent rates', 'Phone coverage', 'Active segments'],
    quickActions: [
      { id: 'explain-metrics', label: 'Explain metrics', prompt: 'Explain what each metric on the dashboard means and what good values look like.' },
      { id: 'data-quality', label: 'Data quality tips', prompt: 'What can I do to improve data quality in my CDP?' },
      { id: 'segment-ideas', label: 'Segment ideas', prompt: 'Suggest some useful segments I could create based on typical CDP use cases.' }
    ]
  },

  users: {
    page: 'users',
    description: 'User profiles list with search and filtering capabilities',
    capabilities: ['Search users', 'Filter by attributes', 'View user details', 'Export users'],
    relevantConcepts: ['User profiles', 'Consent fields', 'Data sources', 'Profile enrichment'],
    quickActions: [
      { id: 'search-tips', label: 'Search tips', prompt: 'How can I effectively search and filter users in this platform?' },
      { id: 'export-help', label: 'Export help', prompt: 'How do I export user data and what formats are available?' },
      { id: 'data-fields', label: 'Available fields', prompt: 'What user data fields are available for filtering and segmentation?' }
    ]
  },

  segments: {
    page: 'segments',
    description: 'Segment management - create and manage user segments',
    capabilities: ['Create segments', 'Edit segment rules', 'Preview segment members', 'Organize in folders'],
    relevantConcepts: ['Segment rules', 'AND/OR logic', 'User counts', 'Dynamic segments'],
    quickActions: [
      { id: 'create-segment', label: 'Help create segment', prompt: 'Guide me through creating an effective segment. What rules should I consider?' },
      { id: 'optimize-rules', label: 'Optimize rules', prompt: 'How can I optimize my segment rules for better performance and accuracy?' },
      { id: 'segment-examples', label: 'Segment examples', prompt: 'Show me examples of common segment configurations for e-commerce.' }
    ]
  },

  rules: {
    page: 'rules',
    description: 'Rule engine for building complex segment conditions',
    capabilities: ['Build rules with operators', 'Combine with AND/OR', 'Preview results', 'Test conditions'],
    relevantConcepts: ['Field operators', 'Logical operators', 'Rule groups', 'Field types'],
    quickActions: [
      { id: 'operator-help', label: 'Explain operators', prompt: 'Explain the different operators available (equals, contains, between, etc.) and when to use each.' },
      { id: 'and-or-logic', label: 'AND/OR logic', prompt: 'How does AND/OR logic work in segment rules? Give me examples.' },
      { id: 'complex-rule', label: 'Build complex rule', prompt: 'Help me build a complex rule with multiple conditions.' }
    ]
  },

  campaigns: {
    page: 'campaigns',
    description: 'Campaign list - manage email marketing campaigns',
    capabilities: ['View campaigns', 'Check status', 'See metrics', 'Create new campaigns'],
    relevantConcepts: ['Campaign states', 'Delivery metrics', 'Open/click rates', 'SendGrid integration'],
    quickActions: [
      { id: 'campaign-metrics', label: 'Explain metrics', prompt: 'Explain the campaign metrics (open rate, click rate, bounces) and what good values are.' },
      { id: 'diagnose-issue', label: 'Diagnose issue', prompt: 'My campaign has issues. How can I diagnose delivery problems?' },
      { id: 'best-practices', label: 'Best practices', prompt: 'What are best practices for email campaign performance?' }
    ]
  },

  'campaigns/new': {
    page: 'campaigns/new',
    description: 'Create a new email campaign',
    capabilities: ['Configure campaign', 'Select segment', 'Choose template', 'Schedule sending'],
    relevantConcepts: ['Campaign setup', 'Segment targeting', 'Email templates', 'Scheduling'],
    quickActions: [
      { id: 'setup-guide', label: 'Setup guide', prompt: 'Walk me through setting up a new campaign step by step.' },
      { id: 'segment-selection', label: 'Segment selection', prompt: 'How should I choose which segment to target for my campaign?' },
      { id: 'schedule-tips', label: 'Scheduling tips', prompt: 'What are the best times to schedule email campaigns?' }
    ]
  },

  'campaigns/:id': {
    page: 'campaigns/:id',
    description: 'Campaign details - view metrics and manage a specific campaign',
    capabilities: ['View detailed stats', 'Pause/resume', 'See delivery logs', 'Analyze performance'],
    relevantConcepts: ['Delivery status', 'Bounce rates', 'Engagement metrics', 'Error handling'],
    quickActions: [
      { id: 'interpret-stats', label: 'Interpret stats', prompt: 'Help me understand these campaign statistics and what they mean for performance.' },
      { id: 'why-bounces', label: 'Why bounces?', prompt: 'What causes email bounces and how can I reduce them?' },
      { id: 'improve-engagement', label: 'Improve engagement', prompt: 'How can I improve open and click rates for future campaigns?' }
    ]
  },

  workflows: {
    page: 'workflows',
    description: 'Workflow automation - manage triggered email sequences',
    capabilities: ['View workflows', 'Check triggers', 'Monitor activity', 'Create automations'],
    relevantConcepts: ['Triggers', 'Grace period', 'Workflow steps', 'Automation logic'],
    quickActions: [
      { id: 'workflow-basics', label: 'Workflow basics', prompt: 'Explain how workflows and automation work in this CDP.' },
      { id: 'trigger-types', label: 'Trigger types', prompt: 'What types of triggers can I use to start a workflow?' },
      { id: 'grace-period', label: 'Grace period', prompt: 'What is the grace period and how does it prevent duplicate entries?' }
    ]
  },

  'workflows/:id/edit': {
    page: 'workflows/:id/edit',
    description: 'Workflow editor - design automation flow',
    capabilities: ['Add steps', 'Configure delays', 'Set conditions', 'Choose email templates'],
    relevantConcepts: ['Step types', 'Delay configuration', 'Condition logic', 'Email selection'],
    quickActions: [
      { id: 'add-step', label: 'Add step help', prompt: 'What types of steps can I add to a workflow and what does each do?' },
      { id: 'delay-config', label: 'Configure delays', prompt: 'How should I configure delays between workflow steps?' },
      { id: 'debug-workflow', label: 'Debug workflow', prompt: 'My workflow isn\'t triggering correctly. How can I debug it?' }
    ]
  },

  'email-builder': {
    page: 'email-builder',
    description: 'Email template list and builder',
    capabilities: ['View templates', 'Create templates', 'Manage languages', 'Use modules'],
    relevantConcepts: ['Email modules', 'Multi-language', 'Template styles', 'Responsive design'],
    quickActions: [
      { id: 'module-types', label: 'Module types', prompt: 'What email modules are available and when should I use each?' },
      { id: 'multi-language', label: 'Multi-language', prompt: 'How do I set up multi-language email templates?' },
      { id: 'design-tips', label: 'Design tips', prompt: 'What are best practices for email template design?' }
    ]
  },

  'email-builder/:id': {
    page: 'email-builder/:id',
    description: 'Email template editor - design email content',
    capabilities: ['Edit modules', 'Drag and drop', 'Preview', 'Configure styles'],
    relevantConcepts: ['Module editing', 'Content blocks', 'UTM parameters', 'Preview modes'],
    quickActions: [
      { id: 'add-module', label: 'Add module', prompt: 'Help me add and configure an email module.' },
      { id: 'utm-setup', label: 'UTM setup', prompt: 'How do I configure UTM parameters for email links?' },
      { id: 'fix-rendering', label: 'Fix rendering', prompt: 'My email doesn\'t look right in some clients. How can I fix it?' }
    ]
  },

  'email-styles': {
    page: 'email-styles',
    description: 'Email style templates and global styles',
    capabilities: ['Manage styles', 'Create templates', 'Set defaults'],
    relevantConcepts: ['Style templates', 'CSS customization', 'Brand consistency'],
    quickActions: [
      { id: 'create-style', label: 'Create style', prompt: 'How do I create a reusable email style template?' },
      { id: 'style-tips', label: 'Style tips', prompt: 'What styles should I define for consistent email branding?' }
    ]
  },

  jobs: {
    page: 'jobs',
    description: 'System jobs - monitor background tasks',
    capabilities: ['View job status', 'Check errors', 'Retry failed jobs', 'Monitor progress'],
    relevantConcepts: ['Background jobs', 'Data sync', 'Segment recalculation', 'Export jobs'],
    quickActions: [
      { id: 'job-types', label: 'Job types', prompt: 'What types of background jobs run in this system?' },
      { id: 'diagnose-failure', label: 'Diagnose failure', prompt: 'A job failed. How can I understand why and fix it?' },
      { id: 'job-schedule', label: 'Job schedule', prompt: 'When do scheduled jobs run and what do they do?' }
    ]
  },

  exports: {
    page: 'exports',
    description: 'ActiveCampaign export management',
    capabilities: ['Start exports', 'Monitor progress', 'View history', 'Configure batches'],
    relevantConcepts: ['CRM export', 'Batch processing', 'Field mapping', 'ActiveCampaign'],
    quickActions: [
      { id: 'start-export', label: 'Start export', prompt: 'How do I export a segment to ActiveCampaign?' },
      { id: 'export-status', label: 'Check status', prompt: 'How can I check the progress of an ongoing export?' },
      { id: 'field-mapping', label: 'Field mapping', prompt: 'What fields are mapped when exporting to ActiveCampaign?' }
    ]
  },

  'export-jobs': {
    page: 'export-jobs',
    description: 'CSV export jobs for data download',
    capabilities: ['Create exports', 'Download files', 'Schedule exports'],
    relevantConcepts: ['CSV format', 'Data export', 'Field selection'],
    quickActions: [
      { id: 'create-export', label: 'Create export', prompt: 'How do I create a CSV export of user data?' }
    ]
  },

  settings: {
    page: 'settings',
    description: 'Application settings and configuration',
    capabilities: ['Configure integrations', 'Manage API keys', 'Set preferences'],
    relevantConcepts: ['SendGrid setup', 'ActiveCampaign config', 'API credentials'],
    quickActions: [
      { id: 'sendgrid-setup', label: 'SendGrid setup', prompt: 'How do I configure the SendGrid integration?' },
      { id: 'api-keys', label: 'API keys', prompt: 'What API keys need to be configured for full functionality?' }
    ]
  },

  sendgrid: {
    page: 'sendgrid',
    description: 'SendGrid integration status and management',
    capabilities: ['Check connection', 'View lists', 'Manage contacts'],
    relevantConcepts: ['SendGrid API', 'Contact lists', 'Email verification'],
    quickActions: [
      { id: 'connection-status', label: 'Check connection', prompt: 'How do I verify the SendGrid connection is working?' }
    ]
  },

  sheets: {
    page: 'sheets',
    description: 'Google Sheets enrichment for contact data',
    capabilities: ['Import data', 'Enrich profiles', 'Map fields'],
    relevantConcepts: ['Data enrichment', 'Google Sheets import', 'Field mapping'],
    quickActions: [
      { id: 'import-help', label: 'Import help', prompt: 'How do I import and enrich contacts from Google Sheets?' }
    ]
  },

  optouts: {
    page: 'optouts',
    description: 'Opt-out management for email suppression',
    capabilities: ['View opt-outs', 'Import suppressions', 'Manage lists'],
    relevantConcepts: ['Email suppression', 'Unsubscribes', 'Compliance'],
    quickActions: [
      { id: 'optout-help', label: 'Manage opt-outs', prompt: 'How does the opt-out system work and how do I manage suppressions?' }
    ]
  },

  orders: {
    page: 'orders',
    description: 'Order tracking from pixel integration',
    capabilities: ['View orders', 'Track conversions', 'Analyze data'],
    relevantConcepts: ['E-commerce tracking', 'Pixel integration', 'Order attribution'],
    quickActions: [
      { id: 'pixel-setup', label: 'Pixel setup', prompt: 'How do I set up the tracking pixel for order data?' }
    ]
  },

  carts: {
    page: 'carts',
    description: 'Abandoned cart tracking',
    capabilities: ['View carts', 'Track abandonment', 'Trigger workflows'],
    relevantConcepts: ['Cart abandonment', 'Recovery campaigns', 'Conversion tracking'],
    quickActions: [
      { id: 'cart-recovery', label: 'Cart recovery', prompt: 'How can I set up abandoned cart recovery workflows?' }
    ]
  },

  customers: {
    page: 'customers',
    description: 'Customer analytics dashboard with segment history',
    capabilities: ['View trends', 'Analyze segments', 'Track growth'],
    relevantConcepts: ['Segment trends', 'User growth', 'Historical data'],
    quickActions: [
      { id: 'trend-analysis', label: 'Trend analysis', prompt: 'How do I interpret the segment trend data?' }
    ]
  }
};

/**
 * Build the system prompt for a given page context
 */
export function buildSystemPrompt(pageKey: string, additionalContext?: Record<string, any>): string {
  const pageContext = PAGE_CONTEXTS[pageKey] || PAGE_CONTEXTS['dashboard'];

  let prompt = CDP_SYSTEM_KNOWLEDGE;

  prompt += `\n\n## Current Page Context\n`;
  prompt += `The user is currently on the **${pageContext.description}** page.\n\n`;

  prompt += `### Available Actions on This Page\n`;
  pageContext.capabilities.forEach(cap => {
    prompt += `- ${cap}\n`;
  });

  prompt += `\n### Relevant Concepts\n`;
  pageContext.relevantConcepts.forEach(concept => {
    prompt += `- ${concept}\n`;
  });

  if (additionalContext) {
    prompt += `\n### Current Data Context\n`;
    prompt += `\`\`\`json\n${JSON.stringify(additionalContext, null, 2)}\n\`\`\`\n`;
  }

  prompt += `\n## Response Format
- Keep responses concise but helpful
- Use markdown formatting when appropriate
- For code examples, use fenced code blocks
- Suggest specific next steps when relevant
`;

  return prompt;
}

/**
 * Get quick actions for a page
 */
export function getQuickActions(pageKey: string): QuickAction[] {
  const pageContext = PAGE_CONTEXTS[pageKey] || PAGE_CONTEXTS['dashboard'];
  return pageContext.quickActions;
}

/**
 * Get full page context
 */
export function getPageContext(pageKey: string): PageContext | null {
  return PAGE_CONTEXTS[pageKey] || null;
}

/**
 * Get all available page contexts
 */
export function getAllPageContexts(): Record<string, PageContext> {
  return PAGE_CONTEXTS;
}

/**
 * Normalize a URL path to a page key
 */
export function normalizePageKey(path: string): string {
  // Remove leading slash and trailing slash
  let normalized = path.replace(/^\/+|\/+$/g, '');

  // Handle root path
  if (!normalized) return 'users';

  // Handle parameterized routes
  if (normalized.match(/^campaigns\/[^/]+\/edit$/)) return 'campaigns/:id/edit';
  if (normalized.match(/^campaigns\/new$/)) return 'campaigns/new';
  if (normalized.match(/^campaigns\/[^/]+$/)) return 'campaigns/:id';
  if (normalized.match(/^workflows\/[^/]+\/edit$/)) return 'workflows/:id/edit';
  if (normalized.match(/^workflows\/[^/]+$/)) return 'workflows/:id/edit';
  if (normalized.match(/^email-builder\/images$/)) return 'email-builder';
  if (normalized.match(/^email-builder\/global-modules$/)) return 'email-builder';
  if (normalized.match(/^email-builder\/[^/]+$/)) return 'email-builder/:id';

  return normalized;
}
