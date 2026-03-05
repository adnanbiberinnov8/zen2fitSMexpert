import { z } from "zod";

export const moduleTypes = [
  "header",
  "hero",
  "text",
  "two-column",
  "products",
  "footer",
  "spacer",
  "button",
  "image",
  "countdown"
] as const;

export type ModuleType = typeof moduleTypes[number];

// Reusable modules are locked components that can only be selected, not edited in templates
// They are managed centrally in the Module Library
export const reusableModuleTypes: ModuleType[] = ["header", "footer"];

// Editable modules can be customized directly in the template editor
export const editableModuleTypes: ModuleType[] = ["hero", "text", "two-column", "products", "spacer", "button", "image", "countdown"];

export const isReusableModuleType = (type: ModuleType): boolean => reusableModuleTypes.includes(type);

export const supportedLanguages = ["en", "sl", "hr", "sr", "ro", "bg", "mk", "bs", "hu"] as const;
export type SupportedLanguage = typeof supportedLanguages[number];

export const languageLabels: Record<SupportedLanguage, string> = {
  en: "English",
  sl: "Slovenian",
  hr: "Croatian",
  sr: "Serbian",
  ro: "Romanian",
  bg: "Bulgarian",
  mk: "Macedonian",
  bs: "Bosnian",
  hu: "Hungarian"
};

export interface LanguageContent {
  htmlTemplate: string;
  linkPrefix: string;
}

export type MultiLanguageContent = Record<SupportedLanguage, LanguageContent>;

export const moduleConfigSchema = z.object({
  backgroundColor: z.string().optional(),
  textColor: z.string().optional(),
  padding: z.string().optional(),
  alignment: z.enum(["left", "center", "right"]).optional(),
  style: z.string().optional(),
});

export const heroStyles = ["universal"] as const;
export type HeroStyle = typeof heroStyles[number];

export const heroConfigSchema = moduleConfigSchema.extend({
  style: z.enum(heroStyles).optional().default("universal"),
  // Background settings
  backgroundMode: z.enum(["color", "image"]).optional().default("color"),
  heroImage: z.string().optional(),
  imageHeight: z.string().optional().default("400px"),
  imagePosition: z.string().optional().default("center center"),
  backgroundSize: z.string().optional().default("cover"),
  showOverlay: z.boolean().optional().default(false),
  overlayColor: z.string().optional().default("rgba(0,0,0,0.4)"),
  // Container settings
  containerWidth: z.string().optional().default("600px"),
  // Padding settings (separate for email compatibility)
  paddingTop: z.string().optional().default("40px"),
  paddingRight: z.string().optional().default("20px"),
  paddingBottom: z.string().optional().default("40px"),
  paddingLeft: z.string().optional().default("20px"),
  contentAlign: z.enum(["left", "center", "right"]).optional().default("center"),
  contentMaxWidth: z.string().optional().default("540px"),
  // Tags
  showTags: z.boolean().optional().default(false),
  tagText: z.string().optional().default("NEW"),
  tagsAlign: z.string().optional().default("center"),
  tagsMarginBottom: z.string().optional().default("16px"),
  tagFontStack: z.string().optional().default("'TT Norms Pro', Arial, sans-serif"),
  tagFontSize: z.string().optional().default("12px"),
  tagFontWeight: z.string().optional().default("600"),
  tagTextColor: z.string().optional().default("#ffffff"),
  tagBgColor: z.string().optional().default("#1E3A5F"),
  tagPadding: z.string().optional().default("4px 12px"),
  tagBorderRadius: z.string().optional().default("4px"),
  tagTextTransform: z.string().optional().default("uppercase"),
  tagLetterSpacing: z.string().optional().default("0.5px"),
  // Title
  showTitle: z.boolean().optional().default(true),
  titleText: z.string().optional().default("Your Headline Here"),
  titleTag: z.string().optional().default("h1"),
  titleFontStack: z.string().optional().default("'TT Norms Pro', Arial, sans-serif"),
  titleFontSize: z.string().optional().default("36px"),
  titleFontWeight: z.string().optional().default("700"),
  titleColor: z.string().optional().default("#1E3A5F"),
  titleLineHeight: z.string().optional().default("1.2"),
  titleTextAlign: z.string().optional().default("center"),
  titleTextTransform: z.string().optional().default("none"),
  titleLetterSpacing: z.string().optional().default("0"),
  titleMarginBottom: z.string().optional().default("16px"),
  // Subtitle
  showSubtitle: z.boolean().optional().default(true),
  subtitleText: z.string().optional().default("Add your subheadline text here"),
  subtitleFontStack: z.string().optional().default("'TT Norms Pro', Arial, sans-serif"),
  subtitleFontSize: z.string().optional().default("16px"),
  subtitleFontWeight: z.string().optional().default("400"),
  subtitleColor: z.string().optional().default("#4B5563"),
  subtitleLineHeight: z.string().optional().default("1.5"),
  subtitleTextAlign: z.string().optional().default("center"),
  subtitleMarginBottom: z.string().optional().default("24px"),
  // Counter
  showCounter: z.boolean().optional().default(false),
  counterAlign: z.string().optional().default("center"),
  counterMarginBottom: z.string().optional().default("24px"),
  counterDays: z.string().optional().default("05"),
  counterHours: z.string().optional().default("12"),
  counterMinutes: z.string().optional().default("30"),
  counterSeconds: z.string().optional().default("00"),
  counterUnitBgColor: z.string().optional().default("#f5f5f5"),
  counterUnitPadding: z.string().optional().default("12px 16px"),
  counterUnitBorderRadius: z.string().optional().default("8px"),
  counterNumberFontSize: z.string().optional().default("28px"),
  counterNumberFontWeight: z.string().optional().default("700"),
  counterNumberColor: z.string().optional().default("#1E3A5F"),
  counterLabelFontSize: z.string().optional().default("10px"),
  counterLabelColor: z.string().optional().default("#6B7280"),
  counterSeparator: z.string().optional().default(":"),
  // Primary Button
  showButton: z.boolean().optional().default(true),
  buttonText: z.string().optional().default("Shop Now"),
  buttonUrl: z.string().optional().default("#"),
  buttonAlign: z.string().optional().default("center"),
  buttonFontStack: z.string().optional().default("'TT Norms Pro', Arial, sans-serif"),
  buttonFontSize: z.string().optional().default("14px"),
  buttonFontWeight: z.string().optional().default("600"),
  buttonTextColor: z.string().optional().default("#ffffff"),
  buttonBgColor: z.string().optional().default("#1E3A5F"),
  buttonPadding: z.string().optional().default("14px 32px"),
  buttonBorderRadius: z.string().optional().default("4px"),
  buttonTextTransform: z.string().optional().default("uppercase"),
  buttonLetterSpacing: z.string().optional().default("1px"),
  buttonMarginTop: z.string().optional().default("0"),
  buttonMarginBottom: z.string().optional().default("0"),
  // Secondary Button
  showSecondaryButton: z.boolean().optional().default(false),
  secondaryButtonText: z.string().optional().default("Learn More"),
  secondaryButtonUrl: z.string().optional().default("#"),
  secondaryButtonFontStack: z.string().optional().default("'TT Norms Pro', Arial, sans-serif"),
  secondaryButtonFontSize: z.string().optional().default("14px"),
  secondaryButtonFontWeight: z.string().optional().default("500"),
  secondaryButtonTextColor: z.string().optional().default("#1E3A5F"),
  secondaryButtonBgColor: z.string().optional().default("transparent"),
  secondaryButtonPadding: z.string().optional().default("12px 24px"),
  secondaryButtonBorderRadius: z.string().optional().default("4px"),
  secondaryButtonBorder: z.boolean().optional().default(true),
  secondaryButtonBorderColor: z.string().optional().default("#1E3A5F"),
  secondaryButtonMarginTop: z.string().optional().default("12px"),
});

export const textStyles = ["simple", "featured", "quote", "callout"] as const;
export type TextStyle = typeof textStyles[number];

export const textConfigSchema = moduleConfigSchema.extend({
  style: z.enum(textStyles).optional().default("simple"),
  content: z.string().optional(),
  fontSize: z.string().optional(),
  fontWeight: z.string().optional(),
  lineHeight: z.string().optional(),
});

export const buttonStyles = ["solid", "outline", "pill", "ghost"] as const;
export type ButtonStyle = typeof buttonStyles[number];

export const imageStyles = ["full-width", "rounded", "framed", "shadow"] as const;
export type ImageStyle = typeof imageStyles[number];

export const twoColumnConfigSchema = moduleConfigSchema.extend({
  leftContent: z.string().optional(),
  rightContent: z.string().optional(),
  leftImageUrl: z.string().optional(),
  rightImageUrl: z.string().optional(),
  columnRatio: z.enum(["50-50", "60-40", "40-60", "70-30", "30-70"]).optional(),
  gap: z.string().optional(),
});

export const productGridStyles = ["compact", "spaced"] as const;
export type ProductGridStyle = typeof productGridStyles[number];

export const productGridFieldsSchema = z.object({
  showName: z.boolean().optional().default(true),
  showPrice: z.boolean().optional().default(true),
  showSalePrice: z.boolean().optional().default(true),
  showCategory: z.boolean().optional().default(false),
  showGender: z.boolean().optional().default(false),
  showColor: z.boolean().optional().default(false),
  showStock: z.boolean().optional().default(false),
  showDescription: z.boolean().optional().default(false),
});

export type ProductGridFields = z.infer<typeof productGridFieldsSchema>;

export const pimProductSchema = z.object({
  sku: z.string(),
  variantSku: z.string().optional(),
  name: z.string(),
  category: z.string().optional(),
  gender: z.string().optional(),
  colorName: z.string().optional(),
  primaryImageUrl: z.string().optional(),
  price: z.number().optional(),
  salePrice: z.number().optional(),
  currency: z.string().optional(),
  inStock: z.boolean().optional(),
  url: z.string().optional(),
});

export type PIMProduct = z.infer<typeof pimProductSchema>;

export const productGridConfigSchema = moduleConfigSchema.extend({
  style: z.enum(productGridStyles).optional().default("compact"),
  productGap: z.number().min(0).max(50).optional().default(10),
  showPrice: z.boolean().optional(),
  showDescription: z.boolean().optional(),
  productIds: z.array(z.string()).optional(),
  buttonText: z.string().optional(),
  usePIM: z.boolean().optional().default(false),
  pimSkus: z.array(z.string()).optional(),
  pimProducts: z.array(pimProductSchema).optional(),
  pimCountry: z.string().optional().default("SI"),
  fieldVisibility: productGridFieldsSchema.optional(),
});

export const footerConfigSchema = moduleConfigSchema.extend({
  companyName: z.string().optional(),
  address: z.string().optional(),
  unsubscribeText: z.string().optional(),
  socialLinks: z.array(z.object({
    platform: z.string(),
    url: z.string(),
  })).optional(),
});

export const spacerConfigSchema = moduleConfigSchema.extend({
  height: z.string().optional(),
});

export const buttonConfigSchema = moduleConfigSchema.extend({
  text: z.string().optional(),
  url: z.string().optional(),
  buttonColor: z.string().optional(),
  textColor: z.string().optional(),
  borderRadius: z.string().optional(),
  fullWidth: z.boolean().optional(),
});

export const imageConfigSchema = moduleConfigSchema.extend({
  imageUrl: z.string().optional(),
  imageAlt: z.string().optional(),
  width: z.string().optional(),
  linkUrl: z.string().optional(),
});

export const countdownConfigSchema = moduleConfigSchema.extend({
  targetTime: z.string().optional().default(""),
  width: z.number().optional().default(600),
  height: z.number().optional().default(120),
  bgColor: z.string().optional().default("1E3A5F"),
  textColor: z.string().optional().default("ffffff"),
  labelColor: z.string().optional(),
  separatorColor: z.string().optional(),
  fontSize: z.number().optional().default(48),
  font: z.string().optional().default("BebasNeue"),
  fontWeight: z.enum(["normal", "bold"]).optional().default("normal"),
  labelFontSize: z.number().optional(),
  labelFont: z.string().optional(),
  labelStyle: z.enum(["below", "above", "none"]).optional().default("below"),
  labelCase: z.enum(["uppercase", "lowercase", "capitalize", "none"]).optional().default("uppercase"),
  labels: z.string().optional().default("Days,Hrs,Mins,Secs"),
  labelDays: z.string().optional(),
  labelHours: z.string().optional(),
  labelMinutes: z.string().optional(),
  labelSeconds: z.string().optional(),
  timezone: z.string().optional().default("Europe/Ljubljana"),
  separator: z.string().optional().default(":"),
  separatorFont: z.string().optional(),
  spacing: z.number().optional().default(0),
  paddingX: z.number().optional().default(0),
  paddingY: z.number().optional().default(0),
  align: z.enum(["left", "center", "right"]).optional().default("center"),
  verticalAlign: z.enum(["top", "middle", "bottom"]).optional().default("middle"),
  labelGap: z.number().optional().default(5),
  showDays: z.boolean().optional().default(true),
  showHours: z.boolean().optional().default(true),
  showMinutes: z.boolean().optional().default(true),
  showSeconds: z.boolean().optional().default(true),
  padNumbers: z.boolean().optional().default(true),
  minDigits: z.number().optional().default(2),
  frames: z.number().optional().default(30),
  frameDelay: z.number().optional().default(1000),
  shadowColor: z.string().optional(),
  shadowBlur: z.number().optional().default(0),
  shadowOffsetX: z.number().optional().default(0),
  shadowOffsetY: z.number().optional().default(0),
  expiredText: z.string().optional().default("00:00:00:00"),
  expiredLabel: z.string().optional().default("EXPIRED"),
  linkUrl: z.string().optional(),
});

export interface EmailModule {
  _id: string;
  name: string;
  type: ModuleType;
  description: string;
  config: Record<string, any>;
  htmlTemplate: string;
  languages?: MultiLanguageContent;
  isDefault: boolean;
  isReusable?: boolean; // If true, module is locked and managed in Module Library (header/footer)
  created_at: Date;
  updated_at: Date;
}

export interface EmailTemplateModule {
  moduleId: string;
  instanceId: string;
  config: Record<string, any>;
  order: number;
}

export interface UtmParameter {
  key: string;
  value: string;
  source: "manual" | "dynamic";
  dynamicField?: string;
}

export interface LinkUtmConfig {
  linkId: string;
  linkUrl: string;
  linkLabel: string;
  utmParams: UtmParameter[];
}

export interface UtmConfig {
  enabled: boolean;
  globalUtm: {
    utm_source: string;
    utm_medium: string;
    utm_campaign: string;
    utm_content: string;
    utm_term: string;
  };
  linkUtms: LinkUtmConfig[];
}

// Per-language configuration for detached language versions
export interface LanguageVersion {
  modules: EmailTemplateModule[];
  subject?: string;
  preheader?: string;
  isDetached: boolean; // If true, this language version is independent
}

export interface EmailTemplate {
  _id: string;
  name: string;
  description: string;
  subject: string;
  preheader: string;
  modules: EmailTemplateModule[];
  languageVersions?: Partial<Record<SupportedLanguage, LanguageVersion>>; // Per-language module configurations
  globalConfig: {
    backgroundColor: string;
    contentWidth: string;
    fontFamily: string;
  };
  utmConfig?: UtmConfig;
  status: "draft" | "published";
  sendgridTemplateId?: string;
  sendgridVersionId?: string;
  created_at: Date;
  updated_at: Date;
}

export const languageContentSchema = z.object({
  htmlTemplate: z.string().default(""),
  linkPrefix: z.string().default(""),
});

export const multiLanguageContentSchema = z.object({
  sl: languageContentSchema.optional(),
  hr: languageContentSchema.optional(),
  sr: languageContentSchema.optional(),
  ro: languageContentSchema.optional(),
  bg: languageContentSchema.optional(),
  mk: languageContentSchema.optional(),
  bs: languageContentSchema.optional(),
  hu: languageContentSchema.optional(),
}).optional();

export const insertEmailModuleSchema = z.object({
  name: z.string().min(1, "Name is required"),
  type: z.enum(moduleTypes),
  description: z.string().default(""),
  config: z.record(z.any()).default({}),
  htmlTemplate: z.string().default(""),
  languages: multiLanguageContentSchema,
  isDefault: z.boolean().default(false),
  isReusable: z.boolean().default(false),
});

export type InsertEmailModule = z.infer<typeof insertEmailModuleSchema>;

export const utmParameterSchema = z.object({
  key: z.string(),
  value: z.string(),
  source: z.enum(["manual", "dynamic"]),
  dynamicField: z.string().optional(),
});

export const linkUtmConfigSchema = z.object({
  linkId: z.string(),
  linkUrl: z.string(),
  linkLabel: z.string(),
  utmParams: z.array(utmParameterSchema).default([]),
});

export const utmConfigSchema = z.object({
  enabled: z.boolean().default(false),
  globalUtm: z.object({
    utm_source: z.string().default(""),
    utm_medium: z.string().default(""),
    utm_campaign: z.string().default(""),
    utm_content: z.string().default(""),
    utm_term: z.string().default(""),
  }).default({}),
  linkUtms: z.array(linkUtmConfigSchema).default([]),
});

export const insertEmailTemplateSchema = z.object({
  name: z.string().min(1, "Name is required"),
  description: z.string().optional().default(""),
  subject: z.string().optional().default(""),
  preheader: z.string().optional().default(""),
  modules: z.array(z.object({
    moduleId: z.string(),
    instanceId: z.string(),
    config: z.record(z.any()).optional().default({}),
    order: z.number(),
  })).optional().default([]),
  globalConfig: z.object({
    backgroundColor: z.string().optional().default("#ffffff"),
    contentWidth: z.string().optional().default("600px"),
    fontFamily: z.string().optional().default("Arial, sans-serif"),
  }).optional().default({}),
  utmConfig: utmConfigSchema.optional(),
  status: z.enum(["draft", "published"]).optional().default("draft"),
});

export type InsertEmailTemplate = z.infer<typeof insertEmailTemplateSchema>;

export const dummyProducts = [
  {
    id: "prod-1",
    name: "Classic Denim Jacket",
    price: 89.99,
    currency: "EUR",
    imageUrl: "https://placehold.co/300x400/1E3A5F/ffffff?text=Jacket",
    description: "Timeless denim jacket with a modern fit",
    url: "https://example.com/products/denim-jacket"
  },
  {
    id: "prod-2",
    name: "Slim Fit Chinos",
    price: 59.99,
    currency: "EUR",
    imageUrl: "https://placehold.co/300x400/4B5563/ffffff?text=Chinos",
    description: "Comfortable slim fit chinos for everyday wear",
    url: "https://example.com/products/chinos"
  },
  {
    id: "prod-3",
    name: "Cotton Polo Shirt",
    price: 45.99,
    currency: "EUR",
    imageUrl: "https://placehold.co/300x400/9CA3AF/ffffff?text=Polo",
    description: "Premium cotton polo in various colors",
    url: "https://example.com/products/polo"
  },
  {
    id: "prod-4",
    name: "Leather Belt",
    price: 35.99,
    currency: "EUR",
    imageUrl: "https://placehold.co/300x400/1E3A5F/ffffff?text=Belt",
    description: "Genuine leather belt with brushed buckle",
    url: "https://example.com/products/belt"
  },
  {
    id: "prod-5",
    name: "Knit Sweater",
    price: 79.99,
    currency: "EUR",
    imageUrl: "https://placehold.co/300x400/6B7280/ffffff?text=Sweater",
    description: "Soft knit sweater for cool weather",
    url: "https://example.com/products/sweater"
  },
  {
    id: "prod-6",
    name: "Canvas Sneakers",
    price: 69.99,
    currency: "EUR",
    imageUrl: "https://placehold.co/300x400/374151/ffffff?text=Sneakers",
    description: "Classic canvas sneakers in multiple styles",
    url: "https://example.com/products/sneakers"
  }
];

// ============ IMAGE LIBRARY SCHEMAS ============

export const imageFolderSchema = z.object({
  id: z.string(),
  name: z.string(),
  parentId: z.string().nullable().default(null),
  createdAt: z.date().or(z.string()),
  updatedAt: z.date().or(z.string())
});

export type ImageFolder = z.infer<typeof imageFolderSchema>;

export const insertImageFolderSchema = imageFolderSchema.omit({ id: true, createdAt: true, updatedAt: true });
export type InsertImageFolder = z.infer<typeof insertImageFolderSchema>;

export const allowedImageTypes = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const;
export const allowedImageExtensions = ["png", "jpg", "jpeg", "webp", "gif"] as const;
export const maxImageSizeBytes = 5 * 1024 * 1024; // 5MB

export const libraryImageSchema = z.object({
  id: z.string(),
  fileName: z.string(),
  originalFileName: z.string(),
  mimeType: z.enum(allowedImageTypes),
  fileSize: z.number(),
  width: z.number().optional(),
  height: z.number().optional(),
  altText: z.string().default(""),
  folderId: z.string().nullable().default(null),
  storageProvider: z.string().default("replit-object-storage"),
  bucket: z.string(),
  objectKey: z.string(),
  cdnUrl: z.string(),
  isDeleted: z.boolean().default(false),
  deletedAt: z.date().or(z.string()).nullable().optional(),
  createdAt: z.date().or(z.string()),
  updatedAt: z.date().or(z.string())
});

export type LibraryImage = z.infer<typeof libraryImageSchema>;

export const insertLibraryImageSchema = libraryImageSchema.omit({ 
  id: true, 
  createdAt: true, 
  updatedAt: true,
  isDeleted: true,
  deletedAt: true
});
export type InsertLibraryImage = z.infer<typeof insertLibraryImageSchema>;

export const imageUsageEntityTypes = ["template", "module", "global-module"] as const;
export type ImageUsageEntityType = typeof imageUsageEntityTypes[number];

export const imageUsageSchema = z.object({
  id: z.string(),
  imageId: z.string(),
  entityType: z.enum(imageUsageEntityTypes),
  entityId: z.string(),
  fieldPath: z.string().optional(),
  createdAt: z.date().or(z.string())
});

export type ImageUsage = z.infer<typeof imageUsageSchema>;

export const insertImageUsageSchema = imageUsageSchema.omit({ id: true, createdAt: true });
export type InsertImageUsage = z.infer<typeof insertImageUsageSchema>;
