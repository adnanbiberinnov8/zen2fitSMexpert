# Product Requirements Document (PRD)
# Customer Data Platform (CDP) Admin Application

**Version:** 2.0 - Implementation Guide  
**Last Updated:** December 3, 2025  
**Document Type:** Technical Implementation Specification

---

## Table of Contents

1. [Executive Summary](#1-executive-summary)
2. [Technology Stack](#2-technology-stack)
3. [Project Structure](#3-project-structure)
4. [Database Schema Implementation](#4-database-schema-implementation)
5. [Dual-Collection Architecture](#5-dual-collection-architecture)
6. [User Generation Service](#6-user-generation-service)
7. [Segmentation Engine](#7-segmentation-engine)
8. [Campaign Orchestration](#8-campaign-orchestration)
9. [Background Jobs & Scheduling](#9-background-jobs--scheduling)
10. [API Implementation](#10-api-implementation)
11. [Frontend Implementation](#11-frontend-implementation)
12. [Third-Party Integrations](#12-third-party-integrations)
13. [Environment Configuration](#13-environment-configuration)

---

## 1. Executive Summary

### 1.1 Purpose
The Customer Data Platform (CDP) Admin is a full-stack web application for managing ~560,000 customer profiles from two data sources (Sitefinity CRM and Newsletter subscriptions), performing advanced segmentation, and executing email campaigns.

### 1.2 Core Capabilities
- Dual-collection user architecture (loyalty + newsletter)
- Rule-based dynamic segmentation engine
- SendGrid email campaign orchestration
- ActiveCampaign CRM export
- Scheduled background jobs for data refresh
- Real-time webhook processing

---

## 2. Technology Stack

### 2.1 Complete Dependency List

```json
{
  "dependencies": {
    "@hookform/resolvers": "^3.x",
    "@neondatabase/serverless": "^0.9.x",
    "@radix-ui/react-*": "^1.x",
    "@sendgrid/mail": "^8.x",
    "@tanstack/react-query": "^5.x",
    "axios": "^1.x",
    "class-variance-authority": "^0.x",
    "clsx": "^2.x",
    "connect-pg-simple": "^9.x",
    "date-fns": "^3.x",
    "drizzle-orm": "^0.30.x",
    "drizzle-zod": "^0.5.x",
    "express": "^4.x",
    "express-session": "^1.x",
    "framer-motion": "^11.x",
    "lucide-react": "^0.x",
    "mongoose": "^8.x",
    "nanoid": "^5.x",
    "node-cron": "^3.x",
    "passport": "^0.7.x",
    "passport-local": "^1.x",
    "react": "^18.x",
    "react-dom": "^18.x",
    "react-hook-form": "^7.x",
    "recharts": "^2.x",
    "tailwind-merge": "^2.x",
    "tailwindcss": "^3.x",
    "tsx": "^4.x",
    "typescript": "^5.x",
    "vite": "^5.x",
    "wouter": "^3.x",
    "zod": "^3.x"
  }
}
```

### 2.2 Database Configuration

**MongoDB Atlas** is the primary database. Connect using:

```typescript
// server/services/mongodb.ts
import mongoose from 'mongoose';

let isConnected = false;

export async function connectToMongoDB() {
  if (isConnected) return;
  
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI not set');
  
  await mongoose.connect(uri, {
    maxPoolSize: 10,
    minPoolSize: 2,
    maxIdleTimeMS: 30000,
    serverSelectionTimeoutMS: 30000,
    socketTimeoutMS: 45000,
    retryWrites: true,
    retryReads: true
  });
  
  isConnected = true;
  console.log('✅ Connected to MongoDB');
}
```

---

## 3. Project Structure

```
├── client/
│   ├── src/
│   │   ├── components/
│   │   │   └── ui/           # shadcn/ui components
│   │   ├── hooks/
│   │   │   └── use-toast.ts
│   │   ├── lib/
│   │   │   └── queryClient.ts
│   │   ├── pages/
│   │   │   ├── Dashboard.tsx
│   │   │   ├── UserProfiles.tsx
│   │   │   ├── Segments.tsx
│   │   │   ├── RuleEngine.tsx
│   │   │   ├── Campaigns.tsx
│   │   │   ├── CreateCampaign.tsx
│   │   │   ├── CampaignDetails.tsx
│   │   │   ├── Jobs.tsx
│   │   │   ├── ExportJobs.tsx
│   │   │   └── Settings.tsx
│   │   └── App.tsx
├── server/
│   ├── models/
│   │   ├── User.ts
│   │   ├── Segment.ts
│   │   ├── Campaign.ts
│   │   ├── Recipient.ts
│   │   ├── CampaignEvent.ts
│   │   ├── SystemJob.ts
│   │   ├── ExportJob.ts
│   │   └── UserEmailInteraction.ts
│   ├── routes/
│   │   ├── campaigns.ts
│   │   ├── system-jobs.ts
│   │   ├── activecampaign-export.ts
│   │   └── segment-fields.ts
│   ├── services/
│   │   ├── unified-builder-service.ts
│   │   ├── mongo-segmentation-service.ts
│   │   ├── campaign-service.ts
│   │   ├── sendgrid-service.ts
│   │   ├── activecampaign-service.ts
│   │   ├── scheduled-jobs-service.ts
│   │   ├── enhanced-user-aggregation-service.ts
│   │   └── user-email-interaction-service.ts
│   ├── routes.ts
│   ├── storage.ts
│   └── index.ts
├── shared/
│   ├── schema.ts
│   └── campaign-schema.ts
└── replit.md
```

---

## 4. Database Schema Implementation

### 4.1 Mongoose Models

#### User Model (Legacy)
```typescript
// server/models/User.ts
import mongoose, { Schema, Document } from 'mongoose';

const UserSchema: Schema = new Schema({
  username: { type: String, required: true },
  email: { type: String, required: true },
  firstName: { type: String },
  lastName: { type: String },
  phone: { type: String },
  dateOfBirth: { type: Date },
  address: {
    street: { type: String },
    city: { type: String },
    state: { type: String },
    zipCode: { type: String },
    country: { type: String },
  },
  preferences: {
    categories: [{ type: String }],
    newsletter: { type: Boolean, default: true },
    marketing: { type: Boolean, default: false },
  },
  profile: {
    company: { type: String },
    jobTitle: { type: String },
    industry: { type: String },
    language: { type: String, default: 'en' },
    bio: { type: String }
  },
  metadata: {
    originalSFId: { type: String },
    syncedAt: { type: Date },
    source: { type: String },
    dataCompleteness: {
      hasPhone: { type: Boolean, default: false },
      hasName: { type: Boolean, default: false },
      hasCompany: { type: Boolean, default: false },
      hasJobTitle: { type: Boolean, default: false }
    }
  },
  rawSFData: {
    sfUser: { type: Object },
    sitefinityProfile: { type: Object },
    userProfile: { type: Object }
  }
}, { timestamps: true });

UserSchema.index({ email: 1 });
UserSchema.index({ username: 1 });

export const User = mongoose.model('User', UserSchema);
```

#### Segment Model
```typescript
// server/models/Segment.ts
import mongoose, { Schema } from 'mongoose';

const SegmentSchema: Schema = new Schema({
  name: { type: String, required: true },
  description: { type: String },
  rules: [{
    field: { type: String, required: true },
    operator: { 
      type: String, 
      enum: ['=', '!=', '>', '>=', '<', '<=', 'in', 'not_in', 'contains', 'not_contains', 'between'],
      required: true 
    },
    value: { type: Schema.Types.Mixed, required: true },
    logicalOperator: { type: String, enum: ['AND', 'OR'] },
  }],
  userIds: [{ type: String }],
  userCount: { type: Number, default: 0 },
  isActive: { type: Boolean, default: true },
  lastCalculated: { type: Date },
}, { timestamps: true });

SegmentSchema.index({ name: 1 });
SegmentSchema.index({ isActive: 1 });

export const Segment = mongoose.model('Segment', SegmentSchema);
```

#### Campaign Model
```typescript
// server/models/Campaign.ts
import mongoose from "mongoose";

const CampaignStatsSchema = new mongoose.Schema({
  processed: { type: Number, default: 0 },
  delivered: { type: Number, default: 0 },
  opens: { type: Number, default: 0 },
  unique_opens: { type: Number, default: 0 },
  clicks: { type: Number, default: 0 },
  unique_clicks: { type: Number, default: 0 },
  bounces: { type: Number, default: 0 },
  spam: { type: Number, default: 0 },
  blocks: { type: Number, default: 0 },
  deferred: { type: Number, default: 0 },
}, { _id: false });

const CampaignSchema = new mongoose.Schema({
  _id: { type: String, required: true },  // nanoid
  name: { type: String, required: true },
  slug: { type: String, required: true, unique: true },
  segment_id: { type: String, required: true },
  sendgrid_template_id: { type: String, required: true },
  from_email: { type: String, required: true },
  from_name: { type: String, required: true },
  subject_override: { type: String, default: null },
  category: { type: String, default: null },
  asm_group_id: { type: Number, default: null },
  ip_pool: { type: String, default: null },
  send_at: { type: Number, default: null },
  status: { 
    type: String, 
    enum: ["draft", "scheduled", "queued", "sending", "paused", "completed", "failed"],
    default: "draft"
  },
  parent_campaign_id: { type: String, default: null },
  stats: { type: CampaignStatsSchema, default: () => ({}) },
  created_at: { type: Date, default: Date.now },
  updated_at: { type: Date, default: Date.now }
}, { _id: false });

CampaignSchema.index({ segment_id: 1 });
CampaignSchema.index({ status: 1 });
CampaignSchema.index({ created_at: -1 });

export const CampaignModel = mongoose.model("Campaign", CampaignSchema);
```

#### SystemJob Model
```typescript
// server/models/SystemJob.ts
import mongoose, { Schema } from 'mongoose';

const LogEntrySchema = new Schema({
  timestamp: { type: Date, default: Date.now },
  level: { type: String, enum: ['info', 'warning', 'error', 'success'], default: 'info' },
  message: { type: String, required: true }
}, { _id: false });

const SystemJobSchema = new Schema({
  jobType: { 
    type: String, 
    enum: ['generate_users', 'generate_loyalty_users', 'generate_newsletter_users', 
           'recalculate_segments', 'rebuild_profile_cache'],
    required: true 
  },
  status: { 
    type: String, 
    enum: ['pending', 'processing', 'completed', 'failed', 'cancelled', 'paused'],
    default: 'pending'
  },
  scheduledFor: { type: Date },
  triggeredBy: { type: String, enum: ['manual', 'scheduled'], default: 'manual' },
  startedAt: { type: Date },
  completedAt: { type: Date },
  pausedAt: { type: Date },
  cancelledAt: { type: Date },
  progress: { type: Number, default: 0, min: 0, max: 100 },
  logs: [LogEntrySchema],
  result: {
    executionTimeMs: { type: Number },
    totalProcessed: { type: Number },
    successCount: { type: Number },
    errorCount: { type: Number },
    details: { type: Schema.Types.Mixed }
  },
  error: { type: String },
  checkpoint: { type: Schema.Types.Mixed }
}, { timestamps: true });

SystemJobSchema.index({ jobType: 1, status: 1 });
SystemJobSchema.index({ createdAt: -1 });

export const SystemJob = mongoose.model('SystemJob', SystemJobSchema);
```

#### UserEmailInteraction Model
```typescript
// server/models/UserEmailInteraction.ts
import mongoose, { Schema } from 'mongoose';

const UserEmailInteractionSchema = new Schema({
  email: { type: String, required: true },
  emailLower: { type: String, required: true, unique: true, index: true },
  stats: {
    totalSent: { type: Number, default: 0 },
    totalDelivered: { type: Number, default: 0 },
    totalOpens: { type: Number, default: 0 },
    totalClicks: { type: Number, default: 0 },
    totalBounces: { type: Number, default: 0 },
    totalSpamReports: { type: Number, default: 0 },
    uniqueOpens: { type: Number, default: 0 },
    uniqueClicks: { type: Number, default: 0 }
  },
  engagement: {
    openRate: { type: Number, default: 0 },
    clickRate: { type: Number, default: 0 },
    avgOpensPerEmail: { type: Number, default: 0 },
    avgClicksPerEmail: { type: Number, default: 0 }
  },
  campaigns: {
    sent: [{ type: String }],
    opened: [{ type: String }],
    clicked: [{ type: String }],
    bounced: [{ type: String }],
    spamReported: [{ type: String }]
  },
  recentEvents: [{
    type: { type: String },
    campaign_id: { type: String },
    timestamp: { type: Date },
    url: { type: String }
  }],
  metadata: {
    firstSeen: { type: Date },
    lastSeen: { type: Date },
    lastUpdated: { type: Date }
  }
});

export const UserEmailInteraction = mongoose.model('UserEmailInteraction', UserEmailInteractionSchema);
```

---

## 5. Dual-Collection Architecture

### 5.1 Architecture Overview

The system uses two separate MongoDB collections for optimal query performance:

```
┌─────────────────────────────────────────────────────────────┐
│                    MongoDB 'users' Database                  │
├──────────────────────────┬──────────────────────────────────┤
│     all_users_v2         │     all_users_newsletter         │
│     (Loyalty Users)      │     (Newsletter Users)           │
├──────────────────────────┼──────────────────────────────────┤
│  ~110,000 users          │  ~450,000 users                  │
│  Rich Sitefinity data    │  Email-focused data              │
│  Purchase history        │  Subscription status             │
│  Profile enrichment      │  Basic profile                   │
│  userType: 'loyalty'     │  userType: 'newsletter'          │
├──────────────────────────┴──────────────────────────────────┤
│  DEDUPLICATION: If email exists in both, loyalty wins       │
└─────────────────────────────────────────────────────────────┘
```

### 5.2 EnhancedUserV2 Interface

```typescript
// server/services/unified-builder-service.ts
interface EnhancedUserV2 {
  _id: string;                    // nanoid
  userId: string;
  email: string;
  emailLower: string;             // lowercase for dedup
  userType: 'loyalty' | 'newsletter';
  
  profile: {
    firstName: string;
    lastName: string;
    displayName: string;
    dateOfBirth?: string;
    gender?: string;
    title?: string;
    preferredLanguage?: string;
    avatar?: { url?: string; uploadedAt?: string; };
  };
  
  contact: {
    phone?: string;
    phoneNormalized?: string;     // digits only
    alternativeEmail?: string;
    socialProfiles?: { platform: string; profileId: string; url?: string; }[];
  };
  
  address: {
    street?: string;
    city?: string;
    state?: string;
    country?: string;
    postalCode?: string;
    region?: string;
  };
  
  security: {
    emailVerified: boolean;
    phoneVerified: boolean;
    twoFactorEnabled: boolean;
    lastLoginAt?: string;
    registrationDate?: string;
    accountStatus: 'active' | 'inactive' | 'suspended';
  };
  
  preferences: { interests?: string; };
  
  consents: {
    consent_sms?: boolean;
    consent_email?: boolean;
    consent?: boolean;
    request_delete?: boolean;
    detailed?: any[];
  };
  
  activity: {
    totalPurchases: number;
    lastPurchaseDate?: string;
    totalSpent: number;
    averageOrderValue: number;
    loyaltyPoints?: number;
    engagementScore: number;
    lastActivityDate?: string;
    eventsCount: number;
    favoriteCategories: string[];
  };
  
  emailEngagement?: {
    totalOpens: number;
    totalClicks: number;
    uniqueOpens: number;
    uniqueClicks: number;
    bounces: number;
    spamReports: number;
    totalDelivered: number;
    openRate: number;
    clickRate: number;
    lastOpenedAt?: string;
    lastClickedAt?: string;
    engagementLevel: 'high' | 'medium' | 'low' | 'none';
    campaignsOpened: string[];
    campaignsClicked: string[];
  };
  
  metadata: {
    source: 'sf' | 'newsletter' | 'manual';
    createdAt: string;
    updatedAt: string;
    version: string;
    tags: string[];
    notes?: string;
    customFields: Record<string, any>;
    rawSFData?: Record<string, any>;
    enrichmentStatus: 'pending' | 'complete' | 'partial' | 'failed';
  };
  
  rawSFData?: any;
}
```

### 5.3 Collection Indexes

```typescript
// Create indexes for all_users_v2
await collection.createIndex({ emailLower: 1 }, { unique: true });
await collection.createIndex({ userType: 1 });
await collection.createIndex({ 'address.country': 1 });
await collection.createIndex({ 'profile.email': 1 });
await collection.createIndex({ 'security.createdAt': -1 });
await collection.createIndex({ 'preferences.newsletter': 1 });
await collection.createIndex({ source: 1 });
await collection.createIndex({ email: 'text', firstName: 'text', lastName: 'text' });

// Same indexes for all_users_newsletter
await newsletterCol.createIndex({ emailLower: 1 }, { unique: true });
await newsletterCol.createIndex({ userType: 1 });
await newsletterCol.createIndex({ 'address.country': 1 });
await newsletterCol.createIndex({ 'security.createdAt': -1 });
```

---

## 6. User Generation Service

### 6.1 UnifiedBuilderService Implementation

```typescript
// server/services/unified-builder-service.ts
import { MongoClient, Collection, Db } from 'mongodb';
import { nanoid } from 'nanoid';

const BATCH_SIZE = 10000;
const WRITE_BATCH_SIZE = 5000;

export class UnifiedBuilderService {
  private db!: Db;
  private client: MongoClient;
  private mongoUri: string;
  private cachedProfileMap: Map<string, any> | null = null;
  private profileMapLastBuilt: Date | null = null;
  
  constructor(mongoUri: string) {
    this.mongoUri = mongoUri;
    this.client = new MongoClient(mongoUri, {
      serverSelectionTimeoutMS: 60000,
      socketTimeoutMS: 0,
      maxPoolSize: 20,
      minPoolSize: 5,
      maxIdleTimeMS: 300000,
      connectTimeoutMS: 30000,
      retryWrites: true,
      retryReads: true,
      heartbeatFrequencyMS: 10000,
    });
  }

  async connect(): Promise<void> {
    await this.client.connect();
    this.db = this.client.db('users');
  }

  // Retry wrapper for resilience
  private async withRetry<T>(
    fn: () => Promise<T>,
    name: string,
    maxRetries = 3
  ): Promise<T> {
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        return await fn();
      } catch (error: any) {
        if (attempt === maxRetries) throw error;
        const delay = Math.min(1000 * Math.pow(2, attempt), 10000);
        console.warn(`${name} failed (attempt ${attempt}), retrying in ${delay}ms...`);
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
    throw new Error(`${name} failed after ${maxRetries} attempts`);
  }

  // ============================================
  // PROFILE CACHE - Build once, reuse
  // ============================================
  
  async buildAndCacheProfileMap(forceRebuild = false): Promise<number> {
    const cacheCol = this.db.collection('sf_profiles_map_cached');
    
    // Check if cache is still valid (24 hours)
    if (!forceRebuild) {
      const cacheInfo = await cacheCol.findOne({ _id: '_cache_metadata' } as any);
      if (cacheInfo && cacheInfo.builtAt) {
        const ageHours = (Date.now() - new Date(cacheInfo.builtAt).getTime()) / (1000 * 60 * 60);
        if (ageHours < 24) {
          console.log(`📋 Using cached profile map (built ${ageHours.toFixed(1)}h ago)`);
          return cacheInfo.totalProfiles || 0;
        }
      }
    }

    console.log('🔧 Building fresh SF profile map cache...');
    const startTime = Date.now();
    
    // Step 1: Load linking table (user_id → profile_id)
    const linkingMap = new Map<string, string>();
    let skip = 0;
    
    while (true) {
      const batch = await this.db.collection('airbyte_raw_sf_user_profile')
        .find({}).skip(skip).limit(BATCH_SIZE).toArray();
      
      if (batch.length === 0) break;
      
      for (const doc of batch) {
        const data = doc._airbyte_data || doc;
        if (data.user_id && data.id) {
          linkingMap.set(
            this.normalizeGuid(data.id),      // profile_id
            this.normalizeGuid(data.user_id)  // user_id
          );
        }
      }
      skip += BATCH_SIZE;
    }
    console.log(`✅ Loaded ${linkingMap.size} profile-to-user mappings`);

    // Step 2: Process profiles and save to cache
    let profilesLinked = 0;
    let batch: any[] = [];
    skip = 0;
    
    while (true) {
      const profiles = await this.db.collection('airbyte_raw_sf_sitefinity_profile')
        .find({}).skip(skip).limit(BATCH_SIZE).toArray();
      
      if (profiles.length === 0) break;
      
      for (const doc of profiles) {
        const data = doc._airbyte_data || doc;
        const profileId = this.normalizeGuid(data.id);
        const userId = linkingMap.get(profileId);
        
        if (userId) {
          profilesLinked++;
          batch.push({
            updateOne: {
              filter: { _id: profileId },
              update: { $set: { profileId, userId, profileData: data } },
              upsert: true
            }
          });
          
          if (batch.length >= WRITE_BATCH_SIZE) {
            await cacheCol.bulkWrite(batch, { ordered: false });
            batch = [];
          }
        }
      }
      skip += BATCH_SIZE;
    }
    
    if (batch.length > 0) {
      await cacheCol.bulkWrite(batch, { ordered: false });
    }
    
    // Store cache metadata
    await cacheCol.updateOne(
      { _id: '_cache_metadata' } as any,
      { $set: { builtAt: new Date(), totalProfiles: profilesLinked } },
      { upsert: true }
    );
    
    await cacheCol.createIndex({ userId: 1 });
    
    console.log(`✅ Profile map cached: ${profilesLinked} profiles`);
    return profilesLinked;
  }

  private async loadCachedProfileMap(): Promise<Map<string, any>> {
    // Use in-memory cache if recent
    if (this.cachedProfileMap && this.profileMapLastBuilt) {
      const ageMinutes = (Date.now() - this.profileMapLastBuilt.getTime()) / (1000 * 60);
      if (ageMinutes < 60) {
        return this.cachedProfileMap;
      }
    }

    console.log('📋 Loading profile map from cache...');
    const profileMap = new Map<string, any>();
    const cacheCol = this.db.collection('sf_profiles_map_cached');
    let skip = 0;
    
    while (true) {
      const batch = await cacheCol.find({ _id: { $ne: '_cache_metadata' } } as any)
        .skip(skip).limit(BATCH_SIZE).toArray();
      
      if (batch.length === 0) break;
      for (const doc of batch) {
        if (doc.userId) profileMap.set(doc.userId, doc);
      }
      skip += BATCH_SIZE;
    }
    
    this.cachedProfileMap = profileMap;
    this.profileMapLastBuilt = new Date();
    
    console.log(`✅ Loaded ${profileMap.size} profiles from cache`);
    return profileMap;
  }

  // ============================================
  // LOYALTY USERS GENERATION
  // ============================================
  
  async generateLoyaltyUsers(jobId: string): Promise<{ success: boolean; stats: any }> {
    console.log(`🚀 Starting Loyalty Users generation`);
    const startTime = Date.now();
    
    // Load caches
    await this.buildAndCacheProfileMap(false);
    const profileMap = await this.loadCachedProfileMap();
    const emailInteractionsMap = await this.loadEmailInteractions();
    
    const allUsersCol = this.db.collection('all_users_v2');
    
    // Clear existing loyalty users
    await allUsersCol.deleteMany({ userType: 'loyalty' });
    
    let processed = 0, enriched = 0, errors = 0;
    let skip = 0;
    let batch: any[] = [];
    
    // Stream SF users and transform
    while (true) {
      const sfBatch = await this.db.collection('airbyte_raw_sf_users')
        .find({}).skip(skip).limit(BATCH_SIZE).toArray();
      
      if (sfBatch.length === 0) break;
      
      for (const rawSF of sfBatch) {
        try {
          const user = this.transformSFUserToV2(rawSF, profileMap);
          
          // Enrich with email engagement
          const emailData = emailInteractionsMap.get(user.emailLower);
          if (emailData) {
            user.emailEngagement = this.buildEmailEngagement(emailData);
          }
          
          batch.push(user);
          if (user.metadata.enrichmentStatus === 'complete') enriched++;
          
          if (batch.length >= WRITE_BATCH_SIZE) {
            await this.insertUserBatch(allUsersCol, batch);
            processed += batch.length;
            batch = [];
          }
        } catch (e) {
          errors++;
        }
      }
      
      skip += BATCH_SIZE;
    }
    
    // Insert remaining
    if (batch.length > 0) {
      await this.insertUserBatch(allUsersCol, batch);
      processed += batch.length;
    }
    
    const duration = ((Date.now() - startTime) / 1000 / 60).toFixed(1);
    console.log(`✅ Loyalty generation complete: ${processed} users in ${duration} min`);
    
    return {
      success: true,
      stats: { loyaltyUsers: processed, enriched, errors, durationMinutes: parseFloat(duration) }
    };
  }

  // ============================================
  // NEWSLETTER USERS GENERATION
  // ============================================
  
  async generateNewsletterUsers(jobId: string): Promise<{ success: boolean; stats: any }> {
    console.log(`🚀 Starting Newsletter Users generation`);
    const startTime = Date.now();
    
    const loyaltyCol = this.db.collection('all_users_v2');
    const newsletterCol = this.db.collection('all_users_newsletter');
    
    // Load loyalty emails for deduplication
    console.log('📋 Loading loyalty emails for deduplication...');
    const existingEmails = new Set<string>();
    let skip = 0;
    
    while (true) {
      const batch = await loyaltyCol.find(
        { userType: 'loyalty' }, 
        { projection: { emailLower: 1 } }
      ).skip(skip).limit(BATCH_SIZE).toArray();
      
      if (batch.length === 0) break;
      for (const doc of batch) existingEmails.add(doc.emailLower);
      skip += BATCH_SIZE;
    }
    console.log(`✅ Loaded ${existingEmails.size} loyalty emails`);
    
    // Clear newsletter collection
    await newsletterCol.deleteMany({});
    
    let processed = 0, duplicatesSkipped = 0, errors = 0;
    skip = 0;
    let batch: any[] = [];
    
    // Process newsletter users
    while (true) {
      const nlBatch = await this.db.collection('manual_raw_contacts')
        .find({}).skip(skip).limit(BATCH_SIZE).toArray();
      
      if (nlBatch.length === 0) break;
      
      for (const rawNL of nlBatch) {
        try {
          const user = this.transformNewsletterUserToV2(rawNL);
          
          // Skip if loyalty user exists
          if (existingEmails.has(user.emailLower)) {
            duplicatesSkipped++;
            continue;
          }
          
          batch.push(user);
          
          if (batch.length >= WRITE_BATCH_SIZE) {
            await newsletterCol.bulkWrite(
              batch.map(u => ({ insertOne: { document: u } })),
              { ordered: false }
            );
            processed += batch.length;
            batch = [];
          }
        } catch (e) {
          errors++;
        }
      }
      
      skip += BATCH_SIZE;
    }
    
    if (batch.length > 0) {
      await newsletterCol.bulkWrite(
        batch.map(u => ({ insertOne: { document: u } })),
        { ordered: false }
      );
      processed += batch.length;
    }
    
    const duration = ((Date.now() - startTime) / 1000 / 60).toFixed(1);
    console.log(`✅ Newsletter generation complete: ${processed} users`);
    
    return {
      success: true,
      stats: { newsletterUsers: processed, duplicatesSkipped, errors, durationMinutes: parseFloat(duration) }
    };
  }

  // ============================================
  // TRANSFORMATION METHODS
  // ============================================

  private transformSFUserToV2(rawSF: any, profileMap: Map<string, any>): EnhancedUserV2 {
    const data = rawSF._airbyte_data || rawSF;
    const email = data.email || data.Email || data.user_name || '';
    const emailLower = email.toLowerCase().trim();
    const normalizedUserId = this.normalizeGuid(data.id);
    const profile = profileMap.get(normalizedUserId);
    const profileData = profile?.profileData || {};
    
    return {
      _id: nanoid(),
      userId: data.UserId || data.Id || nanoid(),
      email,
      emailLower,
      userType: 'loyalty',
      profile: {
        firstName: data.FirstName || profileData.FirstName || '',
        lastName: data.LastName || profileData.LastName || '',
        displayName: `${data.FirstName || ''} ${data.LastName || ''}`.trim(),
        dateOfBirth: profileData.DateOfBirth || profileData.birthday,
        gender: profileData.Gender,
        preferredLanguage: data.Language || 'en',
      },
      contact: {
        phone: data.Phone || profileData.Phone,
        phoneNormalized: (data.Phone || profileData.Phone || '').replace(/\D/g, ''),
      },
      address: {
        country: data.Country || profileData.Country,
        city: data.City || profileData.City,
      },
      security: {
        emailVerified: Boolean(data.EmailVerified),
        phoneVerified: false,
        twoFactorEnabled: false,
        lastLoginAt: data.LastLoginDate,
        registrationDate: data.RegistrationDate,
        accountStatus: data.IsActive === false ? 'inactive' : 'active'
      },
      preferences: { interests: profileData.interest },
      consents: {
        consent_sms: profileData.consent_sms,
        consent_email: profileData.consent_email,
        consent: profileData.consent,
      },
      activity: {
        totalPurchases: parseInt(data.TotalOrders || '0'),
        totalSpent: parseFloat(data.TotalSpent || '0'),
        averageOrderValue: 0,
        engagementScore: 0,
        eventsCount: 0,
        favoriteCategories: []
      },
      metadata: {
        source: 'sf',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        version: '2.0',
        tags: [],
        customFields: profileData,
        rawSFData: { sfUser: data, sitefinityProfile: profile },
        enrichmentStatus: profile ? 'complete' : 'partial'
      },
      rawSFData: { sfUser: data, sitefinityProfile: profile }
    };
  }

  private transformNewsletterUserToV2(rawNL: any): EnhancedUserV2 {
    const data = rawNL._airbyte_data || rawNL;
    const email = data.email || data.Email || '';
    
    return {
      _id: nanoid(),
      userId: nanoid(),
      email,
      emailLower: email.toLowerCase().trim(),
      userType: 'newsletter',
      profile: {
        firstName: data.first_name || '',
        lastName: data.last_name || '',
        displayName: `${data.first_name || ''} ${data.last_name || ''}`.trim() || email.split('@')[0],
        preferredLanguage: 'en'
      },
      contact: {
        phone: data.phone,
        phoneNormalized: (data.phone || '').replace(/\D/g, ''),
      },
      address: { country: data.country, city: data.city },
      security: {
        emailVerified: Boolean(data.confirmed),
        phoneVerified: false,
        twoFactorEnabled: false,
        registrationDate: data.created_at,
        accountStatus: data.status === 'unsubscribed' ? 'inactive' : 'active'
      },
      preferences: { interests: data.interests },
      consents: {
        consent_sms: Boolean(data.sms_consent),
        consent_email: data.status !== 'unsubscribed',
      },
      activity: {
        totalPurchases: 0,
        totalSpent: 0,
        averageOrderValue: 0,
        engagementScore: 0,
        eventsCount: 0,
        favoriteCategories: []
      },
      metadata: {
        source: 'newsletter',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        version: '2.0',
        tags: [],
        customFields: data,
        enrichmentStatus: 'complete'
      }
    };
  }

  private normalizeGuid(guid: string): string {
    return (guid || '').toLowerCase().replace(/-/g, '');
  }

  private async insertUserBatch(collection: Collection, users: any[]): Promise<void> {
    await collection.bulkWrite(
      users.map(user => ({ insertOne: { document: user } })),
      { ordered: false }
    );
  }

  private async loadEmailInteractions(): Promise<Map<string, any>> {
    const map = new Map<string, any>();
    let skip = 0;
    
    while (true) {
      const batch = await this.db.collection('user_email_interactions')
        .find({}).skip(skip).limit(BATCH_SIZE).toArray();
      
      if (batch.length === 0) break;
      for (const doc of batch) map.set(doc.emailLower, doc);
      skip += BATCH_SIZE;
    }
    
    return map;
  }

  private buildEmailEngagement(data: any): any {
    const stats = data.stats || {};
    const engagement = data.engagement || {};
    
    let engagementLevel: 'high' | 'medium' | 'low' | 'none' = 'none';
    const openRate = engagement.openRate || 0;
    if (openRate >= 0.3) engagementLevel = 'high';
    else if (openRate >= 0.15) engagementLevel = 'medium';
    else if (openRate > 0) engagementLevel = 'low';
    
    return {
      totalOpens: stats.totalOpens || 0,
      totalClicks: stats.totalClicks || 0,
      openRate: engagement.openRate || 0,
      clickRate: engagement.clickRate || 0,
      engagementLevel,
    };
  }
}

// Export singleton
export const unifiedBuilderService = new UnifiedBuilderService(process.env.MONGODB_URI!);
```

---

## 7. Segmentation Engine

### 7.1 MongoSegmentationService Implementation

```typescript
// server/services/mongo-segmentation-service.ts
import { MongoClient } from 'mongodb';
import type { SegmentRule } from '@shared/schema';

const LOYALTY_COLLECTION = 'all_users_v2';
const NEWSLETTER_COLLECTION = 'all_users_newsletter';

export class MongoSegmentationService {
  
  /**
   * Calculate segment from BOTH collections with deduplication
   */
  async calculateSegment(rules: SegmentRule[]): Promise<{
    userIds: string[];
    userCount: number;
    loyaltyCount: number;
    newsletterCount: number;
  }> {
    if (rules.length === 0) {
      return { userIds: [], userCount: 0, loyaltyCount: 0, newsletterCount: 0 };
    }

    const client = new MongoClient(process.env.MONGODB_URI!);
    await client.connect();
    const db = client.db('users');
    
    // Build MongoDB match conditions
    const matchConditions = this.buildMongoConditions(rules);
    
    // Query LOYALTY users
    const loyaltyPipeline = [
      { $match: matchConditions },
      { $project: { _id: 1, email: 1, emailLower: 1 } }
    ];
    const loyaltyUsers = await db.collection(LOYALTY_COLLECTION)
      .aggregate(loyaltyPipeline).toArray();
    
    // Query NEWSLETTER users
    const newsletterUsers = await db.collection(NEWSLETTER_COLLECTION)
      .aggregate(loyaltyPipeline).toArray();
    
    await client.close();
    
    // Combine with loyalty priority
    const allUsers = [
      ...loyaltyUsers.map(u => ({ ...u, userType: 'loyalty' })),
      ...newsletterUsers.map(u => ({ ...u, userType: 'newsletter' }))
    ];
    
    const uniqueUsers = this.removeDuplicatesByEmail(allUsers);
    
    return {
      userIds: uniqueUsers.map(u => u._id.toString()),
      userCount: uniqueUsers.length,
      loyaltyCount: loyaltyUsers.length,
      newsletterCount: newsletterUsers.length
    };
  }

  /**
   * Build MongoDB match conditions from segment rules
   */
  private buildMongoConditions(rules: SegmentRule[]): any {
    if (rules.length === 1) {
      return this.buildSingleCondition(rules[0]) || {};
    }
    
    // Build with AND/OR logic
    const orGroups: any[] = [];
    let currentAndGroup: any[] = [];
    
    for (let i = 0; i < rules.length; i++) {
      const rule = rules[i];
      const condition = this.buildSingleCondition(rule);
      if (!condition) continue;
      
      if (i === 0 || !rule.logicalOperator || rule.logicalOperator === 'AND') {
        currentAndGroup.push(condition);
      } else if (rule.logicalOperator === 'OR') {
        if (currentAndGroup.length > 0) {
          orGroups.push(currentAndGroup.length === 1 ? currentAndGroup[0] : { $and: currentAndGroup });
          currentAndGroup = [];
        }
        currentAndGroup.push(condition);
      }
    }
    
    if (currentAndGroup.length > 0) {
      orGroups.push(currentAndGroup.length === 1 ? currentAndGroup[0] : { $and: currentAndGroup });
    }
    
    if (orGroups.length === 0) return {};
    if (orGroups.length === 1) return orGroups[0];
    return { $or: orGroups };
  }

  /**
   * Build single MongoDB condition from a rule
   */
  private buildSingleCondition(rule: SegmentRule): any {
    const { field, operator, value } = rule;
    
    switch (field) {
      case 'email':
      case 'firstName':
      case 'lastName':
        return this.buildStringCondition(field, operator, value);
        
      case 'phone':
        return this.buildStringCondition('contact.phone', operator, value);
        
      case 'country':
        return this.buildStringCondition('address.country', operator, value);
        
      case 'consent_email':
        return this.buildConsentCondition('consents.consent_email', operator, value);
        
      case 'consent_sms':
        return this.buildConsentCondition('consents.consent_sms', operator, value);
        
      case 'consent':
        return this.buildConsentCondition('rawSFData.sitefinityProfile.profileData.consent', operator, value);
        
      case 'newConsent':
        return this.buildConsentCondition('rawSFData.sitefinityProfile.profileData.NewConsent', operator, value);
        
      case 'kvizConsent':
        return this.buildConsentCondition('rawSFData.sitefinityProfile.profileData.KvizConsent', operator, value);
        
      case 'createdAt':
        return this.buildDateCondition('rawSFData.sfUser.creation_date', operator, value);
        
      default:
        console.warn(`Unknown segment field: ${field}`);
        return null;
    }
  }

  private buildStringCondition(fieldPath: string, operator: string, value: any): any {
    switch (operator) {
      case 'equals':
        return { [fieldPath]: value };
      case 'not_equals':
        return { [fieldPath]: { $ne: value } };
      case 'contains':
        return { [fieldPath]: { $regex: value, $options: 'i' } };
      case 'not_contains':
        return { [fieldPath]: { $not: { $regex: value, $options: 'i' } } };
      case 'is_empty':
        return { $or: [
          { [fieldPath]: { $exists: false } },
          { [fieldPath]: null },
          { [fieldPath]: '' }
        ]};
      case 'is_not_empty':
        return { $and: [
          { [fieldPath]: { $exists: true } },
          { [fieldPath]: { $ne: null } },
          { [fieldPath]: { $ne: '' } }
        ]};
      default:
        return { [fieldPath]: value };
    }
  }

  /**
   * Consent condition - treats null as false (no consent)
   */
  private buildConsentCondition(fieldPath: string, operator: string, value: any): any {
    const boolValue = value === '0' || value === 0 || value === false ? false : Boolean(value);
    
    if (operator === 'equals' && boolValue === false) {
      // Match false OR null (only for users with SF profiles)
      return {
        $and: [
          { 'rawSFData.sitefinityProfile.profileData': { $exists: true } },
          { $or: [{ [fieldPath]: false }, { [fieldPath]: null }] }
        ]
      };
    } else if (operator === 'equals') {
      return { [fieldPath]: true };
    }
    
    return { [fieldPath]: boolValue };
  }

  private buildDateCondition(fieldPath: string, operator: string, value: any): any {
    if (operator === 'between' && typeof value === 'object') {
      return { [fieldPath]: { $gte: value.from, $lte: value.to } };
    }
    
    const dateValue = new Date(value);
    switch (operator) {
      case 'after': return { [fieldPath]: { $gt: dateValue } };
      case 'before': return { [fieldPath]: { $lt: dateValue } };
      case 'on_or_after': return { [fieldPath]: { $gte: dateValue } };
      case 'on_or_before': return { [fieldPath]: { $lte: dateValue } };
      default: return { [fieldPath]: dateValue };
    }
  }

  /**
   * Remove duplicates by email - loyalty users take priority
   */
  private removeDuplicatesByEmail(users: any[]): any[] {
    const emailMap = new Map<string, any>();
    
    for (const user of users) {
      const email = (user.emailLower || user.email || '').toLowerCase();
      if (!email) continue;
      
      const existing = emailMap.get(email);
      // Loyalty takes priority over newsletter
      if (!existing || user.userType === 'loyalty') {
        emailMap.set(email, user);
      }
    }
    
    return Array.from(emailMap.values());
  }
}

export const mongoSegmentationService = new MongoSegmentationService();
```

### 7.2 Segment Fields Configuration

```typescript
// Supported fields for segmentation UI
const segmentFields = [
  { id: 'email', label: 'Email', type: 'string' },
  { id: 'firstName', label: 'First Name', type: 'string' },
  { id: 'lastName', label: 'Last Name', type: 'string' },
  { id: 'phone', label: 'Phone', type: 'string' },
  { id: 'country', label: 'Country', type: 'string' },
  { id: 'gender', label: 'Gender', type: 'select', options: ['male', 'female', 'other'] },
  { id: 'consent_email', label: 'Email Consent', type: 'boolean' },
  { id: 'consent_sms', label: 'SMS Consent', type: 'boolean' },
  { id: 'consent', label: 'Consent', type: 'boolean' },
  { id: 'newConsent', label: 'New Consent', type: 'boolean' },
  { id: 'kvizConsent', label: 'Kviz Consent', type: 'boolean' },
  { id: 'userType', label: 'User Type', type: 'select', options: ['loyalty', 'newsletter'] },
  { id: 'createdAt', label: 'Created Date', type: 'date' }
];

// Supported operators by type
const operatorsByType = {
  string: ['equals', 'not_equals', 'contains', 'not_contains', 'is_empty', 'is_not_empty'],
  boolean: ['equals', 'not_equals'],
  date: ['after', 'before', 'on_or_after', 'on_or_before', 'between'],
  select: ['equals', 'not_equals', 'in']
};
```

---

## 8. Campaign Orchestration

### 8.1 Campaign Service Implementation

```typescript
// server/services/campaign-service.ts
import { nanoid } from 'nanoid';
import { CampaignModel } from '../models/Campaign';
import { Recipient } from '../models/Recipient';
import { Segment } from '../models/Segment';
import { sendGridService } from './sendgrid-service';

class CampaignService {
  
  async createCampaign(data: any) {
    const id = nanoid();
    const slug = `${data.name.toLowerCase().replace(/\s+/g, '-')}-${id.slice(0, 6)}`;
    
    const campaign = new CampaignModel({
      _id: id,
      ...data,
      slug,
      status: 'draft',
      stats: {}
    });
    
    await campaign.save();
    return campaign;
  }

  async materializeRecipients(campaignId: string): Promise<{ count: number; sample: any[] }> {
    const campaign = await CampaignModel.findById(campaignId);
    if (!campaign) throw new Error('Campaign not found');
    
    const segment = await Segment.findById(campaign.segment_id);
    if (!segment || !segment.userIds?.length) {
      throw new Error('Segment contains no users');
    }
    
    // Clear existing recipients
    await Recipient.deleteMany({ campaign_id: campaignId });
    
    // Create recipients from segment userIds
    const recipients = segment.userIds.map(userId => ({
      _id: nanoid(),
      campaign_id: campaignId,
      user_id: userId,
      email: '', // Will be populated from user lookup
      status: 'queued',
      personalization: {}
    }));
    
    // Batch insert
    const BATCH_SIZE = 1000;
    for (let i = 0; i < recipients.length; i += BATCH_SIZE) {
      const batch = recipients.slice(i, i + BATCH_SIZE);
      await Recipient.insertMany(batch);
    }
    
    return {
      count: recipients.length,
      sample: recipients.slice(0, 5)
    };
  }

  async queueCampaign(campaignId: string) {
    const campaign = await CampaignModel.findById(campaignId);
    if (!campaign) throw new Error('Campaign not found');
    if (campaign.status !== 'draft') {
      throw new Error('Only draft campaigns can be queued');
    }
    
    const recipientCount = await Recipient.countDocuments({ campaign_id: campaignId });
    if (recipientCount === 0) {
      throw new Error('No recipients. Materialize first.');
    }
    
    campaign.status = 'queued';
    await campaign.save();
    
    // Start sending asynchronously
    this.processCampaignSending(campaignId).catch(console.error);
    
    return campaign;
  }

  private async processCampaignSending(campaignId: string) {
    const campaign = await CampaignModel.findById(campaignId);
    if (!campaign) return;
    
    campaign.status = 'sending';
    await campaign.save();
    
    const BATCH_SIZE = 1000;
    let processed = 0;
    
    try {
      while (true) {
        const recipients = await Recipient.find({
          campaign_id: campaignId,
          status: 'queued'
        }).limit(BATCH_SIZE);
        
        if (recipients.length === 0) break;
        
        // Send emails via SendGrid
        for (const recipient of recipients) {
          try {
            await sendGridService.sendEmail({
              to: recipient.email,
              templateId: campaign.sendgrid_template_id,
              from: { email: campaign.from_email, name: campaign.from_name },
              subject: campaign.subject_override,
              dynamicTemplateData: recipient.personalization,
              customArgs: {
                campaign_id: campaignId,
                recipient_id: recipient._id
              }
            });
            
            recipient.status = 'sent';
            await recipient.save();
            
            // Update campaign stats
            await CampaignModel.updateOne(
              { _id: campaignId },
              { $inc: { 'stats.processed': 1 } }
            );
            
          } catch (error) {
            recipient.status = 'failed';
            recipient.error = error instanceof Error ? error.message : String(error);
            await recipient.save();
          }
        }
        
        processed += recipients.length;
      }
      
      campaign.status = 'completed';
      await campaign.save();
      
    } catch (error) {
      campaign.status = 'failed';
      await campaign.save();
      throw error;
    }
  }

  async cloneCampaign(campaignId: string, overrides: any) {
    const parent = await CampaignModel.findById(campaignId);
    if (!parent) throw new Error('Parent campaign not found');
    
    const newId = nanoid();
    const newName = overrides.name || `${parent.name} (Copy)`;
    const newSlug = `${newName.toLowerCase().replace(/\s+/g, '-')}-${newId.slice(0, 6)}`;
    
    const cloned = new CampaignModel({
      _id: newId,
      name: newName,
      slug: newSlug,
      segment_id: overrides.segment_id || parent.segment_id,
      sendgrid_template_id: parent.sendgrid_template_id,
      from_email: parent.from_email,
      from_name: parent.from_name,
      subject_override: parent.subject_override,
      category: parent.category,
      asm_group_id: parent.asm_group_id,
      parent_campaign_id: campaignId,
      status: 'draft',
      stats: {}
    });
    
    await cloned.save();
    return cloned;
  }
}

export const campaignService = new CampaignService();
```

### 8.2 SendGrid Webhook Processing

```typescript
// server/routes.ts - Webhook endpoint
app.post('/api/sendgrid/webhook', async (req, res) => {
  const events = req.body;
  
  for (const event of events) {
    try {
      const campaignId = event.campaign_id || 
        (event.marketing_campaign_id ? String(event.marketing_campaign_id) : null);
      
      if (!campaignId) continue;
      
      // Store event
      const campaignEvent = new CampaignEvent({
        _id: nanoid(),
        campaign_id: campaignId,
        recipient_id: event.recipient_id,
        type: event.event,
        email: event.email,
        ts: new Date(event.timestamp * 1000),
        payload: event,
        sg_event_id: event.sg_event_id
      });
      
      await campaignEvent.save().catch(() => {}); // Ignore duplicates
      
      // Update campaign stats
      const statsField = {
        'delivered': 'stats.delivered',
        'open': 'stats.opens',
        'click': 'stats.clicks',
        'bounce': 'stats.bounces',
        'spamreport': 'stats.spam'
      }[event.event];
      
      if (statsField) {
        await CampaignModel.updateOne(
          { _id: campaignId },
          { $inc: { [statsField]: 1 } }
        );
      }
      
      // Update user email interactions
      await userEmailInteractionService.processEvent(event);
      
    } catch (error) {
      console.error('Webhook processing error:', error);
    }
  }
  
  res.status(200).send('OK');
});
```

---

## 9. Background Jobs & Scheduling

### 9.1 ScheduledJobsService Implementation

```typescript
// server/services/scheduled-jobs-service.ts
import * as cron from 'node-cron';
import { SystemJob } from '../models/SystemJob';
import { mongoSegmentationService } from './mongo-segmentation-service';
import { unifiedBuilderService } from './unified-builder-service';
import type { ScheduledTask } from 'node-cron';

class ScheduledJobsService {
  private jobs: Map<string, ScheduledTask> = new Map();

  init() {
    console.log('🕐 Initializing scheduled jobs...');
    
    // Schedule segment recalculation - 06:00 UTC daily
    const segmentTask = cron.schedule('0 6 * * *', async () => {
      await this.runSegmentRecalculation('scheduled');
    }, { timezone: 'UTC' });
    this.jobs.set('segment_recalculation', segmentTask);
    
    // Profile cache rebuild - 02:00 UTC daily
    const cacheTask = cron.schedule('0 2 * * *', async () => {
      await this.runRebuildProfileCache('scheduled');
    }, { timezone: 'UTC' });
    this.jobs.set('nightly_cache_rebuild', cacheTask);
    
    // Loyalty users generation - 07:00 UTC daily
    const loyaltyTask = cron.schedule('0 7 * * *', async () => {
      await this.runGenerateLoyaltyUsers('scheduled');
    }, { timezone: 'UTC' });
    this.jobs.set('nightly_loyalty_users', loyaltyTask);
    
    // Newsletter users generation - 07:20 UTC every 5 days
    const newsletterTask = cron.schedule('20 7 */5 * *', async () => {
      await this.runGenerateNewsletterUsers('scheduled');
    }, { timezone: 'UTC' });
    this.jobs.set('nightly_newsletter_users', newsletterTask);
    
    console.log('✅ Scheduled jobs initialized');
  }

  async runGenerateLoyaltyUsers(triggeredBy: 'scheduled' | 'manual' = 'manual'): Promise<string> {
    const job = new SystemJob({
      jobType: 'generate_loyalty_users',
      status: 'pending',
      triggeredBy,
      progress: 0,
      logs: []
    });
    await job.save();
    const jobId = job._id.toString();

    this.executeGenerateLoyaltyUsers(jobId).catch(console.error);
    return jobId;
  }

  private async executeGenerateLoyaltyUsers(jobId: string) {
    const startTime = Date.now();
    
    try {
      await SystemJob.updateOne({ _id: jobId }, {
        status: 'processing',
        startedAt: new Date(),
        $push: { logs: { level: 'info', message: 'Starting loyalty users generation...' } }
      });
      
      await unifiedBuilderService.connect();
      const result = await unifiedBuilderService.generateLoyaltyUsers(jobId);
      
      await SystemJob.updateOne({ _id: jobId }, {
        status: 'completed',
        completedAt: new Date(),
        progress: 100,
        result: {
          executionTimeMs: Date.now() - startTime,
          totalProcessed: result.stats.loyaltyUsers,
          successCount: result.stats.loyaltyUsers,
          errorCount: result.stats.errors,
          details: result.stats
        },
        $push: { logs: { level: 'success', message: `Completed: ${result.stats.loyaltyUsers} users` } }
      });
      
    } catch (error) {
      await SystemJob.updateOne({ _id: jobId }, {
        status: 'failed',
        completedAt: new Date(),
        error: error instanceof Error ? error.message : String(error),
        $push: { logs: { level: 'error', message: `Failed: ${error}` } }
      });
    }
  }

  async runSegmentRecalculation(triggeredBy: 'scheduled' | 'manual' = 'manual'): Promise<string> {
    const job = new SystemJob({
      jobType: 'recalculate_segments',
      status: 'pending',
      triggeredBy,
      progress: 0,
      logs: []
    });
    await job.save();
    const jobId = job._id.toString();

    this.executeSegmentRecalculation(jobId).catch(console.error);
    return jobId;
  }

  private async executeSegmentRecalculation(jobId: string) {
    const startTime = Date.now();
    
    try {
      await SystemJob.updateOne({ _id: jobId }, {
        status: 'processing',
        startedAt: new Date()
      });
      
      const { Segment } = await import('../models/Segment');
      const segments = await Segment.find({ isActive: true });
      
      let processed = 0;
      for (const segment of segments) {
        if (segment.rules?.length > 0) {
          const result = await mongoSegmentationService.calculateSegment(segment.rules);
          
          await Segment.updateOne(
            { _id: segment._id },
            {
              userIds: result.userIds,
              userCount: result.userCount,
              lastCalculated: new Date()
            }
          );
        }
        
        processed++;
        const progress = Math.round((processed / segments.length) * 100);
        await SystemJob.updateOne({ _id: jobId }, { progress });
      }
      
      await SystemJob.updateOne({ _id: jobId }, {
        status: 'completed',
        completedAt: new Date(),
        progress: 100,
        result: {
          executionTimeMs: Date.now() - startTime,
          totalProcessed: segments.length
        }
      });
      
    } catch (error) {
      await SystemJob.updateOne({ _id: jobId }, {
        status: 'failed',
        error: error instanceof Error ? error.message : String(error)
      });
    }
  }
}

export const scheduledJobsService = new ScheduledJobsService();
```

### 9.2 Cron Schedule Reference

| Job | Cron Expression | Time (UTC) | Frequency |
|-----|-----------------|------------|-----------|
| Profile Cache Rebuild | `0 2 * * *` | 02:00 | Daily |
| Segment Recalculation | `0 6 * * *` | 06:00 | Daily |
| Loyalty Users | `0 7 * * *` | 07:00 | Daily |
| Newsletter Users | `20 7 */5 * *` | 07:20 | Every 5 days |

---

## 10. API Implementation

### 10.1 Route Registration

```typescript
// server/routes.ts
import type { Express } from 'express';
import { connectToMongoDB } from './services/mongodb';
import { registerCampaignRoutes } from './routes/campaigns';
import { setupActiveCampaignExportRoutes } from './routes/activecampaign-export';
import systemJobsRouter from './routes/system-jobs';

export async function registerRoutes(app: Express) {
  // CRITICAL: Connect to MongoDB before registering routes
  await connectToMongoDB();
  
  // Dashboard stats with caching
  let statsCache: { data: any; timestamp: number } | null = null;
  const STATS_CACHE_TTL = 30000; // 30 seconds
  
  app.get('/api/dashboard/stats', async (req, res) => {
    const now = Date.now();
    if (statsCache && (now - statsCache.timestamp) < STATS_CACHE_TTL) {
      return res.json({ success: true, data: statsCache.data });
    }
    
    const stats = await enhancedUserAggregationService.getOptimizedDashboardStats();
    statsCache = { data: stats, timestamp: now };
    res.json({ success: true, data: stats });
  });
  
  // Users endpoint with filtering
  app.get('/api/users', async (req, res) => {
    const { page = 0, limit = 20, search, sortBy, sortOrder, source, ...filters } = req.query;
    
    const result = await enhancedUserAggregationService.getAggregatedUsers({
      page: Number(page),
      limit: Number(limit),
      search: search as string,
      sortBy: sortBy as string,
      sortOrder: sortOrder as 'asc' | 'desc',
      source: source as 'all' | 'loyalty' | 'newsletter',
      filters
    });
    
    res.json({
      success: true,
      data: result.users,
      pagination: {
        total: result.total,
        totalPages: Math.ceil(result.total / Number(limit)),
        page: Number(page),
        limit: Number(limit)
      }
    });
  });
  
  // Segment endpoints
  app.get('/api/segments', async (req, res) => {
    const segments = await Segment.find().sort({ createdAt: -1 });
    res.json({ success: true, data: segments });
  });
  
  app.post('/api/segments', async (req, res) => {
    const { name, description, rules, isActive } = req.body;
    
    // Calculate segment
    const result = await mongoSegmentationService.calculateSegment(rules);
    
    const segment = new Segment({
      name,
      description,
      rules,
      userIds: result.userIds,
      userCount: result.userCount,
      isActive: isActive ?? true,
      lastCalculated: new Date()
    });
    
    await segment.save();
    res.status(201).json({ success: true, data: segment });
  });
  
  app.post('/api/segments/preview', async (req, res) => {
    const { rules } = req.body;
    const result = await mongoSegmentationService.calculateSegment(rules);
    res.json({
      success: true,
      data: {
        count: result.userCount,
        preview: result.preview
      }
    });
  });
  
  app.post('/api/segments/:id/recalculate', async (req, res) => {
    const segment = await Segment.findById(req.params.id);
    if (!segment) return res.status(404).json({ error: 'Segment not found' });
    
    const result = await mongoSegmentationService.calculateSegment(segment.rules);
    
    segment.userIds = result.userIds;
    segment.userCount = result.userCount;
    segment.lastCalculated = new Date();
    await segment.save();
    
    res.json({ success: true, data: segment });
  });
  
  // Register sub-routers
  registerCampaignRoutes(app);
  setupActiveCampaignExportRoutes(app);
  app.use('/api/system-jobs', systemJobsRouter);
}
```

### 10.2 System Jobs Router

```typescript
// server/routes/system-jobs.ts
import { Router } from 'express';
import { SystemJob } from '../models/SystemJob';
import { scheduledJobsService } from '../services/scheduled-jobs-service';

const router = Router();

// Trigger a system job
router.post('/trigger', async (req, res) => {
  const { jobType } = req.body;
  
  let jobId: string;
  switch (jobType) {
    case 'generate_loyalty_users':
      jobId = await scheduledJobsService.runGenerateLoyaltyUsers('manual');
      break;
    case 'generate_newsletter_users':
      jobId = await scheduledJobsService.runGenerateNewsletterUsers('manual');
      break;
    case 'recalculate_segments':
      jobId = await scheduledJobsService.runSegmentRecalculation('manual');
      break;
    case 'rebuild_profile_cache':
      jobId = await scheduledJobsService.runRebuildProfileCache('manual');
      break;
    default:
      return res.status(400).json({ error: 'Invalid job type' });
  }
  
  res.json({ success: true, jobId });
});

// List system jobs
router.get('/', async (req, res) => {
  const { jobType, status, limit = 20, page = 0 } = req.query;
  
  const filter: any = {};
  if (jobType) filter.jobType = jobType;
  if (status) filter.status = status;
  
  const jobs = await SystemJob.find(filter)
    .sort({ createdAt: -1 })
    .skip(Number(page) * Number(limit))
    .limit(Number(limit));
  
  const total = await SystemJob.countDocuments(filter);
  
  res.json({ success: true, data: jobs, total });
});

// Get job details
router.get('/:id', async (req, res) => {
  const job = await SystemJob.findById(req.params.id);
  if (!job) return res.status(404).json({ error: 'Job not found' });
  res.json({ success: true, data: job });
});

// Get job logs
router.get('/:id/logs', async (req, res) => {
  const job = await SystemJob.findById(req.params.id).select('logs');
  if (!job) return res.status(404).json({ error: 'Job not found' });
  res.json({ success: true, data: job.logs });
});

export default router;
```

---

## 11. Frontend Implementation

### 11.1 Query Client Setup

```typescript
// client/src/lib/queryClient.ts
import { QueryClient } from '@tanstack/react-query';

async function defaultQueryFn({ queryKey }: { queryKey: readonly unknown[] }) {
  const url = queryKey[0] as string;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`API error: ${response.status}`);
  return response.json();
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      queryFn: defaultQueryFn,
      staleTime: 5 * 60 * 1000, // 5 minutes
      retry: 1,
    },
  },
});

export async function apiRequest(
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  url: string,
  body?: any
) {
  const response = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.message || `API error: ${response.status}`);
  }
  
  return response.json();
}
```

### 11.2 User Profiles Page Pattern

```typescript
// client/src/pages/UserProfiles.tsx
import { useState, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '@/lib/queryClient';

interface FilterState {
  hasPhone: boolean | null;
  hasName: boolean | null;
  emailConsent: boolean | null;
  smsConsent: boolean | null;
  country: string;
  source: 'all' | 'loyalty' | 'newsletter';
}

export default function UserProfiles() {
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(0);
  const [filters, setFilters] = useState<FilterState>({
    hasPhone: null,
    hasName: null,
    emailConsent: null,
    smsConsent: null,
    country: 'all',
    source: 'all'
  });

  // Debounce search
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm);
      setPage(0);
    }, 500);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  // Build query params
  const queryParams = new URLSearchParams({
    page: page.toString(),
    limit: '20',
    sortBy: 'createdAt',
    sortOrder: 'desc'
  });
  
  if (debouncedSearch) queryParams.append('search', debouncedSearch);
  if (filters.hasPhone !== null) queryParams.append('hasPhone', String(filters.hasPhone));
  if (filters.source !== 'all') queryParams.append('source', filters.source);

  // Fetch users
  const { data, isLoading } = useQuery({
    queryKey: [`/api/users?${queryParams}`],
    enabled: true
  });

  // Fetch stats
  const { data: statsData } = useQuery({
    queryKey: ['/api/dashboard/stats'],
    staleTime: 30000
  });

  const users = data?.data || [];
  const pagination = data?.pagination || { total: 0 };
  const stats = statsData?.data || {};

  return (
    <div className="p-6">
      {/* Stats Header */}
      <div className="grid grid-cols-3 gap-4 mb-6">
        <Card>
          <CardContent className="p-4">
            <div className="text-2xl font-bold">{stats.totalUsers?.toLocaleString()}</div>
            <div className="flex gap-2">
              <Badge variant="outline" className="bg-indigo-100">
                Loyalty: {stats.loyaltyUsers?.toLocaleString()}
              </Badge>
              <Badge variant="outline" className="bg-green-100">
                Newsletter: {stats.newsletterUsers?.toLocaleString()}
              </Badge>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Search & Filters */}
      <div className="flex gap-4 mb-4">
        <Input
          placeholder="Search by email, name..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="max-w-sm"
        />
        <Select
          value={filters.source}
          onValueChange={(v) => setFilters(f => ({ ...f, source: v as any }))}
        >
          <SelectTrigger className="w-40">
            <SelectValue placeholder="Source" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Sources</SelectItem>
            <SelectItem value="loyalty">Loyalty</SelectItem>
            <SelectItem value="newsletter">Newsletter</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* User List */}
      {isLoading ? (
        <div>Loading...</div>
      ) : (
        <div className="space-y-2">
          {users.map((user: any) => (
            <Card key={user._id} className="p-4">
              <div className="flex items-center gap-4">
                <Avatar>
                  <AvatarFallback>
                    {user.firstName?.[0]}{user.lastName?.[0]}
                  </AvatarFallback>
                </Avatar>
                <div>
                  <div className="font-medium">{user.email}</div>
                  <div className="text-sm text-gray-500">
                    {user.firstName} {user.lastName}
                  </div>
                </div>
                <Badge variant={user.userType === 'loyalty' ? 'default' : 'secondary'}>
                  {user.userType}
                </Badge>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Pagination */}
      <div className="flex justify-between mt-4">
        <Button
          disabled={page === 0}
          onClick={() => setPage(p => p - 1)}
        >
          Previous
        </Button>
        <span>Page {page + 1} of {Math.ceil(pagination.total / 20)}</span>
        <Button
          disabled={(page + 1) * 20 >= pagination.total}
          onClick={() => setPage(p => p + 1)}
        >
          Next
        </Button>
      </div>
    </div>
  );
}
```

### 11.3 App Router Setup

```typescript
// client/src/App.tsx
import { Switch, Route } from 'wouter';
import Dashboard from './pages/Dashboard';
import UserProfiles from './pages/UserProfiles';
import Segments from './pages/Segments';
import RuleEngine from './pages/RuleEngine';
import Campaigns from './pages/Campaigns';
import CreateCampaign from './pages/CreateCampaign';
import CampaignDetails from './pages/CampaignDetails';
import Jobs from './pages/Jobs';
import ExportJobs from './pages/ExportJobs';
import Settings from './pages/Settings';
import Login from './pages/Login';

function App() {
  return (
    <Switch>
      <Route path="/" component={Dashboard} />
      <Route path="/users" component={UserProfiles} />
      <Route path="/segments" component={Segments} />
      <Route path="/rules" component={RuleEngine} />
      <Route path="/campaigns" component={Campaigns} />
      <Route path="/campaigns/new" component={CreateCampaign} />
      <Route path="/campaigns/:id" component={CampaignDetails} />
      <Route path="/jobs" component={Jobs} />
      <Route path="/export-jobs" component={ExportJobs} />
      <Route path="/settings" component={Settings} />
      <Route path="/login" component={Login} />
    </Switch>
  );
}

export default App;
```

---

## 12. Third-Party Integrations

### 12.1 SendGrid Service

```typescript
// server/services/sendgrid-service.ts
import sgMail from '@sendgrid/mail';

class SendGridService {
  constructor() {
    const apiKey = process.env.SENDGRID_API_KEY;
    if (apiKey) {
      sgMail.setApiKey(apiKey);
    }
  }

  async sendEmail(options: {
    to: string;
    templateId: string;
    from: { email: string; name: string };
    subject?: string;
    dynamicTemplateData?: Record<string, any>;
    customArgs?: Record<string, string>;
  }) {
    const msg = {
      to: options.to,
      from: options.from,
      templateId: options.templateId,
      dynamicTemplateData: options.dynamicTemplateData || {},
      customArgs: options.customArgs,
      subject: options.subject
    };
    
    await sgMail.send(msg);
  }

  async getTemplates() {
    const response = await sgMail.request({
      method: 'GET',
      url: '/v3/templates',
      qs: { generations: 'dynamic', page_size: 100 }
    });
    return response[1].result || [];
  }
}

export const sendGridService = new SendGridService();
```

### 12.2 ActiveCampaign Export Service

```typescript
// server/services/activecampaign-service.ts
import axios, { AxiosInstance } from 'axios';
import { ExportJob } from '../models/ExportJob';

export class ActiveCampaignService {
  private client: AxiosInstance;
  private bulkBatchSize = 250;
  private fieldIdMap: Map<string, string> = new Map();

  constructor() {
    this.client = axios.create({
      baseURL: process.env.ACTIVECAMPAIGN_API_URL,
      headers: {
        'Api-Token': process.env.ACTIVECAMPAIGN_API_KEY,
        'Content-Type': 'application/json'
      },
      timeout: 30000
    });
  }

  async exportSegment(segmentId: string, segmentName: string): Promise<string> {
    const job = new ExportJob({
      segmentId,
      segmentName,
      status: 'pending',
      currentPhase: 'fetching_users',
      totalContacts: 0,
      processedContacts: 0,
      progress: 0,
      logs: []
    });
    await job.save();
    
    this.processExport(job._id.toString()).catch(console.error);
    return job._id.toString();
  }

  private async processExport(jobId: string) {
    const job = await ExportJob.findById(jobId);
    if (!job) return;

    try {
      job.status = 'processing';
      job.startedAt = new Date();
      await job.save();

      // Fetch segment users
      const Segment = (await import('../models/Segment')).Segment;
      const segment = await Segment.findById(job.segmentId);
      
      if (!segment || !segment.userIds?.length) {
        throw new Error('Segment has no users');
      }

      job.totalContacts = segment.userIds.length;
      job.currentPhase = 'syncing';
      await job.save();

      // Process in batches of 250
      for (let i = 0; i < segment.userIds.length; i += this.bulkBatchSize) {
        const batch = segment.userIds.slice(i, i + this.bulkBatchSize);
        
        // Fetch user data and build payload
        const contacts = await this.fetchUserData(batch);
        const payload = await this.buildBulkImportPayload(contacts);
        
        // Send to ActiveCampaign
        await this.client.post('/api/3/import/bulk_import', payload);
        
        job.processedContacts = Math.min(i + this.bulkBatchSize, segment.userIds.length);
        job.progress = Math.round((job.processedContacts / job.totalContacts) * 100);
        await job.save();
        
        // Rate limiting
        await new Promise(resolve => setTimeout(resolve, 600));
      }

      job.status = 'completed';
      job.completedAt = new Date();
      job.progress = 100;
      await job.save();

    } catch (error) {
      job.status = 'failed';
      job.error = error instanceof Error ? error.message : String(error);
      await job.save();
    }
  }

  private async buildBulkImportPayload(contacts: any[]) {
    return {
      contacts: contacts.map(c => ({
        email: c.email,
        first_name: c.firstName,
        last_name: c.lastName,
        phone: c.phone,
        fieldValues: [
          { field: 'Language', value: c.country },
          { field: 'GDPR Consent', value: c.consent_email ? '1' : '0' },
          { field: 'SMS Consent', value: c.consent_sms ? '1' : '0' }
        ]
      }))
    };
  }
}

export const activeCampaignService = new ActiveCampaignService();
```

---

## 13. Environment Configuration

### 13.1 Required Environment Variables

```bash
# MongoDB
MONGODB_URI=mongodb+srv://...

# Session
SESSION_SECRET=your-secret-key

# SendGrid
SENDGRID_API_KEY=SG.xxx

# ActiveCampaign
ACTIVECAMPAIGN_API_KEY=xxx
ACTIVECAMPAIGN_API_URL=https://account.api-us1.com

# Optional
NODE_ENV=production
PORT=5000
```

### 13.2 Server Entry Point

```typescript
// server/index.ts
import express from 'express';
import session from 'express-session';
import { registerRoutes } from './routes';
import { scheduledJobsService } from './services/scheduled-jobs-service';

const app = express();

app.use(express.json({ limit: '10mb' }));
app.use(session({
  secret: process.env.SESSION_SECRET || 'fallback-secret',
  resave: false,
  saveUninitialized: false,
  cookie: { secure: process.env.NODE_ENV === 'production', maxAge: 24 * 60 * 60 * 1000 }
}));

registerRoutes(app).then(() => {
  // Initialize scheduled jobs
  scheduledJobsService.init();
  
  const PORT = process.env.PORT || 5000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on port ${PORT}`);
  });
});
```

---

## Appendix A: Admin Credentials

```
Username: admin    | Password: supersecrettt
Username: bruno    | Password: bruno123
```

---

## Appendix B: Key Performance Optimizations

1. **In-Memory Profile Map**: Load ~100k profile mappings into memory for instant lookups during user generation
2. **Batch Processing**: 10,000 documents per batch for user generation, 1,000 for email sending
3. **Dashboard Stats Caching**: 30-second TTL cache for dashboard API
4. **Debounced Search**: 500ms delay on frontend search inputs
5. **MongoDB Indexes**: Comprehensive indexes on frequently queried fields
6. **Profile Cache**: 24-hour validity with `sf_profiles_map_cached` collection

---

**End of Document**
