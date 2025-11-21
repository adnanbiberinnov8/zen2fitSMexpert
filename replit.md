# Customer Data Platform (CDP) Admin

## Overview
This project is a full-stack Customer Data Platform (CDP) admin application for managing customer profiles, tracking engagement, and executing targeted marketing campaigns. It offers comprehensive customer data management, including event tracking, purchase monitoring, and advanced user segmentation. The platform aims to provide businesses with a unified tool to understand customer behavior and enhance marketing effectiveness.

## Recent Critical Fixes (Nov 21, 2025)
- **FIXED 10-minute timeout with two-phase materialized lookup**: The slow 3-table `$lookup` join was timing out on 98K records. Implemented architect-recommended two-phase strategy: (1) Create `sf_profile_email_map` by streaming through `user_profile` with indexed lookups to `users`, (2) Rebuild `profile_map` with single lightweight join to email map. This avoids timeout and successfully populates `normalizedEmail` for all ~98K profiles.
- **FIXED "0 SF users enriched" root cause**: `airbyte_raw_sf_sitefinity_profile` has profile data (phone, consent) but NO email field. Email exists in `airbyte_raw_sf_users` linked via `airbyte_raw_sf_user_profile`. Previous code tried to read `$_airbyte_data.email` from sitefinity_profile which doesn't exist, resulting in empty `normalizedEmail` fields and Pass 2 enrichment matching 0 users.
- **FIXED MongoDB connection timing issue**: Moved `connectToMongoDB()` to the start of `registerRoutes()` to ensure connection is established before route handlers execute. This fixed "Cannot call before initial connection is complete" errors affecting campaigns, segments, export jobs, and system jobs.
- **Key Architecture**: Profile map creation now uses two-phase materialized lookup instead of expensive nested `$lookup` joins. Phase 1 streams user_profile collection and builds compact email map with indexed lookups (fast). Phase 2 does single join from sitefinity_profile to email map (fast). This ensures Pass 2 enrichment can match users and update all consent fields while preserving rawSFData.
- **Fixed duplicate _id bug in all_users_v2 generation**: SF/loyalty users were failing to insert due to duplicate _id errors on re-runs. Collection now drops completely before regeneration to avoid conflicts.
- **Added real-time progress reporting**: all_users_v2 generation now reports detailed progress (25% → 100%) and logs each stage to the SystemJob database.
- **Added admin user "bruno"**: New admin credentials (bruno/bruno123) added to authentication system.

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
- **User Aggregation**: Combines SF users and newsletter users into an `all_users` collection, handling duplicates and marking newsletter sources.
- **Optimized Data Aggregation**: One-click generation of a flattened `all_users` collection for improved search and segmentation.

### Feature Specifications
- **Unified Customer Data Management**: Provides a single interface for all customer data with advanced search, filtering, sorting, pagination, and CSV export.
- **Enhanced Segmentation**: Rule-based dynamic segmentation with intelligent duplicate handling, complex logical operators, and user ID filtering.
- **Event Tracking**: Real-time event collection with session-based grouping and flexible property capture.
- **Purchase Management**: Order tracking, status management, and financial metrics calculation.
- **Email Campaign Orchestration**: Independent campaign management system using MongoDB for orchestration (SendGrid for delivery). Features include creation, scheduling, recipient materialization, status tracking, cloning, and analytics. Includes smart fallback logic for webhook event attribution.
- **ActiveCampaign Export**: Comprehensive export functionality with batch processing, rate limiting (1 req/sec), progress tracking, retry capabilities, and detailed logging. Includes a dedicated Export Jobs dashboard. Custom fields mapped: Language (Country), GDPR Consent, SMS Consent, and Interest (with gender-specific mapping). Implements ActiveCampaign's Bulk Import API for performance.
- **Export Jobs Dashboard**: Real-time monitoring of all ActiveCampaign export jobs with status filtering, progress tracking, detailed logs, retry functionality, and job cancellation.
- **Data Export**: User and segment data export in JSON/CSV formats.
- **Authentication**: Comprehensive authentication system with admin credentials and session persistence.
- **Unified Jobs Dashboard**: Single dashboard (`/jobs`) for Export, Sending, Campaign, and System Jobs.
- **Scheduled System Jobs**: Automated daily `all_users_v2` regeneration and segment recalculation with manual trigger options, real-time monitoring, comprehensive metrics, and detailed log viewer.
- **Segment Recalculation**: Individual segment recalculation via API endpoint and UI button, with daily automated recalculation of all active segments at 06:00 UTC. Includes detailed metrics (user count, execution time) and system job tracking.
- **Phone Number Validation**: Comprehensive phone validation service for 8 European markets, including auto-correction of common typos, smart formatting, country code addition, and country-specific validation rules.

## External Dependencies

### Database Services
- **MongoDB**: Primary data storage.

### Third-Party Integrations
- **SendGrid**: Email delivery service.
- **ActiveCampaign**: Marketing automation platform for segment export.