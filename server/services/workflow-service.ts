import { Workflow, WorkflowRun, WorkflowMessage, IWorkflow, IWorkflowRun, IWorkflowMessage, TriggerType, WorkflowStatus, IWorkflowStep, DelayUnit } from '../models/Workflow.js';
import { ensureMongoConnection } from './mongodb.js';
import { nanoid } from 'nanoid';
import { Segment } from '../models/Segment.js';
import { mongoSegmentationService } from './mongo-segmentation-service.js';

export interface CreateWorkflowInput {
  name: string;
  description?: string;
  trigger: {
    type: TriggerType;
    conditions?: Array<{
      field: string;
      operator: string;
      value: any;
    }>;
  };
  segmentId?: string;
  steps: Array<{
    name: string;
    delayAmount: number;
    delayUnit: DelayUnit;
    sendgridTemplateId: string;
    sendgridTemplateName?: string;
    subject?: string;
    fromEmail?: string;
    fromName?: string;
    asmGroupId?: number;
    variableMappings?: Array<{
      variable: string;
      fieldPath: string;
      fallback?: string;
    }>;
  }>;
}

export interface UpdateWorkflowInput extends Partial<CreateWorkflowInput> {
  status?: WorkflowStatus;
}

function calculateDelayMs(amount: number, unit: DelayUnit): number {
  switch (unit) {
    case 'hours':
      return amount * 60 * 60 * 1000;
    case 'days':
      return amount * 24 * 60 * 60 * 1000;
    case 'weeks':
      return amount * 7 * 24 * 60 * 60 * 1000;
    default:
      return amount * 60 * 60 * 1000;
  }
}

class WorkflowService {
  async getAll(): Promise<IWorkflow[]> {
    await ensureMongoConnection();
    return Workflow.find().sort({ createdAt: -1 }).lean();
  }

  async getById(id: string): Promise<IWorkflow | null> {
    await ensureMongoConnection();
    return Workflow.findById(id).lean();
  }

  async getByStatus(status: WorkflowStatus): Promise<IWorkflow[]> {
    await ensureMongoConnection();
    return Workflow.find({ status }).sort({ createdAt: -1 }).lean();
  }

  async getActiveWorkflowsByTrigger(triggerType: TriggerType): Promise<IWorkflow[]> {
    await ensureMongoConnection();
    return Workflow.find({ 
      'trigger.type': triggerType, 
      status: 'active' 
    }).lean();
  }

  async create(input: CreateWorkflowInput): Promise<IWorkflow> {
    await ensureMongoConnection();
    
    const steps: IWorkflowStep[] = input.steps.map((step, index) => ({
      _id: nanoid(),
      order: index,
      name: step.name,
      delayAmount: step.delayAmount,
      delayUnit: step.delayUnit,
      sendgridTemplateId: step.sendgridTemplateId,
      sendgridTemplateName: step.sendgridTemplateName,
      subject: step.subject,
      fromEmail: step.fromEmail,
      fromName: step.fromName,
      asmGroupId: step.asmGroupId,
      variableMappings: step.variableMappings || [],
    }));

    const workflow = new Workflow({
      _id: nanoid(),
      name: input.name,
      description: input.description,
      trigger: input.trigger,
      segmentId: input.segmentId,
      steps,
      status: 'draft',
    });

    await workflow.save();
    return workflow.toObject();
  }

  async update(id: string, input: UpdateWorkflowInput): Promise<IWorkflow | null> {
    await ensureMongoConnection();
    
    const updateData: any = { ...input };
    
    if (input.steps) {
      updateData.steps = input.steps.map((step: any, index: number) => ({
        _id: step._id || nanoid(),
        order: index,
        name: step.name,
        delayAmount: step.delayAmount,
        delayUnit: step.delayUnit,
        sendgridTemplateId: step.sendgridTemplateId,
        sendgridTemplateName: step.sendgridTemplateName,
        subject: step.subject,
        fromEmail: step.fromEmail,
        fromName: step.fromName,
        asmGroupId: step.asmGroupId,
        variableMappings: step.variableMappings || [],
      }));
    }

    return Workflow.findByIdAndUpdate(id, updateData, { new: true }).lean();
  }

  async updateStatus(id: string, status: WorkflowStatus): Promise<IWorkflow | null> {
    await ensureMongoConnection();
    return Workflow.findByIdAndUpdate(id, { status }, { new: true }).lean();
  }

  async delete(id: string): Promise<boolean> {
    await ensureMongoConnection();
    const result = await Workflow.deleteOne({ _id: id });
    return result.deletedCount > 0;
  }

  async triggerWorkflow(
    workflowId: string, 
    userId: string, 
    userEmail: string, 
    triggerData?: Record<string, any>
  ): Promise<IWorkflowRun | null> {
    await ensureMongoConnection();
    
    const workflow = await Workflow.findById(workflowId);
    if (!workflow || workflow.status !== 'active' || workflow.steps.length === 0) {
      return null;
    }

    const existingRun = await WorkflowRun.findOne({ 
      workflowId, 
      userId, 
      status: 'active' 
    });
    
    if (existingRun) {
      console.log(`User ${userEmail} already has an active run for workflow ${workflowId}`);
      return null;
    }

    const run = new WorkflowRun({
      _id: nanoid(),
      workflowId,
      userId,
      userEmail,
      triggerData,
      currentStepIndex: 0,
      status: 'active',
      startedAt: new Date(),
    });

    await run.save();

    const firstStep = workflow.steps[0];
    const delayMs = calculateDelayMs(firstStep.delayAmount, firstStep.delayUnit);
    const scheduledFor = new Date(Date.now() + delayMs);

    const message = new WorkflowMessage({
      _id: nanoid(),
      workflowId,
      workflowRunId: run._id,
      stepId: firstStep._id,
      stepIndex: 0,
      userId,
      userEmail,
      sendgridTemplateId: firstStep.sendgridTemplateId,
      subject: firstStep.subject,
      fromEmail: firstStep.fromEmail,
      fromName: firstStep.fromName,
      asmGroupId: firstStep.asmGroupId,
      personalizations: triggerData,
      scheduledFor,
      status: 'pending',
    });

    await message.save();

    await Workflow.findByIdAndUpdate(workflowId, {
      $inc: { 'stats.totalRuns': 1, 'stats.activeRuns': 1 }
    });

    console.log(`Created workflow run for ${userEmail}, first message scheduled for ${scheduledFor}`);
    return run.toObject();
  }

  async getRuns(workflowId: string, limit = 50): Promise<IWorkflowRun[]> {
    await ensureMongoConnection();
    return WorkflowRun.find({ workflowId })
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();
  }

  async getRunById(runId: string): Promise<IWorkflowRun | null> {
    await ensureMongoConnection();
    return WorkflowRun.findById(runId).lean();
  }

  async getRunMessages(runId: string): Promise<IWorkflowMessage[]> {
    await ensureMongoConnection();
    return WorkflowMessage.find({ workflowRunId: runId })
      .sort({ stepIndex: 1 })
      .lean();
  }

  async getPendingMessages(limit = 100): Promise<IWorkflowMessage[]> {
    await ensureMongoConnection();
    return WorkflowMessage.find({
      status: 'pending',
      scheduledFor: { $lte: new Date() }
    })
      .sort({ scheduledFor: 1 })
      .limit(limit)
      .lean();
  }

  async markMessageSent(
    messageId: string, 
    sendgridMessageId: string
  ): Promise<IWorkflowMessage | null> {
    await ensureMongoConnection();
    
    const message = await WorkflowMessage.findByIdAndUpdate(
      messageId,
      {
        status: 'sent',
        sentAt: new Date(),
        sendgridMessageId,
        $inc: { attempts: 1 }
      },
      { new: true }
    );

    if (message) {
      await Workflow.findByIdAndUpdate(message.workflowId, {
        $inc: { 'stats.totalMessagesSent': 1 }
      });

      const workflow = await Workflow.findById(message.workflowId);
      if (workflow) {
        const nextStepIndex = message.stepIndex + 1;
        
        if (nextStepIndex < workflow.steps.length) {
          const nextStep = workflow.steps[nextStepIndex];
          const delayMs = calculateDelayMs(nextStep.delayAmount, nextStep.delayUnit);
          const scheduledFor = new Date(Date.now() + delayMs);

          const nextMessage = new WorkflowMessage({
            _id: nanoid(),
            workflowId: message.workflowId,
            workflowRunId: message.workflowRunId,
            stepId: nextStep._id,
            stepIndex: nextStepIndex,
            userId: message.userId,
            userEmail: message.userEmail,
            sendgridTemplateId: nextStep.sendgridTemplateId,
            subject: nextStep.subject,
            fromEmail: nextStep.fromEmail,
            fromName: nextStep.fromName,
            asmGroupId: nextStep.asmGroupId,
            personalizations: message.personalizations,
            scheduledFor,
            status: 'pending',
          });

          await nextMessage.save();

          await WorkflowRun.findByIdAndUpdate(message.workflowRunId, {
            currentStepIndex: nextStepIndex,
            lastMessageSentAt: new Date()
          });
        } else {
          await WorkflowRun.findByIdAndUpdate(message.workflowRunId, {
            status: 'completed',
            completedAt: new Date(),
            lastMessageSentAt: new Date()
          });

          await Workflow.findByIdAndUpdate(message.workflowId, {
            $inc: { 'stats.activeRuns': -1, 'stats.completedRuns': 1 }
          });
        }
      }
    }

    return message;
  }

  async markMessageFailed(messageId: string, error: string): Promise<IWorkflowMessage | null> {
    await ensureMongoConnection();
    
    const message = await WorkflowMessage.findByIdAndUpdate(
      messageId,
      {
        status: 'failed',
        error,
        $inc: { attempts: 1 }
      },
      { new: true }
    );

    if (message) {
      await Workflow.findByIdAndUpdate(message.workflowId, {
        $inc: { 'stats.totalMessagesFailed': 1 }
      });
    }

    return message;
  }

  async cancelRun(runId: string): Promise<IWorkflowRun | null> {
    await ensureMongoConnection();
    
    const run = await WorkflowRun.findByIdAndUpdate(
      runId,
      { status: 'cancelled' },
      { new: true }
    );

    if (run) {
      await WorkflowMessage.updateMany(
        { workflowRunId: runId, status: 'pending' },
        { status: 'cancelled' }
      );

      await Workflow.findByIdAndUpdate(run.workflowId, {
        $inc: { 'stats.activeRuns': -1 }
      });
    }

    return run;
  }

  async getWorkflowStats(workflowId: string) {
    await ensureMongoConnection();
    
    const [totalRuns, activeRuns, completedRuns, messageStats] = await Promise.all([
      WorkflowRun.countDocuments({ workflowId }),
      WorkflowRun.countDocuments({ workflowId, status: 'active' }),
      WorkflowRun.countDocuments({ workflowId, status: 'completed' }),
      WorkflowMessage.aggregate([
        { $match: { workflowId } },
        { $group: {
          _id: '$status',
          count: { $sum: 1 }
        }}
      ])
    ]);

    const messagesByStatus = messageStats.reduce((acc: any, curr: any) => {
      acc[curr._id] = curr.count;
      return acc;
    }, {});

    return {
      totalRuns,
      activeRuns,
      completedRuns,
      messagesSent: messagesByStatus.sent || 0,
      messagesFailed: messagesByStatus.failed || 0,
      messagesPending: messagesByStatus.pending || 0,
    };
  }

  async isUserInSegment(email: string, segmentId: string): Promise<boolean> {
    await ensureMongoConnection();
    
    try {
      const segment = await Segment.findById(segmentId).lean();
      if (!segment) {
        console.log(`⚠️ Segment ${segmentId} not found`);
        return false;
      }

      // Check if user email is in the segment's userIds array
      const emailLower = email.toLowerCase();
      
      // If segment has userIds populated, check directly
      if (segment.userIds && segment.userIds.length > 0) {
        // userIds might be actual user IDs or emails depending on implementation
        // Check if the email is in the userIds or if we need to look up the user
        if (segment.userIds.includes(emailLower)) {
          return true;
        }
      }

      // Alternative: Re-evaluate segment rules for this user
      // This is more accurate but slower - use for real-time checks
      const matchCount = await mongoSegmentationService.evaluateSegmentForEmail(emailLower, segment.rules);
      return matchCount > 0;
    } catch (error) {
      console.error(`Error checking segment membership for ${email}:`, error);
      return false;
    }
  }
}

export const workflowService = new WorkflowService();
