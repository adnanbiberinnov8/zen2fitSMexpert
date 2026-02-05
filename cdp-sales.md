# Innovate Customer Data Platform (CDP)
## Sales Documentation & Feature Overview

**Version:** 2.0 | **Last Updated:** February 2025

---

## Executive Summary

Innovate CDP is an enterprise-grade Customer Data Platform designed to unify, segment, and activate customer data at scale. Managing **560,000+ customer profiles**, the platform combines powerful segmentation, email marketing automation, and CRM integration into a single, intuitive solution.

### Key Value Propositions

| Benefit | Impact |
|---------|--------|
| **Unified Customer View** | Single source of truth across loyalty programs and newsletter subscribers |
| **Real-time Segmentation** | Dynamic audience building with 50+ data points |
| **Marketing Automation** | Automated email workflows triggered by customer behavior |
| **Multi-language Support** | 8 languages for regional personalization |
| **Enterprise Integrations** | SendGrid, ActiveCampaign, AWS S3, Google Cloud |

---

## Platform Capabilities

### 1. Customer Data Management

#### Unified Customer Profiles
- **560,000+ profiles** managed across loyalty and newsletter databases
- **Automatic deduplication** with intelligent priority rules (loyalty users take precedence)
- **Complete profile history** tracking all changes over time

#### Data Points Collected
| Category | Fields |
|----------|--------|
| **Identity** | Email, First/Last Name, Phone, Username, Date of Birth |
| **Address** | Street, City, State, Postal Code, Country |
| **Professional** | Company, Job Title, Industry |
| **Preferences** | Language, Interests, Communication Channels |
| **Consent** | Email, SMS, GDPR, Legal Basis, Source Tracking |
| **Behavioral** | Email Engagement, Purchase History, Cart Activity |
| **Financial** | Lifetime Value, Average Order Value, Total Orders |

#### User Types
- **Loyalty Users** - Sitefinity CRM customers with full purchase history
- **Newsletter Subscribers** - Email opt-in contacts with engagement data
- **Unknown Users** - Anonymous tracked visitors (cookie-based)

---

### 2. Advanced Segmentation Engine

#### Rule-Based Audience Building
Create sophisticated customer segments using a visual rule builder with:

**Logical Operators**
- **AND** - All conditions must match
- **OR** - Any condition can match
- **Nested groups** - Complex logic combinations

**Comparison Operators**
| Operator | Use Case |
|----------|----------|
| `=` / `!=` | Exact match / exclusion |
| `>` / `>=` / `<` / `<=` | Numeric comparisons |
| `in` / `not_in` | Multiple value matching |
| `contains` / `not_contains` | Partial text matching |
| `starts_with` | Prefix matching |
| `between` | Date and numeric ranges |

#### Segmentation Criteria

**Demographic Rules**
- Country, city, language
- Gender, age ranges
- Account creation date

**Behavioral Rules**
- Email opens, clicks, bounces
- Website visits
- Product views, wishlist additions
- Cart additions and abandonment

**Financial Rules**
- Lifetime value thresholds
- Purchase count ranges
- Average order value
- Last purchase date

**Consent & Preference Rules**
- Email/SMS opt-in status
- GDPR consent
- Communication preferences
- Unsubscribe status

**Abandoned Cart Rules**
- Cart abandonment detection (15-minute threshold)
- Cart value thresholds
- Cart age in hours
- Items in cart

#### Segment Features
- **Folder Organization** - Group related segments
- **Auto-refresh** - 5 minutes, hourly, or daily
- **Live Preview** - See sample users before saving
- **Historical Tracking** - Segment size trends over time (hourly/daily/weekly)
- **Export to CSV** - Download segment members

---

### 3. Email Campaign Management

#### Campaign Creation
Build and send targeted email campaigns with:

- **Segment Targeting** - Select any segment as recipients
- **SendGrid Templates** - Use dynamic templates with personalization
- **Variable Mapping** - Map customer fields to template variables
- **Multi-field Mapping** - Combine fields (e.g., First + Last Name)
- **Fallback Values** - Default content if field is empty
- **Scheduling** - Send immediately or schedule for later

#### Campaign Workflow
```
Draft → Scheduled → Queued → Sending → Completed
                              ↓
                           Paused
                              ↓
                           Failed
```

#### Campaign Controls
- **Start/Pause/Resume/Cancel** - Full lifecycle control
- **Clone Campaigns** - Duplicate with modifications
- **Opt-out Filtering** - Automatic unsubscribe handling

#### Delivery Features
- **Batch Sending** - Efficient bulk delivery via SendGrid
- **Progress Tracking** - Real-time delivery status
- **Error Recovery** - Automatic retry for failed sends
- **IP Pool Assignment** - Dedicated sending infrastructure

#### Campaign Analytics
| Metric | Description |
|--------|-------------|
| **Processed** | Total emails attempted |
| **Delivered** | Successfully delivered |
| **Opens** | Total + unique opens |
| **Clicks** | Total + unique clicks |
| **Bounces** | Hard and soft bounces |
| **Spam Reports** | Complaint tracking |
| **Deferred** | Temporary failures |

---

### 4. Workflow Automation

#### Segment-Based Triggers
Create automated email sequences triggered when users enter a segment:

**Example Workflows:**
- Welcome series for new subscribers
- Abandoned cart recovery sequence
- Re-engagement for inactive customers
- Birthday/anniversary campaigns
- Post-purchase follow-up

#### Workflow Features
- **Multi-step Sequences** - Chain multiple emails
- **Configurable Delays** - Hours, days, or weeks between steps
- **60-Minute Grace Period** - Prevents duplicate sends
- **Per-step Templates** - Different content per message
- **Variable Mapping** - Personalization throughout sequence

#### Workflow States
```
Draft → Active → Paused → Archived
```

#### Localization Support
Workflows support **8 languages** with per-step translations:
- Slovenian (SL)
- Croatian (HR)
- Serbian (SR)
- Romanian (RO)
- Bulgarian (BG)
- Macedonian (MK)
- Bosnian (BS)
- Hungarian (HU)

---

### 5. Email Builder (WYSIWYG)

#### Drag-and-Drop Editor
Build beautiful emails without coding using modular components:

| Module Type | Description |
|-------------|-------------|
| **Hero** | Banner with background image/color, overlay, tags |
| **Text** | Rich text blocks with formatting |
| **Two-Column** | Side-by-side content layout |
| **Products** | Product grid display |
| **Button** | Call-to-action buttons |
| **Image** | Standalone image blocks |
| **Header** | Reusable page headers |
| **Footer** | Reusable footers |
| **Spacer** | Vertical spacing control |

#### Template Features
- **Reusable Components** - Centrally managed headers/footers
- **Named Styles** - Consistent branding across emails
- **Mobile Preview** - Responsive design testing
- **Multi-language** - Independent content per language
- **Detachable Versions** - Region-specific variations

#### UTM Tracking
- **Global UTM Parameters** - Apply to all links
- **Per-link Overrides** - Custom tracking per URL
- **Dynamic Variables** - Campaign/segment substitution

---

### 6. Analytics & Reporting

#### Dashboard Overview
Real-time visibility into platform performance:

- **Total Users** - Loyalty + Newsletter + Unknown breakdown
- **Active Segments** - Count and top performers
- **User Growth** - Acquisition trends
- **Purchase Statistics** - Revenue and order metrics
- **Data Completeness** - Profile quality scores

#### Segment Analytics
- **Size Tracking** - Historical member counts
- **Trend Analysis** - Growth/decline visualization
- **Date Range Filtering** - 30d, 90d, 1 year views
- **Comparative View** - Multi-segment trending

#### Email Engagement Analytics
| Report | Insights |
|--------|----------|
| **User Interactions** | Individual engagement history |
| **Platform Stats** | Aggregate performance metrics |
| **Top Engaged** | 50 most active subscribers |
| **Bounced Emails** | Deliverability issues |
| **Spam Reporters** | Complaint tracking |

#### Purchase Analytics
- **Order History** - Per-user transaction log
- **Financial Summary** - LTV, AOV, order count
- **Revenue Tracking** - Multi-currency support with EUR conversion

---

### 7. Data Integrations

#### SendGrid (Email Delivery)
- Dynamic template management
- Template variable extraction
- Contact list synchronization
- Unsubscribe group (ASM) support
- Dedicated IP pool assignment

#### ActiveCampaign (CRM Export)
- **Bulk Contact Export** - 250 contacts per batch
- **Custom Field Mapping** - CDP to CRM field sync
- **Phone Validation** - 15+ country support
- **Progress Tracking** - Real-time export status
- **Error Recovery** - Retry failed contacts
- **Daily Automation** - Scheduled segment exports

#### Google Sheets (Data Enrichment)
- **Bulk Enrichment** - Import data from spreadsheets
- **Field Mapping** - Email, phone, name, country, interests
- **Consent Updates** - SMS/GDPR/unsubscribe sync
- **Override Control** - Replace or preserve existing data

#### Cloud Storage
- **AWS S3** - Image and file storage
- **Google Cloud Storage** - Alternative storage
- **CDN Support** - Fast global delivery

---

### 8. E-Commerce Features

#### Abandoned Cart Recovery
- **Pixel-based Tracking** - Cross-domain cart detection
- **15-Minute Threshold** - Configurable abandonment timing
- **Cart Value Rules** - Target high-value carts
- **Automated Workflows** - Trigger recovery sequences

#### Order Tracking
- **Transaction Capture** - Order ID, items, totals
- **Multi-currency** - EUR, RON, RSD, HRK, HUF, BGN
- **Currency Conversion** - Unified EUR reporting
- **User Matching** - Link orders to profiles
- **Coupon Tracking** - Discount code analytics

#### Product Catalog
- Product data storage and management
- Category and brand organization
- Stock status tracking
- Tag-based organization

#### User Interactions
- Like/wishlist tracking
- Cart activity monitoring
- Product view history
- Recommendation data

---

### 9. Compliance & Consent Management

#### GDPR Compliance
- **Consent Tracking** - Legal basis and source
- **Opt-out Management** - Centralized unsubscribe list
- **Data Minimization** - Only collect necessary fields
- **Right to Erasure** - User deletion support

#### Consent Fields
| Field | Description |
|-------|-------------|
| **Email Consent** | Newsletter opt-in status |
| **SMS Consent** | Text message permissions |
| **GDPR Consent** | Data processing agreement |
| **Legal Basis** | Consent collection method |
| **Source** | Where consent was obtained |

#### Automatic Opt-out Filtering
- Campaigns automatically exclude opted-out users
- Workflow grace period prevents over-messaging
- Bounce management removes invalid emails

---

### 10. Export Capabilities

#### CSV Export
- **Segment Export** - Download all segment members
- **Filtered Export** - Apply custom filters
- **Large File Support** - 100,000+ user exports
- **Background Processing** - Non-blocking operations

#### Export Options
- Field selection - Choose columns to include
- JSON format - Structured data export
- Progress tracking - Monitor large exports

---

### 11. System Administration

#### Scheduled Jobs
| Time (UTC) | Job |
|------------|-----|
| 02:00 | Newsletter user generation |
| 03:00 | Profile cache rebuild |
| 04:00 | Newsletter order enrichment |
| 05:00 | Loyalty user generation |
| 05:20 | Full segment recalculation |
| 07:50 | Daily ActiveCampaign exports |
| Every 5 min | Segment entry processing |
| Every 15 min | Abandoned cart detection |

#### Database Optimization
- **129 Optimized Indexes** - Fast query performance
- **Compound Indexes** - Multi-field queries
- **Query Caching** - 30-second result cache
- **Batch Processing** - Efficient large operations

#### API Access
- RESTful API for all features
- API key authentication
- Webhook support
- CORS configuration

---

## Technical Specifications

### Performance
| Metric | Capability |
|--------|------------|
| **User Capacity** | 560,000+ profiles |
| **Segment Refresh** | 5 min / 1 hour / daily options |
| **Email Throughput** | Batch sending via SendGrid |
| **Export Size** | 100,000+ users per export |
| **API Response** | Sub-second for cached queries |

### Database
- **Primary:** MongoDB with optimized indexes
- **Secondary:** PostgreSQL (optional via Drizzle)
- **Caching:** In-memory with TTL

### Security
- Session-based authentication
- MongoDB session store
- Role-based access control
- API key protection for external access

### Deployment
- Node.js runtime
- Express.js backend
- React frontend
- Vite build system

---

## Competitive Advantages

### 1. Unified Data Architecture
Unlike fragmented solutions, all customer data lives in one platform with automatic deduplication and priority rules.

### 2. Flexible Segmentation
50+ data points with AND/OR logic enables precise audience targeting impossible in basic tools.

### 3. True Automation
Segment-based workflow triggers mean campaigns run automatically without manual intervention.

### 4. Multi-language Native
8-language support built-in, not bolted on. Perfect for Central/Eastern European markets.

### 5. E-commerce Ready
Abandoned cart detection, order tracking, and product catalogs connect marketing to revenue.

### 6. Enterprise Integrations
SendGrid for delivery, ActiveCampaign for CRM, cloud storage for assets - all pre-built.

### 7. Scalable Performance
129 database indexes, batch processing, and caching handle 560K+ profiles smoothly.

---

## Use Cases by Industry

### Fashion & Retail
- Abandoned cart recovery sequences
- Product recommendation emails
- Loyalty tier progression campaigns
- Seasonal promotion targeting
- Size/preference-based segmentation

### E-commerce
- Post-purchase follow-up automation
- Cross-sell/upsell campaigns
- Reorder reminders
- Review request sequences
- Win-back campaigns for lapsed buyers

### Subscription Services
- Welcome onboarding sequences
- Renewal reminder automation
- Upsell to premium tiers
- Engagement re-activation
- Churn prevention targeting

---

## Implementation & Support

### Onboarding Process
1. **Data Migration** - Import existing customer data
2. **Integration Setup** - Connect SendGrid, CRM, storage
3. **Segment Configuration** - Build initial audiences
4. **Template Design** - Create email templates
5. **Workflow Creation** - Set up automations
6. **Training** - Team onboarding sessions

### Ongoing Support
- Platform documentation
- API documentation
- AI-powered assistance (10 specialized agents)
- Regular feature updates

---

## Pricing Considerations

*Contact sales for specific pricing based on:*
- User volume
- Email sending volume
- Integration requirements
- Support level needed
- Custom development

---

## Frequently Asked Questions

**Q: How many users can the platform handle?**
A: Currently managing 560,000+ profiles. Architecture supports millions with proper infrastructure.

**Q: Can we import existing customer data?**
A: Yes. CSV import, Google Sheets enrichment, and API-based data loading are all supported.

**Q: How does consent management work?**
A: Full GDPR compliance with consent tracking, opt-out management, and automatic filtering on sends.

**Q: What email volume can we send?**
A: Dependent on SendGrid plan. Platform supports batch sending for any volume.

**Q: How often are segments updated?**
A: Configurable: 5 minutes, hourly, or daily. Plus manual recalculation available.

**Q: Can we A/B test campaigns?**
A: Clone campaigns with different content/subjects to compare performance.

**Q: Is there an API?**
A: Full RESTful API for all platform features with documentation.

**Q: What languages are supported?**
A: 8 languages: Slovenian, Croatian, Serbian, Romanian, Bulgarian, Macedonian, Bosnian, Hungarian.

---

## Contact

For sales inquiries, demonstrations, or technical questions:

*[Insert contact information]*

---

*Document Version: 2.0*
*Platform Version: Innovate CDP 2025*
