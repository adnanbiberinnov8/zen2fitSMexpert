# Customer Data Platform (CDP) Admin

## Overview
This project is a full-stack Customer Data Platform (CDP) admin application designed to empower businesses to manage customer profiles, track engagement, and execute targeted marketing campaigns. Built with a React frontend and an Express.js backend, it enables comprehensive customer data management, including event tracking, purchase monitoring, and advanced user segmentation. The application integrates with SendGrid for email marketing and leverages MongoDB for robust data storage and real-time analytics. Its primary business vision is to provide a unified, powerful platform for understanding customer behavior and driving marketing effectiveness.

## User Preferences
Preferred communication style: Simple, everyday language.

## System Architecture

### Frontend
- **Framework**: React 18 with TypeScript
- **Routing**: Wouter
- **UI Library**: Radix UI components with shadcn/ui styling
- **Styling**: Tailwind CSS with custom design tokens
- **State Management**: TanStack Query for server state
- **Build Tool**: Vite

### Backend
- **Framework**: Express.js with TypeScript
- **Database**: MongoDB with Mongoose ODM
- **Schema Validation**: Zod
- **API Design**: RESTful API with JSON responses
- **Session Management**: Express sessions with MongoDB store

### Data Storage Solutions
- **Primary Database**: MongoDB Atlas, storing over 55K authentic user records from SF collections.
- **User Data Sources**: `airbyte_raw_sf_users` (primary), `airbyte_raw_sf_user_profile`, and `airbyte_raw_sf_sitefinity_profile` for enrichment.
- **Newsletter Users Database**: Separate `manual_raw_contacts` collection for newsletter subscribers with independent management while integrating with segmentation.
- **Architecture**: Pure MongoDB architecture for all operations, including session management.
- **Data Models**: Users, Newsletter Users, Events, Purchases, Products, Financials, Segments, Profile History, Campaigns (with string-based nanoid IDs), Recipients, and Campaign Events.
- **Data Pipeline**: SF users processed with comprehensive GUID-based linking system; accepts partial enrichment due to confirmed architectural limitation (linking fields absent in source data).
- **Enhanced User Aggregation**: Combined SF users and newsletter users with "Newsletter" source flag and duplicate email handling.
- **Optimized Data Aggregation**: Flattened collection generation (`all_users`) via one-click aggregation for improved search and segmentation.

### Key Features
- **Unified Customer Data Management**: Single interface for all customer data (SF users + newsletter subscribers) through unified aggregation with advanced search, filtering, sorting, pagination, and CSV export.
- **Enhanced Segmentation**: Rule-based dynamic segmentation using unified customer data with intelligent duplicate handling and complex logical operators with userIds filtering support.
- **Event Tracking**: Real-time event collection, session-based grouping, and flexible property capture.
- **Purchase Management**: Order tracking, status management, and financial metrics calculation.
- **Email Campaign Orchestration**: Independent campaign management system using MongoDB for orchestration and SendGrid only for email delivery. Features include campaign creation, scheduling, recipient materialization, status tracking, cloning, and comprehensive analytics. Fixed webhook event attribution to prevent overcounting by implementing smart fallback logic.
- **ActiveCampaign Export**: Comprehensive export functionality with batch processing, rate limiting (1 req/sec), progress tracking, retry capabilities, and detailed logging. Includes dedicated Export Jobs dashboard for monitoring all export operations. Custom fields mapped: Language (Country), GDPR Consent, SMS Consent, and Interest (with ttWomanInterest/ttManInterest mapping based on Interests field values 1/2/3).
- **Export Jobs Dashboard**: Real-time monitoring dashboard (/export-jobs) displaying all ActiveCampaign export jobs with status filtering, progress tracking, detailed logs, retry functionality for failed contacts, and job cancellation for pending/processing jobs.
- **Data Export**: User and segment data export in JSON/CSV formats.
- **Authentication**: Comprehensive authentication system with admin credentials and session persistence.

### Data Flow
User data from SF collections and newsletter subscribers is unified through MongoDB aggregation into a single all_users collection containing 505,768 total users (55,591 SF users + 450,177 newsletter users). The main /api/users endpoint serves all customer data through enhanced-user-aggregation-service for consistent access. SF users aggregation uses simplified approach without complex 3-table joins to avoid MongoDB timeout issues. Data ingestion occurs via API endpoints with API key authentication. Data is validated with Zod schemas and stored in MongoDB. Financial metrics are calculated, and users are segmented based on configurable rules. Processed data can be exported or synced to external systems like SendGrid.

## Recent Changes (November 19, 2025)

### Phone Number Validation & Correction for European Markets
- ✅ **Comprehensive Phone Validation Service**: Created dedicated phone validation service supporting 8 European markets (Slovenia, Croatia, Serbia, Romania, Bosnia, Hungary, Bulgaria, Macedonia)
- ✅ **Auto-Fix Common Typos**: Automatically corrects +368→+386 (Slovenia) and +381→+385 (Croatia only)
- ✅ **Smart Formatting**: Cleans spaces, dashes, slashes, and replaces letter O with digit 0
- ✅ **Country Code Addition**: Automatically adds missing country codes based on user's country field
- ✅ **Country-Specific Validation Rules**:
  - Slovenia (+386): 8-9 digits
  - Croatia (+385): 9 digits starting with 9
  - Romania (+40): 9 digits starting with 2 or 7
  - Serbia (+381): 8-9 digits
  - Bosnia (+387): 8 digits starting with 3-6
  - Hungary (+36): 9 digits
  - Bulgaria (+359): 9 digits starting with 8 or 9
  - Macedonia (+389): 8 digits starting with 2-7
- ✅ **Export Integration**: Applied to both ActiveCampaign and CSV exports with proper empty-string fallback handling
- ✅ **Validation Statistics Logging**: Export jobs now log phone validation stats (total processed, valid, invalid, typos fixed, country codes added)
- ✅ **Comprehensive Testing**: 27 test cases covering all validation scenarios - ALL TESTS PASSED ✅
- ✅ **CSV Export Limit Fixed**: Removed hardcoded 10k row limit - now exports full segment regardless of size (tested with 22k+ user segments)

### ActiveCampaign Bulk Import API Implementation (MAJOR PERFORMANCE UPGRADE)
- ✅ **Complete Refactor**: Switched from individual contact sync/tag to ActiveCampaign's native Bulk Import API
- ✅ **Performance Improvement**: ~98% faster (24k contacts: ~1-2 minutes vs 14 hours)
- ✅ **Batch Processing**: Submits 250 contacts per batch with 100 req/min rate limiting (600ms between requests)
- ✅ **Segment Name Tagging**: Each contact is now tagged with both "import" and the segment name for easy tracking in ActiveCampaign
- ✅ **Two-Phase Process**: 
  - Phase 1 (0-25% progress): Submit all batches to `/api/3/import/bulk_import`
  - Phase 2 (25-100% progress): Poll batch status via `/api/3/import/info?batchId={id}` until completion
- ✅ **Comprehensive Failure Handling**:
  - Tracks submission failures with detailed error messages
  - Stores ALL failed contacts (including users without userId using email fallback)
  - Persists retry data before throwing errors
  - Handles poll timeouts/failures by storing batch contacts
  - Sets job status correctly: completed/partial/failed
- ✅ **Accurate Metrics**:
  - `successfulContacts` = sum of (batch.contactCount - failureCount)
  - `failedContacts` = submission failures + poll failures
  - `processedContacts` = successfulContacts + failedContacts
  - `failedContactDetails` populated with email fallback for retry functionality
- ✅ **Edge Cases Handled**:
  - All submission failures → persists metrics/failedContactDetails → throws → status='failed'
  - Some submission failures → status='partial', all contacts counted
  - Poll completes with failures → accurate batch.contacts lookup
  - Poll timeout/error → batch.contacts used for attribution
  - Contacts without userId → tracked with `email:${email}` fallback
  - Empty segments → graceful handling
  - Mixed failure scenarios → correct contact attribution

## Previous Changes
- ✅ **Collection Name Standardization**: Unified all services to use `all_users_v2` collection consistently, fixing dashboard stats display
- ✅ **User Count Accuracy**: Dashboard now correctly shows 525,485 total users (84,068 loyalty + 441,417 newsletter)
- ✅ **React Warnings Fixed**: Resolved "Invalid hook call" and nested `<a>` tag warnings in Sidebar component
- ✅ **ActiveCampaign Tag Verification**: Added comprehensive logging to confirm "import" tag is successfully applied to all exported contacts
- ✅ **ActiveCampaign Export Integration**: Implemented complete export functionality for segments with batch processing and 1 req/sec rate limiting
- ✅ **Export Jobs Dashboard**: Created dedicated monitoring page (/export-jobs) with real-time progress tracking, status filtering, and retry capabilities
- ✅ **Enhanced User Filtering**: Added userIds filtering support in enhanced-user-aggregation-service for segment-based data retrieval
- ✅ **MongoDB Aggregation Fix**: Resolved "limit must be positive" error by correcting getAggregatedUsers parameter order and using proper limit calculation
- ✅ **API Endpoints**: Implemented comprehensive REST API for export job management (list, status, logs, retry)
- ✅ **Real-Time Polling**: Added automatic job status updates with 5-second refresh for job list and 2-second refresh for job details
- ✅ **Retry Mechanism**: Implemented intelligent retry functionality that updates job status to "processing" before starting retry, ensuring proper polling restart
- ✅ **Date Range Filtering**: Implemented "between" operator for registration date filtering using rawSFData.sfUser.creation_date field (verified by querying actual user documents in all_users_v2 collection)
- ✅ **React Object Rendering Fix**: Fixed "Objects are not valid as a React child" error by properly formatting date range objects in RuleEngine and Segments components
- ✅ **String-based Date Comparison**: Implemented string comparison for rawSFData.sfUser.creation_date field (stored as ISO string "2025-11-12T19:56:03.647000") to ensure accurate date range filtering
- ✅ **ActiveCampaign Custom Fields Mapping**: Implemented comprehensive field mapping for exports including Language (from country), GDPR Consent, SMS Consent, and Interest fields with proper value transformations
- ✅ **Interest Field Mapping**: Added logic to map Interests field values (0 & 1=both genders, 2=woman, 3=man) to ActiveCampaign format (ttWomanInterest, ttManInterest)
- ✅ **Enhanced V2 Data Export**: Updated export to use full Enhanced V2 schema including profile.firstName, profile.lastName, contact.phone, and all consent fields
- ✅ **Export Logging Enhancement**: Added custom fields display in export job logs to show all data being sent to ActiveCampaign
- ✅ **Segment Schema Fix**: Added "between" operator to Mongoose Segment schema to fix validation error during segment creation with date range filters
- ✅ **Segment UserID Fix**: Fixed critical bug where segments were storing raw MongoDB ObjectIDs instead of canonical `sf_<GUID>` format, causing exports to return 0 users. Updated mongo-segmentation-service to properly handle both all_users_v2 (pre-formatted IDs) and raw data (constructed IDs) paths
- ✅ **ActiveCampaign Custom Fields Path Fix**: Fixed bug where export code was accessing non-existent `rawSFData.sitefinityProfile.profileData.*` fields. Updated to use correct paths: `sitefinityProfile.country`, `sitefinityProfile.consent`, `sitefinityProfile.consent_sms`, and `sitefinityProfile.Interests` directly without the profileData nesting
- ✅ **Language Field Formatting**: Changed language field to lowercase format (e.g., "ro" instead of "RO") for consistency with ActiveCampaign list assignment logic

## External Dependencies

### Database Services
- **MongoDB**: Primary data storage (configured via `MONGODB_URI`).

### Third-Party Integrations
- **SendGrid**: Email delivery service integration (configured via `SENDGRID_API_KEY`). Used only for sending emails, not for campaign orchestration which is handled internally.
- **ActiveCampaign**: Marketing automation platform integration (configured via `ACTIVECAMPAIGN_API_KEY` and `ACTIVECAMPAIGN_API_URL`). Used for segment export with comprehensive job management and monitoring.

### Development Tools
- **Replit**: Development environment.
- **Vite**: Build tool.
- **TypeScript**: For type safety across the stack.