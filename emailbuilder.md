# Email Builder - Product Requirements Document

## 1. Overview

The Email Builder is a comprehensive drag-and-drop email template creation system supporting multi-language content, reusable modules, product integration via PIM, image library management, and advanced styling with countdown timers.

**Key Technologies:**
- Frontend: React + TypeScript with Wouter routing, TanStack React Query
- Backend: Node.js/Express with MongoDB
- Rendering: Handlebars-like template interpolation for email-safe HTML
- Storage: Replit Object Storage or External S3

---

## 2. Module System

### 2.1 Module Types

The system supports **9 module types**, each with distinct properties:

| Module Type | Category | Purpose | Editable in Template |
|-------------|----------|---------|---------------------|
| **header** | Reusable | Global header/branding | No (locked in library) |
| **footer** | Reusable | Global footer/legal | No (locked in library) |
| **hero** | Editable | Full-width banner with image, title, buttons, counter | Yes |
| **text** | Editable | Flexible text content (4 style variants) | Yes |
| **two-column** | Editable | Side-by-side content with image support | Yes |
| **products** | Editable | Product grid with PIM integration | Yes |
| **spacer** | Editable | Vertical spacing element | Yes |
| **button** | Editable | Single CTA button | Yes |
| **image** | Editable | Image with alt text and link URL | Yes |

### 2.2 Reusable vs Editable Modules

**Reusable Modules** (header, footer):
- Managed centrally in "Global Modules" section
- Locked from direct editing in template editor
- Can only be selected/included in templates
- Serve as brand-standard components

**Editable Modules** (all others):
- Can be created, customized, and deleted
- Can be edited directly within template editor
- Stored in Module Library with version control

### 2.3 Module Data Structure

```typescript
interface EmailModule {
  _id: string;
  name: string;
  type: ModuleType; // "header" | "footer" | "hero" | "text" | "two-column" | "products" | "spacer" | "button" | "image"
  description: string;
  config: Record<string, any>;           // JSON config object
  htmlTemplate: string;                  // Main template with {{variable}} placeholders
  languages?: MultiLanguageContent;      // Per-language HTML variants
  isDefault: boolean;                    // Can mark one module per type as default
  isReusable?: boolean;                  // True for header/footer
  created_at: Date;
  updated_at: Date;
}
```

### 2.4 Module Configuration Schemas

Each module type has specific configuration options validated via Zod schemas:

#### Hero Module Config (Most Complex)

```typescript
interface HeroConfig {
  // Background
  backgroundColor: string;
  backgroundImage?: string;
  backgroundOverlay?: boolean;
  backgroundOverlayColor?: string;
  backgroundOverlayOpacity?: number;

  // Title Typography
  title: string;
  titleFontFamily: string;
  titleFontSize: string;
  titleFontWeight: string;
  titleColor: string;
  titleAlign: "left" | "center" | "right";
  titleTextTransform: "none" | "uppercase" | "lowercase" | "capitalize";

  // Subtitle Typography
  subtitle?: string;
  subtitleFontFamily: string;
  subtitleFontSize: string;
  subtitleFontWeight: string;
  subtitleColor: string;
  subtitleAlign: "left" | "center" | "right";

  // Tags (Badge-style labels)
  tags?: string[];
  tagBackgroundColor?: string;
  tagTextColor?: string;

  // Counter (Countdown Timer)
  showCounter: boolean;
  counterAlign: "left" | "center" | "right";
  counterMarginBottom: string;
  counterDays: string;
  counterHours: string;
  counterMinutes: string;
  counterSeconds: string;
  counterUnitBgColor: string;
  counterUnitPadding: string;
  counterUnitBorderRadius: string;
  counterNumberFontSize: string;
  counterNumberFontWeight: string;
  counterNumberColor: string;
  counterLabelFontSize: string;
  counterLabelColor: string;
  counterSeparator: string;

  // Primary Button
  showPrimaryButton: boolean;
  primaryButtonText: string;
  primaryButtonUrl: string;
  primaryButtonBgColor: string;
  primaryButtonTextColor: string;
  primaryButtonPadding: string;
  primaryButtonBorderRadius: string;
  primaryButtonTextTransform: string;

  // Secondary Button
  showSecondaryButton: boolean;
  secondaryButtonText: string;
  secondaryButtonUrl: string;
  secondaryButtonBorderColor: string;
  secondaryButtonTextColor: string;
  secondaryButtonPadding: string;
  secondaryButtonBorderRadius: string;
}
```

#### Text Module Config

```typescript
interface TextConfig {
  style: "simple" | "featured" | "quote" | "callout";
  content: string;              // HTML or plain text
  fontSize: string;
  fontWeight: string;
  lineHeight: string;
  alignment: "left" | "center" | "right";
  backgroundColor: string;
  textColor: string;
  padding: string;
  // Featured style specific
  borderLeftColor?: string;
  borderLeftWidth?: string;
}
```

#### Products Module Config

```typescript
interface ProductsConfig {
  style: "compact" | "spaced";
  productGap: number;           // 0-50px
  columns: number;              // 1-4

  // PIM Integration
  usePIM: boolean;
  pimSkus: string[];            // Array of SKU strings
  pimProducts: PIMProduct[];    // Pre-fetched product data
  pimCountry: string;           // Country code for pricing (default: "SI")

  // Field Visibility
  fieldVisibility: {
    showName: boolean;
    showPrice: boolean;
    showSalePrice: boolean;
    showCategory: boolean;
    showGender: boolean;
    showColor: boolean;
    showStock: boolean;
    showDescription: boolean;
  };

  // Styling
  imageWidth: string;
  nameFontSize: string;
  priceFontSize: string;
  priceColor: string;
  salePriceColor: string;
}
```

#### Two-Column Module Config

```typescript
interface TwoColumnConfig {
  leftColumnWidth: string;      // e.g., "50%"
  rightColumnWidth: string;
  gap: string;

  // Left Column Content
  leftType: "image" | "text";
  leftImageUrl?: string;
  leftImageAlt?: string;
  leftText?: string;

  // Right Column Content
  rightType: "image" | "text";
  rightImageUrl?: string;
  rightImageAlt?: string;
  rightText?: string;

  // Styling
  backgroundColor: string;
  padding: string;
  verticalAlign: "top" | "middle" | "bottom";
}
```

#### Spacer Module Config

```typescript
interface SpacerConfig {
  height: string;               // e.g., "20px", "2em"
  backgroundColor: string;
}
```

#### Button Module Config

```typescript
interface ButtonConfig {
  style: "solid" | "outline" | "pill" | "ghost";
  text: string;
  url: string;
  alignment: "left" | "center" | "right";
  backgroundColor: string;
  textColor: string;
  borderColor: string;
  borderRadius: string;
  padding: string;
  fontSize: string;
  fontWeight: string;
  textTransform: "none" | "uppercase" | "lowercase";
  fullWidth: boolean;
}
```

#### Image Module Config

```typescript
interface ImageConfig {
  imageUrl: string;
  imageAlt: string;
  width: string;                // px or %
  alignment: "left" | "center" | "right";
  linkUrl?: string;
  borderRadius?: string;
  style: "full-width" | "rounded" | "framed" | "shadow";
}
```

---

## 3. Email Template Structure

### 3.1 Template Data Model

```typescript
interface EmailTemplate {
  _id: string;
  name: string;
  description: string;
  subject: string;
  preheader: string;
  modules: EmailTemplateModule[];           // Default module instances
  languageVersions?: {                       // Per-language overrides
    [language: string]: LanguageVersion
  };
  globalConfig: {
    backgroundColor: string;                // Email wrapper color
    contentWidth: string;                   // Email width (default: 600px)
    fontFamily: string;                     // Default font stack
  };
  utmConfig?: UtmConfig;                    // Campaign tracking
  status: "draft" | "published";
  created_at: Date;
  updated_at: Date;
}
```

### 3.2 Template Module Instance

When a module is added to a template, it creates an instance:

```typescript
interface EmailTemplateModule {
  moduleId: string;           // Reference to EmailModule._id
  instanceId: string;         // Unique instance identifier (UUID)
  config: Record<string, any>; // Instance-specific config overrides
  order: number;              // Display order (0, 1, 2...)
}
```

### 3.3 Language Versions

Templates support per-language customization through detached language versions:

```typescript
interface LanguageVersion {
  modules: EmailTemplateModule[];  // Language-specific module instances
  subject?: string;                // Language-specific email subject
  preheader?: string;              // Language-specific preheader
  isDetached: boolean;             // true = independent from default
}
```

**Workflow:**
1. Create template with default (Slovenian) modules
2. User clicks "Detach Language" for specific language
3. System creates independent copy of module instances for that language
4. User can edit language version separately
5. Can "Attach Language" to revert to default modules

**Supported Languages (8 total):**
| Code | Language |
|------|----------|
| `sl` | Slovenian (default) |
| `hr` | Croatian |
| `sr` | Serbian (Latin alphabet) |
| `ro` | Romanian |
| `bg` | Bulgarian |
| `mk` | Macedonian |
| `bs` | Bosnian |
| `hu` | Hungarian |

---

## 4. Styling System

### 4.1 Style Variants by Module Type

| Module Type | Available Styles |
|-------------|------------------|
| **hero** | `universal` (only variant) |
| **text** | `simple`, `featured`, `quote`, `callout` |
| **products** | `compact`, `spaced` |
| **image** | `full-width`, `rounded`, `framed`, `shadow` |
| **button** | `solid`, `outline`, `pill`, `ghost` |
| **two-column** | `default` |
| **spacer** | `default` |

### 4.2 Module Style Database Model

```typescript
interface ModuleStyle {
  _id: string;
  moduleType: string;           // e.g., "text", "hero"
  name: string;                 // e.g., "featured", "callout"
  label: string;                // Display name
  description: string;
  htmlTemplate: string;         // Handlebars-style template
  previewHtml: string;          // Generated preview
  isDefault: boolean;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}
```

**Features:**
- Create custom style variants for any module type
- Duplicate existing styles to customize
- Mark as active/inactive
- Cannot delete default styles
- Unique constraint on (moduleType, name)

---

## 5. Image Library System

### 5.1 Storage Architecture

- **Primary:** Replit Object Storage (if available)
- **Fallback:** External S3 (configurable via environment variables)
- CDN URL generation for both providers

**Environment Variables for S3:**
```
AWS_ACCESS_KEY_ID
AWS_SECRET_ACCESS_KEY
AWS_S3_BUCKET
AWS_S3_REGION
AWS_S3_ENDPOINT (optional, for S3-compatible services)
```

### 5.2 Image Model

```typescript
interface LibraryImage {
  id: string;
  fileName: string;             // Sanitized filename
  originalFileName: string;     // Original upload name
  mimeType: "image/png" | "image/jpeg" | "image/webp" | "image/gif";
  fileSize: number;             // Bytes
  width?: number;               // Extracted from image metadata
  height?: number;
  altText: string;              // Accessibility + SEO
  folderId?: string;            // Folder organization
  storageProvider: string;      // "replit" or "s3"
  bucket: string;
  objectKey: string;            // Path in object storage
  cdnUrl: string;               // Full CDN/access URL
  isDeleted: boolean;           // Soft delete flag
  deletedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}
```

**Constraints:**
- Max file size: 5MB
- Allowed types: PNG, JPEG, WebP, GIF
- Auto-extract dimensions from uploaded images
- 50-character limit on sanitized filename

### 5.3 Image Folder Organization

```typescript
interface ImageFolder {
  id: string;
  name: string;
  parentId?: string;            // Hierarchical support
  createdAt: Date;
  updatedAt: Date;
}
```

### 5.4 Image Usage Tracking

System tracks where images are used to prevent accidental deletion:

```typescript
interface ImageUsage {
  id: string;
  imageId: string;
  entityType: "template" | "module" | "global-module";
  entityId: string;
  fieldPath?: string;           // Which field (e.g., "heroImage")
  createdAt: Date;
}
```

---

## 6. Email Rendering System

### 6.1 Rendering Pipeline

```
EmailTemplate (DB)
       ↓
Load modules by ID
       ↓
Merge template-level + instance-level config
       ↓
renderModuleHtml() → interpolateTemplate()
       ↓
Concatenate all rendered modules
       ↓
wrapInEmailLayout()
       ↓
(Optional) applyUtmToHtml()
       ↓
Final HTML output
```

### 6.2 Template Interpolation

**Pattern:** Handlebars-style with double curly braces

```html
<div style="background-color: {{backgroundColor}}">
  <h1>{{title}}</h1>
  <a href="{{buttonUrl}}">{{buttonText}}</a>
</div>
```

**Features:**
- Case-insensitive key matching with regex
- Whitespace-tolerant: `{{ key }}` same as `{{key}}`
- Missing keys silently replaced with empty string
- Supports conditional blocks: `{{#if showButton}}...{{/if}}`

### 6.3 Language-Specific Rendering

Fallback chain for multi-language:
1. Check if language version is detached AND has modules
2. Use language-specific module HTML if available (`languages[lang].htmlTemplate`)
3. Fallback to Slovenian content (`languages['sl'].htmlTemplate`)
4. Finally use main `htmlTemplate` field

### 6.4 Email Layout Wrapper

All rendered module HTML is wrapped in email-safe container:

```html
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <style>
    /* Email client resets */
    body { margin: 0; padding: 0; }
    table { border-collapse: collapse; }
    /* ... */
  </style>
</head>
<body style="background-color: {{backgroundColor}};">
  <table role="presentation" width="100%">
    <tr>
      <td align="center">
        <table width="{{contentWidth}}" style="font-family: {{fontFamily}};">
          <!-- Module HTML inserted here -->
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
```

---

## 7. Countdown Timer Feature

### 7.1 Overview

Built into **hero module** via `showCounter` config flag. Generates a static PNG image of the countdown at render time.

### 7.2 Countdown Timer Service

```typescript
interface CountdownTimerOptions {
  endDate: Date;
  bgColor?: string;
  numberColor?: string;
  labelColor?: string;
  boxBgColor?: string;
  dayLabel?: string;            // e.g., "dni" (Slovenian for "days")
  hourLabel?: string;
  minLabel?: string;
  secLabel?: string;
  width?: number;
  showDays?: boolean;
}
```

**Implementation:**
- Uses Node.js `canvas` library to generate PNG dynamically
- Calculates days/hours/minutes/seconds from endDate to render time
- Customizable colors for numbers, labels, box backgrounds
- Optional days toggle (show 3 or 4 units)
- Box-style layout with padding and border-radius

### 7.3 Hero Module Counter Properties

```typescript
// Counter configuration in Hero module
showCounter: boolean;
counterAlign: "left" | "center" | "right";
counterMarginBottom: string;
counterDays: string;            // Formatted "05"
counterHours: string;           // Formatted "12"
counterMinutes: string;         // Formatted "30"
counterSeconds: string;         // Formatted "00"
counterUnitBgColor: string;
counterUnitPadding: string;
counterUnitBorderRadius: string;
counterNumberFontSize: string;
counterNumberFontWeight: string;
counterNumberColor: string;
counterLabelFontSize: string;
counterLabelColor: string;
counterSeparator: string;       // ":" by default
```

---

## 8. PIM (Product Information Management) Integration

### 8.1 PIM Service

**External API:** Configured via `PIM_BASE_URL` environment variable

**Authentication:** X-API-Key header (from `PIM_API_KEY` environment variable)

### 8.2 PIM Product Data Structure

```typescript
interface PIMProductFlattened {
  sku: string;                  // Primary identifier
  variantSku?: string;          // Variant SKU if applicable
  name: string;
  category?: string;
  gender?: string;
  colorName?: string;
  primaryImageUrl?: string;
  price?: number;
  salePrice?: number;           // For sales/discounts
  currency?: string;            // e.g., "EUR"
  inStock?: boolean;
  url?: string;                 // Product page URL
}
```

### 8.3 PIM API Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/email-builder/pim/health` | GET | Health check |
| `/api/email-builder/pim/categories` | GET | Available categories |
| `/api/email-builder/pim/search` | GET | Search products (query, category, gender, limit) |
| `/api/email-builder/pim/product/:sku` | GET | Get single product with stock (country param) |
| `/api/email-builder/pim/products` | POST | Bulk product lookup by SKUs |

### 8.4 PIM Workflow in Products Module

1. User enables `usePIM` in product module config
2. User enters SKUs in the SKU input field
3. System calls `/api/email-builder/pim/products` with SKU array
4. Returns flattened product objects with current pricing/stock
5. Config stores both SKUs and fetched product data
6. Render time uses fetched data for display

---

## 9. Translation & Localization

### 9.1 Translation Service

Uses Anthropic Claude API for HTML translation.

**Key Constraints:**
- Only translates visible text content
- Preserves HTML tags, attributes, CSS
- Preserves template variables: `{{...}}`
- Preserves URLs and image paths
- Serbian: Forces Latin alphabet (not Cyrillic)

### 9.2 Translation API Endpoints

**Module-level translation:**
```
POST /api/email-builder/translate-template
Body: {
  modules: Array<{ moduleId, type, config }>,
  targetLanguages: string[],
  sourceLanguage: string
}
Response: {
  translations: {
    [moduleId]: {
      [language]: { htmlTemplate: string }
    }
  }
}
```

**Single translation:**
```
POST /api/email-builder/translate
Body: {
  htmlContent: string,
  sourceLanguage: string,
  targetLanguage: string
}
Response: { translated: string }
```

**Bulk translation to all languages:**
```
POST /api/email-builder/translate-all
Body: {
  htmlContent: string,
  sourceLanguage: string
}
Response: {
  translations: {
    [language]: string
  }
}
```

### 9.3 Multi-Language Content Storage

Modules can store language-specific HTML:

```typescript
interface LanguageContent {
  htmlTemplate: string;         // Localized HTML
  linkPrefix: string;           // URL prefix for this language
}

type MultiLanguageContent = Record<SupportedLanguage, LanguageContent>;
```

---

## 10. Test Email Functionality

### 10.1 Test Email Chunk Model

```typescript
interface TestEmailChunk {
  _id: string;
  emails: string[];             // Array of email addresses
  label?: string;               // User-friendly name
  lastUsedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}
```

### 10.2 Features

**Chunk Management:**
- Group multiple test emails together
- Name/label for organization
- Track "last used" time for sorting
- Deduplication: same email set returns existing chunk

### 10.3 API Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/test-email-chunks` | GET | List recent chunks (max 20) |
| `/api/test-email-chunks` | POST | Create or get existing chunk |
| `/api/test-email-chunks/:id/use` | PATCH | Mark as used (updates lastUsedAt) |
| `/api/test-email-chunks/:id` | DELETE | Delete chunk |

---

## 11. UTM Campaign Tracking

### 11.1 UTM Configuration

```typescript
interface UtmConfig {
  enabled: boolean;
  globalUtm: {
    utm_source: string;         // e.g., "email"
    utm_medium: string;         // e.g., "newsletter"
    utm_campaign: string;       // e.g., "spring-sale"
    utm_content: string;        // e.g., "hero-section"
    utm_term: string;           // e.g., "summer-clothes"
  };
  linkUtms: LinkUtmConfig[];
}
```

### 11.2 Link-Level UTM Overrides

```typescript
interface LinkUtmConfig {
  linkId: string;
  linkUrl: string;
  linkLabel: string;
  utmParams: UtmParameter[];
}

interface UtmParameter {
  key: string;                  // e.g., "utm_source"
  value: string;                // e.g., "email"
  source: "manual" | "dynamic";
  dynamicField?: string;        // For dynamic values from context
}
```

### 11.3 UTM Application Process

When UTM tracking is enabled:
1. Extracts all links from rendered HTML
2. Adds global UTM parameters to each link
3. Applies link-specific UTM overrides if defined
4. Sanitizes values for URL compatibility
5. Handles both absolute and relative URLs

---

## 12. Complete API Reference

### Module Management

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/email-builder/modules` | GET | List all modules |
| `/api/email-builder/modules` | POST | Create new module |
| `/api/email-builder/modules/:id` | GET | Get module by ID |
| `/api/email-builder/modules/:id` | PATCH | Update module |
| `/api/email-builder/modules/:id` | DELETE | Delete module |
| `/api/email-builder/modules/:id/set-default` | POST | Set as default for type |

### Template Management

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/email-builder/templates` | GET | List all templates |
| `/api/email-builder/templates` | POST | Create new template |
| `/api/email-builder/templates/:id` | GET | Get template by ID |
| `/api/email-builder/templates/:id` | PATCH | Update template |
| `/api/email-builder/templates/:id` | DELETE | Delete template |
| `/api/email-builder/templates/:id/duplicate` | POST | Duplicate template |
| `/api/email-builder/templates/:id/detach-language` | POST | Detach language version |
| `/api/email-builder/templates/:id/attach-language` | POST | Attach language version |
| `/api/email-builder/templates/:id/language/:lang/modules` | PATCH | Update language modules |
| `/api/email-builder/templates/:id/render` | GET | Render template HTML |
| `/api/email-builder/templates/preview` | POST | Preview template |
| `/api/email-builder/templates/:id/links` | GET | Extract links from template |

### Image Management

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/email-builder/images/upload` | POST | Upload image |
| `/api/email-builder/images` | GET | List images |
| `/api/email-builder/images/:id` | GET | Get image by ID |
| `/api/email-builder/images/:id` | DELETE | Delete image |

### Styling

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/module-styles` | GET | List all styles |
| `/api/module-styles/:id` | GET | Get style by ID |
| `/api/module-styles` | POST | Create new style |
| `/api/module-styles/:id` | PUT | Update style |
| `/api/module-styles/:id` | DELETE | Delete style |
| `/api/module-styles/:id/duplicate` | POST | Duplicate style |
| `/api/module-styles/seed-defaults` | POST | Seed default styles |

### Translation

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/email-builder/translate` | POST | Translate single content |
| `/api/email-builder/translate-all` | POST | Translate to all languages |
| `/api/email-builder/translate-template` | POST | Translate template modules |

---

## 13. Frontend Architecture

### 13.1 Pages

| Route | Component | Description |
|-------|-----------|-------------|
| `/email-builder` | `EmailBuilder.tsx` | Main dashboard (templates + modules) |
| `/email-builder/:templateId` | `EmailTemplateEditor.tsx` | Template editor with drag-drop |
| `/email-builder/images` | `ImageLibrary.tsx` | Image library management |
| `/email-builder/global-modules` | Part of `ModuleLibrary.tsx` | Header/footer management |
| `/email-builder/module-styles` | `EmailStyles.tsx` | Style variant editor |

### 13.2 Key Components

| Component | Purpose |
|-----------|---------|
| `ImagePicker.tsx` | Image library browser modal |
| `InlineImageEditor.tsx` | Image settings/upload inline |
| `TestEmailChunkSelector.tsx` | Test email group selection |
| `ObjectUploader.tsx` | Generic file upload with progress |

### 13.3 State Management

- **TanStack React Query:** Server state (modules, templates, images)
- **useState:** Local UI state
- **DnD Kit:** Drag-and-drop module ordering

### 13.4 Key UI Features

- Live preview of templates (desktop + mobile modes)
- HTML source view for debugging
- Drag-drop module reordering
- Inline editing of module config
- Language switcher with independent module editing per language
- Image library with folder organization
- UTM builder interface
- Mobile-responsive email preview

---

## 14. Database Collections

| Collection | Purpose |
|------------|---------|
| `emailmodules` | Module definitions |
| `emailtemplates` | Template compositions |
| `modulestyles` | Style variants |
| `libraryimages` | Image library |
| `imagefolders` | Image folder hierarchy |
| `imageusages` | Usage tracking |
| `testemailchunks` | Test email groups |

### Indexes

- **Templates:** by name, status, created_at
- **Modules:** by type, name, isDefault
- **Images:** by folderId, isDeleted, createdAt
- **ModuleStyles:** unique (moduleType, name)

---

## 15. Security & Validation

### Input Validation

- Zod schemas for all module/template configs
- File type whitelisting (PNG, JPEG, WebP, GIF)
- File size limits (5MB max)
- Email address normalization (lowercase, trim)

### Output Safety

- Handlebars-style templates don't execute code
- Variable interpolation only replaces strings
- HTML structure preserved through rendering
- No arbitrary JavaScript execution

### Storage Security

- API key required for PIM (environment variable)
- Replit Object Storage ACL controls
- Soft delete for images (isDeleted flag)

---

## 16. Environment Variables

```bash
# Database
MONGODB_URI=mongodb://...

# PIM Integration
PIM_API_KEY=your_pim_api_key

# Translation (Anthropic Claude)
ANTHROPIC_API_KEY=your_anthropic_key

# External S3 (if not using Replit Object Storage)
AWS_ACCESS_KEY_ID=...
AWS_SECRET_ACCESS_KEY=...
AWS_S3_BUCKET=...
AWS_S3_REGION=...
AWS_S3_ENDPOINT=...  # Optional, for S3-compatible services
```

---

## 17. Complete Module HTML Templates

This section contains the full HTML code for each module type, including all style variants and configuration variables.

---

### 17.1 HEADER MODULE

**Purpose:** Global header/branding section with logo

**Full HTML Template:**

```html
<!--[if mso | IE]><table align="center" border="0" cellpadding="0" cellspacing="0" role="presentation" style="width:600px;" width="600"><tr><td style="line-height:0;font-size:0;mso-line-height-rule:exactly;"><![endif]-->
<div class="r e y" style="background:{{backgroundColor}};background-color:{{backgroundColor}};margin:0px auto;max-width:600px;">
<table align="center" border="0" cellpadding="0" cellspacing="0" role="presentation" style="background:{{backgroundColor}};background-color:{{backgroundColor}};width:100%;">
<tbody>
<tr>
<td style="border:none;direction:ltr;font-size:0;padding:{{padding}};text-align:{{alignment}};">
<!--[if mso | IE]><table role="presentation" border="0" cellpadding="0" cellspacing="0"><tr><td style="vertical-align:middle;width:568px;"><![endif]-->
<div class="p h" style="font-size:0;text-align:{{alignment}};direction:ltr;display:inline-block;vertical-align:middle;width:100%;">
<table border="0" cellpadding="0" cellspacing="0" role="presentation" style="border:none;vertical-align:middle;" width="100%">
<tbody>
<tr>
<td align="{{alignment}}" style="font-size:0;padding:0;word-break:break-word;">
<table border="0" cellpadding="0" cellspacing="0" role="presentation" style="border-collapse:collapse;border-spacing:0;">
<tbody>
<tr>
<td style="width:{{logoWidth}};">
<a href="{{logoLinkUrl}}" target="_blank">
<img alt="{{logoAlt}}" src="{{logoUrl}}" style="border:0;display:block;outline:none;text-decoration:none;height:auto;width:100%;font-size:13px;" width="{{logoWidth}}">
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
```

**Configuration Variables:**

| Variable | Type | Default | Description |
|----------|------|---------|-------------|
| `backgroundColor` | string | `#ffffff` | Background color of header |
| `logoUrl` | string | - | URL to logo image |
| `logoWidth` | string | `150` | Width of logo in pixels |
| `logoAlt` | string | `Logo` | Alt text for logo image |
| `logoLinkUrl` | string | `#` | URL logo links to when clicked |
| `padding` | string | `20px 16px` | Padding around header content |
| `alignment` | string | `center` | Logo alignment: left, center, right |

---

### 17.2 FOOTER MODULE

**Purpose:** Global footer with contact info, legal links, and unsubscribe

**Full HTML Template:**

```html
<!--[if mso | IE]><table align="center" border="0" cellpadding="0" cellspacing="0" role="presentation" style="width:600px;" width="600"><tr><td style="line-height:0;font-size:0;mso-line-height-rule:exactly;"><![endif]-->
<div class="r e y" style="background:{{backgroundColor}};background-color:{{backgroundColor}};margin:0px auto;max-width:600px;">
<table align="center" border="0" cellpadding="0" cellspacing="0" role="presentation" style="background:{{backgroundColor}};background-color:{{backgroundColor}};width:100%;">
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
<!-- Contact Text -->
<tr>
<td align="center" class="m" style="font-size:0;padding-bottom:10px;word-break:break-word;">
<div style="font-family:'TT Norms Pro', 'Arial', sans-serif;font-size:12px;font-weight:400;line-height:117%;text-align:center;color:{{textColor}};">
<p style="Margin:0;mso-line-height-alt:14px;font-size:12px;line-height:117%;">{{contactText}}</p>
</div>
</td>
</tr>
<!-- Contact Email & Phone -->
<tr>
<td align="center" class="v ck m" style="font-size:0;padding-bottom:10px;word-break:break-word;">
<div class="i">
<!--[if mso | IE]><table role="presentation" border="0" cellpadding="0" cellspacing="0" align="center"><tr><td style="padding:0;padding-top:0;padding-left:0;padding-right:25px;padding-bottom:0;"><![endif]-->
<a class="l m" href="mailto:{{contactEmail}}" target="_blank" style="display:inline-block;color:#000000;font-family:'TT Norms Pro', 'Arial', sans-serif;font-size:13px;font-weight:normal;line-height:0;text-decoration:none;text-transform:none;padding:0;padding-top:0;padding-left:0;padding-right:25px;padding-bottom:0;">
<span style="font-size:12px;font-family:'TT Norms Pro', 'Arial', sans-serif;font-weight:400;color:{{textColor}};line-height:117%;mso-line-height-alt:14px;">{{contactEmail}}</span>
</a>
<!--[if mso | IE]></td><td style="padding:0;padding-top:0;padding-left:0;padding-right:0;padding-bottom:0;"><![endif]-->
<a class="l" href="tel:{{contactPhoneClean}}" target="_blank" style="display:inline-block;color:#000000;font-family:'TT Norms Pro', 'Arial', sans-serif;font-size:13px;font-weight:normal;line-height:0;text-decoration:none;text-transform:none;padding:0;padding-top:0;padding-left:0;padding-right:0;padding-bottom:0;">
<span style="font-size:12px;font-family:'TT Norms Pro', 'Arial', sans-serif;font-weight:400;color:{{textColor}};line-height:117%;mso-line-height-alt:14px;">{{contactPhone}}</span>
</a>
<!--[if mso | IE]></td></tr></table><![endif]-->
</div>
</td>
</tr>
<!-- Terms Link -->
<tr>
<td align="center" class="b x m" style="font-size:0;padding:0;padding-bottom:10px;word-break:break-word;">
<table border="0" cellpadding="0" cellspacing="0" role="presentation" style="border-collapse:separate;line-height:100%;">
<tbody>
<tr>
<td align="center" bgcolor="transparent" role="presentation" style="background:transparent;border:none;cursor:auto;mso-padding-alt:4px 0px 4px 0px;vertical-align:middle;" valign="middle">
<a href="{{termsUrl}}" style="display:inline-block;color:{{textColor}};font-family:'TT Norms Pro', 'Arial', sans-serif;font-size:13px;font-weight:normal;line-height:100%;margin:0;text-decoration:none;text-transform:none;padding:4px 0px 4px 0px;mso-padding-alt:0;" target="_blank">
<span style="font-size:12px;font-family:'TT Norms Pro', 'Arial', sans-serif;font-weight:400;color:{{textColor}};line-height:125%;text-decoration:underline;mso-line-height-alt:15px;">{{termsText}}</span>
</a>
</td>
</tr>
</tbody>
</table>
</td>
</tr>
<!-- Privacy Link -->
<tr>
<td align="center" class="b x m" style="font-size:0;padding:0;padding-bottom:10px;word-break:break-word;">
<table border="0" cellpadding="0" cellspacing="0" role="presentation" style="border-collapse:separate;line-height:100%;">
<tbody>
<tr>
<td align="center" bgcolor="transparent" role="presentation" style="background:transparent;border:none;cursor:auto;mso-padding-alt:4px 0px 4px 0px;vertical-align:middle;" valign="middle">
<a href="{{privacyUrl}}" style="display:inline-block;color:{{textColor}};font-family:'TT Norms Pro', 'Arial', sans-serif;font-size:13px;font-weight:normal;line-height:100%;margin:0;text-decoration:none;text-transform:none;padding:4px 0px 4px 0px;mso-padding-alt:0;" target="_blank">
<span style="font-size:12px;font-family:'TT Norms Pro', 'Arial', sans-serif;font-weight:400;color:{{textColor}};line-height:42%;text-decoration:underline;mso-line-height-alt:5px;">{{privacyText}}</span>
</a>
</td>
</tr>
</tbody>
</table>
</td>
</tr>
<!-- Loyalty Link -->
<tr>
<td align="center" class="b x m" style="font-size:0;padding:0;padding-bottom:10px;word-break:break-word;">
<table border="0" cellpadding="0" cellspacing="0" role="presentation" style="border-collapse:separate;line-height:100%;">
<tbody>
<tr>
<td align="center" bgcolor="transparent" role="presentation" style="background:transparent;border:none;cursor:auto;mso-padding-alt:4px 0px 4px 0px;vertical-align:middle;" valign="middle">
<a href="{{loyaltyUrl}}" style="display:inline-block;color:{{textColor}};font-family:'TT Norms Pro', 'Arial', sans-serif;font-size:13px;font-weight:normal;line-height:100%;margin:0;text-decoration:none;text-transform:none;padding:4px 0px 4px 0px;mso-padding-alt:0;" target="_blank">
<span style="font-size:12px;font-family:'TT Norms Pro', 'Arial', sans-serif;font-weight:400;color:{{textColor}};line-height:125%;text-decoration:underline;mso-line-height-alt:15px;">{{loyaltyText}}</span>
</a>
</td>
</tr>
</tbody>
</table>
</td>
</tr>
<!-- Consent Text -->
<tr>
<td align="center" class="m" style="font-size:0;padding-bottom:10px;word-break:break-word;">
<div style="font-family:'TT Norms Pro', 'Arial', sans-serif;font-size:12px;font-weight:400;line-height:125%;text-align:center;color:{{textColor}};">
<p style="Margin:0;mso-line-height-alt:15px;font-size:12px;line-height:125%;">{{consentText}}</p>
</div>
</td>
</tr>
<!-- Full Address -->
<tr>
<td align="center" class="m" style="font-size:0;padding-bottom:10px;word-break:break-word;">
<div style="font-family:'TT Norms Pro', 'Arial', sans-serif;font-size:12px;font-weight:400;line-height:117%;text-align:center;color:{{textColor}};">
<p style="Margin:0;mso-line-height-alt:14px;font-size:12px;line-height:117%;">{{fullAddress}}</p>
</div>
</td>
</tr>
<!-- Spacer -->
<tr>
<td class="m" style="font-size:0;padding:0;padding-bottom:10px;word-break:break-word;" aria-hidden="true">
<div style="height:10px;line-height:10px;">&#8202;</div>
</td>
</tr>
<!-- Footer Logo -->
<tr>
<td align="center" class="m" style="font-size:0;padding:0;padding-bottom:10px;word-break:break-word;">
<table border="0" cellpadding="0" cellspacing="0" role="presentation" style="border-collapse:collapse;border-spacing:0;">
<tbody>
<tr>
<td style="width:{{logoWidth}};">
<a href="{{footerLogoLinkUrl}}" target="_blank">
<img alt src="{{footerLogoUrl}}" style="border:0;display:block;outline:none;text-decoration:none;height:auto;width:100%;font-size:13px;" width="{{logoWidth}}">
</a>
</td>
</tr>
</tbody>
</table>
</td>
</tr>
<!-- Unsubscribe Link -->
<tr>
<td align="center" class="b x" style="font-size:0;padding:0;padding-bottom:0;word-break:break-word;">
<table border="0" cellpadding="0" cellspacing="0" role="presentation" style="border-collapse:separate;line-height:100%;">
<tbody>
<tr>
<td align="center" bgcolor="transparent" role="presentation" style="background:transparent;border:none;cursor:auto;mso-padding-alt:4px 0px 4px 0px;vertical-align:middle;" valign="middle">
<a href="{{unsubscribeUrl}}" style="display:inline-block;color:{{textColor}};font-family:'TT Norms Pro', 'Arial', sans-serif;font-size:13px;font-weight:normal;line-height:100%;margin:0;text-decoration:none;text-transform:none;padding:4px 0px 4px 0px;mso-padding-alt:0;" target="_blank">
<span style="font-size:12px;font-family:'TT Norms Pro', 'Arial', sans-serif;font-weight:400;color:{{textColor}};line-height:117%;text-decoration:underline;mso-line-height-alt:14px;">{{unsubscribeText}}</span>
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
```

**Configuration Variables:**

| Variable | Type | Default | Description |
|----------|------|---------|-------------|
| `backgroundColor` | string | `#f5f5f5` | Footer background color |
| `textColor` | string | `#666666` | Footer text color |
| `contactText` | string | `Imate vprašanje? Kontaktirajte nas:` | Contact introduction text |
| `contactEmail` | string | `info@yourbrand.com` | Contact email address |
| `contactPhone` | string | `+386 1 234 5678` | Contact phone (formatted) |
| `contactPhoneClean` | string | `+38612345678` | Contact phone (tel: href) |
| `termsUrl` | string | `#` | URL to terms page |
| `termsText` | string | `Splošni pogoji` | Terms link text |
| `privacyUrl` | string | `#` | URL to privacy page |
| `privacyText` | string | `Politika zasebnosti` | Privacy link text |
| `loyaltyUrl` | string | `#` | URL to loyalty page |
| `loyaltyText` | string | `Program zvestobe` | Loyalty link text |
| `consentText` | string | - | Consent/notification text |
| `companyName` | string | `Your Brand` | Company name |
| `address` | string | - | Company address |
| `fullAddress` | string | - | Full formatted address |
| `footerLogoUrl` | string | - | Footer logo image URL |
| `logoWidth` | string | `100` | Footer logo width in pixels |
| `footerLogoLinkUrl` | string | `#` | URL footer logo links to |
| `unsubscribeUrl` | string | `{{unsubscribe_url}}` | Unsubscribe URL (use SendGrid placeholder) |
| `unsubscribeText` | string | `Odjava od novic` | Unsubscribe link text |

---

### 17.3 HERO MODULE

**Purpose:** Full-width banner with image/color background, title, subtitle, countdown timer, and CTA buttons

**Full HTML Template:**

```html
<style>
  @media only screen and (max-width: 599px) {
    .{{mobilePaddingClass}} { padding: {{mobilePaddingValue}}px !important; }
  }
</style>
<table width="600" cellpadding="0" cellspacing="0" border="0" align="center" style="max-width: 600px; margin: 0 auto; background-color: {{globalPaddingColor}};" class="mobile-full-width">
  <tr>
    <td style="padding: {{globalPaddingSize}};" class="{{mobilePaddingClass}}">
      <table width="100%" cellpadding="0" cellspacing="0" border="0" style="{{backgroundStyle}} min-height: 300px;">
        <tr>
          <td style="padding: 40px 20px; position: relative; vertical-align: {{verticalAlign}};" class="hero-content">
            <!-- Overlay (if background image with overlay enabled) -->
            {{#if showOverlay}}
            <div style="position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: {{overlayColor}};"></div>
            {{/if}}

            <div style="position: relative; max-width: {{contentMaxWidth}}; margin: 0 auto; text-align: {{contentAlign}};">

              <!-- Tags Section -->
              {{#if showTags}}
              <div style="margin-bottom: {{tagsMarginBottom}}; text-align: {{tagsAlign}};">
                <span style="display: inline-block; background-color: {{tagBgColor}}; color: {{tagTextColor}}; padding: {{tagPadding}}; font-size: {{tagFontSize}}; font-weight: {{tagFontWeight}}; border-radius: {{tagBorderRadius}}; font-family: 'TT Norms Pro', Arial, sans-serif;">
                  {{tagText}}
                </span>
              </div>
              {{/if}}

              <!-- Title Section -->
              {{#if showTitle}}
              <h1 style="margin: 0 0 {{titleMarginBottom}} 0; color: {{titleColor}}; font-size: {{titleFontSize}}; font-weight: {{titleFontWeight}}; line-height: {{titleLineHeight}}; text-align: {{titleTextAlign}}; font-family: 'TT Norms Pro', Arial, sans-serif;">
                {{titleText}}
              </h1>
              {{/if}}

              <!-- Subtitle Section -->
              {{#if showSubtitle}}
              <p style="margin: 0 0 {{subtitleMarginBottom}} 0; color: {{subtitleColor}}; font-size: {{subtitleFontSize}}; font-weight: {{subtitleFontWeight}}; line-height: {{subtitleLineHeight}}; text-align: {{subtitleTextAlign}}; font-family: 'TT Norms Pro', Arial, sans-serif;">
                {{subtitleText}}
              </p>
              {{/if}}

              <!-- Countdown Timer Section -->
              {{#if showCounter}}
              <div style="margin-bottom: {{counterMarginBottom}}; text-align: {{counterAlign}};">
                <table cellpadding="0" cellspacing="0" border="0" style="display: inline-table;">
                  <tr>
                    <!-- Days -->
                    <td style="text-align: center; padding: 0 5px;">
                      <div style="background-color: {{counterUnitBgColor}}; padding: {{counterUnitPadding}}; border-radius: {{counterUnitBorderRadius}};">
                        <div style="font-size: {{counterNumberFontSize}}; font-weight: {{counterNumberFontWeight}}; color: {{counterNumberColor}}; font-family: 'TT Norms Pro', Arial, sans-serif;">
                          {{counterDays}}
                        </div>
                        <div style="font-size: {{counterLabelFontSize}}; color: {{counterLabelColor}}; font-family: 'TT Norms Pro', Arial, sans-serif;">
                          {{counterLabelDays}}
                        </div>
                      </div>
                    </td>
                    <td style="color: {{counterNumberColor}}; font-size: {{counterNumberFontSize}}; padding: 0 2px;">{{counterSeparator}}</td>
                    <!-- Hours -->
                    <td style="text-align: center; padding: 0 5px;">
                      <div style="background-color: {{counterUnitBgColor}}; padding: {{counterUnitPadding}}; border-radius: {{counterUnitBorderRadius}};">
                        <div style="font-size: {{counterNumberFontSize}}; font-weight: {{counterNumberFontWeight}}; color: {{counterNumberColor}}; font-family: 'TT Norms Pro', Arial, sans-serif;">
                          {{counterHours}}
                        </div>
                        <div style="font-size: {{counterLabelFontSize}}; color: {{counterLabelColor}}; font-family: 'TT Norms Pro', Arial, sans-serif;">
                          {{counterLabelHours}}
                        </div>
                      </div>
                    </td>
                    <td style="color: {{counterNumberColor}}; font-size: {{counterNumberFontSize}}; padding: 0 2px;">{{counterSeparator}}</td>
                    <!-- Minutes -->
                    <td style="text-align: center; padding: 0 5px;">
                      <div style="background-color: {{counterUnitBgColor}}; padding: {{counterUnitPadding}}; border-radius: {{counterUnitBorderRadius}};">
                        <div style="font-size: {{counterNumberFontSize}}; font-weight: {{counterNumberFontWeight}}; color: {{counterNumberColor}}; font-family: 'TT Norms Pro', Arial, sans-serif;">
                          {{counterMinutes}}
                        </div>
                        <div style="font-size: {{counterLabelFontSize}}; color: {{counterLabelColor}}; font-family: 'TT Norms Pro', Arial, sans-serif;">
                          {{counterLabelMin}}
                        </div>
                      </div>
                    </td>
                    <td style="color: {{counterNumberColor}}; font-size: {{counterNumberFontSize}}; padding: 0 2px;">{{counterSeparator}}</td>
                    <!-- Seconds -->
                    <td style="text-align: center; padding: 0 5px;">
                      <div style="background-color: {{counterUnitBgColor}}; padding: {{counterUnitPadding}}; border-radius: {{counterUnitBorderRadius}};">
                        <div style="font-size: {{counterNumberFontSize}}; font-weight: {{counterNumberFontWeight}}; color: {{counterNumberColor}}; font-family: 'TT Norms Pro', Arial, sans-serif;">
                          {{counterSeconds}}
                        </div>
                        <div style="font-size: {{counterLabelFontSize}}; color: {{counterLabelColor}}; font-family: 'TT Norms Pro', Arial, sans-serif;">
                          {{counterLabelSec}}
                        </div>
                      </div>
                    </td>
                  </tr>
                </table>
              </div>
              {{/if}}

              <!-- Primary Button -->
              {{#if showButton}}
              <div style="margin-top: {{buttonMarginTop}}; margin-bottom: {{buttonMarginBottom}};">
                <a href="{{buttonUrl}}" target="_blank" style="display: inline-block; background-color: {{buttonBgColor}}; color: {{buttonTextColor}}; padding: {{buttonPadding}}; text-decoration: none; border-radius: {{buttonBorderRadius}}; font-size: {{buttonFontSize}}; font-weight: {{buttonFontWeight}}; font-family: 'TT Norms Pro', Arial, sans-serif;">
                  {{buttonText}}
                </a>
              </div>
              {{/if}}

              <!-- Secondary Button -->
              {{#if showSecondaryButton}}
              <div>
                <a href="{{secondaryButtonUrl}}" target="_blank" style="display: inline-block; background-color: {{secondaryButtonBgColor}}; color: {{secondaryButtonTextColor}}; padding: {{secondaryButtonPadding}}; text-decoration: none; border-radius: {{secondaryButtonBorderRadius}}; border: {{secondaryButtonBorder}}; font-family: 'TT Norms Pro', Arial, sans-serif;">
                  {{secondaryButtonText}}
                </a>
              </div>
              {{/if}}

            </div>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
```

**Configuration Variables:**

| Variable | Type | Default | Description |
|----------|------|---------|-------------|
| **Background** ||||
| `backgroundMode` | string | `color` | "color" or "image" |
| `heroImage` | string | - | Background image URL |
| `backgroundColor` | string | `#1a1a2e` | Background color |
| `globalPaddingSize` | string | `0` | Padding around hero |
| `globalPaddingColor` | string | `#ffffff` | Padding area color |
| `globalMobilePaddingSize` | string | `0` | Mobile padding size |
| `backgroundSize` | string | `cover` | CSS background-size |
| `imagePosition` | string | `center center` | CSS background-position |
| `showOverlay` | boolean | `false` | Enable overlay on image |
| `overlayColor` | string | `rgba(0,0,0,0.4)` | Overlay color with opacity |
| `verticalAlign` | string | `middle` | Content vertical align |
| `contentAlign` | string | `center` | Content horizontal align |
| `contentMaxWidth` | string | `540px` | Max width of content area |
| **Tags** ||||
| `showTags` | boolean | `false` | Show tags section |
| `tagText` | string | `NEW` | Tag text |
| `tagBgColor` | string | `#ff6b6b` | Tag background color |
| `tagTextColor` | string | `#ffffff` | Tag text color |
| `tagPadding` | string | `6px 16px` | Tag padding |
| `tagFontSize` | string | `12px` | Tag font size |
| `tagFontWeight` | string | `600` | Tag font weight |
| `tagBorderRadius` | string | `4px` | Tag border radius |
| `tagsAlign` | string | `center` | Tags alignment |
| `tagsMarginBottom` | string | `16px` | Tags bottom margin |
| **Title** ||||
| `showTitle` | boolean | `true` | Show title |
| `titleText` | string | `Your Headline Here` | Title text |
| `titleColor` | string | `#ffffff` | Title color |
| `titleFontSize` | string | `42px` | Title font size |
| `titleFontWeight` | string | `700` | Title font weight |
| `titleLineHeight` | string | `1.2` | Title line height |
| `titleTextAlign` | string | `center` | Title alignment |
| `titleMarginBottom` | string | `16px` | Title bottom margin |
| **Subtitle** ||||
| `showSubtitle` | boolean | `true` | Show subtitle |
| `subtitleText` | string | `Supporting text goes here` | Subtitle text |
| `subtitleColor` | string | `#cccccc` | Subtitle color |
| `subtitleFontSize` | string | `18px` | Subtitle font size |
| `subtitleFontWeight` | string | `400` | Subtitle font weight |
| `subtitleLineHeight` | string | `1.5` | Subtitle line height |
| `subtitleTextAlign` | string | `center` | Subtitle alignment |
| `subtitleMarginBottom` | string | `24px` | Subtitle bottom margin |
| **Counter** ||||
| `showCounter` | boolean | `false` | Show countdown timer |
| `counterEndDate` | string | - | End date (ISO format) |
| `counterDays` | string | `00` | Days value |
| `counterHours` | string | `00` | Hours value |
| `counterMinutes` | string | `00` | Minutes value |
| `counterSeconds` | string | `00` | Seconds value |
| `counterLabelDays` | string | `dni` | Days label |
| `counterLabelHours` | string | `ur` | Hours label |
| `counterLabelMin` | string | `min` | Minutes label |
| `counterLabelSec` | string | `sek` | Seconds label |
| `counterAlign` | string | `center` | Counter alignment |
| `counterMarginBottom` | string | `24px` | Counter bottom margin |
| `counterUnitBgColor` | string | `rgba(255,255,255,0.2)` | Unit box background |
| `counterUnitPadding` | string | `12px 16px` | Unit box padding |
| `counterUnitBorderRadius` | string | `8px` | Unit box border radius |
| `counterNumberFontSize` | string | `28px` | Number font size |
| `counterNumberFontWeight` | string | `700` | Number font weight |
| `counterNumberColor` | string | `#ffffff` | Number color |
| `counterLabelFontSize` | string | `11px` | Label font size |
| `counterLabelColor` | string | `#cccccc` | Label color |
| `counterSeparator` | string | `:` | Separator character |
| **Primary Button** ||||
| `showButton` | boolean | `true` | Show primary button |
| `buttonText` | string | `Shop Now` | Button text |
| `buttonUrl` | string | `#` | Button link URL |
| `buttonBgColor` | string | `#ffffff` | Button background |
| `buttonTextColor` | string | `#1a1a2e` | Button text color |
| `buttonPadding` | string | `14px 32px` | Button padding |
| `buttonBorderRadius` | string | `4px` | Button border radius |
| `buttonFontSize` | string | `16px` | Button font size |
| `buttonFontWeight` | string | `600` | Button font weight |
| `buttonMarginTop` | string | `0` | Button top margin |
| `buttonMarginBottom` | string | `12px` | Button bottom margin |
| **Secondary Button** ||||
| `showSecondaryButton` | boolean | `false` | Show secondary button |
| `secondaryButtonText` | string | `Learn More` | Button text |
| `secondaryButtonUrl` | string | `#` | Button link URL |
| `secondaryButtonBgColor` | string | `transparent` | Button background |
| `secondaryButtonTextColor` | string | `#ffffff` | Button text color |
| `secondaryButtonBorder` | string | `2px solid #ffffff` | Button border |
| `secondaryButtonPadding` | string | `12px 28px` | Button padding |
| `secondaryButtonBorderRadius` | string | `4px` | Button border radius |

---

### 17.4 TEXT MODULE

**Purpose:** Flexible text content block with 4 style variants

#### Style: Simple (Default)

```html
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: {{backgroundColor}};">
  <tr>
    <td align="center">
      <!--[if mso]>
      <table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0" border="0" style="width: 600px;">
        <tr>
          <td>
      <![endif]-->
      <table width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width: 600px; margin: 0 auto; background-color: {{contentBgColor}};" class="mobile-full-width">
        <tr>
          <td style="padding-top: {{desktopPaddingTop}}; padding-right: {{desktopPaddingRight}}; padding-bottom: {{desktopPaddingBottom}}; padding-left: {{desktopPaddingLeft}}; text-align: {{textPosition}}; color: {{contentTextColor}}; font-size: {{fontSize}}; line-height: {{lineHeight}}; font-family: 'TT Norms Pro', Arial, sans-serif;" class="mobile-text-padding">
            {{content}}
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
    .mobile-text-padding {
      padding-top: {{mobilePaddingTop}} !important;
      padding-right: {{mobilePaddingRight}} !important;
      padding-bottom: {{mobilePaddingBottom}} !important;
      padding-left: {{mobilePaddingLeft}} !important;
    }
  }
</style>
```

#### Style: Featured (Rounded Box)

```html
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: {{backgroundColor}};">
  <tr>
    <td align="center">
      <!--[if mso]>
      <table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0" border="0" style="width: 600px;">
        <tr>
          <td style="padding: {{desktopPaddingTop}} {{desktopPaddingRight}} {{desktopPaddingBottom}} {{desktopPaddingLeft}};">
      <![endif]-->
      <table width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width: 600px; margin: 0 auto;" class="mobile-full-width">
        <tr>
          <td style="padding: {{desktopPaddingTop}} {{desktopPaddingRight}} {{desktopPaddingBottom}} {{desktopPaddingLeft}};" class="mobile-text-padding">
            <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: {{contentBgColor}}; border-radius: 8px;">
              <tr>
                <td style="padding: 32px; text-align: {{textPosition}}; color: {{contentTextColor}}; font-size: {{fontSize}}; line-height: {{lineHeight}}; font-family: 'TT Norms Pro', Arial, sans-serif;">
                  {{content}}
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
```

#### Style: Quote (Left Border)

```html
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: {{backgroundColor}};">
  <tr>
    <td align="center">
      <!--[if mso]>
      <table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0" border="0" style="width: 600px;">
        <tr>
          <td style="padding: {{desktopPaddingTop}} {{desktopPaddingRight}} {{desktopPaddingBottom}} {{desktopPaddingLeft}};">
      <![endif]-->
      <table width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width: 600px; margin: 0 auto; background-color: {{contentBgColor}};" class="mobile-full-width">
        <tr>
          <td style="padding: {{desktopPaddingTop}} {{desktopPaddingRight}} {{desktopPaddingBottom}} {{desktopPaddingLeft}};" class="mobile-text-padding">
            <table width="100%" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td style="border-left: 4px solid {{contentTextColor}}; padding-left: 24px; text-align: {{textPosition}}; color: {{contentTextColor}}; font-size: 20px; font-style: italic; line-height: 1.5; font-family: 'TT Norms Pro', Arial, sans-serif;">
                  {{content}}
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
```

#### Style: Callout (Bordered Box with Icon)

```html
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: {{backgroundColor}};">
  <tr>
    <td align="center">
      <!--[if mso]>
      <table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0" border="0" style="width: 600px;">
        <tr>
          <td style="padding: {{desktopPaddingTop}} {{desktopPaddingRight}} {{desktopPaddingBottom}} {{desktopPaddingLeft}};">
      <![endif]-->
      <table width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width: 600px; margin: 0 auto;" class="mobile-full-width">
        <tr>
          <td style="padding: {{desktopPaddingTop}} {{desktopPaddingRight}} {{desktopPaddingBottom}} {{desktopPaddingLeft}};" class="mobile-text-padding">
            <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: {{contentBgColor}}; border: 1px solid {{contentTextColor}}; border-radius: 8px;">
              <tr>
                <td style="padding: 24px; text-align: {{textPosition}}; color: {{contentTextColor}}; font-size: {{fontSize}}; line-height: {{lineHeight}}; font-family: 'TT Norms Pro', Arial, sans-serif;">
                  <strong style="display: block; margin-bottom: 8px;">📣 Important</strong>
                  {{content}}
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
```

**Configuration Variables (All Text Styles):**

| Variable | Type | Default | Description |
|----------|------|---------|-------------|
| `style` | string | `simple` | Style variant: simple, featured, quote, callout |
| `content` | string | - | HTML content to display |
| `backgroundColor` | string | `#ffffff` | Outer background color |
| `contentBgColor` | string | `#ffffff` | Content area background |
| `contentTextColor` | string | `#333333` | Text color |
| `fontSize` | string | `16px` | Font size |
| `lineHeight` | string | `1.6` | Line height |
| `textPosition` | string | `left` | Text alignment |
| `desktopPaddingTop` | string | `20px` | Desktop top padding |
| `desktopPaddingRight` | string | `30px` | Desktop right padding |
| `desktopPaddingBottom` | string | `20px` | Desktop bottom padding |
| `desktopPaddingLeft` | string | `30px` | Desktop left padding |
| `mobilePaddingTop` | string | `16px` | Mobile top padding |
| `mobilePaddingRight` | string | `16px` | Mobile right padding |
| `mobilePaddingBottom` | string | `16px` | Mobile bottom padding |
| `mobilePaddingLeft` | string | `16px` | Mobile left padding |

---

### 17.5 TWO-COLUMN MODULE

**Purpose:** Side-by-side content layout with image and text support

**Full HTML Template:**

```html
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: {{backgroundColor}};">
  <tr>
    <td style="padding: {{padding}};">
      <!--[if mso]>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr>
          <td width="{{leftWidthPercent}}%" style="padding-right: {{gap}}; vertical-align: top;">
      <![endif]-->

      <!-- Left Column -->
      <div style="display: inline-block; width: 100%; max-width: {{leftWidthPx}}px; vertical-align: top;" class="mobile-stack">
        <table width="100%" cellpadding="0" cellspacing="0" border="0">
          <tr>
            <td style="padding-right: {{gap}}; vertical-align: top; color: {{textColor}}; font-family: 'TT Norms Pro', Arial, sans-serif;" class="mobile-padding">
              <!-- Left Image (if configured) -->
              {{#if leftImageUrl}}
              <img src="{{leftImageUrl}}" alt="{{leftImageAlt}}" style="width: 100%; height: auto; display: block; border: 0;" />
              {{/if}}

              <!-- Left Text Content -->
              {{leftContent}}
            </td>
          </tr>
        </table>
      </div>

      <!--[if mso]>
          </td>
          <td width="{{rightWidthPercent}}%" style="vertical-align: top;">
      <![endif]-->

      <!-- Right Column -->
      <div style="display: inline-block; width: 100%; max-width: {{rightWidthPx}}px; vertical-align: top;" class="mobile-stack">
        <table width="100%" cellpadding="0" cellspacing="0" border="0">
          <tr>
            <td style="vertical-align: top; color: {{textColor}}; font-family: 'TT Norms Pro', Arial, sans-serif;" class="mobile-padding">
              <!-- Right Image (if configured) -->
              {{#if rightImageUrl}}
              <img src="{{rightImageUrl}}" alt="{{rightImageAlt}}" style="width: 100%; height: auto; display: block; border: 0;" />
              {{/if}}

              <!-- Right Text Content -->
              {{rightContent}}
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

<style>
  @media only screen and (max-width: 600px) {
    .mobile-stack {
      display: block !important;
      width: 100% !important;
      max-width: 100% !important;
    }
    .mobile-padding {
      padding-right: 0 !important;
      padding-bottom: 20px !important;
    }
  }
</style>
```

**Configuration Variables:**

| Variable | Type | Default | Description |
|----------|------|---------|-------------|
| `backgroundColor` | string | `#ffffff` | Container background |
| `padding` | string | `20px` | Container padding |
| `gap` | string | `20px` | Gap between columns |
| `columnRatio` | string | `50-50` | Column ratio (50-50, 30-70, 70-30) |
| `leftWidthPercent` | number | `50` | Left column width % |
| `leftWidthPx` | number | `280` | Left column max-width px |
| `rightWidthPercent` | number | `50` | Right column width % |
| `rightWidthPx` | number | `280` | Right column max-width px |
| `leftImageUrl` | string | - | Left column image URL |
| `leftImageAlt` | string | - | Left image alt text |
| `leftContent` | string | - | Left column HTML content |
| `rightImageUrl` | string | - | Right column image URL |
| `rightImageAlt` | string | - | Right image alt text |
| `rightContent` | string | - | Right column HTML content |
| `textColor` | string | `#333333` | Text color |

---

### 17.6 PRODUCTS MODULE

**Purpose:** Product grid with PIM integration for displaying product cards

**Full HTML Template:**

```html
<style>
@media only screen and (max-width: 600px) {
  .{{moduleId}}-col { width: {{mobileColPercent}} !important; }
}
</style>
<!--[if mso | IE]><table align="center" border="0" cellpadding="0" cellspacing="0" role="presentation" style="width:600px;" width="600"><tr><td style="line-height:0;font-size:0;mso-line-height-rule:exactly;"><![endif]-->
<div style="background:{{backgroundColor}};background-color:{{backgroundColor}};margin:0px auto;max-width:600px;">
<table align="center" border="0" cellpadding="0" cellspacing="0" role="presentation" style="background:{{backgroundColor}};background-color:{{backgroundColor}};width:100%;">
<tbody>
<tr>
<td style="border:none;direction:ltr;font-size:0;padding:{{containerPadding}};text-align:center;">

<!-- Section Title (Optional) -->
{{#if sectionTitle}}
<div style="margin-bottom: 20px; text-align: center;">
  <h2 style="margin: 0; font-size: 24px; font-weight: 600; color: {{titleColor}}; font-family: 'TT Norms Pro', Arial, sans-serif;">
    {{sectionTitle}}
  </h2>
</div>
{{/if}}

<!--[if mso | IE]><table role="presentation" border="0" cellpadding="0" cellspacing="0"><tr><![endif]-->

<!-- Product Grid -->
{{#each products}}
<!--[if mso | IE]><td style="vertical-align:top;width:{{../colWidth}}px;"><![endif]-->
<div class="{{../moduleId}}-col" style="font-size:0;text-align:center;display:inline-block;vertical-align:top;width:{{../colPercent}};box-sizing:border-box;padding:{{../productGap}}px;">

  <!-- Product Link Wrapper -->
  <a href="{{url}}" target="_blank" style="text-decoration:none;color:inherit;display:block;">

    <!-- Product Image -->
    <img alt="{{name}}" src="{{primaryImageUrl}}" style="border:0;display:block;outline:none;text-decoration:none;height:auto;width:100%;font-size:13px;">

    <!-- Product Details -->
    <div style="padding: 12px 8px; text-align: left;">

      <!-- Product Name -->
      {{#if ../showName}}
      <div style="font-size: {{../nameFontSize}}; font-weight: 500; color: {{../nameColor}}; margin-bottom: 4px; font-family: 'TT Norms Pro', Arial, sans-serif; line-height: 1.3;">
        {{name}}
      </div>
      {{/if}}

      <!-- Category -->
      {{#if ../showCategory}}
      <div style="font-size: 12px; color: #888888; margin-bottom: 4px; font-family: 'TT Norms Pro', Arial, sans-serif;">
        {{category}}
      </div>
      {{/if}}

      <!-- Color -->
      {{#if ../showColor}}
      <div style="font-size: 12px; color: #888888; margin-bottom: 4px; font-family: 'TT Norms Pro', Arial, sans-serif;">
        {{colorName}}
      </div>
      {{/if}}

      <!-- Price -->
      {{#if ../showPrice}}
      <div style="font-size: {{../priceFontSize}}; font-weight: 600; color: {{../priceColor}}; font-family: 'TT Norms Pro', Arial, sans-serif;">
        {{#if salePrice}}
        <span style="text-decoration: line-through; color: #999999; margin-right: 8px;">{{price}} {{currency}}</span>
        <span style="color: {{../salePriceColor}};">{{salePrice}} {{currency}}</span>
        {{else}}
        {{price}} {{currency}}
        {{/if}}
      </div>
      {{/if}}

      <!-- Stock Status -->
      {{#if ../showStock}}
      <div style="font-size: 11px; margin-top: 4px; font-family: 'TT Norms Pro', Arial, sans-serif;">
        {{#if inStock}}
        <span style="color: #22c55e;">✓ Na zalogi</span>
        {{else}}
        <span style="color: #ef4444;">✗ Ni na zalogi</span>
        {{/if}}
      </div>
      {{/if}}

    </div>
  </a>
</div>
<!--[if mso | IE]></td><![endif]-->
{{/each}}

<!--[if mso | IE]></tr></table><![endif]-->
</td>
</tr>
</tbody>
</table>
</div>
<!--[if mso | IE]></td></tr></table><![endif]-->
```

**Configuration Variables:**

| Variable | Type | Default | Description |
|----------|------|---------|-------------|
| `backgroundColor` | string | `#ffffff` | Grid background color |
| `containerPadding` | string | `20px` | Container padding |
| `style` | string | `spaced` | Style: compact or spaced |
| `productGap` | number | `10` | Gap between products (px) |
| `columns` | number | `2` | Number of columns (1-4) |
| `colPercent` | string | `50%` | Column width percentage |
| `colWidth` | number | `300` | Column width in pixels |
| `mobileColPercent` | string | `100%` | Mobile column width |
| `sectionTitle` | string | - | Optional section title |
| `titleColor` | string | `#333333` | Section title color |
| **Field Visibility** ||||
| `showName` | boolean | `true` | Show product name |
| `showPrice` | boolean | `true` | Show price |
| `showSalePrice` | boolean | `true` | Show sale price |
| `showCategory` | boolean | `false` | Show category |
| `showGender` | boolean | `false` | Show gender |
| `showColor` | boolean | `false` | Show color name |
| `showStock` | boolean | `false` | Show stock status |
| **Styling** ||||
| `nameFontSize` | string | `14px` | Product name font size |
| `nameColor` | string | `#333333` | Product name color |
| `priceFontSize` | string | `14px` | Price font size |
| `priceColor` | string | `#333333` | Price color |
| `salePriceColor` | string | `#dc2626` | Sale price color |
| **PIM Integration** ||||
| `usePIM` | boolean | `false` | Enable PIM integration |
| `pimSkus` | string[] | `[]` | Array of product SKUs |
| `pimProducts` | object[] | `[]` | Fetched product data |
| `pimCountry` | string | `SI` | Country for pricing |

**Product Object Structure:**

```typescript
interface Product {
  sku: string;
  name: string;
  primaryImageUrl: string;
  url: string;
  price: number;
  salePrice?: number;
  currency: string;
  category?: string;
  colorName?: string;
  gender?: string;
  inStock: boolean;
}
```

---

### 17.7 SPACER MODULE

**Purpose:** Vertical spacing element between modules

**Full HTML Template:**

```html
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: {{backgroundColor}};">
  <tr>
    <td class="{{spacerId}}" style="height: {{desktopHeight}}; line-height: {{desktopHeight}}; font-size: 1px;">
      &nbsp;
    </td>
  </tr>
</table>
<style>
  @media only screen and (max-width: 600px) {
    .{{spacerId}} {
      height: {{mobileHeight}} !important;
      line-height: {{mobileHeight}} !important;
    }
  }
</style>
```

**Configuration Variables:**

| Variable | Type | Default | Description |
|----------|------|---------|-------------|
| `height` | string | `30px` | Desktop spacer height |
| `mobileHeight` | string | `20px` | Mobile spacer height |
| `backgroundColor` | string | `transparent` | Spacer background color |

---

### 17.8 BUTTON MODULE

**Purpose:** Standalone CTA button with multiple style variants

**Full HTML Template:**

```html
<table width="100%" cellpadding="0" cellspacing="0" border="0">
  <tr>
    <td align="center">
      <!--[if mso]>
      <table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0" border="0" style="width: 600px;">
        <tr>
          <td style="background-color: {{moduleBgColor}};">
      <![endif]-->
      <table width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width: 600px; margin: 0 auto; background-color: {{moduleBgColor}};" class="mobile-full-width">
        <tr>
          <td style="padding-top: {{containerPaddingTop}}; padding-right: {{containerPaddingRight}}; padding-bottom: {{containerPaddingBottom}}; padding-left: {{containerPaddingLeft}}; text-align: {{alignment}};" class="button-td mobile-center">

            <!--[if mso]>
            <v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="{{url}}" style="height:{{buttonHeight}};v-text-anchor:middle;width:{{buttonWidth}};" arcsize="{{msoArcsize}}%" fillcolor="{{buttonColor}}">
            <w:anchorlock/>
            <center style="color:{{buttonTextColor}};font-family:'TT Norms Pro',Arial,sans-serif;font-size:{{fontSize}};font-weight:600;">{{text}}</center>
            </v:roundrect>
            <![endif]-->

            <!--[if !mso]><!-->
            <a href="{{url}}" class="button-a" target="_blank" style="display: {{displayType}}; background-color: {{buttonColor}}; color: {{buttonTextColor}}; padding: {{buttonPaddingTop}} {{buttonPaddingRight}} {{buttonPaddingBottom}} {{buttonPaddingLeft}}; text-decoration: none; border-radius: {{borderRadius}}; font-weight: 600; text-align: center; font-family: 'TT Norms Pro', Arial, sans-serif; font-size: {{fontSize}}; {{borderStyle}}">
              {{text}}
            </a>
            <!--<![endif]-->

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
```

**Style Variants:**

| Style | Description |
|-------|-------------|
| `solid` | Filled background, no border |
| `outline` | Transparent background, colored border |
| `pill` | Solid with full border-radius (rounded ends) |
| `ghost` | Transparent with subtle hover state |

**Configuration Variables:**

| Variable | Type | Default | Description |
|----------|------|---------|-------------|
| `style` | string | `solid` | Button style variant |
| `text` | string | `Click Here` | Button text |
| `url` | string | `#` | Button link URL |
| `alignment` | string | `center` | Button alignment |
| `fullWidth` | boolean | `false` | Full-width button |
| `buttonColor` | string | `#333333` | Button background color |
| `buttonTextColor` | string | `#ffffff` | Button text color |
| `borderRadius` | string | `4px` | Border radius |
| `borderColor` | string | `#333333` | Border color (outline style) |
| `borderWidth` | string | `2px` | Border width (outline style) |
| `fontSize` | string | `16px` | Font size |
| `moduleBgColor` | string | `#ffffff` | Container background |
| **Button Padding** ||||
| `buttonPaddingTop` | string | `14px` | Button top padding |
| `buttonPaddingRight` | string | `32px` | Button right padding |
| `buttonPaddingBottom` | string | `14px` | Button bottom padding |
| `buttonPaddingLeft` | string | `32px` | Button left padding |
| **Container Padding** ||||
| `containerPaddingTop` | string | `20px` | Container top padding |
| `containerPaddingRight` | string | `30px` | Container right padding |
| `containerPaddingBottom` | string | `20px` | Container bottom padding |
| `containerPaddingLeft` | string | `30px` | Container left padding |

---

### 17.9 IMAGE MODULE

**Purpose:** Single image display with optional link

**Full HTML Template:**

```html
<table width="100%" cellpadding="0" cellspacing="0" border="0">
  <tr>
    <td align="center">
      <!--[if mso]>
      <table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0" border="0" style="width: 600px;">
        <tr>
          <td style="background-color: {{backgroundColor}};">
      <![endif]-->
      <table width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width: 600px; margin: 0 auto; background-color: {{backgroundColor}};" class="mobile-full-width">
        <tr>
          <td style="padding-top: {{paddingTop}}px; padding-right: {{paddingRight}}px; padding-bottom: {{paddingBottom}}px; padding-left: {{paddingLeft}}px; text-align: {{imageAlignment}};" class="{{moduleId}}-container">

            <div style="width: {{imageWidth}}%; max-width: {{maxWidthPx}}px; display: inline-block; overflow: hidden; {{borderRadiusStyle}}">

              {{#if linkUrl}}
              <a href="{{linkUrl}}" target="_blank" style="display: block; text-decoration: none;">
              {{/if}}

              <img
                src="{{imageUrl}}"
                alt="{{imageAlt}}"
                class="mobile-image"
                style="display: block; width: 100%; height: {{desktopHeight}}px; object-fit: cover; object-position: {{imagePosition}}; border: 0; {{borderRadiusStyle}} {{shadowStyle}}"
              />

              {{#if linkUrl}}
              </a>
              {{/if}}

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
    .mobile-image {
      height: {{mobileHeight}}px !important;
    }
    .{{moduleId}}-container {
      padding: {{mobilePaddingTop}}px {{mobilePaddingRight}}px {{mobilePaddingBottom}}px {{mobilePaddingLeft}}px !important;
    }
  }
</style>
```

**Style Variants:**

| Style | Description |
|-------|-------------|
| `full-width` | Image spans full container width |
| `rounded` | Image with border-radius |
| `framed` | Image with border/frame |
| `shadow` | Image with drop shadow |

**Configuration Variables:**

| Variable | Type | Default | Description |
|----------|------|---------|-------------|
| `style` | string | `full-width` | Image style variant |
| `imageUrl` | string | - | Image URL (required) |
| `imageAlt` | string | `Image` | Alt text for accessibility |
| `linkUrl` | string | - | Optional click-through URL |
| `imageWidth` | number | `100` | Width as percentage (0-100) |
| `maxWidthPx` | number | `600` | Maximum width in pixels |
| `imageAlignment` | string | `center` | Image alignment: left, center, right |
| `imagePosition` | string | `center` | Object-fit position |
| `desktopHeight` | number | `auto` | Desktop height in pixels |
| `mobileHeight` | number | `auto` | Mobile height in pixels |
| `backgroundColor` | string | `#ffffff` | Container background |
| `borderRadius` | string | `0` | Border radius (rounded style) |
| **Desktop Padding** ||||
| `paddingTop` | number | `0` | Top padding (px) |
| `paddingRight` | number | `0` | Right padding (px) |
| `paddingBottom` | number | `0` | Bottom padding (px) |
| `paddingLeft` | number | `0` | Left padding (px) |
| **Mobile Padding** ||||
| `mobilePaddingTop` | number | `0` | Mobile top padding |
| `mobilePaddingRight` | number | `0` | Mobile right padding |
| `mobilePaddingBottom` | number | `0` | Mobile bottom padding |
| `mobilePaddingLeft` | number | `0` | Mobile left padding |

---

## 18. Email Wrapper Template

All modules are wrapped in this outer email structure:

```html
<!DOCTYPE html>
<html lang="{{language}}" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="X-UA-Compatible" content="IE=edge">
  <meta name="x-apple-disable-message-reformatting">
  <title>{{subject}}</title>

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

  <style>
    /* Reset styles */
    body, table, td, a { -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }
    table, td { mso-table-lspace: 0pt; mso-table-rspace: 0pt; }
    img { -ms-interpolation-mode: bicubic; border: 0; height: auto; line-height: 100%; outline: none; text-decoration: none; }
    body { height: 100% !important; margin: 0 !important; padding: 0 !important; width: 100% !important; }
    a[x-apple-data-detectors] { color: inherit !important; text-decoration: none !important; font-size: inherit !important; font-family: inherit !important; font-weight: inherit !important; line-height: inherit !important; }

    /* Custom fonts */
    @font-face {
      font-family: 'TT Norms Pro';
      src: url('{{fontUrlRegular}}') format('woff2');
      font-weight: 400;
      font-style: normal;
    }
    @font-face {
      font-family: 'TT Norms Pro';
      src: url('{{fontUrlMedium}}') format('woff2');
      font-weight: 500;
      font-style: normal;
    }
    @font-face {
      font-family: 'TT Norms Pro';
      src: url('{{fontUrlBold}}') format('woff2');
      font-weight: 700;
      font-style: normal;
    }

    /* Mobile styles */
    @media only screen and (max-width: 600px) {
      .mobile-full-width { width: 100% !important; max-width: 100% !important; }
      .mobile-stack { display: block !important; width: 100% !important; }
      .mobile-center { text-align: center !important; }
      .mobile-padding { padding-left: 16px !important; padding-right: 16px !important; }
    }
  </style>
</head>
<body style="margin: 0; padding: 0; background-color: {{backgroundColor}}; font-family: 'TT Norms Pro', Arial, sans-serif;">

  <!-- Preheader text (hidden) -->
  <div style="display: none; max-height: 0; overflow: hidden;">
    {{preheader}}
    &nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;
  </div>

  <!-- Email container -->
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color: {{backgroundColor}};">
    <tr>
      <td align="center" style="padding: 20px 0;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600" style="max-width: 600px; background-color: {{contentBackgroundColor}};" class="mobile-full-width">
          <tr>
            <td>
              <!-- MODULE HTML INSERTED HERE -->
              {{modulesHtml}}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>

</body>
</html>
```

**Global Configuration Variables:**

| Variable | Type | Default | Description |
|----------|------|---------|-------------|
| `language` | string | `sl` | HTML lang attribute |
| `subject` | string | - | Email subject (title tag) |
| `preheader` | string | - | Preview text in inbox |
| `backgroundColor` | string | `#f5f5f5` | Outer wrapper background |
| `contentBackgroundColor` | string | `#ffffff` | Email content background |
| `contentWidth` | string | `600px` | Email max-width |
| `fontFamily` | string | `'TT Norms Pro', Arial, sans-serif` | Default font stack |

---

## 19. Future Enhancement Opportunities

1. **A/B Testing:** Support multiple template variants for split testing
2. **Email Preview Personalization:** Show data-merged previews with real user data
3. **Advanced Conditional Blocks:** Support `{{#each}}`, `{{#switch}}` constructs
4. **Design System Export:** UI kit export for brand compliance
5. **Animated Countdowns:** JavaScript-based countdown instead of static image
6. **Email Analytics:** Track template opens/clicks
7. **Template Versioning:** Keep history of template changes
8. **Collaborative Editing:** Real-time multi-user editing
9. **Mobile-First Editor:** Native mobile apps for editing
10. **Accessibility Checker:** Automated WCAG compliance checks
