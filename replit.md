# Customer Data Platform (CDP) Admin

## Overview
This project is a full-stack Customer Data Platform (CDP) admin application for managing customer profiles, tracking engagement, and executing targeted marketing campaigns. It offers comprehensive customer data management, including event tracking, purchase monitoring, and advanced user segmentation. The platform aims to provide businesses with a unified tool to understand customer behavior and enhance marketing effectiveness.

## Recent Updates (Dec 09, 2025)
- **NEW: SendGrid Template Variable Mapping with Multi-Select**: When creating campaigns, users can now:
  - Select a SendGrid template and see all its Handlebars variables automatically detected
  - Map each template variable to **multiple** user data fields (e.g., map `{{customername}}` to firstName + lastName)
  - Set a separator character (default: space) for joining multiple field values
  - Set fallback values for when user data is missing
  - Variable mappings are stored in the campaign's `template_config` and applied during recipient materialization
  - API endpoints: `GET /api/sendgrid/templates/:id/variables`, `GET /api/user-fields`
- **FIXED: Source Filter Not Working in Rule Engine**: The segmentation service was assuming users were split across two collections (all_users_v2 and all_users_newsletter), but actually ALL users (558k) are stored in `all_users_v2` with a `userType` field. Fixed to filter by `userType` field within the single collection instead of choosing which collection to query.
- **ADDED: Romania (RO) to Country Filter**: Added RO as a country option in the Rule Engine dropdown.
- **FIXED: Slovenia Country Code Variants**: Country filter now searches for ALL variants (SI, SL, si, sl) when filtering by Slovenia, handling database inconsistencies where some users have different codes stored.
- **NEW: Opt Outs Page**: Added `/optouts` page for managing email opt-outs:
  - View all opt-outs in a paginated table with email, country, source, and date
  - Import opt-outs from CSV file (columns: email, country, source, optedOutAt)
  - Export all opt-outs to CSV
  - Manually add individual opt-outs
  - Filter by country or source
  - Search by email
  - Delete opt-outs
  - **Automatic Filtering**: Campaign recipient materialization automatically excludes opt-out emails
- **FIXED: Interest Segmentation Not Finding Users**: The segmentation service now checks for BOTH text values ("Women", "Men") AND numeric codes ("2", "3") when filtering by interest. This fixes segments that were only finding 8 users instead of thousands because the database has mixed data formats (some users have "2" while others have "Women").
- **NEW: Segment Folder Organization**: Added folder support for organizing segments:
  - Segments can now be assigned to folders when creating/editing in Rule Engine
  - Folder dropdown allows selecting existing folders or creating new ones
  - Segments page displays segments organized by folders with expandable/collapsible folder headers
  - Root segments (no folder) displayed without folder header
  - Folder headers show segment count and total user count
  - Added `folder` field to segment schema

## Recent Updates (Dec 04, 2025)
- **FIXED: Newsletter User Generation Field Mappings**: Updated `transformNewsletterUserToV2()` to correctly map CSV field names from `manual_raw_contacts` collection:
  - Fixed field names: `Email`, `First Name`, `Last Name`, `Phone Number`, `Date Created`
  - Fixed consent fields: `*GDPR Consent`, `*SMS Consent`, `*Interest`, `*Language`
  - Added language-to-country mapping (sr→RS, hr→HR, si→SI, bg→BG)
- **NEW: Rule Engine Source Filter**: Added Source (Loyalty/Newsletter) filter to Rule Engine for creating segments by user source
- **NEW: Rule Engine Creation Date Filter**: Added Creation Date filter that works correctly for both loyalty and newsletter users:
  - Loyalty users: Queries `rawSFData.sfUser.creation_date` (ISO date string)
  - Newsletter users: Queries `security.registrationDate` (date string from "Date Created" CSV field)
- **IMPROVED: Segmentation Service Dual-Collection Support**: Updated `mongo-segmentation-service.ts` to properly handle:
  - Source filter by conditionally querying one or both collections
  - Different date field paths for loyalty vs newsletter users
  - Operator standardization (= and != now work correctly alongside equals/not_equals)
- **Navigation Simplified**: Removed Dashboard, SendGrid, Sheets Enrichment from sidebar (still accessible via URLs: /dashboard, /sendgrid, /sheets). Customer Data is now the default landing page.

## Recent Updates (Dec 03, 2025)
- **NEW: Dual-Collection Architecture**: Implemented split architecture for better performance and scalability:
  - **all_users_v2**: ~110k loyalty users with rich SF-linked data (purchases, profile history)
  - **all_users_newsletter**: ~450k newsletter users with email-focused data
  - **Deduplication Rule**: Loyalty users take priority when same email exists in both collections
  - **Source Filter UI**: Filter dropdown (All/Loyalty/Newsletter) on Users page with source badges (blue=loyalty, green=newsletter)
  - **Dashboard Stats**: Separate loyalty and newsletter user counts displayed
  - **CSV Export**: POST /api/users/export endpoint respects source filter
- **NEW: Scheduled Daily Data Refresh**:
  - 02:00 UTC - Rebuild SF profile cache
  - 06:00 UTC - Recalculate all segments
  - 07:00 UTC - Generate loyalty users (7am daily)
  - 07:20 UTC - Generate newsletter users (every 5 days)
- **OPTIMIZED: Index Management**: Fixed duplicate index warnings, added comprehensive indexes to both collections for query performance
- **IMPROVED: User Generation Performance**: Complete rewrite of unified-builder-service.ts:
  - **Cached Profile Map**: SF profile linkage data cached in `sf_profiles_map_cached` collection (24-hour validity)
  - **Split Job Types**: Independent phases via Jobs dashboard dropdown
  - **Larger Batch Sizes**: 10,000 docs per batch
  - **Target Runtime**: 15-25 minutes total (down from 5-6 hours)

## Recent Updates (Dec 02, 2025)
- **NEW: User Email Interactions Tracking**: Added `user_email_interactions` collection to track per-user email engagement from SendGrid webhooks. Stores aggregated stats (opens, clicks, bounces, spam reports), engagement metrics (open rate, click rate), campaign attribution, and recent event history.
- **NEW: Email Engagement Enrichment**: Generate Users job now enriches all_users_v2 with email engagement data, including engagement level classification (high/medium/low/none).
- **NEW: Email Engagement UI**: User detail dialog now displays comprehensive email engagement section with stats cards, progress bars for open/click rates, engagement level badges, and recent email activity timeline.
- **IMPROVED: MongoDB Connection Resilience**: Added automatic reconnection logic with exponential backoff for long-running Generate Users jobs. Handles connection timeouts gracefully during 500k+ user processing.

## Recent Critical Fixes (Nov 24, 2025)
- **FIXED with IN-MEMORY LOOKUPS**: Complete rewrite using in-memory Maps for instant enrichment. Load ~98K user_profile mappings + ~98K sitefinity_profiles into memory (~20 seconds) → stream through users doing instant Map.get() lookups (no database queries!) → insert in batches of 1000. Completes in 1-3 minutes total with real-time progress.
- **FIXED "0 SF users enriched" root cause**: `airbyte_raw_sf_sitefinity_profile` has profile data (phone, consent) but NO email field. Email exists in `airbyte_raw_sf_users`. Previous approaches tried to find emails from profiles (backwards), causing empty results and timeouts.
- **FIXED MongoDB connection timing issue**: Moved `connectToMongoDB()` to the start of `registerRoutes()` to ensure connection is established before route handlers execute. This fixed "Cannot call before initial connection is complete" errors affecting campaigns, segments, export jobs, and system jobs.
- **Key Architecture**: In-memory lookup approach for maximum performance. (1) Load all user_profile mappings into Map<userId, profileId>, (2) Load all sitefinity_profile data into Map<profileId, data>, (3) Stream users and do instant in-memory lookups. No database queries during enrichment = blazing fast!
- **Fixed duplicate _id bug in all_users_v2 generation**: SF/loyalty users were failing to insert due to duplicate _id errors on re-runs. Collection now drops completely before regeneration to avoid conflicts.
- **Added real-time progress reporting**: all_users_v2 generation now reports detailed progress (25% → 100%) and logs each stage to the SystemJob database.
- **Added admin user "bruno"**: New admin credentials (bruno/bruno123) added to authentication system.
- **FIXED index creation conflicts**: Wrapped each index creation in try-catch to gracefully handle "Index already exists" errors (MongoDB error codes 85/86). This prevents crashes on app restart.
- **REFACTORED Generate Users job**: SystemJob now directly calls UnifiedBuilderService within job execution instead of delegating to external job manager. This enables proper real-time progress tracking, pause/resume functionality, and job lifecycle management.
- **NEW: Failed contacts export**: Export jobs now support downloading failed contacts as CSV with failure reasons. Available in Export Jobs dashboard for any job with failures.

## User Preferences
Preferred communication style: Simple, everyday language.

## Admin Credentials
- Username: `admin` / Password: `supersecrettt`
- Username: `bruno` / Password: `bruno123`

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

### Feature Specifications
- **Unified Customer Data Management**: Provides a single interface for all customer data with advanced search, filtering, sorting, pagination, and CSV export.
- **Enhanced Segmentation**: Rule-based dynamic segmentation with intelligent duplicate handling, complex logical operators, user ID filtering, and consent field filtering (Consent, New Consent, Kviz Consent). Consent filtering treats null values as false/no consent (0).
- **Event Tracking**: Real-time event collection with session-based grouping and flexible property capture.
- **Purchase Management**: Order tracking, status management, and financial metrics calculation.
- **Email Campaign Orchestration**: Independent campaign management system using MongoDB for orchestration (SendGrid for delivery). Features include creation, scheduling, recipient materialization, status tracking, cloning, and analytics. Includes smart fallback logic for webhook event attribution.
- **ActiveCampaign Export**: Comprehensive export functionality with batch processing, rate limiting (1 req/sec), progress tracking, retry capabilities, and detailed logging. Includes a dedicated Export Jobs dashboard. Custom fields mapped: Language (Country), GDPR Consent, SMS Consent, and Interest (with gender-specific mapping). Implements ActiveCampaign's Bulk Import API for performance.
- **Export Jobs Dashboard**: Real-time monitoring of all ActiveCampaign export jobs with status filtering, progress tracking, detailed logs, retry functionality, and job cancellation.
- **Data Export**: User and segment data export in JSON/CSV formats.
- **Authentication**: Comprehensive authentication system with admin credentials and session persistence.
- **Unified Jobs Dashboard**: Single dashboard (`/jobs`) for Export, Sending, Campaign, and System Jobs.
- **System Jobs**: Manual trigger options for "Generate Users" (unified collection generation) and segment recalculation with real-time monitoring, comprehensive metrics, and detailed log viewer.
- **Scheduled System Jobs**: Automated daily segment recalculation at 06:00 UTC.
- **Segment Recalculation**: Individual segment recalculation via API endpoint and UI button, with daily automated recalculation of all active segments at 06:00 UTC. Includes detailed metrics (user count, execution time) and system job tracking.
- **Phone Number Validation**: Comprehensive phone validation service for 8 European markets, including auto-correction of common typos, smart formatting, country code addition, and country-specific validation rules.

## External Dependencies

### Database Services
- **MongoDB**: Primary data storage.

### Third-Party Integrations
- **SendGrid**: Email delivery service.
- **ActiveCampaign**: Marketing automation platform for segment export.