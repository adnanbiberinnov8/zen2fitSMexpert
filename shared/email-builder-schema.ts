import { z } from "zod";

export const moduleTypes = [
  "header",
  "hero",
  "text",
  "two-column",
  "product-grid",
  "footer",
  "spacer",
  "button",
  "image"
] as const;

export type ModuleType = typeof moduleTypes[number];

// Reusable modules are locked components that can only be selected, not edited in templates
// They are managed centrally in the Module Library
export const reusableModuleTypes: ModuleType[] = ["header", "footer"];

// Editable modules can be customized directly in the template editor
export const editableModuleTypes: ModuleType[] = ["hero", "text", "two-column", "product-grid", "spacer", "button", "image"];

export const isReusableModuleType = (type: ModuleType): boolean => reusableModuleTypes.includes(type);

export const supportedLanguages = ["sl", "hr", "sr", "ro", "bg", "mk", "bs", "hu"] as const;
export type SupportedLanguage = typeof supportedLanguages[number];

export const languageLabels: Record<SupportedLanguage, string> = {
  sl: "Slovenian",
  hr: "Croatian",
  sr: "Serbian",
  ro: "Romanian",
  bg: "Bulgarian",
  mk: "Macedonian",
  bs: "Bosnian",
  hu: "Hungarian"
};

// Countries for global modules (headers/footers)
export const supportedCountries = ["SI", "HR", "RS", "RO", "BG", "MK", "BA", "HU"] as const;
export type SupportedCountry = typeof supportedCountries[number];

export const countryLabels: Record<SupportedCountry, string> = {
  SI: "Slovenia",
  HR: "Croatia",
  RS: "Serbia",
  RO: "Romania",
  BG: "Bulgaria",
  MK: "North Macedonia",
  BA: "Bosnia and Herzegovina",
  HU: "Hungary"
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

export const heroStyles = ["minimal", "classic", "overlay", "split", "centered"] as const;
export type HeroStyle = typeof heroStyles[number];

export const heroConfigSchema = moduleConfigSchema.extend({
  style: z.enum(heroStyles).optional().default("classic"),
  imageUrl: z.string().optional(),
  imageAlt: z.string().optional(),
  headline: z.string().optional(),
  subheadline: z.string().optional(),
  buttonText: z.string().optional(),
  buttonUrl: z.string().optional(),
  buttonColor: z.string().optional(),
  overlayColor: z.string().optional(),
  overlayOpacity: z.number().min(0).max(1).optional(),
  headlineSize: z.enum(["small", "medium", "large"]).optional(),
  layout: z.enum(["image-top", "image-bottom", "image-left", "image-right"]).optional(),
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

export const productGridStyles = ["grid", "carousel", "list", "cards"] as const;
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
  style: z.enum(productGridStyles).optional().default("grid"),
  columns: z.number().min(1).max(4).optional(),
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
  country?: SupportedCountry; // Country that owns this global module (for headers/footers)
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

export interface EmailTemplate {
  _id: string;
  name: string;
  description: string;
  subject: string;
  preheader: string;
  modules: EmailTemplateModule[];
  globalConfig: {
    backgroundColor: string;
    contentWidth: string;
    fontFamily: string;
  };
  utmConfig?: UtmConfig;
  status: "draft" | "published";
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
  country: z.enum(supportedCountries).optional(),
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
