# Customer Data Platform (CDP) Admin

## Overview
This project is a full-stack Customer Data Platform (CDP) admin application for managing customer profiles, tracking engagement, and executing targeted marketing campaigns. It offers comprehensive customer data management, including event tracking, purchase monitoring, and advanced user segmentation. The platform aims to provide businesses with a unified tool to understand customer behavior and enhance marketing effectiveness.

## Recent Critical Fixes (Nov 21, 2025)
- **FIXED Deployment Health Checks**: Restructured application startup to ensure health checks respond immediately. Server now starts listening BEFORE MongoDB initialization, with database connection and seeding deferred to background. Added `/health` endpoint for fast health check responses (<100ms). MongoDB session store uses mongoUrl configuration for independence. All deployment and authentication tests passing.
- **FIXED MongoDB Deployment Connection Timing**: Applied critical deployment fixes to ensure MongoDB connection is fully established before application startup. Changes include: (1) Set `bufferCommands: true` to allow queries to buffer until connection ready, (2) Removed duplicate index definition from PlatformUser schema, (3) Enhanced connection wait logic with try-catch error handling and detailed logging, (4) Added fail-fast behavior if MongoDB connection fails. All deployment tests passing.
- **IMPLEMENTED Multi-User Authentication & Activity Logging**: Complete authentication system with bcrypt password hashing, express-session with MongoDB store, and comprehensive activity logging. All API routes (except /api/auth) protected with authentication middleware. Login/logout events tracked in ActivityLog collection.
- **FIXED Authentication Security**: Added `ensureAuthenticated` middleware protecting all /api/* routes. Unauthorized requests now return 401 with proper error messages. Session cookies properly configured with httpOnly, secure (production), and sameSite settings.
- **IMPLEMENTED Activity Log Dashboard**: Replaced Dashboard page with Activity Log showing all platform activities (login/logout, job creation/execution, segment operations). Includes filtering by user, action type, date range, and search functionality.
- **FIXED Platform User Seeding**: Implemented proper Mongoose connection wait using `mongoose.connection.once('open')` to ensure database is ready before seeding admin users. No more "Cannot call before initial connection" errors.
- **FIXED with IN-MEMORY LOOKUPS**: Complete rewrite using in-memory Maps for instant enrichment. Load ~98K user_profile mappings + ~98K sitefinity_profiles into memory (~20 seconds) → stream through users doing instant Map.get() lookups (no database queries!) → insert in batches of 1000. Completes in 1-3 minutes total with real-time progress.
- **FIXED "0 SF users enriched" root cause**: `airbyte_raw_sf_sitefinity_profile` has profile data (phone, consent) but NO email field. Email exists in `airbyte_raw_sf_users`. Previous approaches tried to find emails from profiles (backwards), causing empty results and timeouts.
- **FIXED MongoDB connection timing issue**: Moved `connectToMongoDB()` to the start of `registerRoutes()` to ensure connection is established before route handlers execute. This fixed "Cannot call before initial connection is complete" errors affecting campaigns, segments, export jobs, and system jobs.
- **Key Architecture**: In-memory lookup approach for maximum performance. (1) Load all user_profile mappings into Map<userId, profileId>, (2) Load all sitefinity_profile data into Map<profileId, data>, (3) Stream users and do instant in-memory lookups. No database queries during enrichment = blazing fast!
- **Fixed duplicate _id bug in all_users_v2 generation**: SF/loyalty users were failing to insert due to duplicate _id errors on re-runs. Collection now drops completely before regeneration to avoid conflicts.
- **Added real-time progress reporting**: all_users_v2 generation now reports detailed progress (25% → 100%) and logs each stage to the SystemJob database.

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
- **Multi-User Authentication**: Complete authentication system with bcrypt password hashing, express-session with MongoDB store, and secure session management. All API routes protected with authentication middleware. Includes login/logout functionality and automatic session persistence.
- **Activity Logging**: Comprehensive activity tracking system logging all platform operations including user authentication, job lifecycle events, and segment operations. Activity Log dashboard (root path "/") displays real-time platform activities with filtering, search, and pagination.
- **Webhook Controls**: SendGrid webhook processing can be enabled/disabled via Settings page. Includes real-time counters for processed and skipped events, toggle controls (Stop/Start Webhooks), and counter reset functionality. Configuration persisted in MongoDB and checked before processing each webhook event.
- **Unified Customer Data Management**: Provides a single interface for all customer data with advanced search, filtering, sorting, pagination, and CSV export.
- **Enhanced Segmentation**: Rule-based dynamic segmentation with intelligent duplicate handling, complex logical operators, user ID filtering, and consent field filtering (Consent, New Consent, Kviz Consent). Consent filtering treats null values as false/no consent (0).
- **Event Tracking**: Real-time event collection with session-based grouping and flexible property capture.
- **Purchase Management**: Order tracking, status management, and financial metrics calculation.
- **Email Campaign Orchestration**: Independent campaign management system using MongoDB for orchestration (SendGrid for delivery). Features include creation, scheduling, recipient materialization, status tracking, cloning, and analytics. Includes smart fallback logic for webhook event attribution.
- **ActiveCampaign Export**: Comprehensive export functionality with batch processing, rate limiting (1 req/sec), progress tracking, retry capabilities, and detailed logging. Includes a dedicated Export Jobs dashboard. Custom fields mapped: Language (Country), GDPR Consent, SMS Consent, and Interest (with gender-specific mapping). Implements ActiveCampaign's Bulk Import API for performance.
- **Export Jobs Dashboard**: Real-time monitoring of all ActiveCampaign export jobs with status filtering, progress tracking, detailed logs, retry functionality, and job cancellation.
- **Data Export**: User and segment data export in JSON/CSV formats.
- **Unified Jobs Dashboard**: Single dashboard (`/jobs`) for Export, Sending, Campaign, and System Jobs.
- **System Jobs**: Manual trigger options for Unified Collection generation and segment recalculation with real-time monitoring, comprehensive metrics, and detailed log viewer.
- **Scheduled System Jobs**: Automated daily unified collection generation at 04:00 UTC and segment recalculation at 06:00 UTC.
- **Segment Recalculation**: Individual segment recalculation via API endpoint and UI button, with daily automated recalculation of all active segments at 06:00 UTC. Includes detailed metrics (user count, execution time) and system job tracking.
- **Phone Number Validation**: Comprehensive phone validation service for 8 European markets, including auto-correction of common typos, smart formatting, country code addition, and country-specific validation rules.

## External Dependencies

### Database Services
- **MongoDB**: Primary data storage.

### Third-Party Integrations
- **SendGrid**: Email delivery service.
- **ActiveCampaign**: Marketing automation platform for segment export.