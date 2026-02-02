/**
 * Base Feature Agent
 *
 * Provides the foundation for feature-specific AI agents with:
 * - Anthropic integration with tool_use for skill execution
 * - Confirmation flow for write operations
 * - Audit logging for all actions
 * - Configurable model selection from AgentConfiguration
 * - Usage tracking via UsageTrackingService
 */

import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { getAgentConfig, IAgentConfiguration } from '../../models/AgentConfiguration';
import { getModelId, MODEL_PRICING, DEFAULT_MODEL } from '../../config/model-pricing';
import { usageTrackingService } from '../usage-tracking-service';
import { nanoid } from 'nanoid';

// Types
export interface AgentSkill {
  name: string;
  description: string;
  parameters: z.ZodSchema;
  type: 'read' | 'write' | 'delete';
  execute: (params: any) => Promise<AgentActionResult>;
}

export interface AgentActionResult {
  success: boolean;
  message: string;
  data?: any;
  preview?: any; // For write operations - show what will be created
  requiresConfirmation?: boolean;
  actions?: AgentAction[];
}

export interface AgentAction {
  label: string;
  type: 'view' | 'edit' | 'confirm' | 'cancel';
  url?: string;
  actionId?: string;
}

export interface AgentResponse {
  message: string;
  skillUsed?: string;
  result?: AgentActionResult;
  pendingAction?: {
    skillName: string;
    params: any;
    preview: any;
  };
  // Usage tracking info
  usage?: {
    tokens: number;
    costCents: number;
    cdpTokens: number;
    latencyMs: number;
  };
}

export interface AgentMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AuditLogEntry {
  timestamp: Date;
  feature: string;
  skillName: string;
  params: any;
  result: 'success' | 'failure' | 'cancelled';
  message: string;
}

export interface AgentContext {
  sessionId?: string;
  conversationId?: string;
  userId?: string;
  [key: string]: any;
}

// Lazy initialization of Anthropic client
let anthropicClient: Anthropic | null = null;

function getAnthropicClient(): Anthropic {
  if (!anthropicClient) {
    const apiKey = process.env.ANTHROPIC_API_KEY || process.env.AI_INTEGRATIONS_ANTHROPIC_API_KEY;

    if (!apiKey) {
      throw new Error('ANTHROPIC_API_KEY environment variable is not set');
    }

    anthropicClient = new Anthropic({
      apiKey,
      timeout: 60000,
    });
  }
  return anthropicClient;
}

export abstract class BaseFeatureAgent {
  protected abstract feature: string;
  protected abstract agentId: string; // e.g., 'segment-expert', 'campaign-expert'
  protected abstract systemPrompt: string;
  protected abstract skills: AgentSkill[];

  // In-memory audit log (would be MongoDB in production)
  protected auditLog: AuditLogEntry[] = [];

  // Cached configuration
  private cachedConfig: IAgentConfiguration | null = null;
  private configCacheTime: number = 0;
  private readonly CONFIG_CACHE_TTL = 60000; // 1 minute

  /**
   * Get the agent's configuration, with caching
   */
  protected async getConfig(): Promise<IAgentConfiguration | null> {
    const now = Date.now();
    if (this.cachedConfig && (now - this.configCacheTime) < this.CONFIG_CACHE_TTL) {
      return this.cachedConfig;
    }

    this.cachedConfig = await getAgentConfig(this.agentId);
    this.configCacheTime = now;
    return this.cachedConfig;
  }

  /**
   * Get the model to use for this agent
   */
  protected async getModelKey(): Promise<string> {
    const config = await this.getConfig();
    return config?.aiModel || DEFAULT_MODEL;
  }

  /**
   * Get the model ID for Anthropic API
   */
  protected async getModelIdForApi(): Promise<string> {
    const modelKey = await this.getModelKey();
    return getModelId(modelKey);
  }

  /**
   * Get temperature setting
   */
  protected async getTemperature(): Promise<number> {
    const config = await this.getConfig();
    return config?.temperature ?? 0.7;
  }

  /**
   * Get max tokens setting
   */
  protected async getMaxTokens(): Promise<number> {
    const config = await this.getConfig();
    return config?.maxTokens ?? 2048;
  }

  /**
   * Check if agent is enabled
   */
  async isEnabled(): Promise<boolean> {
    const config = await this.getConfig();
    return config?.enabled ?? true;
  }

  /**
   * Get the effective system prompt (base + override if any)
   */
  protected async getEffectiveSystemPrompt(): Promise<string> {
    const config = await this.getConfig();
    if (config?.systemPromptOverride && config.systemPromptOverride.trim()) {
      return config.systemPromptOverride;
    }
    return this.systemPrompt;
  }

  /**
   * Process a user message and return an AI response
   */
  async processMessage(
    message: string,
    conversationHistory: AgentMessage[] = [],
    context?: AgentContext
  ): Promise<AgentResponse> {
    const startTime = Date.now();
    const sessionId = context?.sessionId || nanoid();
    const conversationId = context?.conversationId;

    try {
      // Check if agent is enabled
      const enabled = await this.isEnabled();
      if (!enabled) {
        return {
          message: `The ${this.feature} agent is currently disabled. Please enable it in Settings to use this feature.`
        };
      }

      const client = getAnthropicClient();

      // Build tools from skills
      const tools = this.buildTools();

      // Build system prompt with context
      const basePrompt = await this.getEffectiveSystemPrompt();
      const systemPromptWithContext = this.buildSystemPromptWithContext(basePrompt, context);

      // Build messages array
      const messages = [
        ...conversationHistory.map(m => ({
          role: m.role as 'user' | 'assistant',
          content: m.content
        })),
        { role: 'user' as const, content: message }
      ];

      // Get model settings
      const modelId = await this.getModelIdForApi();
      const modelKey = await this.getModelKey();
      const maxTokens = await this.getMaxTokens();
      const temperature = await this.getTemperature();

      // Call Anthropic with tool_use
      const response = await client.messages.create({
        model: modelId,
        max_tokens: maxTokens,
        temperature,
        system: systemPromptWithContext,
        tools,
        messages
      });

      // Calculate latency
      const latencyMs = Date.now() - startTime;

      // Process the response
      const agentResponse = await this.processAnthropicResponse(response);

      // Track usage
      const inputTokens = response.usage?.input_tokens || 0;
      const outputTokens = response.usage?.output_tokens || 0;

      const usageResult = await usageTrackingService.recordUsage({
        agentId: this.agentId,
        sessionId,
        conversationId,
        modelKey,
        inputTokens,
        outputTokens,
        latencyMs,
        skillsUsed: agentResponse.skillUsed ? [agentResponse.skillUsed] : [],
        errorType: undefined
      });

      // Add usage info to response
      agentResponse.usage = {
        tokens: usageResult.totalTokens,
        costCents: usageResult.totalCostCents,
        cdpTokens: usageResult.cdpTokens,
        latencyMs
      };

      return agentResponse;
    } catch (error: any) {
      const latencyMs = Date.now() - startTime;

      // Track error usage
      await usageTrackingService.recordUsage({
        agentId: this.agentId,
        sessionId,
        conversationId,
        modelKey: await this.getModelKey(),
        inputTokens: 0,
        outputTokens: 0,
        latencyMs,
        skillsUsed: [],
        errorType: error.name || 'unknown'
      });

      console.error(`[${this.feature}Agent] Error processing message:`, error);
      return {
        message: `I encountered an error: ${error.message}. Please try again.`
      };
    }
  }

  /**
   * Execute a confirmed action (after user approval)
   */
  async executeConfirmedAction(
    skillName: string,
    params: any,
    context?: AgentContext
  ): Promise<AgentActionResult> {
    const skill = this.skills.find(s => s.name === skillName);
    const startTime = Date.now();
    const sessionId = context?.sessionId || nanoid();

    if (!skill) {
      return {
        success: false,
        message: `Unknown skill: ${skillName}`
      };
    }

    try {
      const result = await skill.execute(params);
      const latencyMs = Date.now() - startTime;

      // Log the action
      this.logAction(skillName, params, result.success ? 'success' : 'failure', result.message);

      // Track usage for confirmed action (minimal tokens since no LLM call)
      await usageTrackingService.recordUsage({
        agentId: this.agentId,
        sessionId,
        conversationId: context?.conversationId,
        modelKey: await this.getModelKey(),
        inputTokens: 0,
        outputTokens: 0,
        latencyMs,
        skillsUsed: [skillName],
        errorType: result.success ? undefined : 'skill_failure'
      });

      return result;
    } catch (error: any) {
      const latencyMs = Date.now() - startTime;
      this.logAction(skillName, params, 'failure', error.message);

      await usageTrackingService.recordUsage({
        agentId: this.agentId,
        sessionId,
        conversationId: context?.conversationId,
        modelKey: await this.getModelKey(),
        inputTokens: 0,
        outputTokens: 0,
        latencyMs,
        skillsUsed: [skillName],
        errorType: error.name || 'execution_error'
      });

      return {
        success: false,
        message: `Failed to execute action: ${error.message}`
      };
    }
  }

  /**
   * Get the agent ID
   */
  getAgentId(): string {
    return this.agentId;
  }

  /**
   * Get the feature name
   */
  getFeature(): string {
    return this.feature;
  }

  /**
   * Get available skills info (for API)
   */
  getSkillsInfo(): { name: string; type: string; description: string }[] {
    return this.skills.map(s => ({
      name: s.name,
      type: s.type,
      description: s.description
    }));
  }

  /**
   * Build Anthropic tools from skills
   */
  private buildTools(): Anthropic.Tool[] {
    return this.skills.map(skill => {
      // Convert Zod schema to JSON Schema
      const jsonSchema = this.zodToJsonSchema(skill.parameters);

      return {
        name: skill.name,
        description: `[${skill.type.toUpperCase()}] ${skill.description}`,
        input_schema: jsonSchema as Anthropic.Tool.InputSchema
      };
    });
  }

  /**
   * Build system prompt with page context
   */
  private buildSystemPromptWithContext(basePrompt: string, context?: AgentContext): string {
    let prompt = basePrompt;

    if (context && Object.keys(context).length > 0) {
      // Filter out internal context keys
      const displayContext = { ...context };
      delete displayContext.sessionId;
      delete displayContext.conversationId;
      delete displayContext.userId;

      if (Object.keys(displayContext).length > 0) {
        prompt += `\n\n## Current Context\n\`\`\`json\n${JSON.stringify(displayContext, null, 2)}\n\`\`\``;
      }
    }

    // Add safety guidelines
    prompt += `\n\n## Safety Guidelines
- For READ operations: Execute immediately and return results
- For WRITE operations: Always show a preview first and ask for confirmation before executing
- For DELETE operations: Require explicit confirmation with the entity name
- Never execute destructive actions without explicit user approval
- Validate all inputs against the schema before execution`;

    return prompt;
  }

  /**
   * Process Anthropic response and handle tool calls
   */
  private async processAnthropicResponse(response: Anthropic.Message): Promise<AgentResponse> {
    // Check for tool use in the response
    const toolUseBlock = response.content.find(block => block.type === 'tool_use');

    if (toolUseBlock && toolUseBlock.type === 'tool_use') {
      const skill = this.skills.find(s => s.name === toolUseBlock.name);

      if (!skill) {
        return {
          message: `I tried to use an unknown skill: ${toolUseBlock.name}. Please try again.`
        };
      }

      // Validate parameters
      const validation = skill.parameters.safeParse(toolUseBlock.input);
      if (!validation.success) {
        return {
          message: `Invalid parameters for ${skill.name}: ${validation.error.message}`
        };
      }

      const params = validation.data;

      // For write/delete operations, require confirmation
      if (skill.type === 'write' || skill.type === 'delete') {
        // Execute with preview flag to get what would be created
        const previewResult = await this.getPreview(skill, params);

        return {
          message: this.formatPreviewMessage(skill, previewResult),
          skillUsed: skill.name,
          pendingAction: {
            skillName: skill.name,
            params,
            preview: previewResult
          }
        };
      }

      // For read operations, execute immediately
      const result = await skill.execute(params);
      this.logAction(skill.name, params, result.success ? 'success' : 'failure', result.message);

      return {
        message: this.formatResultMessage(result),
        skillUsed: skill.name,
        result
      };
    }

    // No tool use - return text response
    const textBlock = response.content.find(block => block.type === 'text');
    return {
      message: textBlock?.type === 'text' ? textBlock.text : 'I couldn\'t generate a response.'
    };
  }

  /**
   * Get a preview of what would be created/modified
   */
  protected async getPreview(skill: AgentSkill, params: any): Promise<any> {
    // Default implementation - subclasses can override for custom previews
    return params;
  }

  /**
   * Format a preview message for write/delete operations
   */
  private formatPreviewMessage(skill: AgentSkill, preview: any): string {
    const action = skill.type === 'delete' ? 'delete' : 'create/update';
    return `I'm ready to ${action} the following. Please confirm to proceed:\n\n\`\`\`json\n${JSON.stringify(preview, null, 2)}\n\`\`\``;
  }

  /**
   * Format a result message
   */
  private formatResultMessage(result: AgentActionResult): string {
    if (result.success) {
      return result.message;
    }
    return `Operation failed: ${result.message}`;
  }

  /**
   * Log an action to the audit log
   */
  private logAction(skillName: string, params: any, result: 'success' | 'failure' | 'cancelled', message: string): void {
    this.auditLog.push({
      timestamp: new Date(),
      feature: this.feature,
      skillName,
      params,
      result,
      message
    });

    // Keep last 100 entries
    if (this.auditLog.length > 100) {
      this.auditLog = this.auditLog.slice(-100);
    }

    console.log(`[${this.feature}Agent] ${skillName}: ${result} - ${message}`);
  }

  /**
   * Get recent audit log entries
   */
  getAuditLog(limit: number = 20): AuditLogEntry[] {
    return this.auditLog.slice(-limit);
  }

  /**
   * Clear configuration cache (useful when settings change)
   */
  clearConfigCache(): void {
    this.cachedConfig = null;
    this.configCacheTime = 0;
  }

  /**
   * Convert Zod schema to JSON Schema (simplified version)
   */
  private zodToJsonSchema(schema: z.ZodSchema): Record<string, any> {
    // Handle ZodObject
    if (schema instanceof z.ZodObject) {
      const shape = schema.shape;
      const properties: Record<string, any> = {};
      const required: string[] = [];

      for (const [key, value] of Object.entries(shape)) {
        const zodValue = value as z.ZodTypeAny;
        properties[key] = this.zodTypeToJsonSchema(zodValue);

        // Check if required (not optional)
        if (!(zodValue instanceof z.ZodOptional)) {
          required.push(key);
        }
      }

      return {
        type: 'object',
        properties,
        required: required.length > 0 ? required : undefined
      };
    }

    return { type: 'object', properties: {} };
  }

  /**
   * Convert Zod type to JSON Schema type
   */
  private zodTypeToJsonSchema(zodType: z.ZodTypeAny): Record<string, any> {
    if (zodType instanceof z.ZodString) {
      return { type: 'string' };
    }
    if (zodType instanceof z.ZodNumber) {
      return { type: 'number' };
    }
    if (zodType instanceof z.ZodBoolean) {
      return { type: 'boolean' };
    }
    if (zodType instanceof z.ZodArray) {
      return {
        type: 'array',
        items: this.zodTypeToJsonSchema(zodType.element)
      };
    }
    if (zodType instanceof z.ZodOptional) {
      return this.zodTypeToJsonSchema(zodType.unwrap());
    }
    if (zodType instanceof z.ZodDefault) {
      return this.zodTypeToJsonSchema(zodType._def.innerType);
    }
    if (zodType instanceof z.ZodEnum) {
      return {
        type: 'string',
        enum: zodType.options
      };
    }
    if (zodType instanceof z.ZodObject) {
      return this.zodToJsonSchema(zodType);
    }
    if (zodType instanceof z.ZodUnion) {
      // Handle union types
      return {
        anyOf: zodType.options.map((opt: z.ZodTypeAny) => this.zodTypeToJsonSchema(opt))
      };
    }
    // Handle z.coerce.number() and similar effects
    if ('_def' in zodType && zodType._def?.typeName === 'ZodEffects') {
      const innerSchema = (zodType._def as any).schema;
      if (innerSchema) {
        return this.zodTypeToJsonSchema(innerSchema);
      }
    }

    return { type: 'string' };
  }
}
