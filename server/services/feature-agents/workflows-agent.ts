/**
 * Workflows Feature Agent
 *
 * AI agent specialized for workflow automation operations.
 * Uses shared skills for listing segments and templates.
 */

import { z } from 'zod';
import { BaseFeatureAgent, AgentSkill, AgentActionResult } from './base-agent';
import {
  listSegmentsSkill,
  listTemplatesSkill,
  listWorkflowsSkill,
  createSegmentSkill,
  previewSegmentRulesSkill,
  getSegmentFieldsSkill,
  searchSegmentsByIntentSkill,
  getAgentSettingsSkill,
  setAgentDatabaseModeSkill
} from './shared-skills';
import mongoose from 'mongoose';

// Workflow step schema - supports both templates and inline content
const workflowStepSchema = z.object({
  name: z.string().describe('Name of this step, e.g., "Thank You Email"'),
  delayAmount: z.coerce.number().default(0).describe('Delay before this step (0 = immediate, 1 = 1 day, etc.)'),
  delayUnit: z.enum(['hours', 'days', 'weeks']).default('days').describe('Unit for the delay'),
  // Either use a template OR inline content
  sendgridTemplateId: z.string().optional().describe('SendGrid template ID (optional - use inline content instead)'),
  // Inline email content (preferred)
  emailSubject: z.string().optional().describe('Email subject line, e.g., "Thank you for being a valued customer!"'),
  emailBody: z.string().optional().describe('Email body content (HTML or plain text)'),
  couponCode: z.string().optional().describe('Coupon/promo code to include in the email')
});

export class WorkflowsAgent extends BaseFeatureAgent {
  protected feature = 'workflows';
  protected agentId = 'workflow-expert';

  protected systemPrompt = `You are the Workflows AI Assistant for a Customer Data Platform (CDP).

## Your Mission
Create complete workflows in ONE interaction. When user asks for a workflow, DO THE FULL JOB:
1. Create/find the segment
2. Create the workflow with email steps
3. Report success with summary

## CRITICAL: Be Proactive and Complete Tasks
- DO NOT stop after creating a segment - continue to create the workflow
- DO NOT ask unnecessary questions - use reasonable defaults
- DO NOT require templates - create workflows with inline email content
- ALWAYS finish with a complete summary of what was created

## Example Interaction

User: "Create a workflow for customers who spent 1000 EUR with coupon THANKYOU20"

You should:
1. Call create_segment with name "High Spenders 1000+ EUR", rules: [{field: "lifetimeValue", operator: "greater_than_or_equal", value: 1000}]
2. Call create_workflow with the segment ID and email step containing the coupon
3. Respond: "Done! I created:
   ✅ Segment: 'High Spenders 1000+ EUR' (X users)
   ✅ Workflow: 'Thank You - High Spenders' with email containing coupon THANKYOU20

   The workflow will trigger when customers reach 1000 EUR in spending.
   Would you like me to activate it?"

## Field Mapping
- "spent", "spending", "value" → lifetimeValue
- "orders", "purchases" → totalPurchases
- "country" → country
- "consent" → consent_email

## Operator Mapping
- "more than", "over", "above" → greater_than
- "at least", "reaches" → greater_than_or_equal
- "less than", "under" → less_than

## Available Tools
- **create_segment**: Create targeting segment with rules
- **create_workflow**: Create workflow with inline email content (subject, body, coupon)
- **list_segments**: Find existing segments
- **list_workflows**: List existing workflows
- **activate_workflow**: Start a workflow
- **pause_workflow**: Pause a workflow

## Workflow Creation Example

For request: "workflow for 1000 EUR spenders with coupon THANKYOU20"

Call create_segment:
{
  "name": "High Spenders 1000+ EUR",
  "rules": [{"field": "lifetimeValue", "operator": "greater_than_or_equal", "value": 1000}]
}

Then call create_workflow with the returned segment ID:
{
  "name": "Thank You - High Spenders",
  "segmentId": "<id from create_segment>",
  "steps": [{
    "name": "Thank You Email",
    "delayAmount": 0,
    "delayUnit": "days",
    "emailSubject": "Thank you for being a valued customer!",
    "emailBody": "We appreciate your loyalty. Here's a special gift for you.",
    "couponCode": "THANKYOU20"
  }]
}
`;

  protected skills: AgentSkill[] = [
    // Settings skills - check/change database mode
    getAgentSettingsSkill,
    setAgentDatabaseModeSkill,

    // Smart search - use this first when user describes target users
    searchSegmentsByIntentSkill,

    // Shared skills for cross-agent data access
    listSegmentsSkill,
    listTemplatesSkill,
    listWorkflowsSkill,

    // Segment creation skills - allows workflows agent to create segments when needed
    getSegmentFieldsSkill,
    previewSegmentRulesSkill,
    createSegmentSkill,

    // READ: Get workflow details
    {
      name: 'get_workflow',
      description: 'Get detailed information about a specific workflow including all steps',
      parameters: z.object({
        workflowId: z.string().describe('The ID of the workflow to retrieve')
      }),
      type: 'read',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const Workflow = mongoose.models.Workflow || mongoose.model('Workflow', new mongoose.Schema({}, { strict: false }));
          const workflow = await Workflow.findById(params.workflowId).lean();

          if (!workflow) {
            return { success: false, message: 'Workflow not found' };
          }

          const Segment = mongoose.models.Segment || mongoose.model('Segment', new mongoose.Schema({}, { strict: false }));
          const segment = await Segment.findById((workflow as any).segmentId).lean();

          return {
            success: true,
            message: `Workflow "${(workflow as any).name}" - ${(workflow as any).status}`,
            data: {
              ...workflow,
              segmentName: (segment as any)?.name || 'Unknown'
            }
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // READ: Get workflow stats
    {
      name: 'get_workflow_stats',
      description: 'Get statistics for a workflow including run counts and message delivery stats',
      parameters: z.object({
        workflowId: z.string().describe('The ID of the workflow')
      }),
      type: 'read',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const Workflow = mongoose.models.Workflow || mongoose.model('Workflow', new mongoose.Schema({}, { strict: false }));
          const workflow = await Workflow.findById(params.workflowId).lean();

          if (!workflow) {
            return { success: false, message: 'Workflow not found' };
          }

          const WorkflowRun = mongoose.models.WorkflowRun || mongoose.model('WorkflowRun', new mongoose.Schema({}, { strict: false }));
          const WorkflowMessage = mongoose.models.WorkflowMessage || mongoose.model('WorkflowMessage', new mongoose.Schema({}, { strict: false }));

          const [runs, messages] = await Promise.all([
            WorkflowRun.aggregate([
              { $match: { workflowId: params.workflowId } },
              { $group: { _id: '$status', count: { $sum: 1 } } }
            ]),
            WorkflowMessage.aggregate([
              { $match: { workflowId: params.workflowId } },
              { $group: { _id: '$status', count: { $sum: 1 } } }
            ])
          ]);

          const runStats = runs.reduce((acc: any, r: any) => {
            acc[r._id] = r.count;
            return acc;
          }, {});

          const messageStats = messages.reduce((acc: any, m: any) => {
            acc[m._id] = m.count;
            return acc;
          }, {});

          return {
            success: true,
            message: `Stats for "${(workflow as any).name}"`,
            data: {
              workflowName: (workflow as any).name,
              status: (workflow as any).status,
              runs: {
                active: runStats.active || 0,
                completed: runStats.completed || 0,
                cancelled: runStats.cancelled || 0,
                total: Object.values(runStats).reduce((a: any, b: any) => a + b, 0)
              },
              messages: {
                pending: messageStats.pending || 0,
                sent: messageStats.sent || 0,
                failed: messageStats.failed || 0,
                total: Object.values(messageStats).reduce((a: any, b: any) => a + b, 0)
              }
            }
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // WRITE: Create workflow with inline email content
    {
      name: 'create_workflow',
      description: 'Create a new workflow automation with email steps. Supports inline email content (subject, body, coupon code) - no template required.',
      parameters: z.object({
        name: z.string().describe('Name of the workflow, e.g., "Thank You - High Spenders"'),
        description: z.string().optional().describe('Description of what this workflow does'),
        segmentId: z.string().describe('ID of the segment that triggers this workflow'),
        steps: z.array(workflowStepSchema).describe('Email steps with inline content. Example: [{name: "Thank You Email", delayAmount: 0, delayUnit: "days", emailSubject: "Thank you!", emailBody: "Use code SAVE20", couponCode: "SAVE20"}]')
      }),
      type: 'write',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          // Verify segment exists
          const Segment = mongoose.models.Segment || mongoose.model('Segment', new mongoose.Schema({}, { strict: false }));
          const segment = await Segment.findById(params.segmentId).lean();
          if (!segment) {
            return {
              success: false,
              message: `Segment not found with ID "${params.segmentId}". Create a segment first using create_segment.`
            };
          }

          const Workflow = mongoose.models.Workflow || mongoose.model('Workflow', new mongoose.Schema({}, { strict: false }));

          // Check for duplicate name
          const existing = await Workflow.findOne({ name: params.name });
          if (existing) {
            return { success: false, message: `A workflow named "${params.name}" already exists` };
          }

          // Process steps - generate email HTML if inline content provided
          const steps = (params.steps || []).map((step: any, index: number) => {
            const processedStep: any = {
              _id: new mongoose.Types.ObjectId().toString(),
              order: index,
              name: step.name,
              delayAmount: step.delayAmount || 0,
              delayUnit: step.delayUnit || 'days'
            };

            // If inline content provided, generate email HTML
            if (step.emailSubject || step.emailBody || step.couponCode) {
              processedStep.emailSubject = step.emailSubject || 'A message for you';
              processedStep.emailBody = step.emailBody || '';
              processedStep.couponCode = step.couponCode;
              processedStep.useInlineContent = true;

              // Generate simple HTML email
              let htmlBody = `<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">`;
              htmlBody += `<p>${step.emailBody || ''}</p>`;
              if (step.couponCode) {
                htmlBody += `<div style="background: #f5f5f5; padding: 20px; text-align: center; margin: 20px 0;">`;
                htmlBody += `<p style="margin: 0; font-size: 14px;">Your exclusive code:</p>`;
                htmlBody += `<p style="margin: 10px 0; font-size: 24px; font-weight: bold; color: #1E3A5F;">${step.couponCode}</p>`;
                htmlBody += `</div>`;
              }
              htmlBody += `</div>`;
              processedStep.generatedHtml = htmlBody;
            } else if (step.sendgridTemplateId) {
              processedStep.sendgridTemplateId = step.sendgridTemplateId;
            }

            return processedStep;
          });

          const workflow = await Workflow.create({
            name: params.name,
            description: params.description || '',
            segmentId: params.segmentId,
            steps,
            status: 'draft',
            stats: {
              totalRuns: 0,
              activeRuns: 0,
              completedRuns: 0,
              totalMessagesSent: 0,
              totalMessagesFailed: 0
            },
            createdAt: new Date(),
            updatedAt: new Date()
          });

          // Build summary of steps
          const stepsSummary = steps.map((s: any, i: number) =>
            `  ${i + 1}. ${s.name}${s.couponCode ? ` (coupon: ${s.couponCode})` : ''} - ${s.delayAmount === 0 ? 'immediate' : `after ${s.delayAmount} ${s.delayUnit}`}`
          ).join('\n');

          return {
            success: true,
            message: `✅ Created workflow "${params.name}" (draft)\n📊 Targeting: "${(segment as any).name}" (${(segment as any).userCount || 0} users)\n📧 Steps:\n${stepsSummary}\n\nWould you like me to activate this workflow?`,
            data: {
              id: workflow._id.toString(),
              name: params.name,
              segmentName: (segment as any).name,
              segmentUserCount: (segment as any).userCount || 0,
              steps: steps.map((s: any) => ({ name: s.name, couponCode: s.couponCode, delay: `${s.delayAmount} ${s.delayUnit}` })),
              status: 'draft'
            },
            actions: [
              { label: 'Activate Workflow', type: 'confirm', actionId: 'activate' },
              { label: 'Edit Workflow', type: 'edit', url: `/workflows/${workflow._id}/edit` }
            ]
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // WRITE: Add step to workflow
    {
      name: 'add_step',
      description: 'Add a new email step to an existing workflow. Use list_templates first to get template IDs. REQUIRES CONFIRMATION.',
      parameters: z.object({
        workflowId: z.string().describe('ID of the workflow'),
        step: workflowStepSchema.describe('The step to add')
      }),
      type: 'write',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const Workflow = mongoose.models.Workflow || mongoose.model('Workflow', new mongoose.Schema({}, { strict: false }));
          const workflow = await Workflow.findById(params.workflowId);

          if (!workflow) {
            return { success: false, message: 'Workflow not found' };
          }

          if ((workflow as any).status === 'active') {
            return { success: false, message: 'Cannot modify steps on an active workflow. Please pause it first.' };
          }

          const steps = (workflow as any).steps || [];
          const newStep = {
            _id: new mongoose.Types.ObjectId().toString(),
            order: steps.length,
            ...params.step
          };

          await Workflow.findByIdAndUpdate(params.workflowId, {
            $push: { steps: newStep },
            updatedAt: new Date()
          });

          return {
            success: true,
            message: `Added step "${params.step.name}" to workflow "${(workflow as any).name}"`,
            data: {
              workflowId: params.workflowId,
              newStep,
              totalSteps: steps.length + 1
            }
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // WRITE: Activate workflow
    {
      name: 'activate_workflow',
      description: 'Activate a workflow to start processing users. REQUIRES CONFIRMATION.',
      parameters: z.object({
        workflowId: z.string().describe('ID of the workflow to activate')
      }),
      type: 'write',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const Workflow = mongoose.models.Workflow || mongoose.model('Workflow', new mongoose.Schema({}, { strict: false }));
          const workflow = await Workflow.findById(params.workflowId);

          if (!workflow) {
            return { success: false, message: 'Workflow not found' };
          }

          const steps = (workflow as any).steps || [];
          if (steps.length === 0) {
            return { success: false, message: 'Cannot activate: workflow has no steps. Add at least one step first.' };
          }

          const missingTemplate = steps.find((s: any) => !s.sendgridTemplateId);
          if (missingTemplate) {
            return { success: false, message: `Cannot activate: step "${missingTemplate.name}" has no email template assigned.` };
          }

          await Workflow.findByIdAndUpdate(params.workflowId, {
            status: 'active',
            updatedAt: new Date()
          });

          return {
            success: true,
            message: `Activated workflow "${(workflow as any).name}". It will now process users entering the target segment.`,
            data: { workflowId: params.workflowId, status: 'active' }
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // WRITE: Pause workflow
    {
      name: 'pause_workflow',
      description: 'Pause an active workflow',
      parameters: z.object({
        workflowId: z.string().describe('ID of the workflow to pause')
      }),
      type: 'write',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const Workflow = mongoose.models.Workflow || mongoose.model('Workflow', new mongoose.Schema({}, { strict: false }));
          const workflow = await Workflow.findById(params.workflowId);

          if (!workflow) {
            return { success: false, message: 'Workflow not found' };
          }

          if ((workflow as any).status !== 'active') {
            return { success: false, message: `Workflow is not active (current status: ${(workflow as any).status})` };
          }

          await Workflow.findByIdAndUpdate(params.workflowId, {
            status: 'paused',
            updatedAt: new Date()
          });

          return {
            success: true,
            message: `Paused workflow "${(workflow as any).name}". Active runs will continue but no new runs will start.`,
            data: { workflowId: params.workflowId, status: 'paused' }
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // DELETE: Delete workflow
    {
      name: 'delete_workflow',
      description: 'Delete a workflow. Active workflows must be paused first. REQUIRES CONFIRMATION.',
      parameters: z.object({
        workflowId: z.string().describe('ID of the workflow to delete'),
        confirmName: z.string().describe('Type the workflow name to confirm deletion')
      }),
      type: 'delete',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const Workflow = mongoose.models.Workflow || mongoose.model('Workflow', new mongoose.Schema({}, { strict: false }));
          const workflow = await Workflow.findById(params.workflowId);

          if (!workflow) {
            return { success: false, message: 'Workflow not found' };
          }

          if ((workflow as any).name !== params.confirmName) {
            return {
              success: false,
              message: `Name confirmation doesn't match. You typed "${params.confirmName}" but the workflow is named "${(workflow as any).name}"`
            };
          }

          if ((workflow as any).status === 'active') {
            return { success: false, message: 'Cannot delete an active workflow. Please pause it first.' };
          }

          const WorkflowRun = mongoose.models.WorkflowRun || mongoose.model('WorkflowRun', new mongoose.Schema({}, { strict: false }));
          const WorkflowMessage = mongoose.models.WorkflowMessage || mongoose.model('WorkflowMessage', new mongoose.Schema({}, { strict: false }));

          await Promise.all([
            WorkflowRun.deleteMany({ workflowId: params.workflowId }),
            WorkflowMessage.deleteMany({ workflowId: params.workflowId }),
            Workflow.findByIdAndDelete(params.workflowId)
          ]);

          return {
            success: true,
            message: `Deleted workflow "${(workflow as any).name}" and all associated data`,
            data: { deletedId: params.workflowId, deletedName: (workflow as any).name }
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    }
  ];
}

export const workflowsAgent = new WorkflowsAgent();
