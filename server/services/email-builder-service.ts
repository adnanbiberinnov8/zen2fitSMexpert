import { nanoid } from "nanoid";
import { EmailModuleModel } from "../models/EmailModule.js";
import { EmailTemplateModel } from "../models/EmailTemplate.js";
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

class EmailBuilderService {
  async createModule(data: InsertEmailModule): Promise<EmailModule> {
    const module = new EmailModuleModel({
      _id: nanoid(),
      ...data,
      htmlTemplate: data.htmlTemplate || this.getDefaultHtmlTemplate(data.type, data.config || {}),
    });
    return await module.save();
  }

  async getModules(): Promise<EmailModule[]> {
    const modules = await EmailModuleModel.find().sort({ created_at: -1 }).lean();
    // If no modules exist, try seeding defaults
    if (modules.length === 0) {
      await this.seedDefaultModules();
      return EmailModuleModel.find().sort({ created_at: -1 }).lean();
    }
    return modules;
  }

  async getModulesByType(type: ModuleType): Promise<EmailModule[]> {
    return await EmailModuleModel.find({ type }).sort({ created_at: -1 }).lean();
  }

  async getModuleById(id: string): Promise<EmailModule | null> {
    return await EmailModuleModel.findById(id).lean();
  }

  async updateModule(id: string, data: Partial<InsertEmailModule>): Promise<EmailModule | null> {
    return await EmailModuleModel.findByIdAndUpdate(
      id,
      { ...data, updated_at: new Date() },
      { new: true }
    ).lean();
  }

  async deleteModule(id: string): Promise<boolean> {
    const result = await EmailModuleModel.findByIdAndDelete(id);
    return !!result;
  }

  async setModuleAsDefault(id: string): Promise<EmailModule | null> {
    const module = await EmailModuleModel.findById(id);
    if (!module) return null;
    
    // Unset isDefault for all other modules of the same type
    await EmailModuleModel.updateMany(
      { type: module.type, _id: { $ne: id } },
      { isDefault: false }
    );
    
    // Set this module as default
    module.isDefault = true;
    await module.save();
    
    return module.toObject() as EmailModule;
  }

  async createTemplate(data: InsertEmailTemplate): Promise<EmailTemplate> {
    const template = new EmailTemplateModel({
      _id: nanoid(),
      ...data,
      globalConfig: {
        backgroundColor: data.globalConfig?.backgroundColor || "#ffffff",
        contentWidth: data.globalConfig?.contentWidth || "600px",
        fontFamily: data.globalConfig?.fontFamily || "Arial, sans-serif",
      },
    });
    return await template.save();
  }

  async getTemplates(): Promise<EmailTemplate[]> {
    return await EmailTemplateModel.find().sort({ created_at: -1 }).lean();
  }

  async getTemplateById(id: string): Promise<EmailTemplate | null> {
    return await EmailTemplateModel.findById(id).lean();
  }

  async updateTemplate(id: string, data: Partial<InsertEmailTemplate>): Promise<EmailTemplate | null> {
    return await EmailTemplateModel.findByIdAndUpdate(
      id,
      { ...data, updated_at: new Date() },
      { new: true }
    ).lean();
  }

  async deleteTemplate(id: string): Promise<boolean> {
    const result = await EmailTemplateModel.findByIdAndDelete(id);
    return !!result;
  }

  async duplicateTemplate(id: string): Promise<EmailTemplate | null> {
    const original = await EmailTemplateModel.findById(id).lean();
    if (!original) return null;

    const duplicate = new EmailTemplateModel({
      _id: nanoid(),
      name: `${original.name} (Copy)`,
      description: original.description,
      subject: original.subject,
      preheader: original.preheader,
      modules: original.modules.map(m => ({
        ...m,
        instanceId: nanoid(),
      })),
      globalConfig: original.globalConfig,
      utmConfig: original.utmConfig,
      status: "draft",
    });
    return await duplicate.save();
  }

  // Detach a language version - creates independent copy of modules for that language
  async detachLanguageVersion(templateId: string, language: string): Promise<EmailTemplate | null> {
    const template = await EmailTemplateModel.findById(templateId);
    if (!template) return null;

    // Get current modules (use language-specific if exists, otherwise use default)
    const languageVersions = template.languageVersions as Map<string, any> || new Map();
    const existingVersion = languageVersions.get(language);
    
    // Copy current modules to this language with new instance IDs
    const modulesToCopy = existingVersion?.modules || template.modules;
    const copiedModules = modulesToCopy.map((m: any) => ({
      moduleId: m.moduleId,
      instanceId: nanoid(),
      config: { ...m.config },
      order: m.order,
    }));

    // Set this language as detached with its own modules
    languageVersions.set(language, {
      modules: copiedModules,
      subject: existingVersion?.subject || template.subject,
      preheader: existingVersion?.preheader || template.preheader,
      isDetached: true,
    });

    template.languageVersions = languageVersions;
    await template.save();
    return template.toObject();
  }

  // Attach a language version back - removes independent copy, uses default modules
  async attachLanguageVersion(templateId: string, language: string): Promise<EmailTemplate | null> {
    const template = await EmailTemplateModel.findById(templateId);
    if (!template) return null;

    const languageVersions = template.languageVersions as Map<string, any> || new Map();
    
    // Remove the detached version for this language
    if (languageVersions.has(language)) {
      languageVersions.delete(language);
    }

    template.languageVersions = languageVersions;
    await template.save();
    return template.toObject();
  }

  // Update modules for a specific language version
  async updateLanguageModules(templateId: string, language: string, modules: any[], subject?: string, preheader?: string): Promise<EmailTemplate | null> {
    // First check if the language version is detached
    const template = await EmailTemplateModel.findById(templateId).lean();
    if (!template) return null;

    const languageVersions = template.languageVersions as Record<string, any> || {};
    const existingVersion = languageVersions[language];

    if (!existingVersion?.isDetached) {
      throw new Error("Language version is not detached. Detach it first to edit independently.");
    }

    console.log(`[updateLanguageModules] Saving ${modules.length} modules for ${language}`);
    console.log(`[updateLanguageModules] Module instanceIds:`, modules.map(m => m.instanceId));

    // Build the update object for the language version
    const updateFields: Record<string, any> = {
      [`languageVersions.${language}.modules`]: modules,
      updated_at: new Date()
    };
    
    if (subject !== undefined) {
      updateFields[`languageVersions.${language}.subject`] = subject;
    }
    if (preheader !== undefined) {
      updateFields[`languageVersions.${language}.preheader`] = preheader;
    }

    // Use findByIdAndUpdate with $set to directly update the nested Map fields
    // This bypasses Mongoose's save() which has issues with Map + nested schema validation
    const updatedTemplate = await EmailTemplateModel.findByIdAndUpdate(
      templateId,
      { $set: updateFields },
      { new: true }
    ).lean();

    if (updatedTemplate) {
      const savedVersion = (updatedTemplate.languageVersions as Record<string, any>)?.[language];
      console.log(`[updateLanguageModules] Saved. langVersion now has ${savedVersion?.modules?.length} modules`);
    }

    return updatedTemplate;
  }

  getDummyProducts() {
    return dummyProducts;
  }

  async getTemplateLinks(templateId: string): Promise<{ linkId: string; linkUrl: string; linkLabel: string; }[]> {
    const template = await EmailTemplateModel.findById(templateId).lean();
    if (!template) throw new Error("Template not found");

    const moduleIds = Array.from(new Set(template.modules.map(m => m.moduleId)));
    const modules = await EmailModuleModel.find({ _id: { $in: moduleIds } }).lean();
    const moduleMap = new Map(modules.map(m => [m._id, m]));

    return this.extractLinksFromModules(template.modules, moduleMap);
  }

  async renderTemplate(templateId: string, context?: Record<string, any>, language?: string): Promise<string> {
    const template = await EmailTemplateModel.findById(templateId).lean();
    if (!template) throw new Error("Template not found");

    const selectedLang = language || "sl";
    
    // Check if language is detached and has its own modules
    const languageVersion = template.languageVersions?.[selectedLang];
    const useLanguageModules = languageVersion?.isDetached && languageVersion.modules?.length > 0;
    const templateModules = useLanguageModules ? languageVersion.modules : template.modules;

    const moduleIds = Array.from(new Set(templateModules.map((m: any) => m.moduleId)));
    const modules = await EmailModuleModel.find({ _id: { $in: moduleIds } }).lean();
    const moduleMap = new Map(modules.map(m => [m._id, m]));

    let bodyHtml = "";
    const sortedModules = [...templateModules].sort((a: any, b: any) => a.order - b.order);

    for (const templateModule of sortedModules) {
      const module = moduleMap.get((templateModule as any).moduleId);
      if (!module) continue;

      const mergedConfig = { ...module.config, ...(templateModule as any).config };
      
      // Use language-specific HTML from module if available
      let templateToUse = module.htmlTemplate;
      const langContent = module.languages && (module.languages as any)[selectedLang]?.htmlTemplate;
      const slLangContent = module.languages && (module.languages as any)["sl"]?.htmlTemplate;
      
      if (langContent) {
        templateToUse = langContent;
      } else if (slLangContent) {
        templateToUse = slLangContent;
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
    const moduleIds = Array.from(new Set(templateData.modules.map(m => m.moduleId)));
    const modules = await EmailModuleModel.find({ _id: { $in: moduleIds } }).lean();
    const moduleMap = new Map(modules.map(m => [String(m._id), m]));
    const selectedLang = templateData.language || "sl";

    let bodyHtml = "";
    const sortedModules = [...templateData.modules].sort((a, b) => a.order - b.order);

    for (const templateModule of sortedModules) {
      const module = moduleMap.get(String(templateModule.moduleId));
      if (!module) continue;

      const mergedConfig = { ...module.config, ...templateModule.config };
      
      // For global modules (header/footer), use language-specific HTML from languages field
      // For other modules, use htmlTemplate field with language fallback
      let templateToUse = module.htmlTemplate;
      const langContent = module.languages && (module.languages as any)[selectedLang]?.htmlTemplate;
      const slLangContent = module.languages && (module.languages as any)["sl"]?.htmlTemplate;
      
      if (langContent) {
        // Use language-specific content if available
        templateToUse = langContent;
      } else if (slLangContent) {
        // Fall back to SL language content
        templateToUse = slLangContent;
      }
      // Otherwise use main htmlTemplate field (legacy/default)
      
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
    for (const [key, value] of Object.entries(config)) {
      const regex = new RegExp(`\\{\\{\\s*${key}\\s*\\}\\}`, 'g');
      result = result.replace(regex, String(value || ''));
    }
    return result;
  }

  getDefaultHtmlTemplate(type: ModuleType, config: Record<string, any>): string {
    const bgColor = config.backgroundColor || "#ffffff";
    const textColor = config.textColor || "#333333";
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
    // Wait for mongoose connection to be ready
    const mongoose = (await import("mongoose")).default;
    const CONNECTED = 1;
    if (mongoose.connection.readyState as number !== CONNECTED) {
      // Connection not ready, wait up to 10 seconds
      let attempts = 0;
      while ((mongoose.connection.readyState as number) !== CONNECTED && attempts < 20) {
        await new Promise(resolve => setTimeout(resolve, 500));
        attempts++;
      }
      if ((mongoose.connection.readyState as number) !== CONNECTED) {
        console.log("MongoDB not ready for email module seeding, will retry on first access");
        return;
      }
    }
    
    const existingModules = await EmailModuleModel.find({ isDefault: true }).lean();
    const existingTypes = new Set(existingModules.map(m => m.type));

    const defaultModules: InsertEmailModule[] = [
      {
        name: "TOM TAILOR Header",
        type: "header",
        description: "Logo header with centered branding",
        config: {
          backgroundColor: "#fffffe",
          logoUrl: "https://e.hypermatic.com/e98f109a6001333f2853c43caff7b1c1.png",
          logoWidth: "150px",
          logoAlt: "TOM TAILOR",
          logoLinkUrl: "https://www.tom-tailor.store/{{country}}",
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
      },
      {
        name: "TOM TAILOR Footer",
        type: "footer",
        description: "Professional footer with contact info, legal links, and unsubscribe",
        config: {
          backgroundColor: "#001931",
          textColor: "#ffffff",
          contactText: "Pentru informații suplimentare sau întrebări, vă rugăm să folosiți datele de contact de mai jos.",
          contactEmail: "cris@tom-tailor.store",
          contactPhone: "+40 (727) 837 616",
          termsUrl: "https://www.tom-tailor.store/{{country}}/mentiuni-legale/termeni-si-conditii",
          termsText: "Termeni și condiții de utilizare a magazinului online",
          privacyUrl: "https://www.tom-tailor.store/{{country}}/mentiuni-legale/prelucrarea-datelor",
          privacyText: "Prelucrarea datelor cu caracter personal și GDPR",
          loyaltyUrl: "https://www.tom-tailor.store/{{country}}/mentiuni-legale/termenii-clubului",
          loyaltyText: "Termenii clubului de loialitate",
          consentText: "Ați primit acest e-mail deoarece v-ați dat consimțământul să primiți notificări Tom Tailor despre noutăți, promoții speciale și beneficii ale clubului de fidelitate.",
          companyName: "TOM TAILOR RETAIL RO SRL",
          companyAddress: "B-dul. Iuliu Maniu, nr.7, corp Z, parter, birou 1, sector 6, 061072 - București, Romania",
          footerLogoUrl: "https://e.hypermatic.com/1b497fe34d6f957799bc02acf8c0fde1.png",
          footerLogoWidth: 111,
          footerLogoLinkUrl: "https://www.tom-tailor.store/{{country}}",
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
      },
      {
        name: "Countdown Timer",
        type: "countdown",
        description: "Animated GIF countdown timer for sale endings and events",
        config: {
          targetTime: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
          timezone: "Europe/Ljubljana",
          width: 500,
          height: 80,
          bgColor: "#ffffff",
          numberColor: "#000000",
          labelColor: "#666666",
          fontFamily: "Arial",
          labelDays: "days",
          labelHours: "hours",
          labelMinutes: "min",
          labelSeconds: "sec",
          showLabels: true,
          backgroundColor: "#ffffff",
          alignment: "center",
          padding: "20px",
        },
        htmlTemplate: "",
        isDefault: true,
      },
    ];

    let seededCount = 0;
    for (const moduleData of defaultModules) {
      if (!existingTypes.has(moduleData.type)) {
        await this.createModule(moduleData);
        seededCount++;
        console.log(`✅ Seeded missing module type: ${moduleData.type}`);
      }
    }
    if (seededCount > 0) {
      console.log(`✅ Seeded ${seededCount} new email modules`);
    }
  }

  renderHeaderModule(config: Record<string, any>, bgColor: string): string {
    const logoUrl = config.logoUrl || 'https://e.hypermatic.com/e98f109a6001333f2853c43caff7b1c1.png';
    const logoWidthRaw = config.logoWidth || '150px';
    const logoWidth = parseInt(logoWidthRaw.replace('px', '')) || 150;
    const logoAlt = config.logoAlt || '';
    const logoLink = config.logoLinkUrl || config.logoLink || '#';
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

  renderFooterModule(config: Record<string, any>): string {
    const bgColor = config.backgroundColor || '#001931';
    const textColor = config.textColor || '#ffffff';
    const fontFamily = "'TT Norms Pro', 'Arial', sans-serif";
    const contactText = config.contactText || 'Pentru informații suplimentare sau întrebări, vă rugăm să folosiți datele de contact de mai jos.';
    const email = config.contactEmail || config.email || 'cris@tom-tailor.store';
    const phone = config.contactPhone || config.phone || '+40 (727) 837 616';
    const termsUrl = config.termsUrl || '#';
    const termsText = config.termsText || 'Termeni și condiții de utilizare a magazinului online';
    const privacyUrl = config.privacyUrl || '#';
    const privacyText = config.privacyText || 'Prelucrarea datelor cu caracter personal și GDPR';
    const loyaltyUrl = config.loyaltyUrl || '#';
    const loyaltyText = config.loyaltyText || 'Termenii clubului de loialitate';
    const consentText = config.consentText || 'Ați primit acest e-mail deoarece v-ați dat consimțământul să primiți notificări Tom Tailor despre noutăți, promoții speciale și beneficii ale clubului de fidelitate.';
    const companyName = config.companyName || 'TOM TAILOR RETAIL RO SRL';
    const companyAddress = config.companyAddress || 'B-dul. Iuliu Maniu, nr.7, corp Z, parter, birou 1, sector 6, 061072 - București, Romania';
    const fullAddress = `${companyName}, ${companyAddress}`;
    const logoUrl = config.footerLogoUrl || 'https://e.hypermatic.com/1b497fe34d6f957799bc02acf8c0fde1.png';
    const logoWidth = config.footerLogoWidth || 111;
    const logoLink = config.footerLogoLinkUrl || config.logoLink || '#';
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
    const gridBgColor = config.backgroundColor || '#e8e9ed';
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
<h2 style="font-family:'TT Norms Pro', 'Arial', sans-serif;font-size:24px;font-weight:bold;color:#001931;margin:0;padding:0;">${config.sectionTitle}</h2>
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
      const tagBgColor = config.tagBgColor || '#1E3A5F';
      const tagTextColor = config.tagTextColor || '#ffffff';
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
      const titleColor = hasImage && config.showOverlay ? '#ffffff' : (config.titleColor || textColor);
      const titleFontFamily = config.titleFontFamily || 'Arial, sans-serif';
      contentHtml += `
        <h1 style="margin: 0 0 ${config.titleMarginBottom || '16px'} 0; font-family: ${titleFontFamily}; font-size: ${config.titleFontSize || '36px'}; font-weight: ${config.titleFontWeight || '700'}; color: ${titleColor}; line-height: ${config.titleLineHeight || '1.2'}; text-align: ${config.titleTextAlign || 'center'};">
          ${config.titleText || 'Your Headline Here'}
        </h1>
      `;
    }
    
    // Subtitle
    if (config.showSubtitle !== false) {
      const subtitleColor = hasImage && config.showOverlay ? '#ffffff' : (config.subtitleColor || '#4B5563');
      const subtitleFontFamily = config.subtitleFontFamily || 'Arial, sans-serif';
      contentHtml += `
        <p style="margin: 0 0 ${config.subtitleMarginBottom || '24px'} 0; font-family: ${subtitleFontFamily}; font-size: ${config.subtitleFontSize || '16px'}; font-weight: ${config.subtitleFontWeight || '400'}; color: ${subtitleColor}; line-height: ${config.subtitleLineHeight || '1.5'}; text-align: ${config.subtitleTextAlign || 'center'};">
          ${config.subtitleText || 'Add your subheadline text here'}
        </p>
      `;
    }
    
    // Counter with Sendtric countdown (works in all email clients)
    if (config.showCounter) {
      const counterEndDate = config.counterEndDate || '';
      const sendtricTimerUrl = config.sendtricTimerUrl || '';
      
      if (counterEndDate) {
        const endDate = new Date(counterEndDate);
        const unixTimestamp = Math.floor(endDate.getTime() / 1000);
        const counterId = `cd_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        
        // Colors
        const numberColor = config.counterNumberColor || '#1E3A5F';
        const labelColor = config.counterLabelColor || '#6B7280';
        const boxBgColor = config.counterUnitBgColor || '#f5f5f5';
        
        // Labels
        const dayLabel = config.counterLabelDays || 'DAYS';
        const hourLabel = config.counterLabelHours || 'HOURS';
        const minLabel = config.counterLabelMin || 'MIN';
        const secLabel = config.counterLabelSec || 'SEC';
        
        // Build image URL for email clients (fallback)
        const imgUrl = `/api/countdown?to=${unixTimestamp}&fg=${numberColor.replace('#', '')}&lc=${labelColor.replace('#', '')}&boxBg=${boxBgColor.replace('#', '')}&day=${encodeURIComponent(dayLabel)}&hour=${encodeURIComponent(hourLabel)}&min=${encodeURIComponent(minLabel)}&sec=${encodeURIComponent(secLabel)}`;
        
        // Live HTML countdown (works in browsers, preview, "view in browser" links)
        contentHtml += `
          <div id="${counterId}" style="margin: 0 auto ${config.counterMarginBottom || '24px'} auto; text-align: center;">
            <table cellpadding="0" cellspacing="0" border="0" style="margin: 0 auto;" class="countdown-table">
              <tr>
                <td style="padding: 0 4px;">
                  <div style="background-color: ${boxBgColor}; padding: 12px 16px; border-radius: 8px; text-align: center; min-width: 50px;" class="countdown-box">
                    <div id="${counterId}_days" style="font-family: Arial, sans-serif; font-size: 28px; font-weight: 700; color: ${numberColor};" class="countdown-number">00</div>
                    <div style="font-family: Arial, sans-serif; font-size: 10px; color: ${labelColor}; text-transform: uppercase;" class="countdown-label">${dayLabel}</div>
                  </div>
                </td>
                <td style="padding: 0 4px;">
                  <div style="background-color: ${boxBgColor}; padding: 12px 16px; border-radius: 8px; text-align: center; min-width: 50px;" class="countdown-box">
                    <div id="${counterId}_hours" style="font-family: Arial, sans-serif; font-size: 28px; font-weight: 700; color: ${numberColor};" class="countdown-number">00</div>
                    <div style="font-family: Arial, sans-serif; font-size: 10px; color: ${labelColor}; text-transform: uppercase;" class="countdown-label">${hourLabel}</div>
                  </div>
                </td>
                <td style="padding: 0 4px;">
                  <div style="background-color: ${boxBgColor}; padding: 12px 16px; border-radius: 8px; text-align: center; min-width: 50px;" class="countdown-box">
                    <div id="${counterId}_min" style="font-family: Arial, sans-serif; font-size: 28px; font-weight: 700; color: ${numberColor};" class="countdown-number">00</div>
                    <div style="font-family: Arial, sans-serif; font-size: 10px; color: ${labelColor}; text-transform: uppercase;" class="countdown-label">${minLabel}</div>
                  </div>
                </td>
                <td style="padding: 0 4px;">
                  <div style="background-color: ${boxBgColor}; padding: 12px 16px; border-radius: 8px; text-align: center; min-width: 50px;" class="countdown-box">
                    <div id="${counterId}_sec" style="font-family: Arial, sans-serif; font-size: 28px; font-weight: 700; color: ${numberColor};" class="countdown-number">00</div>
                    <div style="font-family: Arial, sans-serif; font-size: 10px; color: ${labelColor}; text-transform: uppercase;" class="countdown-label">${secLabel}</div>
                  </div>
                </td>
              </tr>
            </table>
          </div>
          <script>
          (function() {
            var endTime = ${unixTimestamp} * 1000;
            var id = "${counterId}";
            function update() {
              var now = Date.now();
              var diff = Math.max(0, endTime - now);
              var d = Math.floor(diff / 86400000);
              var h = Math.floor((diff % 86400000) / 3600000);
              var m = Math.floor((diff % 3600000) / 60000);
              var s = Math.floor((diff % 60000) / 1000);
              var de = document.getElementById(id + "_days");
              var he = document.getElementById(id + "_hours");
              var me = document.getElementById(id + "_min");
              var se = document.getElementById(id + "_sec");
              if (de) de.textContent = String(d).padStart(2, "0");
              if (he) he.textContent = String(h).padStart(2, "0");
              if (me) me.textContent = String(m).padStart(2, "0");
              if (se) se.textContent = String(s).padStart(2, "0");
            }
            update();
            setInterval(update, 1000);
          })();
          </script>
          <!--[if !mso]><!-->
          <noscript>
            <div style="margin: 0 auto; text-align: center;">
              <img src="${imgUrl}" alt="Countdown Timer" style="max-width: 100%; height: auto;" />
            </div>
          </noscript>
          <!--<![endif]-->
        `;
      } else {
        // Fallback: static counter when no end date is set
        const counterBgColor = config.counterUnitBgColor || '#f5f5f5';
        const counterNumberColor = config.counterNumberColor || '#1E3A5F';
        const counterLabelColor = config.counterLabelColor || '#6B7280';
        const counterFontFamily = config.counterFontFamily || 'Arial, sans-serif';
        const units = [
          { value: config.counterDays || '00', label: config.counterLabelDays || 'DAYS' },
          { value: config.counterHours || '00', label: config.counterLabelHours || 'HOURS' },
          { value: config.counterMinutes || '00', label: config.counterLabelMin || 'MIN' },
          { value: config.counterSeconds || '00', label: config.counterLabelSec || 'SEC' }
        ];
        
        contentHtml += `
          <table cellpadding="0" cellspacing="0" border="0" style="margin: 0 auto ${config.counterMarginBottom || '24px'} auto;">
            <tr>
              ${units.map((unit) => `
                <td style="padding: 0 4px;">
                  <div style="background-color: ${counterBgColor}; padding: ${config.counterUnitPadding || '12px 16px'}; border-radius: ${config.counterUnitBorderRadius || '8px'}; text-align: center;">
                    <div style="font-family: ${counterFontFamily}; font-size: ${config.counterNumberFontSize || '28px'}; font-weight: ${config.counterNumberFontWeight || '700'}; color: ${counterNumberColor};">${unit.value}</div>
                    <div style="font-family: ${counterFontFamily}; font-size: ${config.counterLabelFontSize || '10px'}; color: ${counterLabelColor}; text-transform: uppercase;">${unit.label}</div>
                  </div>
                </td>
              `).join('')}
            </tr>
          </table>
        `;
      }
    }
    
    // Primary Button
    if (config.showButton !== false) {
      const buttonBgColor = config.buttonBgColor || '#1E3A5F';
      const buttonTextColor = config.buttonTextColor || '#ffffff';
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
      const secButtonTextColor = config.secondaryButtonTextColor || '#1E3A5F';
      const secButtonBgColor = config.secondaryButtonBgColor || 'transparent';
      const secButtonFontFamily = config.secondaryButtonFontFamily || 'Arial, sans-serif';
      const secButtonBorder = config.secondaryButtonBorder !== false ? `1px solid ${config.secondaryButtonBorderColor || '#1E3A5F'}` : 'none';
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
    const buttonColor = config.buttonColor || '#1E3A5F';
    const buttonTextColor = config.buttonTextColor || '#ffffff';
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
      bg: (config.bgColor || "1E3A5F").replace("#", ""),
      color: (config.textColor || "ffffff").replace("#", ""),
      labelColor: config.labelColor?.replace("#", ""),
      separatorColor: config.separatorColor?.replace("#", ""),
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
      tz: config.timezone || "Europe/Ljubljana",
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
      shadowColor: config.shadowColor?.replace("#", ""),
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
