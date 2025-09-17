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
- **Data Pipeline**: SF users are enriched via MongoDB 3-table JOIN aggregation for complete user profiles.
- **Enhanced User Aggregation**: Combined SF users and newsletter users with "Newsletter" source flag and duplicate email handling.
- **Optimized Data Aggregation**: Flattened collection generation (`all_users`) via one-click aggregation for improved search and segmentation.

### Key Features
- **Unified Customer Data Management**: Single interface for all customer data (SF users + newsletter subscribers) through unified aggregation with advanced search, filtering, sorting, pagination, and CSV export.
- **Enhanced Segmentation**: Rule-based dynamic segmentation using unified customer data with intelligent duplicate handling and complex logical operators.
- **Event Tracking**: Real-time event collection, session-based grouping, and flexible property capture.
- **Purchase Management**: Order tracking, status management, and financial metrics calculation.
- **Email Campaign Orchestration**: Independent campaign management system using MongoDB for orchestration and SendGrid only for email delivery. Features include campaign creation, scheduling, recipient materialization, status tracking, cloning, and comprehensive analytics. Fixed webhook event attribution to prevent overcounting by implementing smart fallback logic.
- **Data Export**: User and segment data export in JSON/CSV formats.
- **Authentication**: Comprehensive authentication system with admin credentials and session persistence.

### Data Flow
User data from SF collections and newsletter subscribers is unified through MongoDB aggregation into a single all_users collection containing 505,768 total users (55,591 SF users + 450,177 newsletter users). The main /api/users endpoint serves all customer data through enhanced-user-aggregation-service for consistent access. SF users aggregation uses simplified approach without complex 3-table joins to avoid MongoDB timeout issues. Data ingestion occurs via API endpoints with API key authentication. Data is validated with Zod schemas and stored in MongoDB. Financial metrics are calculated, and users are segmented based on configurable rules. Processed data can be exported or synced to external systems like SendGrid.

## Recent Changes (September 17, 2025)
- ✅ **MAJOR SUCCESS**: Enhanced User Aggregation System Completed
- ✅ **MongoDB Technical Issue Resolved**: Fixed persistent aggregation error "Cannot do exclusion on field eventsCount in inclusion projection" by replacing $project with $replaceWith in Stage B
- ✅ **3-Stage Enhanced Pipeline**: Successfully implemented profile_map → sf_users_enriched → all_users_v2 aggregation with proper indexing
- ✅ **User Classification**: SF users now classified as 'loyalty' type with rich profile data, newsletter users as 'newsletter' type
- ✅ **Security Enhancement**: Protected enhanced aggregation endpoint with API key authentication
- ✅ **Schema Updates**: Enhanced User schema supports both 'loyalty' and 'newsletter' userTypes with complete profile structure

## External Dependencies

### Database Services
- **MongoDB**: Primary data storage (configured via `MONGODB_URI`).

### Third-Party Integrations
- **SendGrid**: Email delivery service integration (configured via `SENDGRID_API_KEY`). Used only for sending emails, not for campaign orchestration which is handled internally.

### Development Tools
- **Replit**: Development environment.
- **Vite**: Build tool.
- **TypeScript**: For type safety across the stack.