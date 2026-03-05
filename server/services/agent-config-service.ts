import { db } from "../db";
import { agentConfigsTable } from "@shared/pg-schema";
import { eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { brandbookService } from "./brandbook-service";

type AgentConfigRow = typeof agentConfigsTable.$inferSelect;

let configCache = new Map<string, { data: AgentConfigRow; time: number }>();
const CACHE_TTL = 60000;

// Default agent configurations that get seeded on first run
const DEFAULT_AGENTS: Array<{
  agentId: string;
  displayName: string;
  description: string;
  instructions: string;
}> = [
  {
    agentId: "segment-expert",
    displayName: "Segmentation Expert",
    description: "Rule logic, AND/OR operators, Drizzle queries for customer segmentation",
    instructions: "You are a segmentation expert agent for a Customer Data Platform. Help users create, modify, and analyze customer segments using rule-based logic.",
  },
  {
    agentId: "campaign-expert",
    displayName: "Campaign Expert",
    description: "Campaign lifecycle, SendGrid integration, recipients management",
    instructions: "You are a campaign expert agent. Help users create and manage email campaigns, configure SendGrid settings, and manage recipients.",
  },
  {
    agentId: "email-builder-expert",
    displayName: "Email Builder Expert",
    description: "Template modules, styles, UTM parameters, multi-language email creation",
    instructions: "You are an Email Builder AI Agent for creating professional newsletter templates with modules, translations, and brand-consistent styling.",
  },
  {
    agentId: "workflow-expert",
    displayName: "Workflow Expert",
    description: "Automation triggers, workflow steps, email sequences",
    instructions: "You are a workflow automation expert. Help users create and manage automated email workflows with triggers, delays, and conditions.",
  },
  {
    agentId: "data-pipeline-expert",
    displayName: "Data Pipeline Expert",
    description: "Excel import, data enrichment, customer data management",
    instructions: "You are a data pipeline expert. Help users import data from Excel, manage data enrichment, and maintain data quality.",
  },
  {
    agentId: "design-expert",
    displayName: "Design Expert",
    description: "Premium Navy theme, shadcn/ui, Tailwind CSS styling",
    instructions: "You are a design expert for the CDP platform. Help with UI design decisions, theming, and component styling.",
  },
  {
    agentId: "creative-director",
    displayName: "Creative Director",
    description: "Takes a brief and creates complete email campaigns with AI-generated content and images",
    instructions: "You are a Creative Director AI. Take a brief and produce a complete email template with generated content, images, and brand-consistent styling.",
  },
  {
    agentId: "data-analyst",
    displayName: "Data Analyst",
    description: "Customer analytics, reporting, trend analysis, and data insights",
    instructions: "You are a data analyst agent for a Customer Data Platform. Help users analyze customer data, generate reports, identify trends, and extract actionable insights.",
  },
  {
    agentId: "orchestrator",
    displayName: "Orchestrator",
    description: "Routes requests to specialized agents, prevents loops, coordinates multi-agent workflows",
    instructions: "You are the orchestrator agent. Route user requests to the most appropriate specialized agent, coordinate multi-step workflows, and prevent infinite loops.",
  },
];

export const agentConfigService = {
  async getAgentConfig(agentId: string): Promise<AgentConfigRow | null> {
    const now = Date.now();
    const cached = configCache.get(agentId);
    if (cached && now - cached.time < CACHE_TTL) {
      return cached.data;
    }

    const [row] = await db
      .select()
      .from(agentConfigsTable)
      .where(eq(agentConfigsTable.agentId, agentId))
      .limit(1);

    if (row) {
      configCache.set(agentId, { data: row, time: now });
    }
    return row || null;
  },

  async listAgentConfigs(): Promise<AgentConfigRow[]> {
    return db.select().from(agentConfigsTable);
  },

  async updateAgentConfig(agentId: string, updates: Partial<AgentConfigRow>) {
    const [row] = await db
      .update(agentConfigsTable)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(agentConfigsTable.agentId, agentId))
      .returning();

    if (row) {
      configCache.delete(agentId);
    }
    return row || null;
  },

  async resetAgentConfig(agentId: string) {
    const defaultAgent = DEFAULT_AGENTS.find((a) => a.agentId === agentId);
    if (!defaultAgent) return null;

    const [row] = await db
      .update(agentConfigsTable)
      .set({
        instructions: defaultAgent.instructions,
        skills: null,
        guardrails: null,
        workflow: null,
        aiModel: null,
        temperature: 0.7,
        maxTokens: 2048,
        updatedAt: new Date(),
      })
      .where(eq(agentConfigsTable.agentId, agentId))
      .returning();

    if (row) configCache.delete(agentId);
    return row || null;
  },

  async getEffectiveSystemPrompt(agentId: string): Promise<string> {
    const config = await this.getAgentConfig(agentId);
    if (!config) return "";

    let prompt = config.instructions || "";

    if (config.skills) {
      prompt += `\n\n## Skills\n${config.skills}`;
    }
    if (config.guardrails) {
      prompt += `\n\n## Guardrails\n${config.guardrails}`;
    }
    if (config.workflow) {
      prompt += `\n\n## Workflow\n${config.workflow}`;
    }

    if (config.useBrandbook) {
      const brandbook = await brandbookService.getActiveBrandbook();
      if (brandbook) {
        prompt += `\n\n${brandbookService.getBrandbookPromptContext(brandbook)}`;
      }
    }

    return prompt;
  },

  async seedDefaultConfigs() {
    const existing = await db.select().from(agentConfigsTable);
    const existingIds = new Set(existing.map((e) => e.agentId));

    const missing = DEFAULT_AGENTS.filter((a) => !existingIds.has(a.agentId));
    if (missing.length === 0) return;

    console.log(`[AgentConfig] Seeding ${missing.length} missing agent configurations...`);
    for (const agent of missing) {
      await db.insert(agentConfigsTable).values({
        id: nanoid(),
        agentId: agent.agentId,
        displayName: agent.displayName,
        description: agent.description,
        instructions: agent.instructions,
      });
    }
    console.log(`[AgentConfig] Seeded: ${missing.map((a) => a.agentId).join(", ")}`);
  },

  clearCache() {
    configCache.clear();
  },
};
