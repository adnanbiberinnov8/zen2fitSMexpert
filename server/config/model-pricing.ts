/**
 * Model Pricing Configuration
 *
 * Defines available AI models with their pricing tiers.
 * Prices are per million tokens.
 * CDP tokens: $0.10 = 1 CDP token
 */

export interface ModelPricing {
  id: string;                    // Full model ID for Anthropic API
  displayName: string;           // Human-readable name
  inputPricePerMillion: number;  // USD per million input tokens
  outputPricePerMillion: number; // USD per million output tokens
  maxOutputTokens: number;       // Maximum output tokens supported
  capabilities: string[];        // Key capabilities
}

export const MODEL_PRICING: Record<string, ModelPricing> = {
  'opus': {
    id: 'claude-opus-4-20250514',
    displayName: 'Claude Opus 4',
    inputPricePerMillion: 15.00,
    outputPricePerMillion: 75.00,
    maxOutputTokens: 8192,
    capabilities: ['Most capable', 'Complex reasoning', 'Creative tasks', 'Long context']
  },
  'sonnet': {
    id: 'claude-sonnet-4-20250514',
    displayName: 'Claude Sonnet 4',
    inputPricePerMillion: 3.00,
    outputPricePerMillion: 15.00,
    maxOutputTokens: 8192,
    capabilities: ['Balanced', 'Fast', 'Good reasoning', 'Cost-effective']
  },
  'haiku': {
    id: 'claude-3-5-haiku-20241022',
    displayName: 'Claude Haiku 3.5',
    inputPricePerMillion: 0.80,
    outputPricePerMillion: 4.00,
    maxOutputTokens: 4096,
    capabilities: ['Fastest', 'Lowest cost', 'Simple tasks', 'High throughput']
  }
};

// Default model for agents
export const DEFAULT_MODEL = 'sonnet';

// CDP Token conversion rate: $0.10 = 1 CDP token
// So 1 cent = 0.1 CDP tokens, or costCents / 10 = cdpTokens
export const CDP_TOKEN_RATE_CENTS = 10; // 10 cents = 1 CDP token

/**
 * Get the Anthropic model ID for an agent model key
 */
export function getModelId(modelKey: string): string {
  const pricing = MODEL_PRICING[modelKey];
  if (!pricing) {
    console.warn(`[ModelPricing] Unknown model key: ${modelKey}, falling back to ${DEFAULT_MODEL}`);
    return MODEL_PRICING[DEFAULT_MODEL].id;
  }
  return pricing.id;
}

/**
 * Get pricing info for a model
 */
export function getModelPricing(modelKey: string): ModelPricing | null {
  return MODEL_PRICING[modelKey] || null;
}

/**
 * Calculate cost in cents for token usage
 */
export function calculateCostCents(
  modelKey: string,
  inputTokens: number,
  outputTokens: number
): { inputCostCents: number; outputCostCents: number; totalCostCents: number } {
  const pricing = MODEL_PRICING[modelKey] || MODEL_PRICING[DEFAULT_MODEL];

  // Convert per-million pricing to per-token, then to cents
  // (price / 1,000,000) * tokens * 100 = cents
  const inputCostCents = Math.round((pricing.inputPricePerMillion / 1000000) * inputTokens * 100);
  const outputCostCents = Math.round((pricing.outputPricePerMillion / 1000000) * outputTokens * 100);
  const totalCostCents = inputCostCents + outputCostCents;

  return { inputCostCents, outputCostCents, totalCostCents };
}

/**
 * Convert cost in cents to CDP tokens
 * $0.10 = 1 CDP token
 */
export function calculateCdpTokens(totalCostCents: number): number {
  return Math.round((totalCostCents / CDP_TOKEN_RATE_CENTS) * 100) / 100; // 2 decimal places
}

/**
 * Format cost for display
 */
export function formatCost(cents: number): string {
  const dollars = cents / 100;
  return `$${dollars.toFixed(4)}`;
}

/**
 * Get all available models for UI display
 */
export function getAvailableModels(): Array<{
  key: string;
  displayName: string;
  pricing: {
    input: string;
    output: string;
  };
  capabilities: string[];
}> {
  return Object.entries(MODEL_PRICING).map(([key, pricing]) => ({
    key,
    displayName: pricing.displayName,
    pricing: {
      input: `$${pricing.inputPricePerMillion.toFixed(2)}/1M tokens`,
      output: `$${pricing.outputPricePerMillion.toFixed(2)}/1M tokens`
    },
    capabilities: pricing.capabilities
  }));
}

/**
 * Estimate cost for a request based on estimated token counts
 */
export function estimateCost(
  modelKey: string,
  estimatedInputTokens: number,
  estimatedOutputTokens: number
): {
  estimatedCostCents: number;
  estimatedCdpTokens: number;
  formatted: string;
} {
  const { totalCostCents } = calculateCostCents(modelKey, estimatedInputTokens, estimatedOutputTokens);
  const cdpTokens = calculateCdpTokens(totalCostCents);

  return {
    estimatedCostCents: totalCostCents,
    estimatedCdpTokens: cdpTokens,
    formatted: formatCost(totalCostCents)
  };
}
