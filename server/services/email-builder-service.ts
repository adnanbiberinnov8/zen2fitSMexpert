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

  async renderTemplate(templateId: string, context?: Record<string, any>): Promise<string> {
    const template = await EmailTemplateModel.findById(templateId).lean();
    if (!template) throw new Error("Template not found");

    const moduleIds = Array.from(new Set(template.modules.map(m => m.moduleId)));
    const modules = await EmailModuleModel.find({ _id: { $in: moduleIds } }).lean();
    const moduleMap = new Map(modules.map(m => [m._id, m]));

    let bodyHtml = "";
    const sortedModules = [...template.modules].sort((a, b) => a.order - b.order);

    for (const templateModule of sortedModules) {
      const module = moduleMap.get(templateModule.moduleId);
      if (!module) continue;

      const mergedConfig = { ...module.config, ...templateModule.config };
      const renderedHtml = this.renderModuleHtml(module.type, mergedConfig, module.htmlTemplate);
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
  }, context?: Record<string, any>): Promise<string> {
    const moduleIds = Array.from(new Set(templateData.modules.map(m => m.moduleId)));
    const modules = await EmailModuleModel.find({ _id: { $in: moduleIds } }).lean();
    const moduleMap = new Map(modules.map(m => [String(m._id), m]));

    let bodyHtml = "";
    const sortedModules = [...templateData.modules].sort((a, b) => a.order - b.order);

    for (const templateModule of sortedModules) {
      const module = moduleMap.get(String(templateModule.moduleId));
      if (!module) continue;

      const mergedConfig = { ...module.config, ...templateModule.config };
      const renderedHtml = this.renderModuleHtml(module.type, mergedConfig, module.htmlTemplate);
      bodyHtml += renderedHtml;
    }

    let finalHtml = this.wrapInEmailLayout(bodyHtml, templateData.globalConfig, templateData.preheader);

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

    switch (type) {
      case "hero":
        const heroImgWidthNum = parseInt(config.imageWidth) || 100;
        const heroImgWidthUnit = config.imageWidthUnit || '%';
        const heroImgWidthClamped = heroImgWidthUnit === '%' ? Math.min(100, Math.max(1, heroImgWidthNum)) : Math.min(1200, Math.max(1, heroImgWidthNum));
        const heroImgWidth = config.imageWidth ? `${heroImgWidthClamped}${heroImgWidthUnit}` : '100%';
        const heroImgAlign = config.imageAlignment || 'center';
        const heroImgAlt = config.imageAltText || config.imageAlt || '';
        const heroImgLink = config.imageLinkUrl || '';
        const heroImageHtml = config.imageUrl 
          ? `<div style="text-align: ${heroImgAlign}; margin-bottom: 20px;">
               ${heroImgLink ? `<a href="${heroImgLink}">` : ''}
               <img src="${config.imageUrl}" alt="${heroImgAlt}" style="width: ${heroImgWidth}; max-width: 100%; height: auto;" />
               ${heroImgLink ? '</a>' : ''}
             </div>`
          : '';
        return `
          <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: ${bgColor};">
            <tr>
              <td style="padding: ${padding}; text-align: center;">
                ${heroImageHtml}
                ${config.headline ? `<h1 style="color: ${textColor}; font-size: 32px; margin: 20px 0 10px;">${config.headline}</h1>` : ''}
                ${config.subheadline ? `<p style="color: ${textColor}; font-size: 18px; margin: 0 0 20px;">${config.subheadline}</p>` : ''}
                ${config.buttonText ? `
                  <a href="${config.buttonUrl || '#'}" style="display: inline-block; background-color: ${config.buttonColor || '#1E3A5F'}; color: #ffffff; padding: 14px 28px; text-decoration: none; border-radius: 4px; font-weight: bold;">
                    ${config.buttonText}
                  </a>
                ` : ''}
              </td>
            </tr>
          </table>
        `;

      case "text":
        return `
          <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: ${bgColor};">
            <tr>
              <td style="padding: ${padding}; text-align: ${alignment}; color: ${textColor}; font-size: ${config.fontSize || '16px'}; line-height: ${config.lineHeight || '1.6'};">
                ${config.content || ''}
              </td>
            </tr>
          </table>
        `;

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
        const columns = config.columns || 2;
        const products = (config.productIds || []).map((id: string) => 
          dummyProducts.find(p => p.id === id)
        ).filter(Boolean);
        
        if (products.length === 0) {
          return `
            <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: ${bgColor};">
              <tr>
                <td style="padding: ${padding}; text-align: center; color: #999;">
                  No products selected
                </td>
              </tr>
            </table>
          `;
        }

        const productWidth = Math.floor(100 / columns);
        let productHtml = '';
        for (let i = 0; i < products.length; i += columns) {
          productHtml += '<tr>';
          for (let j = 0; j < columns; j++) {
            const product = products[i + j];
            if (product) {
              productHtml += `
                <td width="${productWidth}%" style="padding: 10px; text-align: center; vertical-align: top;">
                  <img src="${product.imageUrl}" alt="${product.name}" style="max-width: 100%; height: auto; margin-bottom: 10px;" />
                  <p style="margin: 0 0 5px; font-weight: bold; color: ${textColor};">${product.name}</p>
                  ${config.showDescription ? `<p style="margin: 0 0 5px; font-size: 14px; color: #666;">${product.description}</p>` : ''}
                  ${config.showPrice ? `<p style="margin: 0 0 10px; font-size: 16px; font-weight: bold; color: ${textColor};">${product.price} ${product.currency}</p>` : ''}
                  ${config.buttonText ? `<a href="${product.url}" style="display: inline-block; background-color: #1E3A5F; color: #ffffff; padding: 10px 20px; text-decoration: none; border-radius: 4px; font-size: 14px;">${config.buttonText}</a>` : ''}
                </td>
              `;
            } else {
              productHtml += `<td width="${productWidth}%"></td>`;
            }
          }
          productHtml += '</tr>';
        }

        return `
          <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: ${bgColor};">
            <tr>
              <td style="padding: ${padding};">
                <table width="100%" cellpadding="0" cellspacing="0" border="0">
                  ${productHtml}
                </table>
              </td>
            </tr>
          </table>
        `;

      case "footer":
        return `
          <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: ${bgColor};">
            <tr>
              <td style="padding: ${padding}; text-align: center; color: ${textColor}; font-size: 12px;">
                ${config.companyName ? `<p style="margin: 0 0 10px; font-weight: bold;">${config.companyName}</p>` : ''}
                ${config.address ? `<p style="margin: 0 0 10px;">${config.address}</p>` : ''}
                ${config.socialLinks && config.socialLinks.length > 0 ? `
                  <p style="margin: 0 0 10px;">
                    ${config.socialLinks.map((link: any) => `<a href="${link.url}" style="color: ${textColor}; margin: 0 10px;">${link.platform}</a>`).join('')}
                  </p>
                ` : ''}
                ${config.unsubscribeText ? `<p style="margin: 0;"><a href="{{unsubscribe_url}}" style="color: #999;">${config.unsubscribeText}</a></p>` : ''}
              </td>
            </tr>
          </table>
        `;

      case "spacer":
        return `
          <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: ${bgColor};">
            <tr>
              <td style="height: ${config.height || '30px'};"></td>
            </tr>
          </table>
        `;

      case "button":
        return `
          <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: ${bgColor};">
            <tr>
              <td style="padding: ${padding}; text-align: ${alignment};" class="button-td mobile-center">
                <a href="${config.url || '#'}" class="button-a" style="display: ${config.fullWidth ? 'block' : 'inline-block'}; background-color: ${config.buttonColor || '#1E3A5F'}; color: ${config.textColor || '#ffffff'}; padding: 14px 28px; text-decoration: none; border-radius: ${config.borderRadius || '4px'}; font-weight: bold; text-align: center;">
                  ${config.text || 'Click Here'}
                </a>
              </td>
            </tr>
          </table>
        `;

      case "image":
        const imgWidthNum = parseInt(config.imageWidth) || 100;
        const imgWidthUnit = config.imageWidthUnit || '%';
        const imgWidthClamped = imgWidthUnit === '%' ? Math.min(100, Math.max(1, imgWidthNum)) : Math.min(1200, Math.max(1, imgWidthNum));
        const imgWidth = config.imageWidth ? `${imgWidthClamped}${imgWidthUnit}` : (config.width || '100%');
        const imgAlignment = config.imageAlignment || alignment;
        const imgAlt = config.imageAltText || config.imageAlt || '';
        const imgLink = config.imageLinkUrl || config.linkUrl || '';
        return `
          <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: ${bgColor};">
            <tr>
              <td style="padding: ${padding}; text-align: ${imgAlignment};">
                ${imgLink ? `<a href="${imgLink}">` : ''}
                <img src="${config.imageUrl || 'https://placehold.co/600x300/e5e7eb/9ca3af?text=Image'}" alt="${imgAlt}" style="width: ${imgWidth}; max-width: 100%; height: auto;" />
                ${imgLink ? '</a>' : ''}
              </td>
            </tr>
          </table>
        `;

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

  wrapInEmailLayout(bodyHtml: string, globalConfig: EmailTemplate['globalConfig'], preheader?: string): string {
    return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="X-UA-Compatible" content="IE=edge">
  <title>Email</title>
  <!--[if mso]>
  <noscript>
    <xml>
      <o:OfficeDocumentSettings>
        <o:PixelsPerInch>96</o:PixelsPerInch>
      </o:OfficeDocumentSettings>
    </xml>
  </noscript>
  <![endif]-->
  <style>
    body { margin: 0; padding: 0; font-family: ${globalConfig.fontFamily}; -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }
    table { border-collapse: collapse; mso-table-lspace: 0pt; mso-table-rspace: 0pt; }
    img { border: 0; display: block; max-width: 100%; height: auto; }
    a { color: inherit; text-decoration: none; }
    .email-container { width: 100%; max-width: ${globalConfig.contentWidth}; margin: 0 auto; }
    .email-content { padding: 0 16px; }
    
    /* Mobile Responsive Styles */
    @media only screen and (max-width: 600px) {
      .email-container { width: 100% !important; max-width: 100% !important; }
      .email-content { padding: 0 12px !important; }
      .mobile-full-width { width: 100% !important; max-width: 100% !important; }
      .mobile-padding { padding-left: 16px !important; padding-right: 16px !important; }
      .mobile-center { text-align: center !important; }
      .mobile-stack { display: block !important; width: 100% !important; }
      h1 { font-size: 24px !important; line-height: 1.3 !important; }
      h2 { font-size: 20px !important; line-height: 1.3 !important; }
      p { font-size: 16px !important; line-height: 1.5 !important; }
      .button-td { display: block !important; width: 100% !important; }
      .button-a { display: block !important; width: 100% !important; text-align: center !important; }
    }
  </style>
</head>
<body style="margin: 0; padding: 0; background-color: ${globalConfig.backgroundColor}; -webkit-font-smoothing: antialiased;">
  ${preheader ? `<div style="display: none; max-height: 0; overflow: hidden; mso-hide: all;">${preheader}</div>` : ''}
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: ${globalConfig.backgroundColor};">
    <tr>
      <td align="center" style="padding: 20px 0;">
        <table role="presentation" class="email-container" width="${globalConfig.contentWidth}" cellpadding="0" cellspacing="0" border="0" style="max-width: ${globalConfig.contentWidth}; width: 100%;">
          <tr>
            <td class="email-content">
              ${bodyHtml}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
    `.trim();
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
        name: "Product Grid 2x2",
        type: "product-grid",
        description: "Display products in a 2-column grid",
        config: {
          backgroundColor: "#ffffff",
          columns: 2,
          showPrice: true,
          showDescription: true,
          buttonText: "View Product",
          productIds: ["prod-1", "prod-2"],
        },
        htmlTemplate: "",
        isDefault: true,
      },
      {
        name: "Standard Footer",
        type: "footer",
        description: "Email footer with company info and unsubscribe",
        config: {
          backgroundColor: "#f5f5f5",
          textColor: "#666666",
          companyName: "Your Company Name",
          address: "123 Street, City, Country",
          unsubscribeText: "Unsubscribe from this list",
        },
        htmlTemplate: "",
        isDefault: true,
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
}

export const emailBuilderService = new EmailBuilderService();
