import { nanoid } from "nanoid";
import { db } from "../db";
import { emailModulesTable, emailTemplatesTable, systemSettingsTable } from "@shared/pg-schema";
import { eq, ne, and, desc, inArray } from "drizzle-orm";
import {
  EmailModule,
  EmailTemplate,
  InsertEmailModule,
  InsertEmailTemplate,
  dummyProducts,
  ModuleType,
  UtmConfig,
  LinkUtmConfig
} from "../../shared/email-builder-schema.js";
import { generateCountdownUrl } from "./countdown-service.js";
import { brandbookService } from "./brandbook-service.js";

// Cached brand colors from brandbook - refreshed on each render call
interface BrandColors {
  primary: string;
  secondary: string;
  accent: string;
  background: string;
  text: string;
  success: string;
  warning: string;
  error: string;
}

let brandColorsCache: BrandColors = {
  primary: '#1E3A5F',
  secondary: '#2A4A70',
  accent: '#3D5A80',
  background: '#ffffff',
  text: '#333333',
  success: '#10B981',
  warning: '#F59E0B',
  error: '#EF4444',
};
let brandFontCache: string = 'Arial, sans-serif';
let brandColorsCacheTs = 0;
const BRAND_COLORS_TTL = 60_000;

async function refreshBrandColors(): Promise<void> {
  if (Date.now() - brandColorsCacheTs < BRAND_COLORS_TTL) return;
  try {
    const bb = await brandbookService.getActiveBrandbook();
    if (bb) {
      const c = bb.colors as any;
      if (c) {
        if (c.primary) brandColorsCache.primary = c.primary;
        if (c.secondary) brandColorsCache.secondary = c.secondary;
        if (c.accent) brandColorsCache.accent = c.accent;
        if (c.background) brandColorsCache.background = c.background;
        if (c.text) brandColorsCache.text = c.text;
        if (c.success) brandColorsCache.success = c.success;
        if (c.warning) brandColorsCache.warning = c.warning;
        if (c.error) brandColorsCache.error = c.error;
      }
      const f = bb.fonts as any;
      if (f?.body) brandFontCache = f.body;
    }
    brandColorsCacheTs = Date.now();
  } catch { /* use defaults */ }
}

// Sync accessor for brand colors (uses cached values)
function bc(): BrandColors { return brandColorsCache; }
function bf(): string { return brandFontCache; }

interface BrandSettings {
  brandName?: string;
  logoUrl?: string;
  logoWidth?: string;
  logoAlt?: string;
  websiteUrl?: string;
  footerLogoUrl?: string;
  footerLogoWidth?: number;
  contactEmail?: string;
  contactPhone?: string;
  fromEmail?: string;
  fromName?: string;
  companyName?: string;
  companyAddress?: string;
  slogan?: string;
  consentText?: string;
  termsUrl?: string;
  termsText?: string;
  privacyUrl?: string;
  privacyText?: string;
  loyaltyUrl?: string;
  loyaltyText?: string;
}

let brandCache: { data: BrandSettings | null; ts: number } = { data: null, ts: 0 };
const BRAND_CACHE_TTL = 60_000; // 1 minute

async function getBrandSettings(): Promise<BrandSettings> {
  if (brandCache.data && Date.now() - brandCache.ts < BRAND_CACHE_TTL) {
    return brandCache.data;
  }
  try {
    const [row] = await db
      .select()
      .from(systemSettingsTable)
      .where(eq(systemSettingsTable.key, "brand"))
      .limit(1);
    const data = (row?.value as BrandSettings) || {};
    brandCache = { data, ts: Date.now() };
    return data;
  } catch {
    return {};
  }
}

function getBaseUrl(): string {
  if (process.env.APP_URL) {
    return process.env.APP_URL.replace(/\/$/, '');
  }
  if (process.env.REPLIT_DEV_DOMAIN) {
    return `https://${process.env.REPLIT_DEV_DOMAIN}`;
  }
  if (process.env.REPL_SLUG && process.env.REPL_OWNER) {
    return `https://${process.env.REPL_SLUG}.${process.env.REPL_OWNER}.repl.co`;
  }
  return '';
}

function ensureAbsoluteUrl(url: string | undefined): string {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:')) {
    return url;
  }
  const baseUrl = getBaseUrl();
  if (url.startsWith('/')) {
    return `${baseUrl}${url}`;
  }
  return `${baseUrl}/${url}`;
}

// Helper to convert a Drizzle row from emailModulesTable to EmailModule shape
function toEmailModule(row: typeof emailModulesTable.$inferSelect): EmailModule {
  return {
    id: row.id,
    name: row.name,
    type: row.type as ModuleType,
    description: (row.description ?? "") as string,
    config: (row.config ?? {}) as Record<string, any>,
    htmlTemplate: (row.htmlTemplate ?? "") as string,
    languages: row.languages as any,
    isDefault: row.isDefault ?? false,
    isReusable: row.isReusable ?? false,
    created_at: row.createdAt,
    updated_at: row.updatedAt,
  };
}

// Helper to convert a Drizzle row from emailTemplatesTable to EmailTemplate shape
function toEmailTemplate(row: typeof emailTemplatesTable.$inferSelect): EmailTemplate {
  return {
    id: row.id,
    name: row.name,
    description: (row.description ?? "") as string,
    subject: (row.subject ?? "") as string,
    preheader: (row.preheader ?? "") as string,
    modules: (row.modules ?? []) as EmailTemplate["modules"],
    languageVersions: (row.languageVersions ?? undefined) as EmailTemplate["languageVersions"],
    globalConfig: (row.globalConfig ?? {
      backgroundColor: "#ffffff",
      contentWidth: "600px",
      fontFamily: "Arial, sans-serif",
    }) as EmailTemplate["globalConfig"],
    utmConfig: row.utmConfig as EmailTemplate["utmConfig"],
    status: (row.status ?? "draft") as EmailTemplate["status"],
    sendgridTemplateId: row.sendgridTemplateId ?? undefined,
    sendgridVersionId: row.sendgridVersionId ?? undefined,
    created_at: row.createdAt,
    updated_at: row.updatedAt,
  };
}

class EmailBuilderService {
  async createModule(data: InsertEmailModule): Promise<EmailModule> {
    const [row] = await db.insert(emailModulesTable).values({
      id: nanoid(),
      name: data.name,
      type: data.type,
      description: data.description || "",
      config: data.config || {},
      htmlTemplate: data.htmlTemplate || this.getDefaultHtmlTemplate(data.type, data.config || {}),
      languages: data.languages as any,
      isDefault: data.isDefault ?? false,
      isReusable: data.isReusable ?? false,
    }).returning();
    return toEmailModule(row);
  }

  async getModules(): Promise<EmailModule[]> {
    const modules = await db.select().from(emailModulesTable).orderBy(desc(emailModulesTable.createdAt));
    // If no modules exist, try seeding defaults
    if (modules.length === 0) {
      await this.seedDefaultModules();
      const seeded = await db.select().from(emailModulesTable).orderBy(desc(emailModulesTable.createdAt));
      return seeded.map(toEmailModule);
    }
    return modules.map(toEmailModule);
  }

  async getModulesByType(type: ModuleType): Promise<EmailModule[]> {
    const modules = await db.select().from(emailModulesTable)
      .where(eq(emailModulesTable.type, type))
      .orderBy(desc(emailModulesTable.createdAt));
    return modules.map(toEmailModule);
  }

  async getModuleById(id: string): Promise<EmailModule | null> {
    const [row] = await db.select().from(emailModulesTable)
      .where(eq(emailModulesTable.id, id))
      .limit(1);
    return row ? toEmailModule(row) : null;
  }

  async updateModule(id: string, data: Partial<InsertEmailModule>): Promise<EmailModule | null> {
    const [row] = await db.update(emailModulesTable)
      .set({ ...data as any, updatedAt: new Date() })
      .where(eq(emailModulesTable.id, id))
      .returning();
    return row ? toEmailModule(row) : null;
  }

  async deleteModule(id: string): Promise<boolean> {
    const result = await db.delete(emailModulesTable)
      .where(eq(emailModulesTable.id, id))
      .returning();
    return result.length > 0;
  }

  async setModuleAsDefault(id: string): Promise<EmailModule | null> {
    const [module] = await db.select().from(emailModulesTable)
      .where(eq(emailModulesTable.id, id))
      .limit(1);
    if (!module) return null;

    // Unset isDefault for all other modules of the same type
    await db.update(emailModulesTable)
      .set({ isDefault: false })
      .where(and(
        eq(emailModulesTable.type, module.type),
        ne(emailModulesTable.id, id)
      ));

    // Set this module as default
    const [updated] = await db.update(emailModulesTable)
      .set({ isDefault: true, updatedAt: new Date() })
      .where(eq(emailModulesTable.id, id))
      .returning();

    return updated ? toEmailModule(updated) : null;
  }

  async createTemplate(data: InsertEmailTemplate): Promise<EmailTemplate> {
    const [row] = await db.insert(emailTemplatesTable).values({
      id: nanoid(),
      name: data.name,
      description: data.description || "",
      subject: data.subject || "",
      preheader: data.preheader || "",
      modules: data.modules || [],
      globalConfig: {
        backgroundColor: data.globalConfig?.backgroundColor || bc().background,
        contentWidth: data.globalConfig?.contentWidth || "600px",
        fontFamily: data.globalConfig?.fontFamily || bf(),
      },
      utmConfig: data.utmConfig as any,
      status: data.status || "draft",
    }).returning();
    return toEmailTemplate(row);
  }

  async getTemplates(): Promise<EmailTemplate[]> {
    const rows = await db.select().from(emailTemplatesTable).orderBy(desc(emailTemplatesTable.createdAt));
    return rows.map(toEmailTemplate);
  }

  async getTemplateById(id: string): Promise<EmailTemplate | null> {
    const [row] = await db.select().from(emailTemplatesTable)
      .where(eq(emailTemplatesTable.id, id))
      .limit(1);
    return row ? toEmailTemplate(row) : null;
  }

  async updateTemplate(id: string, data: Partial<InsertEmailTemplate>): Promise<EmailTemplate | null> {
    const [row] = await db.update(emailTemplatesTable)
      .set({ ...data as any, updatedAt: new Date() })
      .where(eq(emailTemplatesTable.id, id))
      .returning();
    return row ? toEmailTemplate(row) : null;
  }

  async deleteTemplate(id: string): Promise<boolean> {
    const result = await db.delete(emailTemplatesTable)
      .where(eq(emailTemplatesTable.id, id))
      .returning();
    return result.length > 0;
  }

  async duplicateTemplate(id: string): Promise<EmailTemplate | null> {
    const [original] = await db.select().from(emailTemplatesTable)
      .where(eq(emailTemplatesTable.id, id))
      .limit(1);
    if (!original) return null;

    const originalTemplate = toEmailTemplate(original);

    const [row] = await db.insert(emailTemplatesTable).values({
      id: nanoid(),
      name: `${originalTemplate.name} (Copy)`,
      description: originalTemplate.description,
      subject: originalTemplate.subject,
      preheader: originalTemplate.preheader,
      modules: originalTemplate.modules.map(m => ({
        ...m,
        instanceId: nanoid(),
      })),
      globalConfig: originalTemplate.globalConfig,
      utmConfig: originalTemplate.utmConfig as any,
      status: "draft",
    }).returning();
    return toEmailTemplate(row);
  }

  // Detach a language version - creates independent copy of modules for that language
  async detachLanguageVersion(templateId: string, language: string): Promise<EmailTemplate | null> {
    const [row] = await db.select().from(emailTemplatesTable)
      .where(eq(emailTemplatesTable.id, templateId))
      .limit(1);
    if (!row) return null;

    const template = toEmailTemplate(row);

    // Get current modules (use language-specific if exists, otherwise use default)
    const languageVersions = (template.languageVersions || {}) as Record<string, any>;
    const existingVersion = languageVersions[language];

    // Copy current modules to this language with new instance IDs
    const modulesToCopy = existingVersion?.modules || template.modules;
    const copiedModules = modulesToCopy.map((m: any) => ({
      moduleId: m.moduleId,
      instanceId: nanoid(),
      config: { ...m.config },
      order: m.order,
    }));

    // Set this language as detached with its own modules
    languageVersions[language] = {
      modules: copiedModules,
      subject: existingVersion?.subject || template.subject,
      preheader: existingVersion?.preheader || template.preheader,
      isDetached: true,
    };

    const [updated] = await db.update(emailTemplatesTable)
      .set({ languageVersions, updatedAt: new Date() })
      .where(eq(emailTemplatesTable.id, templateId))
      .returning();
    return updated ? toEmailTemplate(updated) : null;
  }

  // Attach a language version back - removes independent copy, uses default modules
  async attachLanguageVersion(templateId: string, language: string): Promise<EmailTemplate | null> {
    const [row] = await db.select().from(emailTemplatesTable)
      .where(eq(emailTemplatesTable.id, templateId))
      .limit(1);
    if (!row) return null;

    const template = toEmailTemplate(row);
    const languageVersions = (template.languageVersions || {}) as Record<string, any>;

    // Remove the detached version for this language
    delete languageVersions[language];

    const [updated] = await db.update(emailTemplatesTable)
      .set({ languageVersions: Object.keys(languageVersions).length > 0 ? languageVersions : null, updatedAt: new Date() })
      .where(eq(emailTemplatesTable.id, templateId))
      .returning();
    return updated ? toEmailTemplate(updated) : null;
  }

  // Update modules for a specific language version
  async updateLanguageModules(templateId: string, language: string, modules: any[], subject?: string, preheader?: string): Promise<EmailTemplate | null> {
    // First check if the language version is detached
    const [row] = await db.select().from(emailTemplatesTable)
      .where(eq(emailTemplatesTable.id, templateId))
      .limit(1);
    if (!row) return null;

    const template = toEmailTemplate(row);
    const languageVersions = (template.languageVersions || {}) as Record<string, any>;
    const existingVersion = languageVersions[language];

    if (!existingVersion?.isDetached) {
      throw new Error("Language version is not detached. Detach it first to edit independently.");
    }

    console.log(`[updateLanguageModules] Saving ${modules.length} modules for ${language}`);
    console.log(`[updateLanguageModules] Module instanceIds:`, modules.map(m => m.instanceId));

    // Update the language version fields
    languageVersions[language] = {
      ...existingVersion,
      modules,
    };
    if (subject !== undefined) {
      languageVersions[language].subject = subject;
    }
    if (preheader !== undefined) {
      languageVersions[language].preheader = preheader;
    }

    const [updated] = await db.update(emailTemplatesTable)
      .set({ languageVersions, updatedAt: new Date() })
      .where(eq(emailTemplatesTable.id, templateId))
      .returning();

    if (updated) {
      const savedTemplate = toEmailTemplate(updated);
      const savedVersion = (savedTemplate.languageVersions as Record<string, any>)?.[language];
      console.log(`[updateLanguageModules] Saved. langVersion now has ${savedVersion?.modules?.length} modules`);
    }

    return updated ? toEmailTemplate(updated) : null;
  }

  getDummyProducts() {
    return dummyProducts;
  }

  async getTemplateLinks(templateId: string): Promise<{ linkId: string; linkUrl: string; linkLabel: string; }[]> {
    const [row] = await db.select().from(emailTemplatesTable)
      .where(eq(emailTemplatesTable.id, templateId))
      .limit(1);
    if (!row) throw new Error("Template not found");
    const template = toEmailTemplate(row);

    const moduleIds = Array.from(new Set(template.modules.map(m => m.moduleId)));
    const modules = moduleIds.length > 0
      ? (await db.select().from(emailModulesTable).where(inArray(emailModulesTable.id, moduleIds))).map(toEmailModule)
      : [];
    const moduleMap = new Map(modules.map(m => [m.id, m]));

    return this.extractLinksFromModules(template.modules, moduleMap);
  }

  async renderTemplate(templateId: string, context?: Record<string, any>, language?: string): Promise<string> {
    // Preload brand settings and brand colors for {{brand.*}} variables and color fallbacks
    await getBrandSettings();
    await refreshBrandColors();

    const [row] = await db.select().from(emailTemplatesTable)
      .where(eq(emailTemplatesTable.id, templateId))
      .limit(1);
    if (!row) throw new Error("Template not found");
    const template = toEmailTemplate(row);

    const selectedLang = language || "en";

    // Check if language is detached and has its own modules
    const languageVersion = template.languageVersions?.[selectedLang as keyof typeof template.languageVersions];
    const useLanguageModules = languageVersion?.isDetached && languageVersion.modules?.length > 0;
    const templateModules = useLanguageModules ? languageVersion.modules : template.modules;

    const moduleIds = Array.from(new Set(templateModules.map((m: any) => m.moduleId)));
    const modules = moduleIds.length > 0
      ? (await db.select().from(emailModulesTable).where(inArray(emailModulesTable.id, moduleIds))).map(toEmailModule)
      : [];
    const moduleMap = new Map(modules.map(m => [m.id, m]));

    let bodyHtml = "";
    const sortedModules = [...templateModules].sort((a: any, b: any) => a.order - b.order);

    for (const templateModule of sortedModules) {
      const module = moduleMap.get((templateModule as any).moduleId);
      if (!module) continue;

      const mergedConfig = { ...module.config, ...(templateModule as any).config };

      // Reusable/global modules: always use baked template.
      // Editable modules: EN = programmatic from config, other langs = baked HTML.
      let templateToUse = "";
      if (module.isReusable) {
        const langContent = module.languages && (module.languages as any)[selectedLang]?.htmlTemplate;
        templateToUse = langContent || module.htmlTemplate || "";
      } else if (selectedLang !== "en") {
        const langContent = module.languages && (module.languages as any)[selectedLang]?.htmlTemplate;
        templateToUse = langContent || module.htmlTemplate || "";
      }

      const renderedHtml = this.renderModuleHtml(module.type, mergedConfig, templateToUse);
      bodyHtml += renderedHtml;
    }

    let finalHtml = this.wrapInEmailLayout(bodyHtml, template.globalConfig, template.preheader);

    if (template.utmConfig?.enabled) {
      const renderContext = {
        templateName: template.name,
        ...context,
      };
      finalHtml = this.applyUtmToHtml(finalHtml, template.utmConfig, renderContext);
    }

    return finalHtml;
  }

  async renderTemplateData(templateData: {
    modules: Array<{ moduleId: string; config: Record<string, any>; order: number }>;
    globalConfig: { fontFamily: string; backgroundColor: string; contentWidth: string };
    preheader?: string;
    utmConfig?: any;
    name?: string;
    language?: string;
  }, context?: Record<string, any>, baseUrl?: string): Promise<string> {
    // Preload brand settings and brand colors for sync render methods
    await getBrandSettings();
    await refreshBrandColors();

    const moduleIds = Array.from(new Set(templateData.modules.map(m => m.moduleId)));
    const modules = moduleIds.length > 0
      ? (await db.select().from(emailModulesTable).where(inArray(emailModulesTable.id, moduleIds))).map(toEmailModule)
      : [];
    const moduleMap = new Map(modules.map(m => [String(m.id), m]));
    const selectedLang = templateData.language || "en";

    let bodyHtml = "";
    const sortedModules = [...templateData.modules].sort((a, b) => a.order - b.order);

    for (const templateModule of sortedModules) {
      const module = moduleMap.get(String(templateModule.moduleId));
      if (!module) continue;

      const mergedConfig = { ...module.config, ...templateModule.config };

      // Reusable/global modules (header, footer): always use their baked htmlTemplate
      // since they are locked and content is managed at module level.
      // Editable modules: for EN use programmatic render from config values;
      // for translations use language-specific baked HTML.
      let templateToUse = "";
      if (module.isReusable) {
        const langContent = module.languages && (module.languages as any)[selectedLang]?.htmlTemplate;
        templateToUse = langContent || module.htmlTemplate || "";
      } else if (selectedLang !== "en") {
        const langContent = module.languages && (module.languages as any)[selectedLang]?.htmlTemplate;
        templateToUse = langContent || module.htmlTemplate || "";
      }

      const renderedHtml = this.renderModuleHtml(module.type, mergedConfig, templateToUse);
      bodyHtml += renderedHtml;
    }

    let finalHtml = this.wrapInEmailLayout(bodyHtml, templateData.globalConfig, templateData.preheader, baseUrl);

    if (templateData.utmConfig?.enabled) {
      const renderContext = {
        templateName: templateData.name || 'Untitled',
        ...context,
      };
      finalHtml = this.applyUtmToHtml(finalHtml, templateData.utmConfig, renderContext);
    }

    return finalHtml;
  }

  renderModuleHtml(type: ModuleType, config: Record<string, any>, customTemplate?: string): string {
    if (customTemplate && customTemplate.trim()) {
      return this.interpolateTemplate(customTemplate, config);
    }
    return this.getDefaultHtmlTemplate(type, config);
  }

  interpolateTemplate(template: string, config: Record<string, any>): string {
    let result = template;

    // Resolve {{brand.*}} and {{header.*}} / {{footer.*}} variables from Brand Settings
    const brand = brandCache.data || {};
    const brandVars: Record<string, string> = {
      // brand.* namespace
      'brand.name': brand.brandName || '',
      'brand.logo': brand.logoUrl || '',
      'brand.logoWidth': brand.logoWidth || '150px',
      'brand.logoAlt': brand.logoAlt || brand.brandName || '',
      'brand.url': brand.websiteUrl || '#',
      'brand.slogan': brand.slogan || '',
      'brand.footerLogo': brand.footerLogoUrl || brand.logoUrl || '',
      'brand.footerLogoWidth': String(brand.footerLogoWidth || 111),
      'brand.email': brand.contactEmail || '',
      'brand.phone': brand.contactPhone || '',
      'brand.fromEmail': brand.fromEmail || '',
      'brand.fromName': brand.fromName || '',
      'brand.company': brand.companyName || '',
      'brand.address': brand.companyAddress || '',
      'brand.termsUrl': brand.termsUrl || '#',
      'brand.termsText': brand.termsText || 'Terms & Conditions',
      'brand.privacyUrl': brand.privacyUrl || '#',
      'brand.privacyText': brand.privacyText || 'Privacy Policy',
      'brand.loyaltyUrl': brand.loyaltyUrl || '#',
      'brand.loyaltyText': brand.loyaltyText || 'Loyalty Program Terms',
      'brand.consent': brand.consentText || '',
      // header.* aliases
      'header.url': brand.websiteUrl || '#',
      'header.logo': brand.logoUrl || '',
      'header.logoWidth': brand.logoWidth || '150px',
      'header.logoAlt': brand.logoAlt || brand.brandName || '',
      // footer.* aliases
      'footer.logo': brand.footerLogoUrl || brand.logoUrl || '',
      'footer.logoWidth': String(brand.footerLogoWidth || 111),
      'footer.url': brand.websiteUrl || '#',
      'footer.email': brand.contactEmail || '',
      'footer.phone': brand.contactPhone || '',
      'footer.company': brand.companyName || '',
      'footer.address': brand.companyAddress || '',
    };

    for (const [key, value] of Object.entries(brandVars)) {
      const regex = new RegExp(`\\{\\{\\s*${key.replace(/\./g, '\\.')}\\s*\\}\\}`, 'g');
      result = result.replace(regex, value);
    }

    // Resolve module config variables
    for (const [key, value] of Object.entries(config)) {
      const regex = new RegExp(`\\{\\{\\s*${key}\\s*\\}\\}`, 'g');
      result = result.replace(regex, String(value || ''));
    }
    return result;
  }

  getDefaultHtmlTemplate(type: ModuleType, config: Record<string, any>): string {
    const bgColor = config.backgroundColor || bc().background;
    const textColor = config.textColor || bc().text;
    const padding = config.padding || "20px";
    const alignment = config.alignment || "left";
    const style = config.style || "classic";

    switch (type) {
      case "header":
        return this.renderHeaderModule(config, bgColor);

      case "hero":
        return this.renderHeroModule(config, bgColor, textColor, padding, style);

      case "text":
        return this.renderTextModule(config, bgColor, textColor, padding, alignment, style);

      case "two-column":
        const ratio = config.columnRatio || "50-50";
        const [leftWidth, rightWidth] = ratio.split("-").map((n: string) => parseInt(n));
        const gap = config.gap || "20px";
        return `
          <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: ${bgColor};">
            <tr>
              <td style="padding: ${padding};">
                <!--[if mso]>
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    <td width="${leftWidth}%" style="padding-right: ${gap}; vertical-align: top;">
                <![endif]-->
                <div style="display: inline-block; width: 100%; max-width: ${leftWidth * 6}px; vertical-align: top;" class="mobile-stack">
                  <table width="100%" cellpadding="0" cellspacing="0" border="0">
                    <tr>
                      <td style="padding-right: ${gap}; vertical-align: top; color: ${textColor};" class="mobile-padding">
                        ${config.leftImageUrl ? `<img src="${ensureAbsoluteUrl(config.leftImageUrl)}" alt="" style="max-width: 100%; height: auto;" class="mobile-full-width" />` : ''}
                        ${config.leftContent || ''}
                      </td>
                    </tr>
                  </table>
                </div>
                <!--[if mso]>
                    </td>
                    <td width="${rightWidth}%" style="vertical-align: top;">
                <![endif]-->
                <div style="display: inline-block; width: 100%; max-width: ${rightWidth * 6}px; vertical-align: top;" class="mobile-stack">
                  <table width="100%" cellpadding="0" cellspacing="0" border="0">
                    <tr>
                      <td style="vertical-align: top; color: ${textColor};" class="mobile-padding">
                        ${config.rightImageUrl ? `<img src="${ensureAbsoluteUrl(config.rightImageUrl)}" alt="" style="max-width: 100%; height: auto;" class="mobile-full-width" />` : ''}
                        ${config.rightContent || ''}
                      </td>
                    </tr>
                  </table>
                </div>
                <!--[if mso]>
                    </td>
                  </tr>
                </table>
                <![endif]-->
              </td>
            </tr>
          </table>
        `;

      case "products":
        return this.renderProductGridModule(config, bgColor, textColor, padding);

      case "footer":
        return this.renderFooterModule(config);

      case "spacer": {
        const spacerId = `spacer-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
        const desktopHeight = config.height || '30px';
        const mobileHeight = config.mobileHeight || '20px';
        return `
          <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: ${bgColor};">
            <tr>
              <td class="${spacerId}" style="height: ${desktopHeight};"></td>
            </tr>
          </table>
          <style>
            @media only screen and (max-width: 600px) {
              .${spacerId} { height: ${mobileHeight} !important; }
            }
          </style>
        `;
      }

      case "button":
        return this.renderButtonModule(config, bgColor, padding, alignment, style);

      case "image":
        return this.renderImageModule(config, bgColor, padding, alignment, style);

      case "countdown":
        return this.renderCountdownModule(config, bgColor, padding, alignment);

      default:
        return '';
    }
  }

  sanitizeForUtm(text: string): string {
    return text
      .toLowerCase()
      .replace(/\s+/g, '-')
      .replace(/[^a-z0-9\-_]/g, '')
      .substring(0, 100);
  }

  applyUtmToUrl(url: string, utmConfig: UtmConfig, linkId?: string, context?: Record<string, any>): string {
    if (!utmConfig.enabled || !url || url === '#') return url;

    try {
      const urlObj = new URL(url, 'https://example.com');
      const isRelative = !url.startsWith('http');

      const globalUtm = utmConfig.globalUtm;
      if (globalUtm.utm_source && !urlObj.searchParams.has('utm_source')) {
        urlObj.searchParams.set('utm_source', globalUtm.utm_source);
      }
      if (globalUtm.utm_medium && !urlObj.searchParams.has('utm_medium')) {
        urlObj.searchParams.set('utm_medium', globalUtm.utm_medium);
      }
      if (globalUtm.utm_campaign && !urlObj.searchParams.has('utm_campaign')) {
        urlObj.searchParams.set('utm_campaign', globalUtm.utm_campaign);
      }
      if (globalUtm.utm_content && !urlObj.searchParams.has('utm_content')) {
        urlObj.searchParams.set('utm_content', globalUtm.utm_content);
      }
      if (globalUtm.utm_term && !urlObj.searchParams.has('utm_term')) {
        urlObj.searchParams.set('utm_term', globalUtm.utm_term);
      }

      if (linkId && utmConfig.linkUtms) {
        const linkUtm = utmConfig.linkUtms.find(l => l.linkId === linkId);
        if (linkUtm) {
          for (const param of linkUtm.utmParams) {
            let value = param.value;
            if (param.source === 'dynamic' && param.dynamicField && context) {
              const dynamicValue = context[param.dynamicField];
              if (dynamicValue) {
                value = this.sanitizeForUtm(String(dynamicValue));
              }
            }
            if (value) {
              urlObj.searchParams.set(param.key, value);
            }
          }
        }
      }

      return isRelative ? urlObj.pathname + urlObj.search : urlObj.toString();
    } catch {
      return url;
    }
  }

  applyUtmToHtml(html: string, utmConfig: UtmConfig, context?: Record<string, any>): string {
    if (!utmConfig.enabled) return html;

    const linkRegex = /<a\s+([^>]*href=["']([^"']+)["'][^>]*)>/gi;

    return html.replace(linkRegex, (match, attrs, url) => {
      const linkIdMatch = attrs.match(/data-link-id=["']([^"']+)["']/i);
      const linkId = linkIdMatch ? linkIdMatch[1] : undefined;

      const newUrl = this.applyUtmToUrl(url, utmConfig, linkId, context);
      return match.replace(url, newUrl);
    });
  }

  extractLinksFromModules(modules: EmailTemplate['modules'], moduleMap: Map<string, EmailModule>): { linkId: string; linkUrl: string; linkLabel: string; }[] {
    const links: { linkId: string; linkUrl: string; linkLabel: string; }[] = [];
    let linkCounter = 0;

    for (const templateModule of modules) {
      const module = moduleMap.get(templateModule.moduleId);
      if (!module) continue;

      const config = { ...module.config, ...templateModule.config };

      if (config.buttonUrl) {
        links.push({
          linkId: `link-${++linkCounter}`,
          linkUrl: config.buttonUrl,
          linkLabel: config.buttonText || config.text || 'Button',
        });
      }
      if (config.linkUrl) {
        links.push({
          linkId: `link-${++linkCounter}`,
          linkUrl: config.linkUrl,
          linkLabel: config.imageAlt || 'Image Link',
        });
      }
      if (config.url) {
        links.push({
          linkId: `link-${++linkCounter}`,
          linkUrl: config.url,
          linkLabel: config.text || 'Button',
        });
      }
      if (config.productIds && Array.isArray(config.productIds)) {
        for (const productId of config.productIds) {
          const product = dummyProducts.find(p => p.id === productId);
          if (product) {
            links.push({
              linkId: `product-${productId}`,
              linkUrl: product.url,
              linkLabel: product.name,
            });
          }
        }
      }
      if (config.socialLinks && Array.isArray(config.socialLinks)) {
        for (const social of config.socialLinks) {
          links.push({
            linkId: `social-${social.platform.toLowerCase()}`,
            linkUrl: social.url,
            linkLabel: social.platform,
          });
        }
      }
    }

    return links;
  }

  wrapInEmailLayout(bodyHtml: string, globalConfig: EmailTemplate['globalConfig'], preheader?: string, baseUrl?: string): string {
    const base = baseUrl || (process.env.REPLIT_DEV_DOMAIN ? `https://${process.env.REPLIT_DEV_DOMAIN}` : '');
    const fontFamily = globalConfig.fontFamily || "'TT Norms Pro', 'Arial', sans-serif";
    const contentWidth = parseInt(globalConfig.contentWidth || '600', 10);

    return `<!doctype html>
<html lang="en" dir="auto" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<title>Email</title>
<!--[if !mso]><!-->
<meta http-equiv="X-UA-Compatible" content="IE=edge">
<!--<![endif]-->
<meta http-equiv="Content-Type" content="text/html; charset=UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${base ? `<base href="${base}">` : ''}
<style type="text/css">
#outlook a { padding:0; }
body { margin:0;padding:0;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%; }
table, td { border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt; }
img { border:0;height:auto;line-height:100%; outline:none;text-decoration:none;-ms-interpolation-mode:bicubic; }
p { display:block;margin:13px 0; }
</style>
<!--[if mso]>
<noscript>
<xml>
<o:OfficeDocumentSettings>
<o:AllowPNG/>
<o:PixelsPerInch>96</o:PixelsPerInch>
</o:OfficeDocumentSettings>
</xml>
</noscript>
<![endif]-->
<!--[if lte mso 11]>
<style type="text/css">
.h { width:100% !important; }
</style>
<![endif]-->
<style type="text/css">
@media only screen and (min-width:599px) {
.p { width:${contentWidth - 32}px !important; max-width: ${contentWidth - 32}px; }
.o { width:100% !important; max-width: 100%; }
.f { width:${contentWidth - 60}px !important; max-width: ${contentWidth - 60}px; }
.c { width:${contentWidth}px !important; max-width: ${contentWidth}px; }
.u { width:33.1667% !important; max-width: 33.1667%; }
.s { width:0.1667% !important; max-width: 0.1667%; }
.sg { width:33.1665% !important; max-width: 33.1665%; }
.p1 { width:31.5% !important; max-width: 31.5%; }
.z { width:2.6667% !important; max-width: 2.6667%; }
.d { width:31.4999% !important; max-width: 31.4999%; }
}
</style>
<style media="screen and (min-width:599px)">
.moz-text-html .p { width:${contentWidth - 32}px !important; max-width: ${contentWidth - 32}px; }
.moz-text-html .o { width:100% !important; max-width: 100%; }
.moz-text-html .f { width:${contentWidth - 60}px !important; max-width: ${contentWidth - 60}px; }
.moz-text-html .c { width:${contentWidth}px !important; max-width: ${contentWidth}px; }
.moz-text-html .u { width:33.1667% !important; max-width: 33.1667%; }
.moz-text-html .s { width:0.1667% !important; max-width: 0.1667%; }
.moz-text-html .sg { width:33.1665% !important; max-width: 33.1665%; }
.moz-text-html .p1 { width:31.5% !important; max-width: 31.5%; }
.moz-text-html .z { width:2.6667% !important; max-width: 2.6667%; }
.moz-text-html .d { width:31.4999% !important; max-width: 31.4999%; }
</style>
<style type="text/css">
@media only screen and (max-width:598px) {
table.mq { width: 100% !important; }
td.mq { width: auto !important; }
}
noinput.mn-checkbox { display:block!important; max-height:none!important; visibility:visible!important; }
</style>
<style type="text/css">
body {
-webkit-font-smoothing:antialiased;
-moz-osx-font-smoothing:grayscale;
}
a[x-apple-data-detectors] {
color: inherit !important;
text-decoration: none !important;
}
[data-markjs] { color: inherit; padding: 0; background: none; }
#MessageViewBody a {
color: inherit !important;
text-decoration: none!important;
}
[x-apple-data-detectors-type="calendar-event"] { color: inherit !important; -webkit-text-decoration-color: inherit !important; }
u + .emailify a[href^="tel:"],
u + .emailify a[href^="mailto:"],
u + .emailify a[href*="maps.google"] {
color: inherit !important;
text-decoration: none !important;
}
div.w { font-size: 0; }
@media only screen and (max-width:599px) {
.emailify { height:100% !important; margin:0 !important; padding:0 !important; width:100% !important; }
.mq img { width: 100%!important; max-width: 100%!important; height: auto!important; }
td.b td { background-size: cover!important; }
div.r > table > tbody > tr > td { direction: ltr!important; }
img { background-color: transparent!important; }
div.r.e > table > tbody > tr > td, div.r.e > div > table > tbody > tr > td { padding-right:16px!important }
div.r.y > table > tbody > tr > td, div.r.y > div > table > tbody > tr > td { padding-left:16px!important }
div.r.pt-0 > table > tbody > tr > td, div.r.pt-0 > div > table > tbody > tr > td { padding-top:0px!important }
div.r.pr-0 > table > tbody > tr > td, div.r.pr-0 > div > table > tbody > tr > td { padding-right:0px!important }
div.r.pb-0 > table > tbody > tr > td, div.r.pb-0 > div > table > tbody > tr > td { padding-bottom:0px!important }
div.r.pl-0 > table > tbody > tr > td, div.r.pl-0 > div > table > tbody > tr > td { padding-left:0px!important }
div.r.mqe > table > tbody > tr > td, div.r.mqe > div > table > tbody > tr > td { padding-top:9px!important }
td.v.ck > div.i > a.l.m { padding-right:8px!important; }
td.b.x > table { width:100%!important } td.x > table > tbody > tr > td > a { display: block!important; width: 100%!important; padding-left: 0!important; padding-right: 0!important; }
td.b.x > table { width:100%!important } td.x > table > tbody > tr > td { width: 100%!important; padding-left: 0!important; padding-right: 0!important; }
.mobile-full-width { width: 100% !important; max-width: 100% !important; }
.mobile-stack { display: block !important; width: 100% !important; max-width: 100% !important; }
.mobile-padding-none { padding: 0 !important; }
.mobile-padding-small { padding-left: 8px !important; padding-right: 8px !important; }
.mobile-padding-medium { padding-left: 12px !important; padding-right: 12px !important; }
.mobile-padding-large { padding-left: 16px !important; padding-right: 16px !important; }
.mobile-padding-xl { padding-left: 20px !important; padding-right: 20px !important; }
.mobile-padding-xxl { padding-left: 30px !important; padding-right: 30px !important; }
.mobile-center { text-align: center !important; }
.hero-content { padding: 24px 16px !important; }
.hero-title { font-size: 28px !important; line-height: 1.2 !important; }
.hero-subtitle { font-size: 14px !important; }
.countdown-box { min-width: 40px !important; padding: 8px 10px !important; }
.countdown-number { font-size: 20px !important; }
.countdown-label { font-size: 8px !important; }
}
</style>
<meta name="format-detection" content="telephone=no, date=no, address=no, email=no, url=no">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<!--[if gte mso 9]>
<style>
a:link {
mso-style-priority: 99;
color: inherit;
text-decoration: none;
}
a:visited {
mso-style-priority: 99;
color: inherit;
text-decoration: none;
}
li { margin-left: -1em !important }
table, td, p, div, span, ul, ol, li, a, h1, h2, h3, h4, h5, h6 {
mso-hyphenate: none;
}
sup, sub { font-size: 100% !important; }
img { background-color: transparent !important; }
</style>
<![endif]-->
</head>
<body lang="en" link="#DD0000" vlink="#DD0000" class="emailify" style="mso-line-height-rule: exactly; mso-hyphenate: none; word-wrap: normal; word-spacing: normal; background-color: ${globalConfig.backgroundColor || '#ffffff'}; font-family: ${fontFamily};">
${preheader ? `<div style="display:none;font-size:1px;color:#ffffff;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;">${preheader}</div>` : ''}
<div style="background-color:${globalConfig.backgroundColor || '#ffffff'}; font-family: ${fontFamily};" lang="en" dir="auto">
<!--[if mso | IE]><table align="center" border="0" cellpadding="0" cellspacing="0" role="presentation" style="width:${contentWidth}px;" width="${contentWidth}"><tr><td style="line-height:0;font-size:0;mso-line-height-rule:exactly;"><![endif]-->
${bodyHtml}
<!--[if mso | IE]></td></tr></table><![endif]-->
</div>
</body>
</html>`.trim();
  }

  async seedDefaultModules(): Promise<void> {
    const existingModules = await db.select().from(emailModulesTable)
      .where(eq(emailModulesTable.isDefault, true));
    const existingTypes = new Set(existingModules.map(m => m.type));

    // Migrate old TOM TAILOR modules: rename + clear hardcoded logos so they fall back to Brand Settings
    for (const mod of existingModules) {
      const updates: Record<string, any> = {};

      if (mod.name && /tom\s*tailor/i.test(mod.name)) {
        updates.name = mod.name.replace(/tom\s*tailor/gi, "Brand").trim();
      }

      // Clear hardcoded logo URLs from header/footer configs so they use Brand Settings
      const config = (mod.config || {}) as Record<string, any>;
      if ((mod.type === "header" || mod.type === "footer") && config) {
        const logoFields = ["logoUrl", "logoAlt", "logoLinkUrl", "footerLogoUrl", "footerLogoLinkUrl"];
        let configChanged = false;
        for (const field of logoFields) {
          if (config[field] && typeof config[field] === "string" && /tom.?tailor/i.test(config[field])) {
            config[field] = "";
            configChanged = true;
          }
        }
        if (configChanged) {
          updates.config = config;
        }
      }

      if (Object.keys(updates).length > 0) {
        await db.update(emailModulesTable)
          .set(updates)
          .where(eq(emailModulesTable.id, mod.id));
        console.log(`[EmailBuilder] Migrated module "${mod.name}":`, Object.keys(updates).join(", "));
      }
    }

    const defaultModules: InsertEmailModule[] = [
      {
        name: "Brand Header",
        type: "header",
        description: "Logo header with centered branding (uses Brand Settings)",
        config: {
          backgroundColor: "#fffffe",
          logoUrl: "",
          logoWidth: "150px",
          logoAlt: "",
          logoLinkUrl: "",
          padding: "20px",
          alignment: "center",
        },
        htmlTemplate: "",
        isDefault: true,
        isReusable: true,
      },
      {
        name: "Basic Hero Banner",
        type: "hero",
        description: "Large hero section with image, headline, and CTA button",
        config: {
          backgroundColor: "#ffffff",
          headline: "Welcome to Our Newsletter",
          subheadline: "Stay updated with the latest news and offers",
          buttonText: "Shop Now",
          buttonUrl: "#",
          buttonColor: "#1E3A5F",
        },
        htmlTemplate: "",
        isDefault: true,
        isReusable: false,
      },
      {
        name: "Simple Text Block",
        type: "text",
        description: "Basic paragraph text content",
        config: {
          backgroundColor: "#ffffff",
          textColor: "#333333",
          content: "<p>Add your content here. You can include <strong>bold text</strong>, <em>italic text</em>, and <a href='#'>links</a>.</p>",
          fontSize: "16px",
          lineHeight: "1.6",
        },
        htmlTemplate: "",
        isDefault: true,
        isReusable: false,
      },
      {
        name: "Two Column Layout",
        type: "two-column",
        description: "Side-by-side content layout",
        config: {
          backgroundColor: "#ffffff",
          columnRatio: "50-50",
          gap: "20px",
          leftContent: "<p>Left column content</p>",
          rightContent: "<p>Right column content</p>",
        },
        htmlTemplate: "",
        isDefault: true,
        isReusable: false,
      },
      {
        name: "Products Default",
        type: "products",
        description: "Display products in a 3-column grid with gray background",
        config: {
          backgroundColor: "#e8e9ed",
          columns: 3,
          showPrice: false,
          showDescription: false,
          fields: {
            showName: false,
            showPrice: false,
            showSalePrice: false,
            showCategory: false,
            showGender: false,
            showColor: false,
            showStock: false,
          },
        },
        htmlTemplate: "",
        isDefault: true,
        isReusable: false,
      },
      {
        name: "Brand Footer",
        type: "footer",
        description: "Professional footer with contact info, legal links, and unsubscribe (uses Brand Settings)",
        config: {
          backgroundColor: "#001931",
          textColor: "#ffffff",
          contactText: "",
          contactEmail: "",
          contactPhone: "",
          termsUrl: "",
          termsText: "",
          privacyUrl: "",
          privacyText: "",
          loyaltyUrl: "",
          loyaltyText: "",
          consentText: "",
          companyName: "",
          companyAddress: "",
          footerLogoUrl: "",
          footerLogoWidth: 111,
          footerLogoLinkUrl: "",
          unsubscribeUrl: "{{unsubscribe_url}}",
          unsubscribeText: "Unsubscribe",
        },
        htmlTemplate: "",
        isDefault: true,
        isReusable: true,
      },
      {
        name: "Spacer 30px",
        type: "spacer",
        description: "Vertical space between sections",
        config: {
          height: "30px",
          backgroundColor: "#ffffff",
        },
        htmlTemplate: "",
        isDefault: true,
        isReusable: false,
      },
      {
        name: "CTA Button",
        type: "button",
        description: "Call-to-action button",
        config: {
          backgroundColor: "#ffffff",
          buttonColor: "#1E3A5F",
          textColor: "#ffffff",
          text: "Shop Now",
          url: "#",
          borderRadius: "4px",
          alignment: "center",
        },
        htmlTemplate: "",
        isDefault: true,
        isReusable: false,
      },
      {
        name: "Full Width Image",
        type: "image",
        description: "Full width image block",
        config: {
          backgroundColor: "#ffffff",
          imageUrl: "https://placehold.co/600x300/1E3A5F/ffffff?text=Your+Image",
          imageAlt: "Image description",
          width: "100%",
          alignment: "center",
        },
        htmlTemplate: "",
        isDefault: true,
        isReusable: false,
      },
      {
        name: "Countdown Timer",
        type: "countdown",
        description: "Animated GIF countdown timer using NECIG service",
        config: {
          targetTime: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
          tz: "Europe/Ljubljana",
          width: 500,
          height: 100,
          bg: "1E3A5F",
          color: "ffffff",
          labelColor: "cccccc",
          separatorColor: "ffffff",
          fontSize: 48,
          font: "BebasNeue",
          fontWeight: "normal",
          labelFontSize: 12,
          labelStyle: "below",
          labelCase: "uppercase",
          labels: "Days,Hrs,Mins,Secs",
          labelGap: 5,
          separator: ":",
          spacing: 10,
          paddingX: 10,
          paddingY: 10,
          align: "center",
          verticalAlign: "middle",
          showDays: true,
          showHours: true,
          showMinutes: true,
          showSeconds: true,
          padNumbers: true,
          minDigits: 2,
          frames: 30,
          frameDelay: 1000,
          expiredText: "00:00:00:00",
          expiredLabel: "EXPIRED",
          backgroundColor: "#ffffff",
          padding: "20px",
        },
        htmlTemplate: "",
        isDefault: true,
        isReusable: false,
      },
    ];

    let seededCount = 0;
    for (const moduleData of defaultModules) {
      if (!existingTypes.has(moduleData.type)) {
        await this.createModule(moduleData);
        seededCount++;
        console.log(`Seeded missing module type: ${moduleData.type}`);
      }
    }
    if (seededCount > 0) {
      console.log(`Seeded ${seededCount} new email modules`);
    }
  }

  async renderHeaderModuleAsync(config: Record<string, any>, bgColor: string): Promise<string> {
    const brand = await getBrandSettings();
    return this.renderHeaderModuleWithBrand(config, bgColor, brand);
  }

  renderHeaderModule(config: Record<string, any>, bgColor: string): string {
    return this.renderHeaderModuleWithBrand(config, bgColor, brandCache.data || {});
  }

  renderHeaderModuleWithBrand(config: Record<string, any>, bgColor: string, brand: BrandSettings): string {
    const logoUrl = config.logoUrl || brand.logoUrl || '';
    const logoWidthRaw = config.logoWidth || brand.logoWidth || '150px';
    const logoWidth = parseInt(logoWidthRaw.replace('px', '')) || 150;
    const logoAlt = config.logoAlt || brand.logoAlt || brand.brandName || '';
    const logoLink = config.logoLinkUrl || config.logoLink || brand.websiteUrl || '#';
    const paddingRaw = config.padding || '20px';
    const padding = `${paddingRaw} 16px`;
    const alignment = config.alignment || 'center';

    return `
<!--[if mso | IE]><table align="center" border="0" cellpadding="0" cellspacing="0" role="presentation" style="width:600px;" width="600"><tr><td style="line-height:0;font-size:0;mso-line-height-rule:exactly;"><![endif]-->
<div class="r e y" style="background:${bgColor};background-color:${bgColor};margin:0px auto;max-width:600px;">
<table align="center" border="0" cellpadding="0" cellspacing="0" role="presentation" style="background:${bgColor};background-color:${bgColor};width:100%;">
<tbody>
<tr>
<td style="border:none;direction:ltr;font-size:0;padding:${padding};text-align:${alignment};">
<!--[if mso | IE]><table role="presentation" border="0" cellpadding="0" cellspacing="0"><tr><td style="vertical-align:middle;width:568px;"><![endif]-->
<div class="p h" style="font-size:0;text-align:${alignment};direction:ltr;display:inline-block;vertical-align:middle;width:100%;">
<table border="0" cellpadding="0" cellspacing="0" role="presentation" style="border:none;vertical-align:middle;" width="100%">
<tbody>
<tr>
<td align="${alignment}" style="font-size:0;padding:0;word-break:break-word;">
<table border="0" cellpadding="0" cellspacing="0" role="presentation" style="border-collapse:collapse;border-spacing:0;">
<tbody>
<tr>
<td style="width:${logoWidth}px;">
<a href="${logoLink}" target="_blank">
<img alt="${logoAlt}" src="${logoUrl}" style="border:0;display:block;outline:none;text-decoration:none;height:auto;width:100%;font-size:13px;" width="${logoWidth}">
</a>
</td>
</tr>
</tbody>
</table>
</td>
</tr>
</tbody>
</table>
</div>
<!--[if mso | IE]></td></tr></table><![endif]-->
</td>
</tr>
</tbody>
</table>
</div>
<!--[if mso | IE]></td></tr></table><![endif]-->
    `.trim();
  }

  async renderFooterModuleAsync(config: Record<string, any>): Promise<string> {
    const brand = await getBrandSettings();
    return this.renderFooterModuleWithBrand(config, brand);
  }

  renderFooterModule(config: Record<string, any>): string {
    return this.renderFooterModuleWithBrand(config, brandCache.data || {});
  }

  renderFooterModuleWithBrand(config: Record<string, any>, brand: BrandSettings): string {
    const bgColor = config.backgroundColor || bc().primary;
    const textColor = config.textColor || bc().background;
    const fontFamily = "'TT Norms Pro', 'Arial', sans-serif";
    const contactText = config.contactText || brand.consentText || '';
    const email = config.contactEmail || config.email || brand.contactEmail || '';
    const phone = config.contactPhone || config.phone || brand.contactPhone || '';
    const termsUrl = config.termsUrl || brand.termsUrl || '#';
    const termsText = config.termsText || brand.termsText || 'Terms & Conditions';
    const privacyUrl = config.privacyUrl || brand.privacyUrl || '#';
    const privacyText = config.privacyText || brand.privacyText || 'Privacy Policy';
    const loyaltyUrl = config.loyaltyUrl || brand.loyaltyUrl || '#';
    const loyaltyText = config.loyaltyText || brand.loyaltyText || 'Loyalty Program Terms';
    const consentText = config.consentText || brand.consentText || '';
    const companyName = config.companyName || brand.companyName || '';
    const companyAddress = config.companyAddress || brand.companyAddress || '';
    const fullAddress = companyName && companyAddress ? `${companyName}, ${companyAddress}` : companyName || companyAddress;
    const logoUrl = config.footerLogoUrl || brand.footerLogoUrl || brand.logoUrl || '';
    const logoWidth = config.footerLogoWidth || brand.footerLogoWidth || 111;
    const logoLink = config.footerLogoLinkUrl || config.logoLink || brand.websiteUrl || '#';
    const unsubscribeUrl = config.unsubscribeUrl || '{{unsubscribe_url}}';
    const unsubscribeText = config.unsubscribeText || 'Unsubscribe';

    return `
<!--[if mso | IE]><table align="center" border="0" cellpadding="0" cellspacing="0" role="presentation" style="width:600px;" width="600"><tr><td style="line-height:0;font-size:0;mso-line-height-rule:exactly;"><![endif]-->
<div class="r e y" style="background:${bgColor};background-color:${bgColor};margin:0px auto;max-width:600px;">
<table align="center" border="0" cellpadding="0" cellspacing="0" role="presentation" style="background:${bgColor};background-color:${bgColor};width:100%;">
<tbody>
<tr>
<td style="border:none;direction:ltr;font-size:0;padding:35px 16px 35px 16px;text-align:left;">
<!--[if mso | IE]><table role="presentation" border="0" cellpadding="0" cellspacing="0"><tr><td style="vertical-align:middle;width:568px;"><![endif]-->
<div class="p h" style="font-size:0;text-align:left;direction:ltr;display:inline-block;vertical-align:middle;width:100%;">
<table border="0" cellpadding="0" cellspacing="0" role="presentation" width="100%">
<tbody>
<tr>
<td style="border:none;vertical-align:middle;padding:0px 30px 0px 30px;">
<table border="0" cellpadding="0" cellspacing="0" role="presentation" width="100%">
<tbody>
<tr>
<td align="center" class="m" style="font-size:0;padding-bottom:10px;word-break:break-word;">
<div style="font-family:${fontFamily};font-size:12px;font-weight:400;line-height:117%;text-align:center;color:${textColor};"><p style="Margin:0;mso-line-height-alt:14px;font-size:12px;line-height:117%;">${contactText}</p></div>
</td>
</tr>
<tr>
<td align="center" class="v ck m" style="font-size:0;padding-bottom:10px;word-break:break-word;">
<div class="i">
<!--[if mso | IE]><table role="presentation" border="0" cellpadding="0" cellspacing="0" align="center"><tr><td style="padding:0;padding-top:0;padding-left:0;padding-right:25px;padding-bottom:0;"><![endif]-->
<a class="l m" href="mailto:${email}" target="_blank" style="display:inline-block;color:#000000;font-family:${fontFamily};font-size:13px;font-weight:normal;line-height:0;text-decoration:none;text-transform:none;padding:0;padding-top:0;padding-left:0;padding-right:25px;padding-bottom:0;">
<span style="font-size:12px;font-family:${fontFamily};font-weight:400;color:${textColor};line-height:117%;mso-line-height-alt:14px;">${email}</span>
</a>
<!--[if mso | IE]></td><td style="padding:0;padding-top:0;padding-left:0;padding-right:0;padding-bottom:0;"><![endif]-->
<a class="l" href="tel:${phone.replace(/[^+\d]/g, '')}" target="_blank" style="display:inline-block;color:#000000;font-family:${fontFamily};font-size:13px;font-weight:normal;line-height:0;text-decoration:none;text-transform:none;padding:0;padding-top:0;padding-left:0;padding-right:0;padding-bottom:0;">
<span style="font-size:12px;font-family:${fontFamily};font-weight:400;color:${textColor};line-height:117%;mso-line-height-alt:14px;">${phone}</span>
</a>
<!--[if mso | IE]></td></tr></table><![endif]-->
</div>
</td>
</tr>
<tr>
<td align="center" class="b x m" style="font-size:0;padding:0;padding-bottom:10px;word-break:break-word;">
<table border="0" cellpadding="0" cellspacing="0" role="presentation" style="border-collapse:separate;line-height:100%;">
<tbody>
<tr>
<td align="center" bgcolor="transparent" role="presentation" style="background:transparent;border:none;cursor:auto;mso-padding-alt:4px 0px 4px 0px;vertical-align:middle;" valign="middle">
<a href="${termsUrl}" style="display:inline-block;color:${textColor};font-family:${fontFamily};font-size:13px;font-weight:normal;line-height:100%;margin:0;text-decoration:none;text-transform:none;padding:4px 0px 4px 0px;mso-padding-alt:0;" target="_blank">
<span style="font-size:12px;font-family:${fontFamily};font-weight:400;color:${textColor};line-height:125%;text-decoration:underline;mso-line-height-alt:15px;">${termsText}</span>
</a>
</td>
</tr>
</tbody>
</table>
</td>
</tr>
<tr>
<td align="center" class="b x m" style="font-size:0;padding:0;padding-bottom:10px;word-break:break-word;">
<table border="0" cellpadding="0" cellspacing="0" role="presentation" style="border-collapse:separate;line-height:100%;">
<tbody>
<tr>
<td align="center" bgcolor="transparent" role="presentation" style="background:transparent;border:none;cursor:auto;mso-padding-alt:4px 0px 4px 0px;vertical-align:middle;" valign="middle">
<a href="${privacyUrl}" style="display:inline-block;color:${textColor};font-family:${fontFamily};font-size:13px;font-weight:normal;line-height:100%;margin:0;text-decoration:none;text-transform:none;padding:4px 0px 4px 0px;mso-padding-alt:0;" target="_blank">
<span style="font-size:12px;font-family:${fontFamily};font-weight:400;color:${textColor};line-height:42%;text-decoration:underline;mso-line-height-alt:5px;">${privacyText}</span>
</a>
</td>
</tr>
</tbody>
</table>
</td>
</tr>
<tr>
<td align="center" class="b x m" style="font-size:0;padding:0;padding-bottom:10px;word-break:break-word;">
<table border="0" cellpadding="0" cellspacing="0" role="presentation" style="border-collapse:separate;line-height:100%;">
<tbody>
<tr>
<td align="center" bgcolor="transparent" role="presentation" style="background:transparent;border:none;cursor:auto;mso-padding-alt:4px 0px 4px 0px;vertical-align:middle;" valign="middle">
<a href="${loyaltyUrl}" style="display:inline-block;color:${textColor};font-family:${fontFamily};font-size:13px;font-weight:normal;line-height:100%;margin:0;text-decoration:none;text-transform:none;padding:4px 0px 4px 0px;mso-padding-alt:0;" target="_blank">
<span style="font-size:12px;font-family:${fontFamily};font-weight:400;color:${textColor};line-height:125%;text-decoration:underline;mso-line-height-alt:15px;">${loyaltyText}</span>
</a>
</td>
</tr>
</tbody>
</table>
</td>
</tr>
<tr>
<td align="center" class="m" style="font-size:0;padding-bottom:10px;word-break:break-word;">
<div style="font-family:${fontFamily};font-size:12px;font-weight:400;line-height:125%;text-align:center;color:${textColor};"><p style="Margin:0;mso-line-height-alt:15px;font-size:12px;line-height:125%;">${consentText}</p></div>
</td>
</tr>
<tr>
<td align="center" class="m" style="font-size:0;padding-bottom:10px;word-break:break-word;">
<div style="font-family:${fontFamily};font-size:12px;font-weight:400;line-height:117%;text-align:center;color:${textColor};"><p style="Margin:0;mso-line-height-alt:14px;font-size:12px;line-height:117%;">${fullAddress}</p></div>
</td>
</tr>
<tr>
<td class="m" style="font-size:0;padding:0;padding-bottom:10px;word-break:break-word;" aria-hidden="true">
<div style="height:10px;line-height:10px;">&#8202;</div>
</td>
</tr>
<tr>
<td align="center" class="m" style="font-size:0;padding:0;padding-bottom:10px;word-break:break-word;">
<table border="0" cellpadding="0" cellspacing="0" role="presentation" style="border-collapse:collapse;border-spacing:0;">
<tbody>
<tr>
<td style="width:${logoWidth}px;">
<a href="${logoLink}" target="_blank">
<img alt src="${logoUrl}" style="border:0;display:block;outline:none;text-decoration:none;height:auto;width:100%;font-size:13px;" width="${logoWidth}">
</a>
</td>
</tr>
</tbody>
</table>
</td>
</tr>
<tr>
<td align="center" class="b x" style="font-size:0;padding:0;padding-bottom:0;word-break:break-word;">
<table border="0" cellpadding="0" cellspacing="0" role="presentation" style="border-collapse:separate;line-height:100%;">
<tbody>
<tr>
<td align="center" bgcolor="transparent" role="presentation" style="background:transparent;border:none;cursor:auto;mso-padding-alt:4px 0px 4px 0px;vertical-align:middle;" valign="middle">
<a href="${unsubscribeUrl}" style="display:inline-block;color:${textColor};font-family:${fontFamily};font-size:13px;font-weight:normal;line-height:100%;margin:0;text-decoration:none;text-transform:none;padding:4px 0px 4px 0px;mso-padding-alt:0;" target="_blank">
<span style="font-size:12px;font-family:${fontFamily};font-weight:400;color:${textColor};line-height:117%;text-decoration:underline;mso-line-height-alt:14px;">${unsubscribeText}</span>
</a>
</td>
</tr>
</tbody>
</table>
</td>
</tr>
</tbody>
</table>
</td>
</tr>
</tbody>
</table>
</div>
<!--[if mso | IE]></td></tr></table><![endif]-->
</td>
</tr>
</tbody>
</table>
</div>
<!--[if mso | IE]></td></tr></table><![endif]-->
    `.trim();
  }

  renderProductGridModule(config: Record<string, any>, bgColor: string, textColor: string, padding: string): string {
    const gridBgColor = config.backgroundColor || bc().background;
    const pimProducts = config.pimProducts || [];
    const style = config.style || 'compact';
    const productGap = style === 'spaced' ? (config.productGap || 10) : 0;
    // Check both fieldVisibility (client) and fields (legacy) for field settings
    const fields = config.fieldVisibility || config.fields || {
      showName: false,
      showPrice: false,
      showSalePrice: false,
      showCategory: false,
      showGender: false,
      showColor: false,
      showStock: false,
    };

    // Use PIM products if available, otherwise fall back to dummy products
    let products: any[] = [];
    if (pimProducts.length > 0) {
      products = pimProducts;
    } else if (config.productIds && config.productIds.length > 0) {
      products = (config.productIds || []).map((id: string) =>
        dummyProducts.find(p => p.id === id)
      ).filter(Boolean);
    }

    // Auto-calculate columns based on number of products (max 4)
    const columns = Math.min(products.length || 1, 4);
    // Mobile: 1-3 products stay inline, 4 products become 2x2
    const mobileColumns = columns === 4 ? 2 : columns;

    // Generate unique ID for this module's CSS
    const moduleId = `prod-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;

    if (products.length === 0) {
      return `
<!--[if mso | IE]><table align="center" border="0" cellpadding="0" cellspacing="0" role="presentation" style="width:600px;" width="600"><tr><td style="line-height:0;font-size:0;mso-line-height-rule:exactly;"><![endif]-->
<div style="background:${gridBgColor};background-color:${gridBgColor};margin:0px auto;max-width:600px;">
<table align="center" border="0" cellpadding="0" cellspacing="0" role="presentation" style="background:${gridBgColor};background-color:${gridBgColor};width:100%;">
<tbody>
<tr>
<td style="border:none;direction:ltr;font-size:0;padding:20px 0;text-align:center;">
<p style="font-family:'TT Norms Pro', 'Arial', sans-serif;font-size:14px;color:#999;">No products selected</p>
</td>
</tr>
</tbody>
</table>
</div>
<!--[if mso | IE]></td></tr></table><![endif]-->
      `.trim();
    }

    // Calculate column widths - no gap padding, gap applied via CSS
    const colWidth = Math.floor(600 / columns);
    const colPercent = `${100 / columns}%`;
    const mobileColPercent = `${100 / mobileColumns}%`;

    let productHtml = '';

    // Add section title if present
    if (config.sectionTitle) {
      productHtml += `
<!--[if mso | IE]><table align="center" border="0" cellpadding="0" cellspacing="0" role="presentation" style="width:600px;" width="600"><tr><td style="line-height:0;font-size:0;mso-line-height-rule:exactly;"><![endif]-->
<div style="background:${gridBgColor};background-color:${gridBgColor};margin:0px auto;max-width:600px;">
<table align="center" border="0" cellpadding="0" cellspacing="0" role="presentation" style="background:${gridBgColor};background-color:${gridBgColor};width:100%;">
<tbody>
<tr>
<td style="border:none;direction:ltr;font-size:0;padding:0 0 10px 0;text-align:center;">
<h2 style="font-family:'TT Norms Pro', 'Arial', sans-serif;font-size:24px;font-weight:bold;color:${bc().primary};margin:0;padding:0;">${config.sectionTitle}</h2>
</td>
</tr>
</tbody>
</table>
</div>
<!--[if mso | IE]></td></tr></table><![endif]-->
      `;
    }

    // Build all products as inline-block divs
    let allProducts = '';
    const fontFamily = "'TT Norms Pro', 'Arial', sans-serif";

    for (let i = 0; i < products.length; i++) {
      const product = products[i];
      const isPimProduct = !!product.variantSku || !!product.primaryImageUrl;
      const imageUrl = isPimProduct ? product.primaryImageUrl : product.imageUrl;
      const productUrl = product.url || '#';
      const hasDiscount = product.salePrice && product.price && product.salePrice < product.price;

      let priceHtml = '';
      if (fields.showPrice && product.price) {
        if (hasDiscount && fields.showSalePrice) {
          priceHtml = `
            <p style="margin: 5px 0; font-family: ${fontFamily}; font-size: 12px; text-align: center;">
              <span style="text-decoration: line-through; color: #999; margin-right: 4px;">${product.price} ${product.currency || ''}</span>
              <span style="font-weight: bold; color: #c00;">${product.salePrice} ${product.currency || ''}</span>
            </p>
          `;
        } else {
          priceHtml = `<p style="margin: 5px 0; font-family: ${fontFamily}; font-size: 12px; font-weight: bold; color: #001931; text-align: center;">${product.price} ${product.currency || ''}</p>`;
        }
      }

      let metaHtml = '';
      if (fields.showCategory && product.category) {
        metaHtml += `<p style="margin: 0 0 3px; font-family: ${fontFamily}; font-size: 11px; color: #666; text-align: center;">${product.category}</p>`;
      }
      if (fields.showColor && product.colorName) {
        metaHtml += `<p style="margin: 0 0 3px; font-family: ${fontFamily}; font-size: 11px; color: #666; text-align: center;">${product.colorName}</p>`;
      }
      if (fields.showGender && product.gender) {
        metaHtml += `<p style="margin: 0 0 3px; font-family: ${fontFamily}; font-size: 11px; color: #666; text-align: center;">${product.gender}</p>`;
      }
      if (fields.showStock) {
        const stockText = product.inStock ? 'In Stock' : 'Out of Stock';
        const stockColor = product.inStock ? '#2a9d2a' : '#c00';
        metaHtml += `<p style="margin: 0 0 3px; font-family: ${fontFamily}; font-size: 11px; color: ${stockColor}; text-align: center;">${stockText}</p>`;
      }

      const nameHtml = fields.showName && product.name
        ? `<p style="margin: 5px 0; font-family: ${fontFamily}; font-size: 12px; font-weight: 600; color: #001931; text-align: center;">${product.name}</p>`
        : '';

      const productDetailsHtml = (nameHtml || metaHtml || priceHtml) ? `
<div style="padding: 8px 0 0 0;">
${nameHtml}
${metaHtml}
${priceHtml}
</div>
      ` : '';

      // Calculate gap padding: half gap on each side, but not on outer edges
      const gapPadding = productGap > 0 ? `padding: 0 ${productGap / 2}px;` : '';

      allProducts += `
<!--[if mso | IE]><td style="vertical-align:top;width:${colWidth}px;"><![endif]-->
<div class="${moduleId}-col" style="font-size:0;text-align:center;display:inline-block;vertical-align:top;width:${colPercent};${gapPadding}box-sizing:border-box;">
<a href="${productUrl}" target="_blank" style="text-decoration:none;color:inherit;display:block;">
<img alt="${product.name || ''}" src="${imageUrl || ''}" style="border:0;display:block;outline:none;text-decoration:none;height:auto;width:100%;font-size:13px;">
</a>
${productDetailsHtml}
</div>
<!--[if mso | IE]></td><![endif]-->
      `;
    }

    // Wrap in container with responsive CSS
    // Add vertical gap on mobile for 4-product 2x2 layout in spaced mode
    const mobileRowGap = (columns === 4 && productGap > 0) ? `margin-bottom: ${productGap}px;` : '';
    productHtml += `
<style>
@media only screen and (max-width: 600px) {
  .${moduleId}-col { width: ${mobileColPercent} !important; ${mobileRowGap} }
}
</style>
<!--[if mso | IE]><table align="center" border="0" cellpadding="0" cellspacing="0" role="presentation" style="width:600px;" width="600"><tr><td style="line-height:0;font-size:0;mso-line-height-rule:exactly;"><![endif]-->
<div style="background:${gridBgColor};background-color:${gridBgColor};margin:0px auto;max-width:600px;">
<table align="center" border="0" cellpadding="0" cellspacing="0" role="presentation" style="background:${gridBgColor};background-color:${gridBgColor};width:100%;">
<tbody>
<tr>
<td style="border:none;direction:ltr;font-size:0;padding:0;text-align:center;">
<!--[if mso | IE]><table role="presentation" border="0" cellpadding="0" cellspacing="0"><tr><![endif]-->
${allProducts}
<!--[if mso | IE]></tr></table><![endif]-->
</td>
</tr>
</tbody>
</table>
</div>
<!--[if mso | IE]></td></tr></table><![endif]-->
    `;

    return productHtml.trim();
  }

  renderHeroModule(config: Record<string, any>, bgColor: string, textColor: string, padding: string, style: string): string {
    // Universal Hero Banner - supports new config structure
    const backgroundMode = config.backgroundMode || 'color';
    const hasImage = backgroundMode === 'image' && config.heroImage;
    const contentBgColor = config.backgroundColor || bgColor;
    const globalPaddingSize = config.globalPaddingSize || '0px';
    const globalPaddingColor = config.globalPaddingColor || 'transparent';
    const verticalAlign = config.verticalAlign || 'center';
    const contentAlign = config.contentAlign || 'center';

    // Calculate content width based on padding (600px total)
    const paddingNum = parseInt(globalPaddingSize) || 0;
    const contentWidth = 600 - (paddingNum * 2);

    // Build components
    let contentHtml = '';

    // Tags
    if (config.showTags) {
      const tagBgColor = config.tagBgColor || bc().primary;
      const tagTextColor = config.tagTextColor || bc().background;
      const tagFontFamily = config.tagFontFamily || 'Arial, sans-serif';
      contentHtml += `
        <div style="margin-bottom: ${config.tagsMarginBottom || '16px'}; text-align: ${config.tagsAlign || 'center'};">
          <span style="display: inline-block; padding: ${config.tagPadding || '6px 16px'}; background-color: ${tagBgColor}; color: ${tagTextColor}; font-family: ${tagFontFamily}; font-size: ${config.tagFontSize || '12px'}; font-weight: ${config.tagFontWeight || '600'}; text-transform: uppercase; letter-spacing: 1px; border-radius: ${config.tagBorderRadius || '4px'};">
            ${config.tagText || 'NEW'}
          </span>
        </div>
      `;
    }

    // Title
    if (config.showTitle !== false) {
      const titleColor = hasImage && config.showOverlay ? bc().background : (config.titleColor || textColor);
      const titleFontFamily = config.titleFontFamily || 'Arial, sans-serif';
      contentHtml += `
        <h1 style="margin: 0 0 ${config.titleMarginBottom || '16px'} 0; font-family: ${titleFontFamily}; font-size: ${config.titleFontSize || '36px'}; font-weight: ${config.titleFontWeight || '700'}; color: ${titleColor}; line-height: ${config.titleLineHeight || '1.2'}; text-align: ${config.titleTextAlign || 'center'};">
          ${config.titleText || 'Your Headline Here'}
        </h1>
      `;
    }

    // Subtitle
    if (config.showSubtitle !== false) {
      const subtitleColor = hasImage && config.showOverlay ? bc().background : (config.subtitleColor || bc().text);
      const subtitleFontFamily = config.subtitleFontFamily || 'Arial, sans-serif';
      contentHtml += `
        <p style="margin: 0 0 ${config.subtitleMarginBottom || '24px'} 0; font-family: ${subtitleFontFamily}; font-size: ${config.subtitleFontSize || '16px'}; font-weight: ${config.subtitleFontWeight || '400'}; color: ${subtitleColor}; line-height: ${config.subtitleLineHeight || '1.5'}; text-align: ${config.subtitleTextAlign || 'center'};">
          ${config.subtitleText || 'Add your subheadline text here'}
        </p>
      `;
    }

    // Counter using NECIG animated GIF countdown (works in all email clients)
    if (config.showCounter && config.counterEndDate) {
      const counterWidth = config.counterWidth || 400;
      const counterHeight = config.counterHeight || 80;

      // Generate NECIG countdown URL with all parameters
      const necigUrl = generateCountdownUrl({
        time: config.counterEndDate,
        width: counterWidth,
        height: counterHeight,
        bg: (config.counterBgColor || "transparent").replace("#", ""),
        color: (config.counterNumberColor || bc().primary).replace("#", ""),
        labelColor: (config.counterLabelColor || "6B7280").replace("#", ""),
        fontSize: config.counterFontSize || 36,
        font: config.counterFont || "BebasNeue",
        fontWeight: config.counterFontWeight || "normal",
        labelStyle: config.counterLabelStyle || "below",
        labelCase: config.counterLabelCase || "uppercase",
        labelDays: config.counterLabelDays || "DAYS",
        labelHours: config.counterLabelHours || "HOURS",
        labelMinutes: config.counterLabelMin || "MIN",
        labelSeconds: config.counterLabelSec || "SEC",
        tz: config.counterTimezone || "Europe/Ljubljana",
        separator: config.counterSeparator || ":",
        spacing: config.counterSpacing || 0,
        align: "center",
        verticalAlign: "middle",
        showDays: config.counterShowDays !== false,
        showHours: config.counterShowHours !== false,
        showMinutes: config.counterShowMinutes !== false,
        showSeconds: config.counterShowSeconds !== false,
        padNumbers: true,
        minDigits: 2,
        frames: 30,
        frameDelay: 1000,
        expiredText: config.counterExpiredText || "00:00:00:00",
        expiredLabel: config.counterExpiredLabel || "EXPIRED",
      });

      contentHtml += `
        <div style="margin: 0 auto ${config.counterMarginBottom || '24px'} auto; text-align: center;">
          <img src="${necigUrl}" alt="Countdown Timer" width="${counterWidth}" height="${counterHeight}" style="display: block; margin: 0 auto; max-width: 100%; height: auto;" />
        </div>
      `;
    }

    // Primary Button
    if (config.showButton !== false) {
      const buttonBgColor = config.buttonBgColor || bc().primary;
      const buttonTextColor = config.buttonTextColor || bc().background;
      const buttonFontFamily = config.buttonFontFamily || 'Arial, sans-serif';
      const buttonBorderColor = config.buttonBorderColor || buttonBgColor;
      const buttonBorder = `1px solid ${buttonBorderColor}`;
      contentHtml += `
        <div style="margin-top: ${config.buttonMarginTop || '0'}; margin-bottom: ${config.buttonMarginBottom || '0'}; text-align: center;">
          <a href="${config.buttonUrl || '#'}" style="display: inline-block; padding: ${config.buttonPadding || '14px 32px'}; font-family: ${buttonFontFamily}; font-size: ${config.buttonFontSize || '14px'}; font-weight: ${config.buttonFontWeight || '600'}; color: ${buttonTextColor}; background-color: ${buttonBgColor}; border-radius: ${config.buttonBorderRadius || '4px'}; border: ${buttonBorder}; text-transform: ${config.buttonTextTransform || 'uppercase'}; letter-spacing: ${config.buttonLetterSpacing || '1px'}; text-decoration: none;">
            ${config.buttonText || 'Shop Now'}
          </a>
        </div>
      `;
    }

    // Secondary Button
    if (config.showSecondaryButton) {
      const secButtonTextColor = config.secondaryButtonTextColor || bc().primary;
      const secButtonBgColor = config.secondaryButtonBgColor || 'transparent';
      const secButtonFontFamily = config.secondaryButtonFontFamily || 'Arial, sans-serif';
      const secButtonBorder = config.secondaryButtonBorder !== false ? `1px solid ${config.secondaryButtonBorderColor || bc().primary}` : 'none';
      contentHtml += `
        <div style="margin-top: ${config.secondaryButtonMarginTop || '12px'}; text-align: center;">
          <a href="${config.secondaryButtonUrl || '#'}" style="display: inline-block; padding: ${config.secondaryButtonPadding || '14px 32px'}; font-family: ${secButtonFontFamily}; font-size: ${config.secondaryButtonFontSize || '14px'}; font-weight: ${config.secondaryButtonFontWeight || '500'}; color: ${secButtonTextColor}; background-color: ${secButtonBgColor}; border-radius: ${config.secondaryButtonBorderRadius || '4px'}; border: ${secButtonBorder}; text-decoration: none;">
            ${config.secondaryButtonText || 'Learn More'}
          </a>
        </div>
      `;
    }

    // Build hero HTML with proper structure
    const absoluteHeroImage = ensureAbsoluteUrl(config.heroImage);
    const backgroundStyle = hasImage
      ? `background-image: url(${absoluteHeroImage}); background-size: ${config.backgroundSize || 'cover'}; background-position: ${config.imagePosition || 'center center'}; background-repeat: no-repeat;`
      : `background-color: ${contentBgColor};`;

    const overlayHtml = hasImage && config.showOverlay
      ? `<div style="position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: ${config.overlayColor || 'rgba(0,0,0,0.4)'};"></div>`
      : '';

    const verticalAlignStyle = verticalAlign === 'top' ? 'flex-start' : verticalAlign === 'bottom' ? 'flex-end' : 'center';

    // Get mobile padding from config or use proportional fallback
    const mobilePaddingSize = config.globalMobilePaddingSize || '20px';
    const mobilePaddingValue = parseInt(mobilePaddingSize) || 0;

    // Generate unique class name for this specific mobile padding value
    const mobilePaddingClass = `mobile-padding-${mobilePaddingValue}`;

    return `
      <style>
        @media only screen and (max-width: 599px) {
          .${mobilePaddingClass} { padding: ${mobilePaddingValue}px !important; }
        }
      </style>
      <table width="600" cellpadding="0" cellspacing="0" border="0" align="center" style="max-width: 600px; margin: 0 auto; background-color: ${globalPaddingColor};" class="mobile-full-width">
        <tr>
          <td style="padding: ${globalPaddingSize};" class="${mobilePaddingClass}">
            <table width="100%" cellpadding="0" cellspacing="0" border="0" style="${backgroundStyle} min-height: 300px;">
              <tr>
                <td style="padding: 40px 20px; position: relative; vertical-align: ${verticalAlign};" class="hero-content">
                  ${overlayHtml}
                  <div style="position: relative; max-width: ${config.contentMaxWidth || '540px'}; margin: 0 auto; text-align: ${contentAlign};">
                    ${contentHtml}
                  </div>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    `;
  }

  renderTextModule(config: Record<string, any>, bgColor: string, textColor: string, padding: string, alignment: string, style: string): string {
    const fontSize = config.textSize || config.fontSize || '16px';
    const lineHeight = config.lineHeight || '1.6';
    const content = config.content || '';
    const contentBgColor = config.contentBgColor || bgColor;
    const contentTextColor = config.contentTextColor || textColor;
    const textPosition = config.textPosition || alignment || 'left';
    const paddingTop = config.desktopPaddingTop || '20px';
    const paddingRight = config.desktopPaddingRight || '0px';
    const paddingBottom = config.desktopPaddingBottom || '20px';
    const paddingLeft = config.desktopPaddingLeft || '0px';
    const mobilePaddingTop = config.mobilePaddingTop || '16px';
    const mobilePaddingRight = config.mobilePaddingRight || '0px';
    const mobilePaddingBottom = config.mobilePaddingBottom || '16px';
    const mobilePaddingLeft = config.mobilePaddingLeft || '0px';

    // Helper to build inner content
    const desktopPaddingStyle = `padding-top: ${paddingTop}; padding-right: ${paddingRight}; padding-bottom: ${paddingBottom}; padding-left: ${paddingLeft};`;
    const buildContent = (innerBg: string, innerText: string, extraStyles: string = '') => {
      return `
        <!--[if mso]>
        <table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0" border="0" style="width: 600px;">
          <tr>
            <td>
        <![endif]-->
        <table width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width: 600px; margin: 0 auto; background-color: ${innerBg};" class="mobile-full-width">
          <tr>
            <td style="${desktopPaddingStyle} text-align: ${textPosition}; color: ${innerText}; font-size: ${fontSize}; line-height: ${lineHeight}; ${extraStyles}" class="mobile-text-padding" data-mobile-padding-top="${mobilePaddingTop}" data-mobile-padding-right="${mobilePaddingRight}" data-mobile-padding-bottom="${mobilePaddingBottom}" data-mobile-padding-left="${mobilePaddingLeft}">
              ${content}
            </td>
          </tr>
        </table>
        <!--[if mso]>
            </td>
          </tr>
        </table>
        <![endif]-->
      `;
    };

    switch (style) {
      case 'featured':
        return `
          <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: ${bgColor};">
            <tr>
              <td align="center">
                <!--[if mso]>
                <table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0" border="0" style="width: 600px;">
                  <tr>
                    <td style="${desktopPaddingStyle}">
                <![endif]-->
                <table width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width: 600px; margin: 0 auto;" class="mobile-full-width">
                  <tr>
                    <td style="${desktopPaddingStyle}" class="mobile-text-padding">
                      <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: ${contentBgColor}; border-radius: 8px;">
                        <tr>
                          <td style="padding: 32px; text-align: ${textPosition}; color: ${contentTextColor}; font-size: ${fontSize}; line-height: ${lineHeight};">
                            ${content}
                          </td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                </table>
                <!--[if mso]>
                    </td>
                  </tr>
                </table>
                <![endif]-->
              </td>
            </tr>
          </table>
        `;

      case 'quote':
        return `
          <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: ${bgColor};">
            <tr>
              <td align="center">
                <!--[if mso]>
                <table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0" border="0" style="width: 600px;">
                  <tr>
                    <td style="${desktopPaddingStyle}">
                <![endif]-->
                <table width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width: 600px; margin: 0 auto; background-color: ${contentBgColor};" class="mobile-full-width">
                  <tr>
                    <td style="${desktopPaddingStyle}" class="mobile-text-padding">
                      <table width="100%" cellpadding="0" cellspacing="0" border="0">
                        <tr>
                          <td style="border-left: 4px solid ${contentTextColor}; padding-left: 24px; text-align: ${textPosition}; color: ${contentTextColor}; font-size: 20px; font-style: italic; line-height: 1.5;">
                            ${content}
                          </td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                </table>
                <!--[if mso]>
                    </td>
                  </tr>
                </table>
                <![endif]-->
              </td>
            </tr>
          </table>
        `;

      case 'callout':
        return `
          <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: ${bgColor};">
            <tr>
              <td align="center">
                <!--[if mso]>
                <table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0" border="0" style="width: 600px;">
                  <tr>
                    <td style="${desktopPaddingStyle}">
                <![endif]-->
                <table width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width: 600px; margin: 0 auto;" class="mobile-full-width">
                  <tr>
                    <td style="${desktopPaddingStyle}" class="mobile-text-padding">
                      <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: ${contentBgColor || '#fff3cd'}; border: 1px solid ${contentTextColor || '#ffc107'}; border-radius: 8px;">
                        <tr>
                          <td style="padding: 24px; text-align: ${textPosition}; color: ${contentTextColor || '#856404'}; font-size: ${fontSize}; line-height: ${lineHeight};">
                            <strong style="display: block; margin-bottom: 8px;">📣 Important</strong>
                            ${content}
                          </td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                </table>
                <!--[if mso]>
                    </td>
                  </tr>
                </table>
                <![endif]-->
              </td>
            </tr>
          </table>
        `;

      case 'simple':
      default:
        return `
          <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: ${bgColor};">
            <tr>
              <td align="center">
                <!--[if mso]>
                <table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0" border="0" style="width: 600px;">
                  <tr>
                    <td>
                <![endif]-->
                <table width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width: 600px; margin: 0 auto; background-color: ${contentBgColor};" class="mobile-full-width">
                  <tr>
                    <td style="${desktopPaddingStyle} text-align: ${textPosition}; color: ${contentTextColor}; font-size: ${fontSize}; line-height: ${lineHeight};" class="mobile-text-padding">
                      ${content}
                    </td>
                  </tr>
                </table>
                <!--[if mso]>
                    </td>
                  </tr>
                </table>
                <![endif]-->
              </td>
            </tr>
          </table>
        `;
    }
  }

  renderButtonModule(config: Record<string, any>, bgColor: string, padding: string, alignment: string, style: string): string {
    const buttonColor = config.buttonColor || bc().primary;
    const buttonTextColor = config.buttonTextColor || bc().background;
    const borderRadius = config.borderRadius || '4px';
    const buttonText = config.text || 'Click Here';
    const url = config.url || '#';
    const fullWidth = config.fullWidth ? 'block' : 'inline-block';
    const moduleBgColor = config.moduleBgColor || bgColor;
    const fontFamily = config.fontFamily || 'TTNormsProMedium, Arial, sans-serif';
    const fontSize = config.fontSize || '14px';

    const buttonPaddingTop = config.buttonPaddingTop || '14px';
    const buttonPaddingRight = config.buttonPaddingRight || '32px';
    const buttonPaddingBottom = config.buttonPaddingBottom || '14px';
    const buttonPaddingLeft = config.buttonPaddingLeft || '32px';
    const buttonPadding = `${buttonPaddingTop} ${buttonPaddingRight} ${buttonPaddingBottom} ${buttonPaddingLeft}`;

    const containerPaddingTop = config.containerPaddingTop || '20px';
    const containerPaddingRight = config.containerPaddingRight || '20px';
    const containerPaddingBottom = config.containerPaddingBottom || '20px';
    const containerPaddingLeft = config.containerPaddingLeft || '20px';
    const containerPadding = `padding-top: ${containerPaddingTop}; padding-right: ${containerPaddingRight}; padding-bottom: ${containerPaddingBottom}; padding-left: ${containerPaddingLeft};`;

    return `
      <table width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr>
          <td align="center">
            <!--[if mso]>
            <table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0" border="0" style="width: 600px;">
              <tr>
                <td style="background-color: ${moduleBgColor};">
            <![endif]-->
            <table width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width: 600px; margin: 0 auto; background-color: ${moduleBgColor};" class="mobile-full-width">
              <tr>
                <td style="${containerPadding} text-align: ${alignment};" class="button-td mobile-center">
                  <a href="${url}" class="button-a" style="display: ${fullWidth}; background-color: ${buttonColor}; color: ${buttonTextColor}; padding: ${buttonPadding}; text-decoration: none; border-radius: ${borderRadius}; font-weight: 600; text-align: center; font-family: ${fontFamily}; font-size: ${fontSize};">
                    ${buttonText}
                  </a>
                </td>
              </tr>
            </table>
            <!--[if mso]>
                </td>
              </tr>
            </table>
            <![endif]-->
          </td>
        </tr>
      </table>
    `;
  }

  renderImageModule(config: Record<string, any>, bgColor: string, padding: string, alignment: string, style: string): string {
    const imgWidthNum = parseInt(config.imageWidth) || 100;
    const desktopHeight = parseInt(config.desktopHeight) || 400;
    const mobileHeight = parseInt(config.mobileHeight) || 300;
    const imgAlignment = config.imageAlignment || alignment || 'center';
    const imgPosition = config.imagePosition || 'center';
    const imgAlt = config.imageAlt || config.imageAltText || '';
    const imgLink = config.linkUrl || config.imageLinkUrl || '';
    const imageUrl = ensureAbsoluteUrl(config.imageUrl) || 'https://placehold.co/600x400/e5e7eb/9ca3af?text=Image';
    const paddingTop = config.paddingTop !== undefined ? config.paddingTop : '20';
    const paddingRight = config.paddingRight !== undefined ? config.paddingRight : '20';
    const paddingBottom = config.paddingBottom !== undefined ? config.paddingBottom : '20';
    const paddingLeft = config.paddingLeft !== undefined ? config.paddingLeft : '20';
    const mobilePaddingTop = config.mobilePaddingTop !== undefined ? config.mobilePaddingTop : '10';
    const mobilePaddingRight = config.mobilePaddingRight !== undefined ? config.mobilePaddingRight : '10';
    const mobilePaddingBottom = config.mobilePaddingBottom !== undefined ? config.mobilePaddingBottom : '10';
    const mobilePaddingLeft = config.mobilePaddingLeft !== undefined ? config.mobilePaddingLeft : '10';
    const containerPadding = `padding-top: ${paddingTop}px; padding-right: ${paddingRight}px; padding-bottom: ${paddingBottom}px; padding-left: ${paddingLeft}px;`;
    const moduleId = `img-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

    const alignmentMap: Record<string, string> = {
      left: 'left',
      center: 'center',
      right: 'right'
    };

    const imageTag = `<img src="${imageUrl}" alt="${imgAlt}" style="width: 100%; height: ${desktopHeight}px; object-fit: cover; object-position: ${imgPosition}; display: block;" class="mobile-image" />`;
    const linkedImage = imgLink ? `<a href="${imgLink}" style="display: block; text-decoration: none;">${imageTag}</a>` : imageTag;

    const widthPx = Math.round((imgWidthNum / 100) * 600);

    return `
      <table width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr>
          <td align="center">
            <!--[if mso]>
            <table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0" border="0" style="width: 600px;">
              <tr>
                <td style="background-color: ${bgColor};">
            <![endif]-->
            <table width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width: 600px; margin: 0 auto; background-color: ${bgColor};" class="mobile-full-width">
              <tr>
                <td style="${containerPadding} text-align: ${alignmentMap[imgAlignment] || 'center'};" class="${moduleId}-container">
                  <div style="width: ${imgWidthNum}%; max-width: ${widthPx}px; display: inline-block; overflow: hidden;">
                    ${linkedImage}
                  </div>
                </td>
              </tr>
            </table>
            <!--[if mso]>
                </td>
              </tr>
            </table>
            <![endif]-->
          </td>
        </tr>
      </table>
      <style>
        @media only screen and (max-width: 600px) {
          .mobile-image { height: ${mobileHeight}px !important; }
          .${moduleId}-container { padding: ${mobilePaddingTop}px ${mobilePaddingRight}px ${mobilePaddingBottom}px ${mobilePaddingLeft}px !important; }
        }
      </style>
    `;
  }

  renderCountdownModule(config: Record<string, any>, bgColor: string, padding: string, alignment: string): string {
    const targetTime = config.targetTime;
    if (!targetTime) {
      return `
        <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: ${bgColor};">
          <tr>
            <td style="padding: ${padding}; text-align: center; color: #666;">
              <p>Set a target date/time for the countdown</p>
            </td>
          </tr>
        </table>
      `;
    }

    const countdownUrl = generateCountdownUrl({
      time: targetTime,
      width: config.width || 600,
      height: config.height || 120,
      bg: (config.bg || config.bgColor || "000000").replace("#", ""),
      color: (config.color || config.textColor || "ffffff").replace("#", ""),
      labelColor: (config.labelColor || "").replace("#", "") || undefined,
      separatorColor: (config.separatorColor || "").replace("#", "") || undefined,
      fontSize: config.fontSize || 48,
      font: config.font || "BebasNeue",
      fontWeight: config.fontWeight || "normal",
      labelFontSize: config.labelFontSize,
      labelFont: config.labelFont,
      labelStyle: config.labelStyle || "below",
      labelCase: config.labelCase || "uppercase",
      labels: config.labels || "Days,Hrs,Mins,Secs",
      labelDays: config.labelDays,
      labelHours: config.labelHours,
      labelMinutes: config.labelMinutes,
      labelSeconds: config.labelSeconds,
      tz: config.tz || config.timezone || "Europe/Ljubljana",
      separator: config.separator || ":",
      separatorFont: config.separatorFont,
      spacing: config.spacing || 0,
      paddingX: config.paddingX || 0,
      paddingY: config.paddingY || 0,
      align: config.align || "center",
      verticalAlign: config.verticalAlign || "middle",
      labelGap: config.labelGap || 5,
      showDays: config.showDays !== false,
      showHours: config.showHours !== false,
      showMinutes: config.showMinutes !== false,
      showSeconds: config.showSeconds !== false,
      padNumbers: config.padNumbers !== false,
      minDigits: config.minDigits || 2,
      frames: config.frames || 30,
      frameDelay: config.frameDelay || 1000,
      shadowColor: (config.shadowColor || "").replace("#", "") || undefined,
      shadowBlur: config.shadowBlur || 0,
      shadowOffsetX: config.shadowOffsetX || 0,
      shadowOffsetY: config.shadowOffsetY || 0,
      expiredText: config.expiredText || "00:00:00:00",
      expiredLabel: config.expiredLabel || "EXPIRED",
    });

    const linkUrl = config.linkUrl;
    const width = config.width || 600;
    const height = config.height || 120;
    const moduleId = `countdown-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

    const imageTag = `<img src="${countdownUrl}" alt="Countdown Timer" width="${width}" height="${height}" style="display: block; width: 100%; max-width: ${width}px; height: auto;" class="${moduleId}-img" />`;
    const linkedImage = linkUrl ? `<a href="${linkUrl}" style="display: block; text-decoration: none;">${imageTag}</a>` : imageTag;

    return `
      <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: ${bgColor};">
        <tr>
          <td align="${alignment}" style="padding: ${padding};">
            <!--[if mso]>
            <table role="presentation" width="${width}" align="${alignment}" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td>
            <![endif]-->
            <div style="max-width: ${width}px; margin: 0 auto;">
              ${linkedImage}
            </div>
            <!--[if mso]>
                </td>
              </tr>
            </table>
            <![endif]-->
          </td>
        </tr>
      </table>
      <style>
        @media only screen and (max-width: 600px) {
          .${moduleId}-img { width: 100% !important; height: auto !important; }
        }
      </style>
    `;
  }
}

export const emailBuilderService = new EmailBuilderService();
