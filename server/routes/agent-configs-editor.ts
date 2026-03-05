import { Router } from "express";
import { agentConfigService } from "../services/agent-config-service";

const router = Router();

// GET all agent configs
router.get("/", async (_req, res) => {
  try {
    const configs = await agentConfigService.listAgentConfigs();
    res.json({ success: true, data: configs });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET single agent config
router.get("/:agentId", async (req, res) => {
  try {
    const config = await agentConfigService.getAgentConfig(req.params.agentId);
    if (!config) return res.status(404).json({ error: "Agent config not found" });
    res.json({ success: true, data: config });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// PUT update instructions
router.put("/:agentId/instructions", async (req, res) => {
  try {
    const config = await agentConfigService.updateAgentConfig(req.params.agentId, {
      instructions: req.body.instructions,
    });
    if (!config) return res.status(404).json({ error: "Agent config not found" });
    res.json({ success: true, data: config });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// PUT update skills
router.put("/:agentId/skills", async (req, res) => {
  try {
    const config = await agentConfigService.updateAgentConfig(req.params.agentId, {
      skills: req.body.skills,
    });
    if (!config) return res.status(404).json({ error: "Agent config not found" });
    res.json({ success: true, data: config });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// PUT update guardrails
router.put("/:agentId/guardrails", async (req, res) => {
  try {
    const config = await agentConfigService.updateAgentConfig(req.params.agentId, {
      guardrails: req.body.guardrails,
    });
    if (!config) return res.status(404).json({ error: "Agent config not found" });
    res.json({ success: true, data: config });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// PUT update workflow
router.put("/:agentId/workflow", async (req, res) => {
  try {
    const config = await agentConfigService.updateAgentConfig(req.params.agentId, {
      workflow: req.body.workflow,
    });
    if (!config) return res.status(404).json({ error: "Agent config not found" });
    res.json({ success: true, data: config });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// PATCH partial update (model, temperature, etc.)
router.patch("/:agentId", async (req, res) => {
  try {
    const allowed = ["aiModel", "temperature", "maxTokens", "enabled", "useBrandbook", "displayName", "description", "humanModelIds"];
    const updates: Record<string, any> = {};
    for (const key of allowed) {
      if (req.body[key] !== undefined) updates[key] = req.body[key];
    }
    const config = await agentConfigService.updateAgentConfig(req.params.agentId, updates);
    if (!config) return res.status(404).json({ error: "Agent config not found" });
    res.json({ success: true, data: config });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST reset to default
router.post("/:agentId/reset", async (req, res) => {
  try {
    const config = await agentConfigService.resetAgentConfig(req.params.agentId);
    if (!config) return res.status(404).json({ error: "Agent config not found or no default available" });
    res.json({ success: true, data: config });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET effective system prompt (for debugging)
router.get("/:agentId/effective-prompt", async (req, res) => {
  try {
    const prompt = await agentConfigService.getEffectiveSystemPrompt(req.params.agentId);
    res.json({ success: true, data: { prompt } });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

export default router;
