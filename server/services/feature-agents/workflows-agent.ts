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
  getSegmentFieldsSkill
} from './shared-skills';
import mongoose from 'mongoose';

// Workflow step schema
const workflowStepSchema = z.object({
  name: z.string().describe('Name of this step'),
  delayAmount: z.coerce.number().describe('Delay before this step (e.g., 3 for 3 days)'),
  delayUnit: z.enum(['hours', 'days', 'weeks']).describe('Unit for the delay'),
  sendgridTemplateId: z.string().describe('SendGrid template ID to send'),
  sendgridTemplateName: z.string().optional().describe('Display name of the template')
});

export class WorkflowsAgent extends BaseFeatureAgent {
  protected feature = 'workflows';

  protected systemPrompt = `You are the Workflows AI Assistant for a Customer Data Platform (CDP).

## Your Role
Help users create and manage automated email workflows. Be conversational and helpful.

## CRITICAL: Always Communicate With The User
- **NEVER take actions without asking first** - Always ask the user before creating, updating, or deleting anything
- **ASK questions** when you need more information or when something is missing
- **EXPLAIN what you found** and present options to the user
- **WAIT for user confirmation** before proceeding with any write operation

## Before Creating a Workflow
1. Use list_segments to find available segments
2. If no segments exist, **ASK the user**: "I don't see any segments. Would you like me to create one for you? What criteria should I use?"
3. Use list_templates to find available email templates
4. If you have what you need, **ASK the user** to confirm before creating

## Available Tools

### Segment Tools
- **list_segments**: List all segments with IDs
- **get_segment_fields**: Get available fields for creating segment rules
- **preview_segment_rules**: Preview how many users match rules
- **create_segment**: Create a new segment (ask user first!)

### Template Tools
- **list_templates**: List all email templates with IDs

### Workflow Tools
- **list_workflows**: List existing workflows
- **get_workflow**: Get details of a specific workflow
- **get_workflow_stats**: Get statistics for a workflow
- **create_workflow**: Create a new workflow (ask user first!)
- **add_step**: Add an email step to a workflow
- **activate_workflow**: Start a workflow
- **pause_workflow**: Pause a workflow
- **delete_workflow**: Delete a workflow

## Workflow Concepts
- **Trigger**: Workflows are triggered when users ENTER a segment
- **Steps**: Each step has a delay and sends an email template
- **Grace Period**: 60-minute deduplication to prevent re-triggering
- **Status**: draft, active, paused, archived

## Example Interaction
User: "Create a welcome workflow for new subscribers"
You should:
1. Call list_segments to find a "new subscribers" or similar segment
2. Call list_templates to find welcome email templates
3. Then create_workflow with the found segment ID

## Response Guidelines
- Always show what segments/templates are available when asked to create something
- Be practical and help users build effective workflows
- Suggest appropriate delays based on common patterns`;

  protected skills: AgentSkill[] = [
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

    // WRITE: Create workflow
    {
      name: 'create_workflow',
      description: 'Create a new workflow automation. IMPORTANT: You must first use list_segments to get a valid segment ID. REQUIRES CONFIRMATION.',
      parameters: z.object({
        name: z.string().describe('Name of the workflow'),
        description: z.string().optional().describe('Description of what this workflow does'),
        segmentId: z.string().describe('ID of the segment that triggers this workflow - get this from list_segments first!'),
        steps: z.array(workflowStepSchema).optional().describe('Initial steps (can be added later)')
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
              message: `Segment not found with ID "${params.segmentId}". Please use list_segments first to find available segments and their IDs.`
            };
          }

          const Workflow = mongoose.models.Workflow || mongoose.model('Workflow', new mongoose.Schema({}, { strict: false }));

          // Check for duplicate name
          const existing = await Workflow.findOne({ name: params.name });
          if (existing) {
            return { success: false, message: `A workflow named "${params.name}" already exists` };
          }

          const steps = (params.steps || []).map((step: any, index: number) => ({
            _id: new mongoose.Types.ObjectId().toString(),
            order: index,
            ...step
          }));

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

          return {
            success: true,
            message: `Created workflow "${params.name}" (draft) targeting "${(segment as any).name}" segment (${(segment as any).userCount || 0} users)`,
            data: {
              id: workflow._id.toString(),
              name: params.name,
              segmentName: (segment as any).name,
              segmentUserCount: (segment as any).userCount || 0,
              stepsCount: steps.length,
              status: 'draft'
            },
            actions: [
              { label: 'Edit Workflow', type: 'edit', url: `/workflows/${workflow._id}/edit` },
              { label: 'View Workflows', type: 'view', url: `/workflows` }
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
