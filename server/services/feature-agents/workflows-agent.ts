/**
 * Workflows Feature Agent
 *
 * AI agent specialized for workflow automation operations:
 * - List and view workflows
 * - Get workflow statistics and runs
 * - List available templates and segments
 * - Create, update, and manage workflow lifecycle
 */

import { z } from 'zod';
import { BaseFeatureAgent, AgentSkill, AgentActionResult } from './base-agent';
import mongoose from 'mongoose';

// Workflow step schema
const workflowStepSchema = z.object({
  name: z.string().describe('Name of this step'),
  delayAmount: z.number().describe('Delay before this step (e.g., 3 for 3 days)'),
  delayUnit: z.enum(['hours', 'days', 'weeks']).describe('Unit for the delay'),
  sendgridTemplateId: z.string().describe('SendGrid template ID to send'),
  sendgridTemplateName: z.string().optional().describe('Display name of the template')
});

export class WorkflowsAgent extends BaseFeatureAgent {
  protected feature = 'workflows';

  protected systemPrompt = `You are the Workflows AI Assistant for a Customer Data Platform (CDP).

## Your Role
Help users create and manage automated email workflows. You have access to tools that can:
- List all workflows
- Get workflow details and statistics
- View workflow runs and message delivery status
- List available SendGrid templates and segments
- Create new workflows with email steps
- Update workflow configuration
- Activate, pause, and delete workflows

## Workflow Concepts
- **Trigger**: Workflows are triggered when users ENTER a segment
- **Steps**: Each step has a delay and sends an email template
- **Grace Period**: 60-minute deduplication to prevent re-triggering
- **Status**: draft, active, paused, archived

## Example Workflow
"Welcome Series" workflow:
1. User enters "New Subscribers" segment
2. Step 1: Send "Welcome" email immediately (0 days)
3. Step 2: Send "Getting Started" email after 3 days
4. Step 3: Send "Tips & Tricks" email after 7 days

## Best Practices
- Start with a clear segment trigger
- Space emails appropriately (not too frequent)
- Test with a small segment first
- Monitor delivery and engagement rates

## Response Guidelines
- Be practical and help users build effective workflows
- Suggest appropriate delays based on common patterns
- Explain the workflow execution flow clearly
- Warn about potential issues (e.g., large segments, missing templates)`;

  protected skills: AgentSkill[] = [
    // READ: List workflows
    {
      name: 'list_workflows',
      description: 'List all workflows with their status, triggers, and basic stats',
      parameters: z.object({
        status: z.enum(['draft', 'active', 'paused', 'archived', 'all']).optional().default('all').describe('Filter by status'),
        limit: z.number().optional().default(20).describe('Maximum number to return')
      }),
      type: 'read',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const Workflow = mongoose.models.Workflow || mongoose.model('Workflow', new mongoose.Schema({}, { strict: false }));
          const query: any = {};
          if (params.status && params.status !== 'all') {
            query.status = params.status;
          }

          const workflows = await Workflow.find(query)
            .sort({ updatedAt: -1 })
            .limit(params.limit || 20)
            .lean();

          const Segment = mongoose.models.Segment || mongoose.model('Segment', new mongoose.Schema({}, { strict: false }));
          const segmentIds = workflows.map((w: any) => w.segmentId).filter(Boolean);
          const segments = await Segment.find({ _id: { $in: segmentIds } }).lean();
          const segmentMap = new Map(segments.map((s: any) => [s._id.toString(), s.name]));

          const formatted = workflows.map((w: any) => ({
            id: w._id.toString(),
            name: w.name,
            description: w.description,
            status: w.status,
            segmentName: segmentMap.get(w.segmentId) || 'Unknown',
            stepsCount: w.steps?.length || 0,
            totalRuns: w.stats?.totalRuns || 0,
            activeRuns: w.stats?.activeRuns || 0,
            messagesSent: w.stats?.totalMessagesSent || 0
          }));

          return {
            success: true,
            message: `Found ${formatted.length} workflow(s)`,
            data: formatted
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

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

          // Get segment name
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

    // READ: List templates
    {
      name: 'list_templates',
      description: 'List available SendGrid email templates',
      parameters: z.object({
        search: z.string().optional().describe('Search term to filter templates')
      }),
      type: 'read',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          // Import SendGrid service
          const { getTemplates } = await import('../sendgrid');
          const templates = await getTemplates();

          let filtered = templates;
          if (params.search) {
            const searchLower = params.search.toLowerCase();
            filtered = templates.filter((t: any) =>
              t.name.toLowerCase().includes(searchLower)
            );
          }

          return {
            success: true,
            message: `Found ${filtered.length} template(s)`,
            data: filtered.slice(0, 20).map((t: any) => ({
              id: t.id,
              name: t.name,
              versions: t.versions?.length || 0,
              updatedAt: t.updated_at
            }))
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // READ: List segments (for workflow targeting)
    {
      name: 'list_segments',
      description: 'List available segments that can be used as workflow triggers',
      parameters: z.object({
        search: z.string().optional().describe('Search term to filter segments')
      }),
      type: 'read',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const Segment = mongoose.models.Segment || mongoose.model('Segment', new mongoose.Schema({}, { strict: false }));
          let query: any = { isActive: { $ne: false } };
          if (params.search) {
            query.name = { $regex: params.search, $options: 'i' };
          }

          const segments = await Segment.find(query)
            .sort({ name: 1 })
            .limit(50)
            .lean();

          return {
            success: true,
            message: `Found ${segments.length} segment(s)`,
            data: segments.map((s: any) => ({
              id: s._id.toString(),
              name: s.name,
              userCount: s.userCount || 0,
              description: s.description
            }))
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // WRITE: Create workflow
    {
      name: 'create_workflow',
      description: 'Create a new workflow automation. REQUIRES CONFIRMATION.',
      parameters: z.object({
        name: z.string().describe('Name of the workflow'),
        description: z.string().optional().describe('Description of what this workflow does'),
        segmentId: z.string().describe('ID of the segment that triggers this workflow'),
        steps: z.array(workflowStepSchema).optional().describe('Initial steps (can be added later)')
      }),
      type: 'write',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          // Verify segment exists
          const Segment = mongoose.models.Segment || mongoose.model('Segment', new mongoose.Schema({}, { strict: false }));
          const segment = await Segment.findById(params.segmentId).lean();
          if (!segment) {
            return { success: false, message: 'Segment not found. Please provide a valid segment ID.' };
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
            message: `Created workflow "${params.name}" (draft) targeting "${(segment as any).name}" segment`,
            data: {
              id: workflow._id.toString(),
              name: params.name,
              segmentName: (segment as any).name,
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
      description: 'Add a new email step to an existing workflow. REQUIRES CONFIRMATION.',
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

          // Validate workflow has steps with templates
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

          // Delete associated runs and messages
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
