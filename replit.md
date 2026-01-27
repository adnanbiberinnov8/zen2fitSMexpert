# Customer Data Platform (CDP) Admin

## Overview
This project is a full-stack Customer Data Platform (CDP) admin application designed to manage customer profiles, track engagement, and execute targeted marketing campaigns. It provides businesses with a unified tool for comprehensive customer data management, including event tracking, purchase monitoring, and advanced user segmentation, aiming to enhance marketing effectiveness and customer understanding. Key capabilities include e-commerce order tracking, SendGrid template variable mapping for campaigns, and robust opt-out management.

## User Preferences
Preferred communication style: Simple, everyday language.

## System Architecture

### UI/UX Decisions
- **Frontend Framework**: React 18 with TypeScript
- **Routing**: Wouter
- **UI Library**: Radix UI components with shadcn/ui styling
- **Styling**: Tailwind CSS with custom design tokens
- **State Management**: TanStack Query for server state
- **Build Tool**: Vite

### Technical Implementations
- **Backend Framework**: Express.js with TypeScript
- **Database ORM**: Mongoose ODM for MongoDB
- **Schema Validation**: Zod
- **API Design**: RESTful API with JSON responses
- **Session Management**: Express sessions with MongoDB store
- **Data Storage**: Pure MongoDB architecture for all operations.
- **Data Models**: Users, Newsletter Users, Events, Purchases, Products, Financials, Segments, Profile History, Campaigns, Recipients, and Campaign Events, all using string-based nanoid IDs.
- **Data Pipeline**: Processes SF users with a GUID-based linking system; supports partial enrichment.
- **Dual-Collection User Aggregation**: Splits users into `all_users_v2` (loyalty/SF users) and `all_users_newsletter` (newsletter users) for optimal performance. Unified query layer handles deduplication with loyalty priority.
- **Optimized Data Aggregation**: Separate generation for loyalty and newsletter users with comprehensive indexing.
- **MongoDB Index Strategy**: Hybrid approach with 129 indexes. Uses critical compound indexes (Performance Advisor recommended) for heavy Sitefinity/segmentation queries, plus single-field indexes for index intersection on dynamic segment rules. Compound indexes have userType as leading field for covered query plans.
- **In-Memory Lookups**: Utilizes in-memory Maps for rapid user profile and Sitefinity data enrichment during user generation.
- **Scheduled Jobs**: Automated daily data refreshes, segment recalculations, and user generation processes.

### Feature Specifications
- **Unified Customer Data Management**: Single interface for all customer data with advanced search, filtering, sorting, pagination, and CSV export.
- **Enhanced Segmentation**: Rule-based dynamic segmentation with complex logical operators, user ID filtering, consent field filtering, and folder organization. Supports unknown_users collection via userType='unknown' filter with country/currency rule support (uses AND-only semantics; OR combinations require separate segments).
- **E-commerce Order Tracking Pixel**: JavaScript pixel for collecting e-commerce orders, loyalty customer matching, and duplicate detection. Uses MongoDB-based queue for high-volume cart requests (batch processed every 5 seconds).
- **Workflow Automation**: Segment-based email workflows triggered when users enter segments. Features exit-on-segment-leave with 10-minute grace period to protect against temporary recalculation issues. Supports both known and unknown users with automatic profile data lookup (country, currency, name) for SendGrid template personalization.
- **Opt-Out Management**: Dedicated page for viewing, importing, exporting, and managing email opt-outs with automatic exclusion from campaigns.
- **Event Tracking**: Real-time event collection with session-based grouping and flexible property capture.
- **Email Campaign Orchestration**: Independent campaign management system for creation, scheduling, recipient materialization, status tracking, cloning, and analytics. Supports SendGrid template variable mapping with multi-select and fallback values. Campaigns can be organized into folders for better management with collapsible folder sections in the list view.
- **Email Engagement Tracking**: Tracks user email interactions (opens, clicks, bounces) and enriches user profiles with engagement levels.
- **ActiveCampaign Export**: Comprehensive export functionality with batch processing, rate limiting, progress tracking, and retry capabilities.
- **Unified Jobs Dashboard**: Centralized monitoring for Export, Sending, Campaign, and System Jobs with real-time progress and logs.
- **System Jobs**: Manual trigger and automated scheduling for user generation and segment recalculation, with detailed progress reporting.
- **Phone Number Validation**: Comprehensive phone validation service for 8 European markets with auto-correction and country-specific rules.
- **Customers Dashboard**: Visual dashboard for tracking segment changes over time with daily/weekly/monthly/yearly granularity. Uses MongoDB segment_history collection for daily snapshots captured after segment recalculation. Features Recharts visualizations including stacked area charts for user types and bar charts for net growth metrics.
- **Email Builder**: Modular email template builder with 8 default module types (Hero, Text, Two-Column, Product Grid, Footer, Spacer, Button, Image). Features WYSIWYG inline editing, drag-and-drop module reordering, image upload via object storage, and real-time preview. Modules are persisted to MongoDB with per-instance configuration overrides. Supports detachable language versions allowing each language to have independent module sets, subject lines, and preheaders - changes to one detached language don't affect others. Visual indicators show detached status with unlink icons and info banners.
- **Email Styles Management**: Visual style editor for customizing module appearances. Supports creating, editing, cloning, and organizing HTML templates with Handlebars-style variable placeholders. Features live preview with sample data substitution, style activation toggle, and default style seeding. Styles are stored in MongoDB ModuleStyle collection with moduleType-based organization.
- **UTM Parameter Configuration**: Per-template UTM tracking with global parameters (utm_source, utm_medium, utm_campaign, utm_content, utm_term) that apply to all links. Supports per-link UTM overrides with manual entry or dynamic values from content fields (product name, section title, button text). UTM parameters are automatically applied when templates are rendered.

## External Dependencies

### Database Services
- **MongoDB**: Primary data storage.

### Third-Party Integrations
- **SendGrid**: Email delivery service.
- **ActiveCampaign**: Marketing automation platform for segment export.

### Image Library Configuration
The Image Library supports two storage modes:

**1. Replit Object Storage (Default)**
- Uses Replit's built-in object storage with API proxy for serving images
- Images served via `/api/image-library/serve/{objectKey}` endpoint
- Requires `DEFAULT_OBJECT_STORAGE_BUCKET_ID` env var (auto-configured)

**2. External S3/CDN (Production Recommended)**
For production email sending, configure external S3-compatible storage with a public CDN:
- `S3_ENDPOINT` (optional) - Custom S3 endpoint for non-AWS storage (e.g., Cloudflare R2, MinIO)
- `S3_ACCESS_KEY` - S3 access key ID
- `S3_SECRET_KEY` - S3 secret access key
- `S3_BUCKET` - S3 bucket name
- `S3_REGION` (optional) - AWS region, defaults to "auto"
- `CDN_BASE_URL` - Public CDN base URL (e.g., https://cdn.example.com)
- `PUBLIC_PREFIX` (optional) - Object key prefix, defaults to "public"

When external S3 is configured, uploaded images get direct CDN URLs (https://cdn.example.com/public/email-builder/...) instead of API proxy URLs, ensuring reliable image delivery in emails.

**Railway Environment Variable Mapping:**
The system also supports Railway-style AWS environment variables:
- `AWS_ACCESS_KEY_ID` → maps to S3_ACCESS_KEY
- `AWS_SECRET_ACCESS_KEY` → maps to S3_SECRET_KEY
- `AWS_S3_BUCKET_NAME` → maps to S3_BUCKET
- `AWS_ENDPOINT_URL` → maps to both S3_ENDPOINT and CDN_BASE_URL (if CDN_BASE_URL not set)