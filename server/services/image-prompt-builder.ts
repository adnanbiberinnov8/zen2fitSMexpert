/**
 * Image Prompt Builder (Phase 3)
 *
 * Single typed function that builds every image prompt for fal.ai. Replaces the
 * inline string concatenation that lived in social-media-agent.ts and the email
 * AI-image fallback path.
 *
 * Two passes:
 *   1. LLM "intent rewriter" — Anthropic call (Sonnet 4.5) that takes the user's
 *      raw marketing intent + structured brandbook + platform/format/tone and
 *      returns a CinematographicPlan (subject, setting, lighting, mood, etc).
 *   2. Deterministic composer — assembles the plan + brand palette + negatives
 *      into the final prompt string the model sees.
 *
 * Failure handling: if the LLM step fails, falls back to deterministic
 * composition using brandbookService.buildImagePromptFragment — still better
 * than the legacy raw-topic-as-prompt approach.
 */

import Anthropic from "@anthropic-ai/sdk";
import { brandbookService } from "./brandbook-service";
import type { VisualIdentity, ContentTone } from "@shared/schema";

const anthropic = new Anthropic({
  apiKey: process.env.AI_INTEGRATIONS_ANTHROPIC_API_KEY || process.env.ANTHROPIC_API_KEY,
});

const REWRITER_MODEL = "claude-sonnet-4-20250514";

export type ImageFormat = "square" | "portrait" | "story" | "landscape";
export type ImageContentType =
  | "post"
  | "story"
  | "reel-cover"
  | "carousel-slide"
  | "video"
  | "email-hero"
  | "email-mid"
  | "email-closing";

export interface CinematographicPlan {
  subject: string;
  setting: string;
  lighting: string;
  mood: string;
  composition: string;
  lensLanguage: string;
  styleNotes: string;
}

export interface BuildImagePromptInput {
  /** The user's raw marketing intent or topic. */
  intent: string;
  /** Optional: an explicit, fully-formed image prompt (e.g. from cross-channel
   *  consistency where an email's heroImagePrompt should drive the social image).
   *  When set, the LLM rewriter is skipped — we trust the caller. */
  explicitPrompt?: string;
  platform: string;
  format: ImageFormat;
  contentType: ImageContentType;
  tone?: ContentTone | string;
  /** Override visualIdentity if caller already loaded it (avoids double-fetch). */
  visualIdentity?: VisualIdentity;
  /** Reference image (logo, product photo) the model should incorporate. */
  referenceImageUrl?: string;
  /** Face reference for identity-preserving generation (PuLID/Flux or
   *  nano-banana edit). */
  faceReferenceUrl?: string;
  /** Style anchor for series consistency (Phase 5 — currently unused but the
   *  builder threads it through). */
  styleAnchorUrl?: string;
  /** Stable seed for reproducibility (Phase 4 — currently passed through). */
  seed?: number;
}

export interface BuiltImagePrompt {
  /** Final positive prompt for the image model. */
  prompt: string;
  /** Separate negatives string (joined from brandbook dontList + universal
   *  no-text restriction). Models without native negative-prompt support get
   *  this appended as " Avoid: ..." inside fal-ai-service. */
  negatives: string;
  referenceImageUrl?: string;
  faceReferenceUrl?: string;
  styleAnchorUrl?: string;
  seed?: number;
  /** The cinematographic plan that drove the prompt. Logged for inspection;
   *  stored on generatedImagesTable.parameters in Phase 4. */
  plan: CinematographicPlan | null;
  /** True when the LLM rewriter ran successfully; false on fallback. */
  llmRewriterUsed: boolean;
}

const FORMAT_GUIDANCE: Record<ImageFormat, string> = {
  square: "1:1 square — subject centered or rule-of-thirds, clean negative space for caption overlay",
  portrait: "4:5 portrait — vertical lifestyle framing, subject off-center, environmental context visible",
  story: "9:16 vertical — bold focal point in upper third, text-safe area top and bottom, strong visual hook",
  landscape: "16:9 cinematic — wide environmental context, eye-level perspective, room for headline overlay",
};

const TONE_DIRECTION: Record<string, string> = {
  professional: "polished, refined, intentional",
  friendly: "warm, approachable, welcoming",
  urgent: "high-energy, dynamic, immediate",
  luxurious: "premium materials, soft golden lighting, elegant minimalism",
  casual: "relaxed, candid documentary feel",
  playful: "vibrant, energetic, light-hearted",
  inspiring: "aspirational, cinematic, uplifting",
  empowering: "confident posture, dramatic lighting, bold composition",
  bold: "high contrast, dramatic, striking",
  warm: "intimate, cozy, soft tones",
  elegant: "refined, sophisticated, restrained",
};

function buildRewriterPrompt(input: BuildImagePromptInput, vi: VisualIdentity): string {
  const palette = vi.palette.length
    ? vi.palette.map((p) => `${p.name} (${p.hex})${p.role ? ` — ${p.role}` : ""}`).join(", ")
    : "(no palette defined)";

  const toneDirection = TONE_DIRECTION[input.tone ?? "professional"] ?? TONE_DIRECTION.professional;

  return `# Marketing Intent
${input.intent}

# Platform / Format
- Platform: ${input.platform}
- Content type: ${input.contentType}
- Format: ${input.format} — ${FORMAT_GUIDANCE[input.format]}
- Tone: ${input.tone ?? "professional"} (${toneDirection})

# Brand Visual Identity
- Photography style: ${vi.photographyStyle || "(not specified)"}
- Lighting preference: ${vi.lighting || "(not specified)"}
- Color mood: ${vi.colorMood || "(not specified)"}
- Subject guidance: ${vi.subjectGuidance || "(not specified)"}
- Composition for this format: ${vi.composition?.[input.format] || "(not specified — use format guidance above)"}
- Brand palette: ${palette}
- Do: ${vi.doList.length ? vi.doList.join("; ") : "(none specified)"}
- Don't: ${vi.dontList.length ? vi.dontList.join("; ") : "(none specified)"}

# Reference Assets
${input.referenceImageUrl ? "- Brand reference image is provided (logo or scene reference)." : ""}
${input.faceReferenceUrl ? "- Face reference is provided (identity-preserving generation)." : ""}
${input.styleAnchorUrl ? "- Style anchor image is provided (visual consistency with prior post)." : ""}`;
}

const REWRITER_SYSTEM_PROMPT = `You are an image-prompt designer for AI image models (Nano Banana, Flux, PuLID).
Your job: take a marketing intent + brand visual identity and output a structured cinematographic plan that the image model can render faithfully.

Hard rules:
- Be concrete and visual. Replace abstract marketing words ("authentic", "premium", "transformative") with specific renderable details (lighting setup, posture, materials, environment).
- Honor the brand visual identity strictly. If the brand says "warm earth tones" and the intent suggests neon, the brand wins.
- Keep each field tight (1-2 sentences max). The image model has limited prompt budget.
- Never include text/typography in the image. Never include logos unless explicitly provided as a reference.
- Match the format. A 9:16 story is composed differently from a 16:9 landscape.
- For carousel slides, keep the subject continuous with the topic but vary angle/setting per slide.

Output ONLY valid JSON matching this schema, no markdown fences:
{
  "subject": "Who/what is in the frame. Be specific about appearance, posture, action.",
  "setting": "Where they are. Be specific about location, time of day, environment details.",
  "lighting": "Lighting setup, direction, quality, color temperature.",
  "mood": "Emotional register, atmosphere.",
  "composition": "Framing, focal point, negative space, subject placement.",
  "lensLanguage": "Lens length, depth of field, perspective.",
  "styleNotes": "Any other directives that don't fit above."
}`;

async function callRewriter(input: BuildImagePromptInput, vi: VisualIdentity): Promise<CinematographicPlan | null> {
  if (!process.env.ANTHROPIC_API_KEY && !process.env.AI_INTEGRATIONS_ANTHROPIC_API_KEY) return null;

  try {
    const message = await anthropic.messages.create({
      model: REWRITER_MODEL,
      max_tokens: 800,
      temperature: 0.6,
      system: REWRITER_SYSTEM_PROMPT,
      messages: [{ role: "user", content: buildRewriterPrompt(input, vi) }],
    });

    const text = message.content[0];
    const responseText = text.type === "text" ? text.text : "";
    const jsonMatch = responseText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return null;

    const parsed = JSON.parse(jsonMatch[0]) as Partial<CinematographicPlan>;
    return {
      subject: parsed.subject ?? "",
      setting: parsed.setting ?? "",
      lighting: parsed.lighting ?? "",
      mood: parsed.mood ?? "",
      composition: parsed.composition ?? "",
      lensLanguage: parsed.lensLanguage ?? "",
      styleNotes: parsed.styleNotes ?? "",
    };
  } catch (err) {
    console.warn("[image-prompt-builder] LLM rewriter failed, falling back to deterministic:", (err as Error).message);
    return null;
  }
}

function composeFromPlan(plan: CinematographicPlan, vi: VisualIdentity): string {
  const parts: string[] = [];
  if (plan.subject) parts.push(plan.subject);
  if (plan.setting) parts.push(plan.setting);
  if (plan.lighting) parts.push(`Lighting: ${plan.lighting}`);
  if (plan.mood) parts.push(`Mood: ${plan.mood}`);
  if (plan.composition) parts.push(`Composition: ${plan.composition}`);
  if (plan.lensLanguage) parts.push(plan.lensLanguage);
  if (vi.palette.length) {
    parts.push(`Brand palette: ${vi.palette.map((p) => `${p.hex}`).join(", ")}`);
  }
  if (plan.styleNotes) parts.push(plan.styleNotes);
  return parts.join(". ");
}

function buildNegatives(vi: VisualIdentity): string {
  return vi.dontList.length ? vi.dontList.join(". ") : "";
}

export async function buildImagePrompt(input: BuildImagePromptInput): Promise<BuiltImagePrompt> {
  const vi = input.visualIdentity ?? (await brandbookService.getVisualIdentity());
  const negatives = buildNegatives(vi);

  // Caller provided an explicit prompt (e.g. cross-channel consistency from an
  // email's heroImagePrompt). Trust them and skip the rewriter.
  if (input.explicitPrompt) {
    return {
      prompt: input.explicitPrompt,
      negatives,
      referenceImageUrl: input.referenceImageUrl,
      faceReferenceUrl: input.faceReferenceUrl,
      styleAnchorUrl: input.styleAnchorUrl,
      seed: input.seed,
      plan: null,
      llmRewriterUsed: false,
    };
  }

  const plan = await callRewriter(input, vi);

  let prompt: string;
  if (plan) {
    prompt = composeFromPlan(plan, vi);
  } else {
    // Deterministic fallback when the rewriter is unavailable or fails.
    // Still better than the legacy raw-topic-as-prompt path.
    const fragment = brandbookService.buildImagePromptFragment(vi, input.format);
    prompt = `${input.intent}. ${fragment}`;
  }

  return {
    prompt,
    negatives,
    referenceImageUrl: input.referenceImageUrl,
    faceReferenceUrl: input.faceReferenceUrl,
    styleAnchorUrl: input.styleAnchorUrl,
    seed: input.seed,
    plan,
    llmRewriterUsed: !!plan,
  };
}
