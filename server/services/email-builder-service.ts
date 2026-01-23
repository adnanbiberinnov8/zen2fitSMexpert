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
                        ${config.leftImageUrl ? `<img src="${config.leftImageUrl}" alt="" style="max-width: 100%; height: auto;" class="mobile-full-width" />` : ''}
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
                        ${config.rightImageUrl ? `<img src="${config.rightImageUrl}" alt="" style="max-width: 100%; height: auto;" class="mobile-full-width" />` : ''}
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

      case "product-grid":
        return this.renderProductGridModule(config, bgColor, textColor, padding);

      case "footer":
        return this.renderFooterModule(config);

      case "spacer":
        return `
          <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: ${bgColor};">
            <tr>
              <td style="height: ${config.height || '30px'};"></td>
            </tr>
          </table>
        `;

      case "button":
        return this.renderButtonModule(config, bgColor, padding, alignment, style);

      case "image":
        return this.renderImageModule(config, bgColor, padding, alignment, style);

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
    
    const existingCount = await EmailModuleModel.countDocuments({ isDefault: true });
    if (existingCount > 0) return;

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
        name: "Product Grid 3-Column",
        type: "product-grid",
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
    ];

    for (const moduleData of defaultModules) {
      await this.createModule(moduleData);
    }
    console.log(`✅ Seeded ${defaultModules.length} default email modules`);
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
    const columns = config.columns || 3;
    const gridBgColor = config.backgroundColor || '#e8e9ed';
    const pimProducts = config.pimProducts || [];
    const fields = config.fields || {
      showName: true,
      showPrice: true,
      showSalePrice: true,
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
    
    if (products.length === 0) {
      return `
<!--[if mso | IE]><table align="center" border="0" cellpadding="0" cellspacing="0" role="presentation" style="width:600px;" width="600"><tr><td style="line-height:0;font-size:0;mso-line-height-rule:exactly;"><![endif]-->
<div class="r e y" style="background:${gridBgColor};background-color:${gridBgColor};margin:0px auto;max-width:600px;">
<table align="center" border="0" cellpadding="0" cellspacing="0" role="presentation" style="background:${gridBgColor};background-color:${gridBgColor};width:100%;">
<tbody>
<tr>
<td style="border:none;direction:ltr;font-size:0;padding:20px;text-align:center;">
<p style="font-family:'TT Norms Pro', 'Arial', sans-serif;font-size:14px;color:#999;">No products selected</p>
</td>
</tr>
</tbody>
</table>
</div>
<!--[if mso | IE]></td></tr></table><![endif]-->
      `.trim();
    }

    // Calculate column widths for 3-column layout (33.1667% each with small gap)
    const colWidth = columns === 3 ? 199 : Math.floor(600 / columns);
    const colPercent = columns === 3 ? '33.1667%' : `${Math.floor(100 / columns)}%`;
    
    let productHtml = '';
    
    // Add section title if present
    if (config.sectionTitle) {
      productHtml += `
<!--[if mso | IE]><table align="center" border="0" cellpadding="0" cellspacing="0" role="presentation" style="width:600px;" width="600"><tr><td style="line-height:0;font-size:0;mso-line-height-rule:exactly;"><![endif]-->
<div class="r e y" style="background:${gridBgColor};background-color:${gridBgColor};margin:0px auto;max-width:600px;">
<table align="center" border="0" cellpadding="0" cellspacing="0" role="presentation" style="background:${gridBgColor};background-color:${gridBgColor};width:100%;">
<tbody>
<tr>
<td style="border:none;direction:ltr;font-size:0;padding:20px 20px 0 20px;text-align:center;">
<h2 style="font-family:'TT Norms Pro', 'Arial', sans-serif;font-size:24px;font-weight:bold;color:#001931;margin:0;padding:0;">${config.sectionTitle}</h2>
</td>
</tr>
</tbody>
</table>
</div>
<!--[if mso | IE]></td></tr></table><![endif]-->
      `;
    }
    
    for (let i = 0; i < products.length; i += columns) {
      // Build products for this row
      let rowProducts = '';
      
      for (let j = 0; j < columns; j++) {
        const product = products[i + j];
        if (!product) continue;
        
        const isPimProduct = !!product.variantSku || !!product.primaryImageUrl;
        const imageUrl = isPimProduct ? product.primaryImageUrl : product.imageUrl;
        const productUrl = product.url || '#';
        
        // Add column divider for Outlook between products
        if (j > 0) {
          rowProducts += `
<!--[if mso | IE]></td><td style="vertical-align:top;width:1px;"><![endif]-->
<div class="s h" style="font-size:0;text-align:left;direction:ltr;display:inline-block;vertical-align:top;width:0.1667%;">
<table border="0" cellpadding="0" cellspacing="0" role="presentation" width="100%">
<tbody>
<tr>
<td style="vertical-align:top;padding:0;">
<table border="0" cellpadding="0" cellspacing="0" role="presentation" width="100%">
<tbody>
</tbody>
</table>
</td>
</tr>
</tbody>
</table>
</div>
<!--[if mso | IE]></td><td style="vertical-align:top;width:${colWidth}px;"><![endif]-->
          `;
        }
        
        // Product column - build product details
        const hasDiscount = product.salePrice && product.price && product.salePrice < product.price;
        const fontFamily = "'TT Norms Pro', 'Arial', sans-serif";
        
        let priceHtml = '';
        if (isPimProduct) {
          if (fields.showPrice !== false && product.price) {
            if (hasDiscount && fields.showSalePrice !== false) {
              priceHtml = `
                <p style="margin: 5px 0; font-family: ${fontFamily}; font-size: 12px;">
                  <span style="text-decoration: line-through; color: #999; margin-right: 4px;">${product.price} ${product.currency || ''}</span>
                  <span style="font-weight: bold; color: #c00;">${product.salePrice} ${product.currency || ''}</span>
                </p>
              `;
            } else {
              priceHtml = `<p style="margin: 5px 0; font-family: ${fontFamily}; font-size: 12px; font-weight: bold; color: #001931;">${product.price} ${product.currency || ''}</p>`;
            }
          }
        } else if (config.showPrice) {
          priceHtml = `<p style="margin: 5px 0; font-family: ${fontFamily}; font-size: 12px; font-weight: bold; color: #001931;">${product.price} ${product.currency || ''}</p>`;
        }
        
        let metaHtml = '';
        if (isPimProduct) {
          if (fields.showCategory && product.category) {
            metaHtml += `<p style="margin: 0 0 3px; font-family: ${fontFamily}; font-size: 11px; color: #666;">${product.category}</p>`;
          }
          if (fields.showColor && product.colorName) {
            metaHtml += `<p style="margin: 0 0 3px; font-family: ${fontFamily}; font-size: 11px; color: #666;">${product.colorName}</p>`;
          }
        }
        
        const nameHtml = (isPimProduct ? fields.showName !== false : true) && product.name
          ? `<p style="margin: 5px 0; font-family: ${fontFamily}; font-size: 12px; font-weight: 600; color: #001931; text-align: center;">${product.name}</p>`
          : '';
        
        const productDetailsHtml = (nameHtml || metaHtml || priceHtml) ? `
<tr>
<td align="center" style="font-size:0;padding:8px 5px;word-break:break-word;line-height:1.3;">
${nameHtml}
${metaHtml}
${priceHtml}
</td>
</tr>
        ` : '';
        
        const colClass = j === columns - 1 ? 'sg' : 'u';
        rowProducts += `
<div class="${colClass} h m" style="font-size:0;text-align:left;direction:ltr;display:inline-block;vertical-align:top;width:${j === columns - 1 ? '33.1665%' : colPercent};">
<table border="0" cellpadding="0" cellspacing="0" role="presentation" style="border:none;vertical-align:top;" width="100%">
<tbody>
<tr>
<td align="center" style="font-size:0;padding:0;word-break:break-word;">
<table border="0" cellpadding="0" cellspacing="0" role="presentation" style="border-collapse:collapse;border-spacing:0;" class="mq">
<tbody>
<tr>
<td style="width:${colWidth}px;" class="mq">
<a href="${productUrl}" target="_blank">
<img alt="${product.name || ''}" src="${imageUrl || ''}" style="border:0;display:block;outline:none;text-decoration:none;height:auto;width:100%;font-size:13px;" width="${colWidth}">
</a>
</td>
</tr>
${productDetailsHtml}
</tbody>
</table>
</td>
</tr>
</tbody>
</table>
</div>
        `;
      }
      
      // Wrap row in Outlook-safe structure
      productHtml += `
<!--[if mso | IE]><table align="center" border="0" cellpadding="0" cellspacing="0" role="presentation" style="width:600px;" width="600"><tr><td style="line-height:0;font-size:0;mso-line-height-rule:exactly;"><![endif]-->
<div class="r e y" style="background:${gridBgColor};background-color:${gridBgColor};margin:0px auto;max-width:600px;">
<table align="center" border="0" cellpadding="0" cellspacing="0" role="presentation" style="background:${gridBgColor};background-color:${gridBgColor};width:100%;">
<tbody>
<tr>
<td style="border:none;direction:ltr;font-size:0;padding:0;text-align:left;">
<!--[if mso | IE]><table role="presentation" border="0" cellpadding="0" cellspacing="0"><tr><td style="width:600px;"><![endif]-->
<div class="o h w" style="font-size:0;line-height:0;text-align:left;display:inline-block;width:100%;direction:ltr;">
<!--[if mso | IE]><table border="0" cellpadding="0" cellspacing="0" role="presentation"><tr><td style="vertical-align:top;width:${colWidth}px;"><![endif]-->
${rowProducts}
<!--[if mso | IE]></td></tr></table><![endif]-->
</div>
<!--[if mso | IE]></td></tr></table><![endif]-->
</td>
</tr>
</tbody>
</table>
</div>
<!--[if mso | IE]></td></tr></table><![endif]-->
      `;
    }

    return productHtml.trim();
  }

  renderHeroModule(config: Record<string, any>, bgColor: string, textColor: string, padding: string, style: string): string {
    const heroImgWidthNum = parseInt(config.imageWidth) || 100;
    const heroImgWidthUnit = config.imageWidthUnit || '%';
    const heroImgWidthClamped = heroImgWidthUnit === '%' ? Math.min(100, Math.max(1, heroImgWidthNum)) : Math.min(1200, Math.max(1, heroImgWidthNum));
    const heroImgWidth = config.imageWidth ? `${heroImgWidthClamped}${heroImgWidthUnit}` : '100%';
    const heroImgAlign = config.imageAlignment || 'center';
    const heroImgAlt = config.imageAltText || config.imageAlt || '';
    const heroImgLink = config.imageLinkUrl || '';
    const buttonColor = config.buttonColor || '#1E3A5F';
    const overlayColor = config.overlayColor || 'rgba(0,0,0,0.4)';
    const headlineSize = config.headlineSize === 'small' ? '24px' : config.headlineSize === 'large' ? '48px' : '36px';

    const imageHtml = config.imageUrl 
      ? `${heroImgLink ? `<a href="${heroImgLink}">` : ''}
         <img src="${config.imageUrl}" alt="${heroImgAlt}" style="width: ${heroImgWidth}; max-width: 100%; height: auto; display: block;" />
         ${heroImgLink ? '</a>' : ''}`
      : '';

    const buttonHtml = config.buttonText 
      ? `<a href="${config.buttonUrl || '#'}" style="display: inline-block; background-color: ${buttonColor}; color: #ffffff; padding: 14px 32px; text-decoration: none; border-radius: 4px; font-weight: 600; font-size: 16px;">
           ${config.buttonText}
         </a>`
      : '';

    switch (style) {
      case 'minimal':
        return `
          <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: ${bgColor};">
            <tr>
              <td style="padding: ${padding}; text-align: center;">
                ${config.headline ? `<h1 style="color: ${textColor}; font-size: ${headlineSize}; margin: 0 0 16px; font-weight: 300; letter-spacing: -0.5px;">${config.headline}</h1>` : ''}
                ${config.subheadline ? `<p style="color: ${textColor}; font-size: 18px; margin: 0 0 24px; opacity: 0.8;">${config.subheadline}</p>` : ''}
                ${buttonHtml}
              </td>
            </tr>
          </table>
        `;

      case 'overlay':
        return `
          <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: ${bgColor};">
            <tr>
              <td style="padding: 0; position: relative;">
                <div style="position: relative;">
                  ${config.imageUrl ? `<img src="${config.imageUrl}" alt="${heroImgAlt}" style="width: 100%; height: auto; display: block;" />` : ''}
                  <div style="position: absolute; top: 0; left: 0; right: 0; bottom: 0; background: ${overlayColor}; display: flex; align-items: center; justify-content: center;">
                    <table width="100%" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td style="padding: 40px; text-align: center;">
                          ${config.headline ? `<h1 style="color: #ffffff; font-size: ${headlineSize}; margin: 0 0 16px; font-weight: 700; text-shadow: 0 2px 4px rgba(0,0,0,0.3);">${config.headline}</h1>` : ''}
                          ${config.subheadline ? `<p style="color: #ffffff; font-size: 18px; margin: 0 0 24px; text-shadow: 0 1px 2px rgba(0,0,0,0.3);">${config.subheadline}</p>` : ''}
                          ${buttonHtml}
                        </td>
                      </tr>
                    </table>
                  </div>
                </div>
              </td>
            </tr>
          </table>
        `;

      case 'split':
        const layout = config.layout || 'image-left';
        const isImageLeft = layout === 'image-left' || layout === 'image-top';
        return `
          <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: ${bgColor};">
            <tr>
              <td style="padding: 0;">
                <table width="100%" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    ${isImageLeft ? `
                      <td width="50%" style="vertical-align: middle;" class="mobile-full-width mobile-stack">
                        <div style="text-align: ${heroImgAlign};">${imageHtml}</div>
                      </td>
                      <td width="50%" style="padding: 40px; vertical-align: middle;" class="mobile-full-width mobile-stack">
                        ${config.headline ? `<h1 style="color: ${textColor}; font-size: ${headlineSize}; margin: 0 0 16px; font-weight: 700;">${config.headline}</h1>` : ''}
                        ${config.subheadline ? `<p style="color: ${textColor}; font-size: 18px; margin: 0 0 24px; line-height: 1.5;">${config.subheadline}</p>` : ''}
                        ${buttonHtml}
                      </td>
                    ` : `
                      <td width="50%" style="padding: 40px; vertical-align: middle;" class="mobile-full-width mobile-stack">
                        ${config.headline ? `<h1 style="color: ${textColor}; font-size: ${headlineSize}; margin: 0 0 16px; font-weight: 700;">${config.headline}</h1>` : ''}
                        ${config.subheadline ? `<p style="color: ${textColor}; font-size: 18px; margin: 0 0 24px; line-height: 1.5;">${config.subheadline}</p>` : ''}
                        ${buttonHtml}
                      </td>
                      <td width="50%" style="vertical-align: middle;" class="mobile-full-width mobile-stack">
                        <div style="text-align: ${heroImgAlign};">${imageHtml}</div>
                      </td>
                    `}
                  </tr>
                </table>
              </td>
            </tr>
          </table>
        `;

      case 'centered':
        return `
          <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: ${bgColor};">
            <tr>
              <td style="padding: 60px ${padding}; text-align: center;">
                ${config.headline ? `<h1 style="color: ${textColor}; font-size: ${headlineSize}; margin: 0 0 16px; font-weight: 700; line-height: 1.2;">${config.headline}</h1>` : ''}
                ${config.subheadline ? `<p style="color: ${textColor}; font-size: 20px; margin: 0 0 32px; line-height: 1.5; max-width: 560px; margin-left: auto; margin-right: auto;">${config.subheadline}</p>` : ''}
                ${buttonHtml}
                ${config.imageUrl ? `<div style="margin-top: 40px; text-align: ${heroImgAlign};">${imageHtml}</div>` : ''}
              </td>
            </tr>
          </table>
        `;

      case 'classic':
      default:
        return `
          <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: ${bgColor};">
            <tr>
              <td style="padding: ${padding}; text-align: center;">
                ${config.imageUrl ? `<div style="text-align: ${heroImgAlign}; margin-bottom: 24px;">${imageHtml}</div>` : ''}
                ${config.headline ? `<h1 style="color: ${textColor}; font-size: ${headlineSize}; margin: 0 0 16px; font-weight: 700;">${config.headline}</h1>` : ''}
                ${config.subheadline ? `<p style="color: ${textColor}; font-size: 18px; margin: 0 0 24px; line-height: 1.5;">${config.subheadline}</p>` : ''}
                ${buttonHtml}
              </td>
            </tr>
          </table>
        `;
    }
  }

  renderTextModule(config: Record<string, any>, bgColor: string, textColor: string, padding: string, alignment: string, style: string): string {
    const fontSize = config.fontSize || '16px';
    const lineHeight = config.lineHeight || '1.6';
    const content = config.content || '';

    switch (style) {
      case 'featured':
        return `
          <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: ${bgColor};">
            <tr>
              <td style="padding: ${padding};">
                <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: #f8f9fa; border-radius: 8px;">
                  <tr>
                    <td style="padding: 32px; text-align: ${alignment}; color: ${textColor}; font-size: ${fontSize}; line-height: ${lineHeight};">
                      ${content}
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
          </table>
        `;

      case 'quote':
        return `
          <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: ${bgColor};">
            <tr>
              <td style="padding: ${padding};">
                <table width="100%" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    <td style="border-left: 4px solid ${textColor}; padding-left: 24px; text-align: ${alignment}; color: ${textColor}; font-size: 20px; font-style: italic; line-height: 1.5;">
                      ${content}
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
          </table>
        `;

      case 'callout':
        return `
          <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: ${bgColor};">
            <tr>
              <td style="padding: ${padding};">
                <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: #fff3cd; border: 1px solid #ffc107; border-radius: 8px;">
                  <tr>
                    <td style="padding: 24px; text-align: ${alignment}; color: #856404; font-size: ${fontSize}; line-height: ${lineHeight};">
                      <strong style="display: block; margin-bottom: 8px;">📣 Important</strong>
                      ${content}
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
          </table>
        `;

      case 'simple':
      default:
        return `
          <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: ${bgColor};">
            <tr>
              <td style="padding: ${padding}; text-align: ${alignment}; color: ${textColor}; font-size: ${fontSize}; line-height: ${lineHeight};">
                ${content}
              </td>
            </tr>
          </table>
        `;
    }
  }

  renderButtonModule(config: Record<string, any>, bgColor: string, padding: string, alignment: string, style: string): string {
    const buttonColor = config.buttonColor || '#1E3A5F';
    const buttonTextColor = config.textColor || '#ffffff';
    const borderRadius = config.borderRadius || '4px';
    const buttonText = config.text || 'Click Here';
    const url = config.url || '#';
    const fullWidth = config.fullWidth ? 'block' : 'inline-block';

    switch (style) {
      case 'outline':
        return `
          <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: ${bgColor};">
            <tr>
              <td style="padding: ${padding}; text-align: ${alignment};" class="button-td mobile-center">
                <a href="${url}" class="button-a" style="display: ${fullWidth}; background-color: transparent; color: ${buttonColor}; padding: 14px 32px; text-decoration: none; border: 2px solid ${buttonColor}; border-radius: ${borderRadius}; font-weight: 600; text-align: center;">
                  ${buttonText}
                </a>
              </td>
            </tr>
          </table>
        `;

      case 'pill':
        return `
          <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: ${bgColor};">
            <tr>
              <td style="padding: ${padding}; text-align: ${alignment};" class="button-td mobile-center">
                <a href="${url}" class="button-a" style="display: ${fullWidth}; background-color: ${buttonColor}; color: ${buttonTextColor}; padding: 16px 40px; text-decoration: none; border-radius: 50px; font-weight: 600; text-align: center; box-shadow: 0 4px 12px rgba(0,0,0,0.15);">
                  ${buttonText}
                </a>
              </td>
            </tr>
          </table>
        `;

      case 'ghost':
        return `
          <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: ${bgColor};">
            <tr>
              <td style="padding: ${padding}; text-align: ${alignment};" class="button-td mobile-center">
                <a href="${url}" class="button-a" style="display: ${fullWidth}; background-color: transparent; color: ${buttonColor}; padding: 14px 28px; text-decoration: underline; font-weight: 600; text-align: center;">
                  ${buttonText} →
                </a>
              </td>
            </tr>
          </table>
        `;

      case 'solid':
      default:
        return `
          <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: ${bgColor};">
            <tr>
              <td style="padding: ${padding}; text-align: ${alignment};" class="button-td mobile-center">
                <a href="${url}" class="button-a" style="display: ${fullWidth}; background-color: ${buttonColor}; color: ${buttonTextColor}; padding: 14px 32px; text-decoration: none; border-radius: ${borderRadius}; font-weight: 600; text-align: center;">
                  ${buttonText}
                </a>
              </td>
            </tr>
          </table>
        `;
    }
  }

  renderImageModule(config: Record<string, any>, bgColor: string, padding: string, alignment: string, style: string): string {
    const imgWidthNum = parseInt(config.imageWidth) || 100;
    const imgWidthUnit = config.imageWidthUnit || '%';
    const imgWidthClamped = imgWidthUnit === '%' ? Math.min(100, Math.max(1, imgWidthNum)) : Math.min(1200, Math.max(1, imgWidthNum));
    const imgWidth = config.imageWidth ? `${imgWidthClamped}${imgWidthUnit}` : (config.width || '100%');
    const imgAlignment = config.imageAlignment || alignment;
    const imgAlt = config.imageAltText || config.imageAlt || '';
    const imgLink = config.imageLinkUrl || config.linkUrl || '';
    const imageUrl = config.imageUrl || 'https://placehold.co/600x300/e5e7eb/9ca3af?text=Image';
    
    const imageTag = `<img src="${imageUrl}" alt="${imgAlt}" style="width: ${imgWidth}; max-width: 100%; height: auto; display: block;" />`;
    const linkedImage = imgLink ? `<a href="${imgLink}" style="display: block;">${imageTag}</a>` : imageTag;

    switch (style) {
      case 'rounded':
        return `
          <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: ${bgColor};">
            <tr>
              <td style="padding: ${padding}; text-align: ${imgAlignment};">
                <div style="display: inline-block; border-radius: 12px; overflow: hidden;">
                  ${linkedImage}
                </div>
              </td>
            </tr>
          </table>
        `;

      case 'framed':
        return `
          <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: ${bgColor};">
            <tr>
              <td style="padding: ${padding}; text-align: ${imgAlignment};">
                <div style="display: inline-block; border: 4px solid #e5e7eb; padding: 8px; background: #ffffff;">
                  ${linkedImage}
                </div>
              </td>
            </tr>
          </table>
        `;

      case 'shadow':
        return `
          <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: ${bgColor};">
            <tr>
              <td style="padding: ${padding}; text-align: ${imgAlignment};">
                <div style="display: inline-block; box-shadow: 0 8px 24px rgba(0,0,0,0.15); border-radius: 4px; overflow: hidden;">
                  ${linkedImage}
                </div>
              </td>
            </tr>
          </table>
        `;

      case 'full-width':
      default:
        return `
          <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: ${bgColor};">
            <tr>
              <td style="padding: ${padding}; text-align: ${imgAlignment};">
                ${linkedImage}
              </td>
            </tr>
          </table>
        `;
    }
  }
}

export const emailBuilderService = new EmailBuilderService();
