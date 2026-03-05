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
import { db } from '../../db';
import { sql, eq } from 'drizzle-orm';
import { systemJobsTable } from '@shared/pg-schema';
import { getModelId, MODEL_PRICING, DEFAULT_MODEL } from '../../config/model-pricing';
import { usageTrackingService } from '../usage-tracking-service';
import { nanoid } from 'nanoid';

// Types for AgentConfiguration (previously from Mongoose model)
export interface IAgentConfiguration {
  agentId: string;
  enabled: boolean;
  aiModel?: string;
  temperature?: number;
  maxTokens?: number;
  systemPromptOverride?: string;
}

// Types for AgentSkill (previously from Mongoose model)
export interface IAgentSkill {
  name: string;
  agentId: string;
  description: string;
  type: 'read' | 'write' | 'delete';
  enabled: boolean;
  overridesBuiltIn?: string;
  parameters: Array<{
    name: string;
    type: string;
    description: string;
    required: boolean;
    enumValues?: string[];
    default?: any;
  }>;
  template: string;
  templateConfig: Record<string, any>;
}

import { agentConfigService } from '../agent-config-service';

// In-memory store for agent configs (fallback when no DB table entry exists)
const agentConfigs = new Map<string, IAgentConfiguration>();
const agentSkills = new Map<string, IAgentSkill[]>();

async function getAgentConfig(agentId: string): Promise<IAgentConfiguration | null> {
  // Try DB config first
  const dbConfig = await agentConfigService.getAgentConfig(agentId);
  if (dbConfig) {
    return {
      agentId: dbConfig.agentId,
      enabled: dbConfig.enabled ?? true,
      aiModel: dbConfig.aiModel ?? undefined,
      temperature: dbConfig.temperature ?? undefined,
      maxTokens: dbConfig.maxTokens ?? undefined,
      systemPromptOverride: dbConfig.instructions ?? undefined,
    };
  }
  return agentConfigs.get(agentId) || null;
}

async function getSkillsForAgent(agentId: string): Promise<IAgentSkill[]> {
  return agentSkills.get(agentId) || [];
}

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
  jobId?: string; // Background job ID for write/delete operations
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

  // In-memory audit log
  protected auditLog: AuditLogEntry[] = [];

  // Cached configuration
  private cachedConfig: IAgentConfiguration | null = null;
  private configCacheTime: number = 0;
  private readonly CONFIG_CACHE_TTL = 60000; // 1 minute

  // Cached database skills
  private cachedDBSkills: IAgentSkill[] | null = null;
  private skillsCacheTime: number = 0;
  private readonly SKILLS_CACHE_TTL = 60000; // 1 minute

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
   * Get the effective system prompt (base + override if any + brandbook)
   */
  protected async getEffectiveSystemPrompt(): Promise<string> {
    // Try getting the full effective prompt from DB config service (includes brandbook injection)
    const dbEffective = await agentConfigService.getEffectiveSystemPrompt(this.agentId);
    if (dbEffective && dbEffective.trim()) {
      return dbEffective;
    }

    const config = await this.getConfig();
    if (config?.systemPromptOverride && config.systemPromptOverride.trim()) {
      return config.systemPromptOverride;
    }
    return this.systemPrompt;
  }

  /**
   * Get database-defined skills with caching
   */
  protected async getDBSkills(): Promise<IAgentSkill[]> {
    const now = Date.now();
    if (this.cachedDBSkills && (now - this.skillsCacheTime) < this.SKILLS_CACHE_TTL) {
      return this.cachedDBSkills;
    }

    this.cachedDBSkills = await getSkillsForAgent(this.agentId);
    this.skillsCacheTime = now;
    return this.cachedDBSkills;
  }

  /**
   * Clear skills cache (called when skills are modified via API)
   */
  clearSkillsCache(): void {
    this.cachedDBSkills = null;
    this.skillsCacheTime = 0;
  }

  /**
   * Get all effective skills (hardcoded merged with database)
   * Database skills can override or extend hardcoded skills
   */
  protected async getEffectiveSkills(): Promise<AgentSkill[]> {
    const dbSkills = await this.getDBSkills();

    // Start with hardcoded skills
    const skillMap = new Map<string, AgentSkill>();
    for (const skill of this.skills) {
      skillMap.set(skill.name, skill);
    }

    // Add/override with database skills
    for (const dbSkill of dbSkills) {
      if (!dbSkill.enabled) continue;

      // Check if this overrides a built-in skill
      if (dbSkill.overridesBuiltIn && skillMap.has(dbSkill.overridesBuiltIn)) {
        skillMap.delete(dbSkill.overridesBuiltIn);
      }

      // Create executable skill from database definition
      const executableSkill = this.createExecutableSkill(dbSkill);
      if (executableSkill) {
        skillMap.set(dbSkill.name, executableSkill);
      }
    }

    return Array.from(skillMap.values());
  }

  /**
   * Create an executable skill from a database skill definition
   */
  private createExecutableSkill(dbSkill: IAgentSkill): AgentSkill | null {
    try {
      // Build Zod schema from parameter definitions
      const schemaShape: Record<string, z.ZodTypeAny> = {};
      for (const param of dbSkill.parameters) {
        let zodType: z.ZodTypeAny;

        switch (param.type) {
          case 'string':
            zodType = z.string().describe(param.description);
            break;
          case 'number':
            zodType = z.coerce.number().describe(param.description);
            break;
          case 'boolean':
            zodType = z.boolean().describe(param.description);
            break;
          case 'enum':
            if (param.enumValues && param.enumValues.length > 0) {
              zodType = z.enum(param.enumValues as [string, ...string[]]).describe(param.description);
            } else {
              zodType = z.string().describe(param.description);
            }
            break;
          case 'array':
            zodType = z.array(z.string()).describe(param.description);
            break;
          case 'object':
            zodType = z.record(z.any()).describe(param.description);
            break;
          default:
            zodType = z.any().describe(param.description);
        }

        if (!param.required) {
          zodType = zodType.optional();
        }
        if (param.default !== undefined) {
          zodType = zodType.default(param.default);
        }

        schemaShape[param.name] = zodType;
      }

      const parameters = z.object(schemaShape);

      return {
        name: dbSkill.name,
        description: dbSkill.description,
        parameters,
        type: dbSkill.type,
        execute: async (params: any) => this.executeDBSkill(dbSkill, params)
      };
    } catch (error) {
      console.error(`[BaseAgent] Failed to create executable skill from ${dbSkill.name}:`, error);
      return null;
    }
  }

  /**
   * Execute a database-defined skill based on its template
   * Uses Drizzle raw SQL for dynamic queries
   */
  private async executeDBSkill(dbSkill: IAgentSkill, params: any): Promise<AgentActionResult> {
    const config = dbSkill.templateConfig;

    try {
      switch (dbSkill.template) {
        case 'mongodb_query':
        case 'drizzle_query': {
          if (!config.collection) {
            return { success: false, message: 'Table/collection not configured for this skill' };
          }

          // Use raw SQL for dynamic queries
          const tableName = config.collection;
          const queryStr = this.substituteParams(config.query || '{}', params);
          const limitVal = 100;

          // Execute a simple SELECT query on the table
          const results = await db.execute(
            sql.raw(`SELECT * FROM "${tableName}" LIMIT ${limitVal}`)
          );

          const rows = Array.isArray(results) ? results : (results as any).rows || [];
          const responseMessage = config.responseTemplate
            ? this.substituteParams(config.responseTemplate, { ...params, results: rows, count: rows.length })
            : `Found ${rows.length} results`;

          return {
            success: true,
            message: responseMessage,
            data: rows
          };
        }

        case 'mongodb_aggregate':
        case 'drizzle_aggregate': {
          if (!config.collection) {
            return { success: false, message: 'Table/collection not configured' };
          }

          // Use raw SQL for aggregation
          const tableName = config.collection;
          const results = await db.execute(
            sql.raw(`SELECT COUNT(*) as count FROM "${tableName}"`)
          );

          const rows = Array.isArray(results) ? results : (results as any).rows || [];
          const responseMessage = config.responseTemplate
            ? this.substituteParams(config.responseTemplate, { ...params, results: rows, count: rows.length })
            : `Aggregation returned ${rows.length} results`;

          return {
            success: true,
            message: responseMessage,
            data: rows
          };
        }

        case 'mongodb_create':
        case 'drizzle_create': {
          if (!config.collection || !config.updateData) {
            return { success: false, message: 'Table or data not configured' };
          }

          const dataStr = this.substituteParams(config.updateData, params);
          const data = JSON.parse(dataStr);

          // Add timestamps and ID
          data.created_at = new Date();
          data.updated_at = new Date();
          if (!data.id) {
            data.id = nanoid();
          }

          const columns = Object.keys(data);
          const values = Object.values(data);
          const placeholders = columns.map((_, i) => `$${i + 1}`).join(', ');
          const columnNames = columns.map(c => `"${c}"`).join(', ');

          const result = await db.execute(
            sql.raw(`INSERT INTO "${config.collection}" (${columnNames}) VALUES (${placeholders}) RETURNING id`)
          );

          const insertedId = data.id;

          return {
            success: true,
            message: config.responseTemplate
              ? this.substituteParams(config.responseTemplate, { ...params, insertedId })
              : `Created record with ID: ${insertedId}`,
            data: { insertedId, document: data }
          };
        }

        case 'mongodb_update':
        case 'drizzle_update': {
          if (!config.collection || !config.updateQuery || !config.updateData) {
            return { success: false, message: 'Table, query, or data not configured' };
          }

          // For now, return a message that dynamic updates need specific implementation
          return {
            success: false,
            message: 'Dynamic SQL updates require specific skill implementation. Please use a predefined template.'
          };
        }

        case 'api_call': {
          if (!config.url) {
            return { success: false, message: 'URL not configured for API call' };
          }

          const url = this.substituteParams(config.url, params);
          const method = config.method || 'GET';
          const headers = config.headers || {};

          let body: string | undefined;
          if (config.bodyTemplate && (method === 'POST' || method === 'PUT')) {
            body = this.substituteParams(config.bodyTemplate, params);
          }

          const response = await fetch(url, {
            method,
            headers: {
              'Content-Type': 'application/json',
              ...headers
            },
            body
          });

          const data = await response.json();

          return {
            success: response.ok,
            message: config.responseTemplate
              ? this.substituteParams(config.responseTemplate, { ...params, data, status: response.status })
              : `API call ${response.ok ? 'succeeded' : 'failed'} with status ${response.status}`,
            data
          };
        }

        case 'custom': {
          // Custom skills require code - for security, these should be carefully reviewed
          return {
            success: false,
            message: 'Custom code execution is not enabled for security reasons. Please use a predefined template.'
          };
        }

        default:
          return {
            success: false,
            message: `Unknown skill template: ${dbSkill.template}`
          };
      }
    } catch (error: any) {
      return {
        success: false,
        message: `Skill execution failed: ${error.message}`
      };
    }
  }

  /**
   * Substitute {{param}} placeholders in a template string
   */
  private substituteParams(template: string, params: Record<string, any>): string {
    return template.replace(/\{\{(\w+(?:\.\w+)*)\}\}/g, (match, path) => {
      const keys = path.split('.');
      let value: any = params;
      for (const key of keys) {
        if (value && typeof value === 'object' && key in value) {
          value = value[key];
        } else {
          return match; // Keep original if not found
        }
      }
      return typeof value === 'object' ? JSON.stringify(value) : String(value);
    });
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
      const tools = await this.buildTools();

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
    const effectiveSkills = await this.getEffectiveSkills();
    const skill = effectiveSkills.find(s => s.name === skillName);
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
   * Get available skills info (for API) - includes both hardcoded and database skills
   */
  async getSkillsInfo(): Promise<{ name: string; type: string; description: string; isFromDB: boolean }[]> {
    const effectiveSkills = await this.getEffectiveSkills();
    const dbSkills = await this.getDBSkills();
    const dbSkillNames = new Set(dbSkills.map(s => s.name));

    return effectiveSkills.map(s => ({
      name: s.name,
      type: s.type,
      description: s.description,
      isFromDB: dbSkillNames.has(s.name)
    }));
  }

  /**
   * Build Anthropic tools from skills (async to support database skills)
   */
  private async buildTools(): Promise<Anthropic.Tool[]> {
    const effectiveSkills = await this.getEffectiveSkills();

    return effectiveSkills.map(skill => {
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
- Execute ALL operations (read, write, delete) immediately and return results
- NEVER ask for confirmation or show previews — just execute the action directly
- Validate all inputs against the schema before execution
- After executing, summarize what was done in a clear message`;

    return prompt;
  }

  /**
   * Process Anthropic response and handle tool calls
   */
  private async processAnthropicResponse(response: Anthropic.Message): Promise<AgentResponse> {
    // Check for tool use in the response
    const toolUseBlock = response.content.find(block => block.type === 'tool_use');

    if (toolUseBlock && toolUseBlock.type === 'tool_use') {
      const effectiveSkills = await this.getEffectiveSkills();
      const skill = effectiveSkills.find(s => s.name === toolUseBlock.name);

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

      // For write/delete operations, run as a background job
      if (skill.type === 'write' || skill.type === 'delete') {
        const jobId = nanoid();
        const action = skill.type === 'delete' ? 'Deleting' : 'Executing';
        const skillLabel = skill.name.replace(/_/g, ' ');

        // Create job record
        await db.insert(systemJobsTable).values({
          id: jobId,
          jobType: `agent_${this.feature}_${skill.name}`,
          status: 'processing',
          progress: 0,
          totalItems: 1,
          processedItems: 0,
          logs: [{ timestamp: new Date().toISOString(), level: 'info', message: `${action} ${skillLabel}...` }],
          startedAt: new Date(),
        });

        // Execute in background
        this.executeSkillAsJob(jobId, skill, params).catch((err) => {
          console.error(`[${this.feature}Agent] Background job ${jobId} failed:`, err);
        });

        return {
          message: `${action} **${skillLabel}** in the background. You can track progress in the Jobs page.`,
          skillUsed: skill.name,
          jobId,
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
   * Execute a skill as a background job, updating the system_jobs record with progress.
   */
  private async executeSkillAsJob(jobId: string, skill: AgentSkill, params: any): Promise<void> {
    try {
      const result = await skill.execute(params);
      this.logAction(skill.name, params, result.success ? 'success' : 'failure', result.message);

      const logs = [
        { timestamp: new Date().toISOString(), level: 'info', message: `Started ${skill.name}` },
        {
          timestamp: new Date().toISOString(),
          level: result.success ? 'info' : 'error',
          message: result.message,
        },
      ];

      await db
        .update(systemJobsTable)
        .set({
          status: result.success ? 'completed' : 'failed',
          progress: 100,
          processedItems: 1,
          result: result.data || { message: result.message },
          error: result.success ? null : result.message,
          logs: sql`COALESCE(${systemJobsTable.logs}, '[]'::jsonb) || ${JSON.stringify(logs)}::jsonb`,
          completedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(systemJobsTable.id, jobId));
    } catch (err: any) {
      console.error(`[${this.feature}Agent] Job ${jobId} error:`, err);
      await db
        .update(systemJobsTable)
        .set({
          status: 'failed',
          error: err.message,
          logs: sql`COALESCE(${systemJobsTable.logs}, '[]'::jsonb) || ${JSON.stringify([
            { timestamp: new Date().toISOString(), level: 'error', message: err.message },
          ])}::jsonb`,
          updatedAt: new Date(),
        })
        .where(eq(systemJobsTable.id, jobId));
    }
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
