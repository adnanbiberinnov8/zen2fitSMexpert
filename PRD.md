# Product Requirements Document (PRD)
# Customer Data Platform (CDP) Admin Application

**Version:** 1.0  
**Last Updated:** December 3, 2025  
**Document Type:** Technical Product Requirements

---

## Table of Contents

1. [Executive Summary](#1-executive-summary)
2. [Product Overview](#2-product-overview)
3. [Technical Architecture](#3-technical-architecture)
4. [Data Model & Database Schema](#4-data-model--database-schema)
5. [User Authentication & Authorization](#5-user-authentication--authorization)
6. [Frontend Application](#6-frontend-application)
7. [Backend API Specification](#7-backend-api-specification)
8. [Core Features](#8-core-features)
9. [Third-Party Integrations](#9-third-party-integrations)
10. [Background Jobs & Scheduling](#10-background-jobs--scheduling)
11. [Environment Configuration](#11-environment-configuration)
12. [Performance Optimizations](#12-performance-optimizations)

---

## 1. Executive Summary

### 1.1 Purpose
The Customer Data Platform (CDP) Admin is a full-stack web application for managing customer profiles, tracking engagement, and executing targeted marketing campaigns. It provides a unified interface for customer data management with advanced segmentation, event tracking, purchase monitoring, and email campaign orchestration.

### 1.2 Target Users
- Marketing administrators managing customer databases
- Data analysts performing segmentation and analysis
- Campaign managers executing email marketing campaigns

### 1.3 Key Capabilities
- Unified customer data management with 500k+ users
- Dual-collection architecture (loyalty + newsletter users)
- Rule-based dynamic segmentation
- Email campaign orchestration via SendGrid
- ActiveCampaign CRM export integration
- Real-time webhook processing for email events
- Scheduled automated data synchronization

---

## 2. Product Overview

### 2.1 Core Value Proposition
A centralized platform that aggregates customer data from multiple sources (Sitefinity CRM, newsletter subscriptions) into a unified view, enabling advanced segmentation and multi-channel marketing campaigns.

### 2.2 Data Sources
1. **Sitefinity (SF) Users**: ~110,000 loyalty/CRM users with rich profile data, purchase history, and consent information
2. **Newsletter Subscribers**: ~450,000 email subscribers with basic profile and subscription data

### 2.3 User Scale
- **Total Users**: ~560,000 combined users
- **Loyalty Users**: ~121,000 (with full profile data)
- **Newsletter Users**: ~438,000 (email-focused data)

---

## 3. Technical Architecture

### 3.1 Technology Stack

#### Frontend
| Technology | Purpose |
|------------|---------|
| React 18 | UI framework |
| TypeScript | Type safety |
| Wouter | Client-side routing |
| TanStack Query v5 | Server state management |
| shadcn/ui | Component library |
| Radix UI | Accessible primitives |
| Tailwind CSS | Styling |
| Vite | Build tool |
| Lucide React | Icons |

#### Backend
| Technology | Purpose |
|------------|---------|
| Express.js | HTTP server |
| TypeScript | Type safety |
| Mongoose ODM | MongoDB object modeling |
| Zod | Schema validation |
| node-cron | Job scheduling |
| express-session | Session management |

#### Database
| Technology | Purpose |
|------------|---------|
| MongoDB Atlas | Primary database |
| PostgreSQL (Neon) | Available but not primary |

### 3.2 Application Structure

```
├── client/                    # Frontend React application
│   ├── src/
│   │   ├── components/        # Reusable UI components
│   │   ├── pages/            # Page components
│   │   ├── hooks/            # Custom React hooks
│   │   ├── lib/              # Utilities and helpers
│   │   └── App.tsx           # Main application entry
├── server/                    # Backend Express application
│   ├── models/               # Mongoose schemas
│   ├── routes/               # API route handlers
│   ├── services/             # Business logic services
│   ├── routes.ts             # Main route registration
│   └── index.ts              # Server entry point
└── shared/                    # Shared types and schemas
    └── schema.ts             # Drizzle/Zod schemas
```

### 3.3 Dual-Collection Architecture

The system uses a split collection architecture for optimal performance:

```
┌─────────────────────────────────────────────────────────────┐
│                    MongoDB 'users' Database                  │
├─────────────────────────────────────────────────────────────┤
│  all_users_v2           │  all_users_newsletter             │
│  ─────────────          │  ─────────────────────            │
│  ~110k loyalty users    │  ~450k newsletter users           │
│  • Rich SF-linked data  │  • Email-focused data             │
│  • Purchase history     │  • Basic profile info             │
│  • Profile history      │  • Subscription status            │
│  • userType: 'loyalty'  │  • userType: 'newsletter'         │
├─────────────────────────────────────────────────────────────┤
│  DEDUPLICATION RULE: Loyalty users take priority when       │
│  the same email exists in both collections                   │
└─────────────────────────────────────────────────────────────┘
```

---

## 4. Data Model & Database Schema

### 4.1 MongoDB Collections

#### 4.1.1 all_users_v2 (Loyalty Users)
Primary collection for enriched Sitefinity users.

```typescript
{
  _id: ObjectId,
  email: string (required, unique),
  username: string (required),
  firstName: string,
  lastName: string,
  nickname: string,
  phone: string,
  birthday: string,
  gender: string,
  country: string,
  about: string,
  preferred_language: string,
  interesta: string,
  posts_count: number,
  is_profile_public: boolean,
  
  // Consent fields
  consent_email: boolean,
  consent_sms: boolean,
  consent_promocija_email: boolean,
  consent_promocija_sms: boolean,
  consent_ponuda_email: boolean,
  consent_ponuda_sms: boolean,
  
  // Nested consent structure (alternative)
  consents: {
    consent_email: boolean,
    consent_sms: boolean,
    new_consent: boolean,
    kviz_consent: boolean
  },
  
  preferences: {
    newsletter: boolean,
    sms: boolean
  },
  
  // Metadata
  userType: 'loyalty' | 'newsletter',
  _source: 'loyalty' | 'newsletter',
  createdAt: Date,
  lastModified: Date,
  lastLogin: Date,
  
  // SF linkage data
  sfUserId: string,
  sfProfileId: string,
  
  // Email engagement (enriched)
  emailEngagement: {
    level: 'high' | 'medium' | 'low' | 'none',
    openRate: number,
    clickRate: number,
    totalOpens: number,
    totalClicks: number,
    lastEngagement: Date
  }
}
```

**Indexes:**
- `email` (unique)
- `userType`
- `country`
- `createdAt`
- `source`
- `{ userType: 1, email: 1 }` (compound)
- `{ email: "text", firstName: "text", lastName: "text" }` (text search)

#### 4.1.2 all_users_newsletter (Newsletter Users)
Collection for newsletter-only subscribers.

```typescript
{
  _id: ObjectId,
  email: string (required, unique),
  firstName: string,
  lastName: string,
  phone: string,
  country: string,
  
  consents: {
    consent_email: boolean,
    consent_sms: boolean
  },
  
  preferences: {
    newsletter: boolean
  },
  
  userType: 'newsletter',
  _source: 'newsletter',
  createdAt: Date,
  lastModified: Date
}
```

#### 4.1.3 User (Legacy Model)
```typescript
{
  _id: ObjectId,
  username: string (required),
  email: string (required),
  firstName: string,
  lastName: string,
  phone: string,
  dateOfBirth: Date,
  address: {
    street: string,
    city: string,
    state: string,
    zipCode: string,
    country: string
  },
  preferences: {
    categories: [string],
    newsletter: boolean (default: true),
    marketing: boolean (default: false)
  },
  profile: {
    company: string,
    jobTitle: string,
    industry: string,
    language: string (default: 'en'),
    bio: string
  },
  metadata: {
    originalSFId: string,
    syncedAt: Date,
    source: string,
    dataCompleteness: {
      hasPhone: boolean,
      hasName: boolean,
      hasCompany: boolean,
      hasJobTitle: boolean
    }
  },
  rawSFData: {
    sfUser: Object,
    sitefinityProfile: Object,
    userProfile: Object
  }
}
```

#### 4.1.4 Segment
```typescript
{
  _id: ObjectId,
  name: string (required),
  description: string,
  rules: [{
    field: string (required),
    operator: '=' | '!=' | '>' | '>=' | '<' | '<=' | 'in' | 'not_in' | 'contains' | 'not_contains' | 'between',
    value: Mixed (required),
    logicalOperator: 'AND' | 'OR'
  }],
  userIds: [string],
  userCount: number,
  isActive: boolean (default: true),
  createdAt: Date,
  updatedAt: Date
}
```

#### 4.1.5 Campaign
```typescript
{
  _id: string (nanoid),
  name: string (required),
  slug: string (required, unique),
  segment_id: string (required),
  sendgrid_template_id: string (required),
  from_email: string (required),
  from_name: string (required),
  subject_override: string,
  category: string,
  asm_group_id: number,
  ip_pool: string,
  send_at: number (Unix timestamp),
  status: 'draft' | 'scheduled' | 'queued' | 'sending' | 'paused' | 'completed' | 'failed',
  parent_campaign_id: string,
  stats: {
    total_recipients: number,
    sent: number,
    delivered: number,
    opened: number,
    clicked: number,
    bounced: number,
    spam_reports: number
  },
  created_at: Date,
  updated_at: Date
}
```

#### 4.1.6 Recipient
```typescript
{
  _id: string (nanoid),
  campaign_id: string (required, indexed),
  user_id: string (indexed),
  email: string (required, indexed),
  personalization: Mixed,
  status: 'queued' | 'sent' | 'failed' (default: 'queued', indexed),
  error: string
}
```

#### 4.1.7 CampaignEvent
```typescript
{
  _id: string (required),
  campaign_id: string (required, indexed),
  recipient_id: string (indexed),
  type: 'processed' | 'delivered' | 'open' | 'click' | 'bounce' | 'spamreport' | 'blocked' | 'deferred' | 'dropped',
  email: string (required, indexed),
  ts: Date (required, indexed),
  payload: Mixed,
  sg_event_id: string (required, unique)
}
```

#### 4.1.8 UserEmailInteraction
Aggregated email engagement per user.

```typescript
{
  _id: ObjectId,
  email: string (required),
  emailLower: string (required, unique, indexed),
  stats: {
    totalSent: number,
    totalDelivered: number,
    totalOpens: number,
    totalClicks: number,
    totalBounces: number,
    totalSpamReports: number,
    uniqueOpens: number,
    uniqueClicks: number
  },
  engagement: {
    openRate: number,
    clickRate: number,
    avgOpensPerEmail: number,
    avgClicksPerEmail: number
  },
  campaigns: {
    sent: [string],
    opened: [string],
    clicked: [string],
    bounced: [string],
    spamReported: [string]
  },
  recentEvents: [{
    type: string,
    campaign_id: string,
    timestamp: Date,
    url: string
  }],
  metadata: {
    firstSeen: Date,
    lastSeen: Date,
    lastUpdated: Date
  }
}
```

#### 4.1.9 SystemJob
```typescript
{
  _id: ObjectId,
  jobType: 'generate_users' | 'generate_loyalty_users' | 'generate_newsletter_users' | 'recalculate_segments' | 'rebuild_profile_cache',
  status: 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled' | 'paused',
  scheduledFor: Date,
  triggeredBy: 'manual' | 'scheduled',
  startedAt: Date,
  completedAt: Date,
  pausedAt: Date,
  cancelledAt: Date,
  progress: number (0-100),
  logs: [{
    timestamp: Date,
    level: 'info' | 'warning' | 'error' | 'success',
    message: string
  }],
  result: {
    executionTimeMs: number,
    totalProcessed: number,
    successCount: number,
    errorCount: number
  },
  error: string,
  checkpoint: Mixed
}
```

#### 4.1.10 ExportJob (ActiveCampaign)
```typescript
{
  _id: ObjectId,
  segmentId: string (required),
  segmentName: string (required),
  status: 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled' | 'paused',
  currentPhase: 'fetching_users' | 'preparing_batch' | 'syncing' | 'completed',
  totalContacts: number,
  processedContacts: number,
  successfulContacts: number,
  failedContacts: number,
  progress: number (0-100),
  syncedContactIds: [number],
  logs: [{
    timestamp: Date,
    level: string,
    message: string,
    details: Mixed
  }],
  failedContactDetails: [{
    email: string,
    error: string,
    timestamp: Date
  }],
  startedAt: Date,
  completedAt: Date,
  pausedAt: Date,
  cancelledAt: Date
}
```

#### 4.1.11 Event
```typescript
{
  _id: ObjectId,
  userId: ObjectId (ref: User, required),
  eventType: string (required),
  eventName: string (required),
  properties: Mixed,
  timestamp: Date (required, default: now),
  sessionId: string,
  source: string
}
```

#### 4.1.12 Purchase
```typescript
{
  _id: ObjectId,
  userId: ObjectId (ref: User, required),
  orderId: string (required),
  products: [{
    productId: string (required),
    name: string (required),
    category: string (required),
    price: number (required),
    quantity: number (required)
  }],
  totalAmount: number (required),
  currency: string (default: 'USD'),
  status: 'pending' | 'completed' | 'cancelled' | 'refunded',
  paymentMethod: string,
  shippingAddress: {
    street: string,
    city: string,
    state: string,
    zipCode: string,
    country: string
  },
  purchaseDate: Date (required)
}
```

#### 4.1.13 Product
```typescript
{
  _id: ObjectId,
  productId: string (required),
  name: string (required),
  description: string,
  category: string (required),
  brand: string,
  price: number (required),
  currency: string (default: 'USD'),
  inStock: boolean (default: true),
  tags: [string]
}
```

#### 4.1.14 Financial
```typescript
{
  _id: ObjectId,
  userId: ObjectId (ref: User, required, unique),
  totalSpent: number (default: 0),
  averageOrderValue: number (default: 0),
  orderCount: number (default: 0),
  lastPurchaseDate: Date,
  firstPurchaseDate: Date,
  lifetimeValue: number (default: 0),
  currency: string (default: 'USD')
}
```

#### 4.1.15 ProfileHistory
```typescript
{
  _id: ObjectId,
  userId: ObjectId (ref: User, required),
  field: string (required),
  oldValue: Mixed,
  newValue: Mixed,
  changeType: 'create' | 'update' | 'delete',
  timestamp: Date (required, default: now),
  source: string
}
```

#### 4.1.16 NewsletterUser (Legacy)
```typescript
{
  _id: ObjectId,
  email: string (required, unique),
  firstName: string,
  lastName: string,
  phone: string,
  source: string (default: 'web'),
  status: 'active' | 'unsubscribed' | 'bounced' | 'complained',
  tags: [string],
  customFields: Map,
  subscriptionDate: Date,
  unsubscribeDate: Date,
  doubleOptIn: boolean (default: false)
}
```

#### 4.1.17 PlatformUser
```typescript
{
  _id: ObjectId,
  username: string (required, unique),
  password: string (required, hashed),
  email: string,
  role: 'admin' | 'editor' | 'viewer' (default: 'viewer'),
  createdAt: Date,
  lastLogin: Date
}
```

#### 4.1.18 ActivityLog
```typescript
{
  _id: ObjectId,
  timestamp: Date (required),
  userId: string,
  username: string,
  action: string (required),
  entityType: string,
  entityId: string,
  entityName: string,
  details: string,
  metadata: Mixed
}
```

#### 4.1.19 WebhookConfig
```typescript
{
  _id: ObjectId,
  enabled: boolean (default: true),
  lastToggled: Date,
  processedCount: number (default: 0),
  skippedCount: number (default: 0),
  updatedAt: Date
}
```

### 4.2 Source Data Collections (Read-Only)

These collections contain raw data from Sitefinity/Airbyte sync:

| Collection | Description |
|------------|-------------|
| `airbyte_raw_sf_users` | Raw Sitefinity user records |
| `airbyte_raw_sf_sitefinity_profile` | SF profile data (phone, consent) |
| `airbyte_raw_sf_user_profile` | User-to-profile GUID mappings |
| `sf_profiles_map_cached` | Cached profile lookup map (24h validity) |
| `newsletter_raw` | Raw newsletter subscription data |
| `manual_raw_contacts` | Manually uploaded contact data |

---

## 5. User Authentication & Authorization

### 5.1 Authentication System
- Session-based authentication using `express-session`
- MongoDB session store
- Password hashing (plaintext comparison for demo - should use bcrypt in production)

### 5.2 Admin Credentials
```
Username: admin    | Password: supersecrettt
Username: bruno    | Password: bruno123
```

### 5.3 Login Flow
1. User submits credentials to `POST /api/auth/login`
2. Server validates against `PlatformUser` collection
3. Session created and stored in MongoDB
4. Session cookie returned to client
5. Subsequent requests include session cookie for authentication

### 5.4 Session Configuration
```typescript
{
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  store: MongoStore,
  cookie: {
    secure: process.env.NODE_ENV === 'production',
    maxAge: 24 * 60 * 60 * 1000 // 24 hours
  }
}
```

---

## 6. Frontend Application

### 6.1 Page Routes

| Route | Component | Description |
|-------|-----------|-------------|
| `/` | Dashboard | Main activity log and stats overview |
| `/users` | UserProfiles | Unified customer data management |
| `/rules` | RuleEngine | Segment rule builder |
| `/segments` | Segments | Segment list and management |
| `/campaigns` | Campaigns | Campaign list view |
| `/campaigns/new` | CreateCampaign | New campaign creation |
| `/campaigns/:id` | CampaignDetails | Campaign details and analytics |
| `/campaigns/:id/edit` | EditCampaign | Campaign editing |
| `/sendgrid` | SendGrid | SendGrid integration management |
| `/exports` | Exports | Data export functionality |
| `/export-jobs` | ExportJobs | ActiveCampaign export monitoring |
| `/jobs` | Jobs | Unified jobs dashboard |
| `/sheets` | SheetsEnrichment | Google Sheets data enrichment |
| `/settings` | Settings | Application configuration |
| `/login` | Login | Authentication page |

### 6.2 Page Specifications

#### 6.2.1 Dashboard (`/`)
**Purpose:** Overview of platform activity and key metrics

**Features:**
- Total Users stat card with Loyalty/Newsletter breakdown
- Progress bar showing Loyalty vs Newsletter ratio
- Phone coverage percentage
- Email consent percentage
- SMS consent percentage
- Recent activity timeline
- Top performing segments

**Stats Displayed:**
- Total Users (formatted as XXX.XK)
- Loyalty Users badge (indigo)
- Newsletter Users badge (green)
- Visual ratio bar
- Phone coverage %
- Email consent %
- SMS consent %

#### 6.2.2 Customer Data / Users (`/users`)
**Purpose:** Search, filter, and manage customer profiles

**Features:**
- Unified stats header with Loyalty/Newsletter breakdown
- Search bar with 500ms debounce
- Advanced filters panel (slide-out sheet)
- User list with pagination
- User detail dialog with:
  - Profile information
  - Consent status
  - Email engagement metrics
  - Activity history
- CSV export functionality
- Source filter (All/Loyalty/Newsletter)

**Filter Options:**
| Filter | Type | Options |
|--------|------|---------|
| Phone Number | boolean | Has/Doesn't have |
| Name | boolean | Has/Doesn't have |
| Email Consent | boolean | Yes/No |
| SMS Consent | boolean | Yes/No |
| Country | select | All countries |
| Gender | select | Male/Female/Other |
| Profile Public | boolean | Public/Private |
| Source | select | All/Loyalty/Newsletter |

**Sorting Options:**
- Last Modified (default)
- Created Date
- Email
- Name

#### 6.2.3 Rule Engine (`/rules`)
**Purpose:** Build segment rules with visual rule builder

**Features:**
- Rule group creation with AND/OR logic
- Field selection dropdown
- Operator selection based on field type
- Value input (text, number, select, date)
- Rule preview with user count
- Save as new segment
- Edit existing segment

**Supported Fields for Segmentation:**
| Field | Type | Operators |
|-------|------|-----------|
| email | string | =, !=, contains, not_contains |
| firstName | string | =, !=, contains, not_contains |
| lastName | string | =, !=, contains, not_contains |
| phone | string | =, !=, contains, exists |
| country | string | =, !=, in, not_in |
| gender | string | =, != |
| consent_email | boolean | =, != |
| consent_sms | boolean | =, != |
| new_consent | boolean | =, != |
| kviz_consent | boolean | =, != |
| userType | string | =, in |
| createdAt | date | >, <, >=, <=, between |
| birthday | date | >, <, >=, <=, between |

**Operators:**
- `=` Equal
- `!=` Not equal
- `>` Greater than
- `>=` Greater than or equal
- `<` Less than
- `<=` Less than or equal
- `in` In list
- `not_in` Not in list
- `contains` Contains substring
- `not_contains` Does not contain
- `between` Between two values

#### 6.2.4 Segments (`/segments`)
**Purpose:** View and manage saved segments

**Features:**
- Segment list with search
- User count per segment
- Active/Inactive toggle
- Edit segment (redirects to Rule Engine)
- Delete segment with confirmation
- Recalculate individual segment
- Recalculate all segments
- Export to ActiveCampaign
- Export as JSON/CSV

#### 6.2.5 Campaigns (`/campaigns`)
**Purpose:** Email campaign management

**Features:**
- Campaign list with status badges
- Filter by status
- Create new campaign
- Clone existing campaign
- View campaign details
- Campaign analytics

**Campaign Statuses:**
- Draft
- Scheduled
- Queued
- Sending
- Paused
- Completed
- Failed

#### 6.2.6 Create/Edit Campaign (`/campaigns/new`, `/campaigns/:id/edit`)
**Purpose:** Campaign creation and editing form

**Form Fields:**
| Field | Type | Required | Description |
|-------|------|----------|-------------|
| Name | text | Yes | Campaign name |
| Segment | select | Yes | Target segment |
| SendGrid Template | text | Yes | Template ID |
| From Email | email | Yes | Sender email |
| From Name | text | Yes | Sender name |
| Subject Override | text | No | Override template subject |
| Category | text | No | Email category |
| ASM Group ID | number | No | Unsubscribe group |
| IP Pool | text | No | SendGrid IP pool |
| Schedule | datetime | No | Send time |

#### 6.2.7 Campaign Details (`/campaigns/:id`)
**Purpose:** Campaign analytics and recipient status

**Features:**
- Campaign metadata
- Delivery statistics
- Recipient list with status
- Event timeline
- Retry failed sends

**Stats Displayed:**
- Total recipients
- Sent count
- Delivered count
- Opened count (with rate)
- Clicked count (with rate)
- Bounced count
- Spam reports

#### 6.2.8 SendGrid Integration (`/sendgrid`)
**Purpose:** Manage SendGrid connection and lists

**Features:**
- Connection status indicator
- Contact lists view
- Create new contact list
- Link list to segment

#### 6.2.9 Exports (`/exports`)
**Purpose:** Export data in various formats

**Features:**
- Export format selection (JSON/CSV)
- Export all users
- Export by segment
- Download progress

#### 6.2.10 Export Jobs (`/export-jobs`)
**Purpose:** Monitor ActiveCampaign export jobs

**Features:**
- Job list with status filter
- Real-time progress updates
- Job logs viewer
- Retry failed contacts
- Cancel running jobs
- Download failed contacts CSV

#### 6.2.11 Jobs Dashboard (`/jobs`)
**Purpose:** Unified monitoring for all background jobs

**Tabs:**
1. **Export Jobs** - ActiveCampaign exports
2. **Sending Jobs** - Email sending jobs (placeholder)
3. **Campaign Jobs** - Campaign execution (placeholder)
4. **System Jobs** - User generation, segment recalculation

**System Jobs Features:**
- Trigger "Generate Loyalty Users" job
- Trigger "Generate Newsletter Users" job
- Trigger "Recalculate Segments" job
- View job progress in real-time
- View detailed job logs
- Job history with metrics

#### 6.2.12 Google Sheets Enrichment (`/sheets`)
**Purpose:** Enrich user data from Google Sheets

**Features:**
- Sheet URL configuration
- Column mapping
- Override existing data toggle
- Enrichment progress
- CSV download

**Mapping Fields:**
- Email Column
- Phone Column
- First Name Column
- Last Name Column
- Country Column
- Interest Column
- SMS Consent Column
- GDPR Consent Column
- Unsubscribed Column

#### 6.2.13 Settings (`/settings`)
**Purpose:** Application configuration

**Sections:**
- Database Configuration
- SendGrid API Configuration
- Notification Settings
- Data Retention Settings
- Security Settings

---

## 7. Backend API Specification

### 7.1 Dashboard Endpoints

#### GET `/api/dashboard/stats`
Returns aggregated platform statistics.

**Response:**
```json
{
  "success": true,
  "data": {
    "totalUsers": 558447,
    "loyaltyUsers": 120990,
    "newsletterUsers": 437457,
    "totalEvents": 0,
    "totalPurchases": 0,
    "totalRevenue": 0,
    "activeSegments": 8,
    "userGrowth": 0,
    "purchaseGrowth": 0,
    "revenueGrowth": 0,
    "usersWithPhone": 558447,
    "emailConsentCount": 535330,
    "smsConsentCount": 88576,
    "phoneCoverage": 100,
    "nameCoverage": 85
  }
}
```

#### GET `/api/dashboard/activities`
Returns recent platform activities.

#### GET `/api/dashboard/top-segments`
Returns top performing segments.

### 7.2 User Endpoints

#### GET `/api/users`
Fetch users with filtering and pagination.

**Query Parameters:**
| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| page | number | 0 | Page number |
| limit | number | 10 | Items per page |
| search | string | "" | Search term |
| sortBy | string | "createdAt" | Sort field |
| sortOrder | string | "desc" | Sort direction |
| hasPhone | boolean | - | Filter by phone |
| hasName | boolean | - | Filter by name |
| emailConsent | boolean | - | Filter by email consent |
| smsConsent | boolean | - | Filter by SMS consent |
| country | string | - | Filter by country |
| source | string | - | Filter by source (loyalty/newsletter) |

**Response:**
```json
{
  "success": true,
  "data": [...users],
  "pagination": {
    "total": 558447,
    "totalPages": 27923,
    "page": 0,
    "limit": 20
  }
}
```

#### GET `/api/users/:id`
Get single user details.

#### POST `/api/users`
Create new user.

#### PUT `/api/users/:id`
Update user.

#### POST `/api/users/export`
Export users to CSV.

**Request Body:**
```json
{
  "search": "optional search term",
  "filters": {
    "source": "all|loyalty|newsletter"
  }
}
```

**Response:** CSV file download

#### GET `/api/users/:id/history`
Get user profile change history.

#### GET `/api/users/:id/events`
Get user events.

#### GET `/api/users/:id/purchases`
Get user purchases.

#### GET `/api/users/:id/financial`
Get user financial summary.

#### GET `/api/users/:id/email-interactions`
Get user email engagement data.

### 7.3 Segment Endpoints

#### GET `/api/segments`
List all segments.

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "_id": "segment_id",
      "name": "Active Customers",
      "description": "Customers with email consent",
      "rules": [...],
      "userCount": 45000,
      "isActive": true,
      "createdAt": "2025-01-01T00:00:00Z"
    }
  ]
}
```

#### POST `/api/segments`
Create new segment.

**Request Body:**
```json
{
  "name": "Segment Name",
  "description": "Description",
  "rules": [
    {
      "field": "consent_email",
      "operator": "=",
      "value": true,
      "logicalOperator": "AND"
    }
  ],
  "isActive": true
}
```

#### GET `/api/segments/:id`
Get segment details.

#### PUT `/api/segments/:id`
Update segment.

#### DELETE `/api/segments/:id`
Delete segment.

#### POST `/api/segments/preview`
Preview segment rules without saving.

**Request Body:**
```json
{
  "rules": [...]
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "users": [...first 50 users],
    "count": 45000
  }
}
```

#### POST `/api/segments/:id/recalculate`
Recalculate single segment user count.

#### POST `/api/segments/recalculate`
Recalculate all segments.

### 7.4 Campaign Endpoints

#### GET `/api/campaigns`
List all campaigns.

#### POST `/api/campaigns`
Create new campaign.

**Request Body:**
```json
{
  "name": "Campaign Name",
  "segment_id": "segment_id",
  "sendgrid_template_id": "d-xxx",
  "from_email": "noreply@example.com",
  "from_name": "Company Name",
  "subject_override": null,
  "category": "newsletter",
  "asm_group_id": 12345,
  "ip_pool": null,
  "send_at": null
}
```

#### GET `/api/campaigns/:id`
Get campaign details.

#### PUT `/api/campaigns/:id`
Update campaign.

#### DELETE `/api/campaigns/:id`
Delete campaign.

#### POST `/api/campaigns/:id/send`
Trigger campaign sending.

#### POST `/api/campaigns/:id/pause`
Pause sending campaign.

#### POST `/api/campaigns/:id/resume`
Resume paused campaign.

#### POST `/api/campaigns/:id/clone`
Clone campaign.

#### GET `/api/campaigns/:id/recipients`
Get campaign recipients.

#### GET `/api/campaigns/:id/events`
Get campaign events.

### 7.5 SendGrid Webhook

#### POST `/api/sendgrid/webhook`
Receives SendGrid event webhooks.

**Event Types Handled:**
- processed
- delivered
- open
- click
- bounce
- spamreport
- blocked
- deferred
- dropped

**Processing Logic:**
1. Validate webhook signature (optional)
2. Parse event batch
3. For each event:
   - Store in CampaignEvent collection
   - Update campaign stats
   - Update UserEmailInteraction

### 7.6 ActiveCampaign Export Endpoints

#### POST `/api/export/activecampaign/segment/:id`
Start segment export to ActiveCampaign.

**Response:**
```json
{
  "success": true,
  "data": {
    "jobId": "job_id",
    "message": "Export started"
  }
}
```

#### GET `/api/export/activecampaign/jobs`
List export jobs.

#### GET `/api/export/activecampaign/job/:id`
Get job status.

#### GET `/api/export/activecampaign/job/:id/logs`
Get job logs.

#### POST `/api/export/activecampaign/job/:id/retry`
Retry failed contacts.

#### POST `/api/export/activecampaign/job/:id/cancel`
Cancel running job.

#### GET `/api/export/activecampaign/job/:id/failed-csv`
Download failed contacts as CSV.

### 7.7 System Job Endpoints

#### POST `/api/system-jobs/trigger`
Trigger a system job.

**Request Body:**
```json
{
  "jobType": "generate_loyalty_users" | "generate_newsletter_users" | "recalculate_segments" | "rebuild_profile_cache"
}
```

#### GET `/api/system-jobs`
List system jobs with pagination and filtering.

#### GET `/api/system-jobs/:id`
Get job details.

#### GET `/api/system-jobs/:id/logs`
Get job logs.

### 7.8 Email Interaction Endpoints

#### GET `/api/email-interactions/stats`
Get overall email engagement statistics.

#### GET `/api/email-interactions/top-engaged`
Get most engaged users.

#### GET `/api/email-interactions/bounced`
Get bounced emails.

#### GET `/api/email-interactions/spam-reporters`
Get spam reporters.

#### GET `/api/email-interactions/lookup`
Lookup engagement by email.

### 7.9 Aggregation Endpoints

#### POST `/api/aggregation/create-enhanced`
Trigger user aggregation job (legacy).

#### GET `/api/aggregation/job-status/:jobId?`
Get aggregation job status.

#### GET `/api/aggregation/stats`
Get aggregation statistics.

### 7.10 Export Endpoints

#### GET `/api/export/users`
Export all users.

#### GET `/api/export/segments/:id`
Export segment users.

### 7.11 Authentication Endpoints

#### POST `/api/auth/login`
Authenticate user.

**Request Body:**
```json
{
  "username": "admin",
  "password": "password"
}
```

#### POST `/api/auth/logout`
End session.

#### GET `/api/auth/session`
Get current session.

---

## 8. Core Features

### 8.1 Unified Customer Data Management

**Description:** Single interface for viewing and managing all customer data from multiple sources.

**Functional Requirements:**
1. Display unified user list with pagination (20 items per page)
2. Search across email, firstName, lastName fields
3. Filter by:
   - Phone presence
   - Name presence
   - Email consent
   - SMS consent
   - Country
   - Source (loyalty/newsletter)
4. Sort by lastModified, createdAt, email
5. Show user source badge (Loyalty/Newsletter)
6. Display user detail dialog with:
   - Profile information
   - Consent status matrix
   - Email engagement metrics
   - Activity history
7. Export filtered users as CSV

**Technical Implementation:**
- Uses `enhancedUserAggregationService.getAggregatedUsers()`
- Queries `all_users_v2` collection with MongoDB aggregation
- Handles source filtering via `userType` field
- Real-time stats from dashboard API

### 8.2 Dynamic Segmentation Engine

**Description:** Rule-based user segmentation with complex logical operators.

**Functional Requirements:**
1. Create segments with multiple rules
2. Support AND/OR logic between rules
3. Support operators: =, !=, >, >=, <, <=, in, not_in, contains, not_contains, between
4. Preview segment before saving (show count + sample users)
5. Edit existing segments
6. Recalculate segment user counts on demand
7. Automated daily recalculation at 06:00 UTC
8. Consent filtering treats null as false

**Supported Segment Fields:**
```typescript
const segmentFields = [
  { id: 'email', label: 'Email', type: 'string' },
  { id: 'firstName', label: 'First Name', type: 'string' },
  { id: 'lastName', label: 'Last Name', type: 'string' },
  { id: 'phone', label: 'Phone', type: 'string' },
  { id: 'country', label: 'Country', type: 'string' },
  { id: 'gender', label: 'Gender', type: 'select', options: ['male', 'female', 'other'] },
  { id: 'consent_email', label: 'Email Consent', type: 'boolean' },
  { id: 'consent_sms', label: 'SMS Consent', type: 'boolean' },
  { id: 'consents.new_consent', label: 'New Consent', type: 'boolean' },
  { id: 'consents.kviz_consent', label: 'Kviz Consent', type: 'boolean' },
  { id: 'userType', label: 'User Type', type: 'select', options: ['loyalty', 'newsletter'] },
  { id: 'createdAt', label: 'Created Date', type: 'date' },
  { id: 'birthday', label: 'Birthday', type: 'date' }
];
```

**Technical Implementation:**
- Uses `mongoSegmentationService` for rule evaluation
- Stores user IDs in segment document
- MongoDB query building from rule definitions

### 8.3 Email Campaign Orchestration

**Description:** Create, schedule, and send email campaigns via SendGrid.

**Functional Requirements:**
1. Create campaigns with:
   - Name and slug
   - Target segment
   - SendGrid template ID
   - Sender email/name
   - Optional subject override
   - Optional scheduling
2. Materialize recipients from segment
3. Send emails in batches (1000/batch)
4. Track delivery status per recipient
5. Process webhook events in real-time
6. Display campaign analytics
7. Support campaign cloning
8. Handle retries for failed sends

**Campaign Workflow:**
```
Draft → Scheduled (optional) → Queued → Sending → Completed/Failed
                                  ↓
                               Paused
```

**Technical Implementation:**
- Uses `sendgridCampaignService`
- Webhook processing at `/api/sendgrid/webhook`
- Stats updated in real-time via webhooks
- Campaign events stored in `CampaignEvent` collection

### 8.4 ActiveCampaign Export

**Description:** Export segments to ActiveCampaign CRM with batch processing.

**Functional Requirements:**
1. Export segment users to ActiveCampaign
2. Batch processing (100 contacts/batch)
3. Rate limiting (1 request/second)
4. Map custom fields:
   - Language (Country)
   - GDPR Consent
   - SMS Consent
   - Interest (with gender-specific mapping)
5. Progress tracking with detailed logs
6. Retry failed contacts
7. Download failed contacts as CSV
8. Cancel running exports

**Export Workflow:**
```
Pending → Processing (fetching_users → preparing_batch → syncing) → Completed/Failed
                                           ↓
                                        Paused/Cancelled
```

**Technical Implementation:**
- Uses `activeCampaignExportService`
- Implements Bulk Import API
- Stores job state in `ExportJob` collection
- Real-time progress via polling

### 8.5 Dual-Collection User Generation

**Description:** Generate unified user collections from source data.

**Functional Requirements:**
1. Generate Loyalty Users:
   - Source: `airbyte_raw_sf_users` + enrichment from `airbyte_raw_sf_sitefinity_profile`
   - Target: `all_users_v2` with `userType: 'loyalty'`
   - Batch size: 10,000 documents
   - Enrichment via cached profile map
2. Generate Newsletter Users:
   - Source: `newsletter_raw`
   - Target: `all_users_newsletter` with `userType: 'newsletter'`
   - Deduplicate against loyalty user emails
3. Both support:
   - Real-time progress reporting
   - Detailed logging
   - Pause/Resume capability
   - Checkpoint-based recovery

**Technical Implementation:**
- Uses `UnifiedBuilderService`
- In-memory Maps for instant enrichment lookups
- MongoDB bulk operations for performance
- Profile cache stored in `sf_profiles_map_cached`

### 8.6 Email Engagement Tracking

**Description:** Track and aggregate per-user email engagement.

**Functional Requirements:**
1. Aggregate email events per user:
   - Total sent, delivered, opens, clicks
   - Bounce and spam report counts
2. Calculate engagement metrics:
   - Open rate
   - Click rate
   - Average opens/clicks per email
3. Track campaign attribution
4. Store recent events (last 100)
5. Display in user detail dialog:
   - Stats cards
   - Progress bars
   - Engagement level badge
   - Recent activity timeline

**Engagement Levels:**
- High: Open rate > 50%
- Medium: Open rate 20-50%
- Low: Open rate < 20%
- None: No engagement data

**Technical Implementation:**
- Uses `UserEmailInteraction` collection
- Updated via SendGrid webhooks
- Enriched into user documents during generation

### 8.7 Google Sheets Enrichment

**Description:** Enrich user data from external Google Sheets.

**Functional Requirements:**
1. Configure sheet URL and column mappings
2. Match users by email
3. Enrich fields:
   - Phone
   - First/Last Name
   - Country
   - Interest
   - SMS Consent
   - GDPR Consent
4. Optional override of existing data
5. Track enrichment statistics

**Technical Implementation:**
- CSV parsing from Google Sheets export URL
- Bulk update via MongoDB operations
- Progress reporting

---

## 9. Third-Party Integrations

### 9.1 SendGrid Integration

**Purpose:** Email delivery and engagement tracking

**Configuration:**
```
Environment Variable: SENDGRID_API_KEY
```

**Features Used:**
- Send email with dynamic templates
- Contact lists management
- Webhook event processing

**Webhook Events:**
| Event | Description |
|-------|-------------|
| processed | Email accepted by SendGrid |
| delivered | Email delivered to recipient |
| open | Email opened |
| click | Link clicked |
| bounce | Email bounced |
| spamreport | Marked as spam |
| blocked | Blocked by recipient server |
| deferred | Temporarily deferred |
| dropped | Dropped by SendGrid |

**Webhook URL:** `https://[your-domain]/api/sendgrid/webhook`

### 9.2 ActiveCampaign Integration

**Purpose:** CRM contact synchronization

**Configuration:**
```
Environment Variables:
- ACTIVECAMPAIGN_API_KEY
- ACTIVECAMPAIGN_API_URL
```

**API Used:**
- Bulk Import API (POST /api/3/import/bulk_import)
- Contact sync with custom fields

**Custom Field Mappings:**
| CDP Field | ActiveCampaign Field |
|-----------|---------------------|
| country | Language |
| consent_email | GDPR Consent |
| consent_sms | SMS Consent |
| interesta + gender | Interest (derived) |

---

## 10. Background Jobs & Scheduling

### 10.1 Scheduled Jobs Overview

| Job | Schedule | Description |
|-----|----------|-------------|
| Profile Cache Rebuild | 02:00 UTC daily | Rebuild SF profile lookup cache |
| Segment Recalculation | 06:00 UTC daily | Recalculate all active segments |
| Loyalty Users Generation | 07:00 UTC daily | Generate `all_users_v2` from SF data |
| Newsletter Users Generation | 07:20 UTC every 5 days | Generate `all_users_newsletter` with deduplication |

### 10.2 Job Types

#### 10.2.1 Generate Loyalty Users
**Trigger:** Manual or scheduled (07:00 UTC daily)

**Process:**
1. Load profile cache (or rebuild if stale)
2. Drop existing loyalty users from `all_users_v2`
3. Stream SF users from `airbyte_raw_sf_users`
4. Enrich with profile data via in-memory Map lookup
5. Insert in batches of 10,000
6. Create indexes
7. Log progress and metrics

**Expected Duration:** 15-25 minutes
**Expected Output:** ~110,000 loyalty users

#### 10.2.2 Generate Newsletter Users
**Trigger:** Manual or scheduled (07:20 UTC every 5 days)

**Process:**
1. Load loyalty emails for deduplication
2. Drop existing `all_users_newsletter` collection
3. Stream from `newsletter_raw`
4. Skip users with matching loyalty emails
5. Insert in batches of 10,000
6. Create indexes
7. Log progress and metrics

**Expected Duration:** 20-30 minutes
**Expected Output:** ~350,000-400,000 newsletter users

#### 10.2.3 Recalculate Segments
**Trigger:** Manual or scheduled (06:00 UTC daily)

**Process:**
1. Fetch all active segments
2. For each segment:
   - Build MongoDB query from rules
   - Execute query to get matching user IDs
   - Update segment userIds and userCount
3. Log results

#### 10.2.4 Rebuild Profile Cache
**Trigger:** Scheduled (02:00 UTC daily)

**Process:**
1. Drop existing `sf_profiles_map_cached`
2. Load user→profile mappings from `airbyte_raw_sf_user_profile`
3. Load profile data from `airbyte_raw_sf_sitefinity_profile`
4. Store in cache collection with timestamp

**Cache Validity:** 24 hours

### 10.3 Job Monitoring

**SystemJob Document Structure:**
```typescript
{
  jobType: string,
  status: 'pending' | 'processing' | 'completed' | 'failed',
  progress: number (0-100),
  logs: Array<{timestamp, level, message}>,
  result: Object,
  startedAt: Date,
  completedAt: Date
}
```

**Polling Interval:** 2 seconds during active jobs

---

## 11. Environment Configuration

### 11.1 Required Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| MONGODB_URI | Yes | MongoDB Atlas connection string |
| SESSION_SECRET | Yes | Express session secret |
| SENDGRID_API_KEY | Yes | SendGrid API key |
| ACTIVECAMPAIGN_API_KEY | Yes | ActiveCampaign API key |
| ACTIVECAMPAIGN_API_URL | Yes | ActiveCampaign API URL |
| NODE_ENV | No | Environment (development/production) |
| PORT | No | Server port (default: 5000) |

### 11.2 MongoDB Connection

```typescript
const mongoOptions = {
  maxPoolSize: 10,
  minPoolSize: 2,
  maxIdleTimeMS: 30000,
  serverSelectionTimeoutMS: 30000,
  socketTimeoutMS: 45000,
  retryWrites: true,
  retryReads: true
};
```

---

## 12. Performance Optimizations

### 12.1 Database Indexes

**all_users_v2 Indexes:**
```javascript
{ email: 1 } // unique
{ userType: 1 }
{ country: 1 }
{ createdAt: 1 }
{ source: 1 }
{ userType: 1, email: 1 } // compound
{ email: "text", firstName: "text", lastName: "text" } // text search
```

**all_users_newsletter Indexes:**
```javascript
{ email: 1 } // unique
{ userType: 1 }
{ createdAt: 1 }
```

### 12.2 Query Optimizations

1. **Stats Caching:** Dashboard stats cached for 60 seconds
2. **Debounced Search:** 500ms delay on user search
3. **Pagination:** Server-side pagination with MongoDB skip/limit
4. **Aggregation Pipeline:** Single query for multiple stats
5. **In-Memory Lookups:** Profile enrichment uses Maps instead of DB queries

### 12.3 Batch Processing

| Operation | Batch Size |
|-----------|------------|
| User generation | 10,000 documents |
| Email sending | 1,000 recipients |
| ActiveCampaign export | 100 contacts |
| CSV export | Stream-based |

---

## Appendix A: Cron Schedule Reference

| Expression | Description |
|------------|-------------|
| `0 2 * * *` | Daily at 02:00 UTC |
| `0 6 * * *` | Daily at 06:00 UTC |
| `0 7 * * *` | Daily at 07:00 UTC |
| `20 7 */5 * *` | Every 5 days at 07:20 UTC |

---

## Appendix B: Status Enumerations

### Campaign Status
- `draft` - Not yet scheduled
- `scheduled` - Scheduled for future send
- `queued` - Ready to send
- `sending` - Currently sending
- `paused` - Temporarily paused
- `completed` - All emails sent
- `failed` - Sending failed

### Export Job Status
- `pending` - Job created, not started
- `processing` - Currently running
- `completed` - Successfully finished
- `failed` - Encountered error
- `cancelled` - User cancelled
- `paused` - User paused

### System Job Status
- `pending` - Waiting to start
- `processing` - Currently running
- `completed` - Successfully finished
- `failed` - Encountered error
- `cancelled` - User cancelled
- `paused` - User paused

---

## Appendix C: Error Handling

### API Error Response Format
```json
{
  "success": false,
  "error": "Human-readable error message",
  "details": "Technical details (optional)"
}
```

### HTTP Status Codes
| Code | Usage |
|------|-------|
| 200 | Success |
| 201 | Created |
| 400 | Bad Request |
| 401 | Unauthorized |
| 404 | Not Found |
| 500 | Internal Server Error |

---

**End of Document**
