/**
 * Base Feature Agent
 *
 * Provides the foundation for feature-specific AI agents with:
 * - Anthropic integration with tool_use for skill execution
 * - Confirmation flow for write operations
 * - Audit logging for all actions
 */

import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';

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
  protected abstract systemPrompt: string;
  protected abstract skills: AgentSkill[];

  // In-memory audit log (would be MongoDB in production)
  protected auditLog: AuditLogEntry[] = [];

  /**
   * Process a user message and return an AI response
   */
  async processMessage(
    message: string,
    conversationHistory: AgentMessage[] = [],
    context?: Record<string, any>
  ): Promise<AgentResponse> {
    try {
      const client = getAnthropicClient();

      // Build tools from skills
      const tools = this.buildTools();

      // Build system prompt with context
      const systemPromptWithContext = this.buildSystemPromptWithContext(context);

      // Build messages array
      const messages = [
        ...conversationHistory.map(m => ({
          role: m.role as 'user' | 'assistant',
          content: m.content
        })),
        { role: 'user' as const, content: message }
      ];

      // Call Anthropic with tool_use
      const response = await client.messages.create({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 2048,
        system: systemPromptWithContext,
        tools,
        messages
      });

      // Process the response
      return this.processAnthropicResponse(response);
    } catch (error: any) {
      console.error(`[${this.feature}Agent] Error processing message:`, error);
      return {
        message: `I encountered an error: ${error.message}. Please try again.`
      };
    }
  }

  /**
   * Execute a confirmed action (after user approval)
   */
  async executeConfirmedAction(skillName: string, params: any): Promise<AgentActionResult> {
    const skill = this.skills.find(s => s.name === skillName);

    if (!skill) {
      return {
        success: false,
        message: `Unknown skill: ${skillName}`
      };
    }

    try {
      const result = await skill.execute(params);

      // Log the action
      this.logAction(skillName, params, result.success ? 'success' : 'failure', result.message);

      return result;
    } catch (error: any) {
      this.logAction(skillName, params, 'failure', error.message);
      return {
        success: false,
        message: `Failed to execute action: ${error.message}`
      };
    }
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
  private buildSystemPromptWithContext(context?: Record<string, any>): string {
    let prompt = this.systemPrompt;

    if (context && Object.keys(context).length > 0) {
      prompt += `\n\n## Current Context\n\`\`\`json\n${JSON.stringify(context, null, 2)}\n\`\`\``;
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

    return { type: 'string' };
  }
}
