import { db } from "../db";
import { brandbookTable } from "@shared/pg-schema";
import { eq, desc } from "drizzle-orm";
import { nanoid } from "nanoid";
import {
  visualIdentitySchema,
  type VisualIdentity,
  type StyleReferenceImage,
  type ProductAsset,
} from "@shared/schema";

interface BrandbookColors {
  primary: string;
  secondary: string;
  accent: string;
  background: string;
  text: string;
  success: string;
  warning: string;
  error: string;
}

interface BrandbookFonts {
  heading: string;
  body: string;
  accent: string;
}

interface BrandVoice {
  tone: string;
  personality: string[];
  doList: string[];
  dontList: string[];
  samplePhrases: string[];
}

const DEFAULT_BRANDBOOK = {
  name: "Premium Navy",
  isActive: true,
  colors: {
    primary: "#1E3A5F",
    secondary: "#2A4A70",
    accent: "#3D5A80",
    background: "#FFFFFF",
    text: "#333333",
    success: "#10B981",
    warning: "#F59E0B",
    error: "#EF4444",
  } as BrandbookColors,
  fonts: {
    heading: "Inter, system-ui, sans-serif",
    body: "Inter, system-ui, sans-serif",
    accent: "Georgia, serif",
  } as BrandbookFonts,
  spacing: { xs: "4px", sm: "8px", md: "16px", lg: "24px", xl: "32px", xxl: "48px" },
  borderRadius: { sm: "4px", md: "8px", lg: "12px", xl: "16px", full: "9999px" },
  shadows: {
    sm: "0 1px 2px rgba(0,0,0,0.05)",
    md: "0 4px 6px rgba(0,0,0,0.07)",
    lg: "0 10px 15px rgba(0,0,0,0.1)",
  },
  logos: { primary: "", secondary: "", icon: "" },
  brandVoice: {
    tone: "professional",
    personality: ["trustworthy", "modern", "approachable"],
    doList: ["Use clear, concise language", "Highlight quality and craftsmanship", "Be inclusive and warm"],
    dontList: ["Don't use slang or jargon", "Don't be pushy or aggressive", "Don't make false promises"],
    samplePhrases: ["Discover your style", "Crafted for comfort", "Fashion that fits your life"],
  } as BrandVoice,
  guidelines: "# Brand Guidelines\n\nUse the Premium Navy palette consistently across all communications.\nMaintain a professional yet approachable tone.",
};

let cachedBrandbook: typeof brandbookTable.$inferSelect | null = null;
let cacheTime = 0;
const CACHE_TTL = 60000;

export const brandbookService = {
  async getActiveBrandbook() {
    const now = Date.now();
    if (cachedBrandbook && now - cacheTime < CACHE_TTL) {
      return cachedBrandbook;
    }

    // Most-recently-updated active brandbook wins. If multiple are active (legacy
    // duplicates), prefer the most-edited; if none active, fall back to most recent.
    let [row] = await db
      .select()
      .from(brandbookTable)
      .where(eq(brandbookTable.isActive, true))
      .orderBy(desc(brandbookTable.updatedAt))
      .limit(1);

    if (!row) {
      [row] = await db
        .select()
        .from(brandbookTable)
        .orderBy(desc(brandbookTable.updatedAt))
        .limit(1);
    }

    cachedBrandbook = row || null;
    cacheTime = now;
    return cachedBrandbook;
  },

  async getBrandbookById(id: string) {
    const [row] = await db
      .select()
      .from(brandbookTable)
      .where(eq(brandbookTable.id, id))
      .limit(1);
    return row || null;
  },

  async getAllBrandbooks() {
    return db.select().from(brandbookTable);
  },

  async createBrandbook(data: Partial<typeof DEFAULT_BRANDBOOK>) {
    const id = nanoid();
    const [row] = await db
      .insert(brandbookTable)
      .values({ id, ...DEFAULT_BRANDBOOK, ...data })
      .returning();
    this.clearCache();
    return row;
  },

  async updateBrandbook(id: string, updates: Record<string, any>) {
    // Strip fields that shouldn't be set directly from client
    const { id: _id, createdAt, updatedAt, ...safeUpdates } = updates;
    const [row] = await db
      .update(brandbookTable)
      .set({ ...safeUpdates, updatedAt: new Date() })
      .where(eq(brandbookTable.id, id))
      .returning();
    this.clearCache();
    return row || null;
  },

  getBrandbookPromptContext(brandbook: typeof brandbookTable.$inferSelect): string {
    const colors = brandbook.colors as BrandbookColors;
    const fonts = brandbook.fonts as BrandbookFonts;
    const voice = brandbook.brandVoice as BrandVoice;
    const spacing = brandbook.spacing as Record<string, string> | null;
    const borderRadius = brandbook.borderRadius as Record<string, string> | null;

    let context = `## Brand Identity: ${brandbook.name}\n\n`;

    if (colors) {
      context += `### Colors\n`;
      context += `IMPORTANT: Always use these brand colors in emails, templates, and content. Never use hardcoded colors.\n`;
      context += Object.entries(colors).map(([k, v]) => `- ${k}: ${v}`).join("\n");
      context += "\n\n";
    }

    if (fonts) {
      context += `### Typography\n`;
      context += Object.entries(fonts).map(([k, v]) => `- ${k}: ${v}`).join("\n");
      context += "\n\n";
    }

    if (spacing) {
      context += `### Spacing\n`;
      context += Object.entries(spacing).map(([k, v]) => `- ${k}: ${v}`).join("\n");
      context += "\n\n";
    }

    if (borderRadius) {
      context += `### Border Radius\n`;
      context += Object.entries(borderRadius).map(([k, v]) => `- ${k}: ${v}`).join("\n");
      context += "\n\n";
    }

    if (voice) {
      context += `### Brand Voice\n`;
      context += `IMPORTANT: All generated content must match this voice and tone.\n`;
      context += `- Tone: ${voice.tone}\n`;
      if (voice.personality?.length) context += `- Personality: ${voice.personality.join(", ")}\n`;
      if (voice.doList?.length) context += `- Do: ${voice.doList.join("; ")}\n`;
      if (voice.dontList?.length) context += `- Don't: ${voice.dontList.join("; ")}\n`;
      if (voice.samplePhrases?.length) context += `- Sample phrases: "${voice.samplePhrases.join('", "')}"\n`;
      context += "\n";
    }

    if (brandbook.guidelines) {
      context += `### Guidelines\n${brandbook.guidelines}\n`;
    }

    return context;
  },

  /**
   * Returns the typed VisualIdentity from the active brandbook, normalized via
   * the Zod schema (defaults filled in for any missing fields). The single
   * source of truth for image-generation visual direction (Phase 2+).
   */
  async getVisualIdentity(): Promise<VisualIdentity> {
    const brandbook = await this.getActiveBrandbook();
    const raw = brandbook?.visualIdentity ?? {};
    // parse() fills defaults for missing fields, keeping callers safe
    return visualIdentitySchema.parse(raw);
  },

  async getStyleReferenceImages(): Promise<StyleReferenceImage[]> {
    const brandbook = await this.getActiveBrandbook();
    const arr = (brandbook?.styleReferenceImages as StyleReferenceImage[] | undefined) ?? [];
    return Array.isArray(arr) ? arr : [];
  },

  async getProductAssets(): Promise<ProductAsset[]> {
    const brandbook = await this.getActiveBrandbook();
    const arr = (brandbook?.productAssets as ProductAsset[] | undefined) ?? [];
    return Array.isArray(arr) ? arr : [];
  },

  /**
   * Build a clean image-prompt fragment from VisualIdentity for a given format.
   * Replaces the markdown blob that getVisualDirection() used to return.
   * Phase 3 will redo this with an LLM intent rewriter — until then this is
   * deterministic structured concatenation, which is already a big improvement
   * over the markdown-with-asterisks status quo.
   */
  buildImagePromptFragment(
    vi: VisualIdentity,
    format: keyof VisualIdentity['composition'] = 'square',
  ): string {
    const parts: string[] = [];
    if (vi.photographyStyle) parts.push(vi.photographyStyle);
    if (vi.lighting) parts.push(`Lighting: ${vi.lighting}`);
    if (vi.colorMood) parts.push(`Color: ${vi.colorMood}`);
    if (vi.subjectGuidance) parts.push(`Subjects: ${vi.subjectGuidance}`);
    if (vi.composition?.[format]) parts.push(`Composition: ${vi.composition[format]}`);
    if (vi.palette.length) {
      const palette = vi.palette.map(p => `${p.name} ${p.hex}`).join(', ');
      parts.push(`Brand palette: ${palette}`);
    }
    if (vi.doList.length) parts.push(`Do: ${vi.doList.join('; ')}`);
    if (vi.dontList.length) parts.push(`Avoid: ${vi.dontList.join('; ')}`);
    return parts.join('. ');
  },

  async seedDefaultBrandbook() {
    const existing = await db.select().from(brandbookTable).limit(1);
    if (existing.length === 0) {
      console.log("[Brandbook] Seeding default brandbook...");
      await this.createBrandbook(DEFAULT_BRANDBOOK);
      console.log("[Brandbook] Default brandbook created");
    }
  },

  clearCache() {
    cachedBrandbook = null;
    cacheTime = 0;
  },
};
