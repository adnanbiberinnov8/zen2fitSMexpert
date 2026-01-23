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
      
      let templateToUse = module.htmlTemplate;
      if (selectedLang !== "sl" && module.languages && (module.languages as any)[selectedLang]?.htmlTemplate) {
        templateToUse = (module.languages as any)[selectedLang].htmlTemplate;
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
        const columns = config.columns || 2;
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
              // Check if this is a PIM product (has variantSku) or dummy product
              const isPimProduct = !!product.variantSku || !!product.primaryImageUrl;
              const imageUrl = isPimProduct ? product.primaryImageUrl : product.imageUrl;
              const productUrl = product.url || '#';
              const hasDiscount = product.salePrice && product.price && product.salePrice < product.price;
              
              let priceHtml = '';
              if (isPimProduct) {
                if (fields.showPrice !== false && product.price) {
                  if (hasDiscount && fields.showSalePrice !== false) {
                    priceHtml = `
                      <p style="margin: 0 0 10px;">
                        <span style="text-decoration: line-through; color: #999; margin-right: 8px;">${product.price} ${product.currency || ''}</span>
                        <span style="font-weight: bold; color: #c00;">${product.salePrice} ${product.currency || ''}</span>
                      </p>
                    `;
                  } else {
                    priceHtml = `<p style="margin: 0 0 10px; font-size: 16px; font-weight: bold; color: ${textColor};">${product.price} ${product.currency || ''}</p>`;
                  }
                }
              } else {
                priceHtml = config.showPrice ? `<p style="margin: 0 0 10px; font-size: 16px; font-weight: bold; color: ${textColor};">${product.price} ${product.currency}</p>` : '';
              }
              
              let metaHtml = '';
              if (isPimProduct) {
                if (fields.showCategory && product.category) {
                  metaHtml += `<p style="margin: 0 0 3px; font-size: 12px; color: #888;">${product.category}</p>`;
                }
                if (fields.showGender && product.gender) {
                  metaHtml += `<p style="margin: 0 0 3px; font-size: 12px; color: #888;">${product.gender}</p>`;
                }
                if (fields.showColor && product.colorName) {
                  metaHtml += `<p style="margin: 0 0 3px; font-size: 12px; color: #888;">${product.colorName}</p>`;
                }
                if (fields.showStock) {
                  const stockColor = product.inStock ? '#2a9d2a' : '#c00';
                  const stockText = product.inStock ? 'In Stock' : 'Out of Stock';
                  metaHtml += `<p style="margin: 0 0 5px; font-size: 11px; color: ${stockColor};">${stockText}</p>`;
                }
              }
              
              productHtml += `
                <td width="${productWidth}%" style="padding: 10px; text-align: center; vertical-align: top;">
                  <a href="${productUrl}" style="text-decoration: none; color: inherit;">
                    ${imageUrl ? `<img src="${imageUrl}" alt="${product.name}" style="max-width: 100%; height: auto; margin-bottom: 10px; border-radius: 4px;" />` : `<div style="width: 100%; height: 150px; background-color: #f0f0f0; display: flex; align-items: center; justify-content: center; border-radius: 4px; margin-bottom: 10px;"><span style="color: #999;">No Image</span></div>`}
                    ${(isPimProduct ? fields.showName !== false : true) ? `<p style="margin: 0 0 5px; font-weight: bold; color: ${textColor};">${product.name}</p>` : ''}
                    ${metaHtml}
                    ${!isPimProduct && config.showDescription ? `<p style="margin: 0 0 5px; font-size: 14px; color: #666;">${product.description || ''}</p>` : ''}
                    ${priceHtml}
                  </a>
                  ${config.buttonText ? `<a href="${productUrl}" style="display: inline-block; background-color: #1E3A5F; color: #ffffff; padding: 10px 20px; text-decoration: none; border-radius: 4px; font-size: 14px;">${config.buttonText}</a>` : ''}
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
    return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="X-UA-Compatible" content="IE=edge">
  ${base ? `<base href="${base}">` : ''}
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
