import { Router, Request, Response } from 'express';
import { workflowService, CreateWorkflowInput, UpdateWorkflowInput } from '../services/workflow-service.js';
import { WorkflowStatus } from '../models/Workflow.js';
import { sendTemplateEmail } from '../services/sendgrid.js';
import { z } from 'zod';

const router = Router();

const VariableMappingSchema = z.object({
  variable: z.string(),
  fieldPath: z.string(),
  fallback: z.string().optional(),
});

const LocalizedContentSchema = z.object({
  title: z.string().optional(),
  message: z.string().optional(),
  ctaName: z.string().optional(),
  ctaLink: z.string().optional(),
});

const WorkflowStepSchema = z.object({
  _id: z.string().optional(),
  name: z.string().min(1),
  delayAmount: z.number().min(0),
  delayUnit: z.enum(['hours', 'days', 'weeks']),
  sendgridTemplateId: z.string(),
  sendgridTemplateName: z.string().optional(),
  subject: z.string().optional(),
  fromEmail: z.string().email().optional().or(z.literal('')),
  fromName: z.string().optional(),
  asmGroupId: z.number().optional(),
  variableMappings: z.array(VariableMappingSchema).optional(),
  contentTitle: z.string().optional(),
  contentMessage: z.string().optional(),
  contentCtaName: z.string().optional(),
  contentCtaLink: z.string().optional(),
  localizedContent: z.record(z.string(), LocalizedContentSchema).optional(),
});

// Simplified: Workflows are segment-based only
const CreateWorkflowSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  segmentId: z.string().min(1, 'Segment is required'), // Required - workflows trigger on segment entry
  fromName: z.string().optional(), // Workflow-level sender name
  fromEmail: z.string().email().optional().or(z.literal('')), // Workflow-level sender email
  steps: z.array(WorkflowStepSchema).default([]),
});

const UpdateWorkflowSchema = CreateWorkflowSchema.partial().extend({
  status: z.enum(['draft', 'active', 'paused', 'archived']).optional(),
});

router.get('/', async (req: Request, res: Response) => {
  try {
    const { status } = req.query;
    
    let workflows;
    if (status && typeof status === 'string') {
      workflows = await workflowService.getByStatus(status as WorkflowStatus);
    } else {
      workflows = await workflowService.getAll();
    }
    
    res.json({ success: true, data: workflows });
  } catch (error: any) {
    console.error('Error fetching workflows:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/:id', async (req: Request, res: Response) => {
  try {
    const workflow = await workflowService.getById(req.params.id);
    
    if (!workflow) {
      return res.status(404).json({ success: false, error: 'Workflow not found' });
    }
    
    res.json({ success: true, data: workflow });
  } catch (error: any) {
    console.error('Error fetching workflow:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/', async (req: Request, res: Response) => {
  try {
    const validationResult = CreateWorkflowSchema.safeParse(req.body);
    
    if (!validationResult.success) {
      return res.status(400).json({ 
        success: false, 
        error: 'Validation failed', 
        details: validationResult.error.errors 
      });
    }
    
    const workflow = await workflowService.create(validationResult.data as CreateWorkflowInput);
    res.status(201).json({ success: true, data: workflow });
  } catch (error: any) {
    console.error('Error creating workflow:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.put('/:id', async (req: Request, res: Response) => {
  try {
    const validationResult = UpdateWorkflowSchema.safeParse(req.body);
    
    if (!validationResult.success) {
      return res.status(400).json({ 
        success: false, 
        error: 'Validation failed', 
        details: validationResult.error.errors 
      });
    }
    
    const workflow = await workflowService.update(req.params.id, validationResult.data as UpdateWorkflowInput);
    
    if (!workflow) {
      return res.status(404).json({ success: false, error: 'Workflow not found' });
    }
    
    res.json({ success: true, data: workflow });
  } catch (error: any) {
    console.error('Error updating workflow:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.patch('/:id/status', async (req: Request, res: Response) => {
  try {
    const { status } = req.body;
    
    if (!status || !['draft', 'active', 'paused', 'archived'].includes(status)) {
      return res.status(400).json({ success: false, error: 'Invalid status' });
    }
    
    const workflow = await workflowService.updateStatus(req.params.id, status as WorkflowStatus);
    
    if (!workflow) {
      return res.status(404).json({ success: false, error: 'Workflow not found' });
    }
    
    res.json({ success: true, data: workflow });
  } catch (error: any) {
    console.error('Error updating workflow status:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const deleted = await workflowService.delete(req.params.id);
    
    if (!deleted) {
      return res.status(404).json({ success: false, error: 'Workflow not found' });
    }
    
    res.json({ success: true, message: 'Workflow deleted' });
  } catch (error: any) {
    console.error('Error deleting workflow:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/:id/runs', async (req: Request, res: Response) => {
  try {
    const limit = parseInt(req.query.limit as string) || 1000;
    const runs = await workflowService.getRuns(req.params.id, limit);
    res.json({ success: true, data: runs });
  } catch (error: any) {
    console.error('Error fetching workflow runs:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/:id/messages', async (req: Request, res: Response) => {
  try {
    const limit = parseInt(req.query.limit as string) || 1000;
    const messages = await workflowService.getWorkflowMessages(req.params.id, limit);
    res.json({ success: true, data: messages });
  } catch (error: any) {
    console.error('Error fetching workflow messages:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/:id/stats', async (req: Request, res: Response) => {
  try {
    const stats = await workflowService.getWorkflowStats(req.params.id);
    res.json({ success: true, data: stats });
  } catch (error: any) {
    console.error('Error fetching workflow stats:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Get detailed activity summary with email-based segment comparison
router.get('/:id/activity-summary', async (req: Request, res: Response) => {
  try {
    const summary = await workflowService.getActivitySummary(req.params.id);
    res.json({ success: true, data: summary });
  } catch (error: any) {
    console.error('Error fetching workflow activity summary:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/runs/:runId', async (req: Request, res: Response) => {
  try {
    const run = await workflowService.getRunById(req.params.runId);
    
    if (!run) {
      return res.status(404).json({ success: false, error: 'Run not found' });
    }
    
    const messages = await workflowService.getRunMessages(req.params.runId);
    res.json({ success: true, data: { run, messages } });
  } catch (error: any) {
    console.error('Error fetching run details:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/runs/:runId/cancel', async (req: Request, res: Response) => {
  try {
    const run = await workflowService.cancelRun(req.params.runId);
    
    if (!run) {
      return res.status(404).json({ success: false, error: 'Run not found' });
    }
    
    res.json({ success: true, data: run });
  } catch (error: any) {
    console.error('Error cancelling run:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/:id/test-trigger', async (req: Request, res: Response) => {
  try {
    const { userId, userEmail, triggerData } = req.body;
    
    if (!userId || !userEmail) {
      return res.status(400).json({ success: false, error: 'userId and userEmail are required' });
    }
    
    const run = await workflowService.triggerWorkflow(req.params.id, userId, userEmail, triggerData);
    
    if (!run) {
      return res.status(400).json({ success: false, error: 'Could not trigger workflow (may be inactive or user already in workflow)' });
    }
    
    res.json({ success: true, data: run });
  } catch (error: any) {
    console.error('Error triggering workflow:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/:id/messages/retry-failed', async (req: Request, res: Response) => {
  try {
    const count = await workflowService.retryFailedMessages(req.params.id);
    res.json({ success: true, data: { retriedCount: count } });
  } catch (error: any) {
    console.error('Error retrying failed messages:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/:id/process-now', async (req: Request, res: Response) => {
  try {
    const workflow = await workflowService.getById(req.params.id);
    
    if (!workflow) {
      return res.status(404).json({ success: false, error: 'Workflow not found' });
    }
    
    if (workflow.status !== 'active') {
      return res.status(400).json({ success: false, error: 'Workflow must be active to process' });
    }
    
    console.log(`🔄 Manual trigger: Processing workflow "${workflow.name}"...`);
    
    const result = await workflowService.processSegmentEntriesForWorkflow(req.params.id);
    
    res.json({ 
      success: true, 
      data: { 
        processed: result.processed, 
        errors: result.errors,
        message: `Processed ${result.processed} new entries for workflow "${workflow.name}"`
      } 
    });
  } catch (error: any) {
    console.error('Error manually processing workflow:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/:id/complete-all', async (req: Request, res: Response) => {
  try {
    const workflow = await workflowService.getById(req.params.id);
    
    if (!workflow) {
      return res.status(404).json({ success: false, error: 'Workflow not found' });
    }
    
    console.log(`✅ Completing all active runs for workflow "${workflow.name}"...`);
    
    const result = await workflowService.completeAllActiveRuns(req.params.id);
    
    res.json({ 
      success: true, 
      data: { 
        completedRuns: result.completedRuns,
        cancelledMessages: result.cancelledMessages,
        message: `Completed ${result.completedRuns} active runs and cancelled ${result.cancelledMessages} pending messages for workflow "${workflow.name}"`
      } 
    });
  } catch (error: any) {
    console.error('Error completing workflow runs:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/:id/restart', async (req: Request, res: Response) => {
  try {
    const workflow = await workflowService.getById(req.params.id);
    
    if (!workflow) {
      return res.status(404).json({ success: false, error: 'Workflow not found' });
    }
    
    console.log(`🔄 Restarting workflow "${workflow.name}"...`);
    
    const result = await workflowService.restartWorkflow(req.params.id);
    
    res.json({ 
      success: true, 
      data: { 
        ...result,
        message: `Workflow "${workflow.name}" has been restarted. Cleared ${result.clearedEntries} entries, ${result.clearedRuns} runs, and ${result.clearedMessages} messages.`
      } 
    });
  } catch (error: any) {
    console.error('Error restarting workflow:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

const TestEmailSchema = z.object({
  testEmail: z.string().min(1, 'Email address required'),
  testCountry: z.string().optional(),
});

router.post('/:id/steps/:stepIndex/test', async (req: Request, res: Response) => {
  try {
    const { id, stepIndex } = req.params;
    const stepIdx = parseInt(stepIndex, 10);
    
    if (isNaN(stepIdx) || stepIdx < 0) {
      return res.status(400).json({ success: false, error: 'Invalid step index' });
    }
    
    const validationResult = TestEmailSchema.safeParse(req.body);
    if (!validationResult.success) {
      return res.status(400).json({ 
        success: false, 
        error: 'Validation failed', 
        details: validationResult.error.errors 
      });
    }
    
    const { testEmail: testEmailsRaw, testCountry } = validationResult.data;
    
    const testEmails = testEmailsRaw.split(',').map(e => e.trim()).filter(e => e.length > 0);
    if (testEmails.length === 0) {
      return res.status(400).json({ success: false, error: 'At least one valid email address is required' });
    }
    
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    for (const email of testEmails) {
      if (!emailRegex.test(email)) {
        return res.status(400).json({ success: false, error: `Invalid email address: ${email}` });
      }
    }
    
    const workflow = await workflowService.getById(id);
    if (!workflow) {
      return res.status(404).json({ success: false, error: 'Workflow not found' });
    }
    
    if (!workflow.steps || stepIdx >= workflow.steps.length) {
      return res.status(400).json({ success: false, error: 'Step not found' });
    }
    
    const step = workflow.steps[stepIdx];
    
    if (!step || !step.sendgridTemplateId) {
      return res.status(400).json({ success: false, error: 'Step has no SendGrid template configured' });
    }
    
    const countryCode = (testCountry || 'ro').toLowerCase();
    const localizedContent = step.localizedContent?.[countryCode] || {};
    const title = localizedContent.title || step.contentTitle || '';
    const message = localizedContent.message || step.contentMessage || '';
    const ctaName = localizedContent.ctaName || step.contentCtaName || '';
    const ctaLink = localizedContent.ctaLink || step.contentCtaLink || '';
    
    const currencyByCountry: Record<string, string> = {
      'ro': 'RON', 'sr': 'RSD', 'hr': 'EUR', 'sl': 'EUR', 'bg': 'BGN'
    };
    
    const sampleData: Record<string, any> = {
      first_name: 'Test',
      last_name: 'User',
      email: testEmails[0],
      country: countryCode,
      currency: currencyByCountry[countryCode] || 'EUR',
      title: title.replace(/\{\{[^}]+\}\}/g, 'Sample'),
      message: message.replace(/\{\{[^}]+\}\}/g, 'Sample'),
      cta_name: ctaName ? ctaName.replace(/\{\{[^}]+\}\}/g, 'Sample') : '',
      cta_link: ctaLink ? ctaLink.replace(/\{\{[^}]+\}\}/g, 'https://example.com') : '',
      cart_total: '99.99',
      cart_items: 'Sample Product',
      cart_url: 'https://example.com/cart',
      products: [{ name: 'Sample Product', price: '49.99', quantity: 2 }],
    };
    
    if (step.variableMappings && Array.isArray(step.variableMappings)) {
      for (const mapping of step.variableMappings) {
        if (!sampleData[mapping.variable]) {
          sampleData[mapping.variable] = mapping.fallback || `[${mapping.variable}]`;
        }
      }
    }
    
    console.log(`📧 Sending test email for workflow "${workflow.name}" step ${stepIdx + 1} to ${testEmails.join(', ')}`);
    
    const results = [];
    const errors = [];
    
    for (const email of testEmails) {
      try {
        const result = await sendTemplateEmail({
          to: email,
          templateId: step.sendgridTemplateId,
          dynamicTemplateData: { ...sampleData, email },
          from: step.fromEmail ? { email: step.fromEmail, name: step.fromName } : undefined,
          subject: step.subject,
          asmGroupId: step.asmGroupId,
        });
        
        if (result.success) {
          results.push({ email, success: true, messageId: result.messageId });
        } else {
          errors.push({ email, error: result.error });
        }
      } catch (err: any) {
        errors.push({ email, error: err.message });
      }
    }
    
    if (results.length > 0) {
      console.log(`✅ Test email sent successfully to ${results.length} recipient(s)`);
      res.json({ 
        success: true, 
        data: { 
          sent: results.length,
          failed: errors.length,
          message: `Test email sent to ${results.map(r => r.email).join(', ')}`,
          errors: errors.length > 0 ? errors : undefined
        } 
      });
    } else {
      console.error(`❌ Test email failed for all recipients:`, errors);
      res.status(500).json({ success: false, error: errors[0]?.error || 'Failed to send test email' });
    }
  } catch (error: any) {
    console.error('Error sending test email:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/:id/deduplicate', async (req: Request, res: Response) => {
  try {
    const result = await workflowService.deduplicateWorkflow(req.params.id);
    res.json({ 
      success: true, 
      data: result,
      message: `Removed ${result.removedRuns} duplicate runs and ${result.removedMessages} duplicate messages`
    });
  } catch (error: any) {
    console.error('Error deduplicating workflow:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/:id/reset-cancelled', async (req: Request, res: Response) => {
  try {
    const result = await workflowService.resetCancelledMessages(req.params.id);
    res.json({ 
      success: true, 
      data: result,
      message: `Reset ${result.resetRuns} cancelled runs to active and ${result.resetMessages} cancelled messages to pending`
    });
  } catch (error: any) {
    console.error('Error resetting cancelled messages:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

export default router;
