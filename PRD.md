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

---

## Appendix B: Key Performance Optimizations

1. **In-Memory Profile Map**: Load ~100k profile mappings into memory for instant lookups during user generation
2. **Batch Processing**: 10,000 documents per batch for user generation, 1,000 for email sending
3. **Dashboard Stats Caching**: 30-second TTL cache for dashboard API
4. **Debounced Search**: 500ms delay on frontend search inputs
5. **MongoDB Indexes**: Comprehensive indexes on frequently queried fields
6. **Profile Cache**: 24-hour validity with `sf_profiles_map_cached` collection

---

## Section 14: Implementation Q&A - Critical Gaps Answered

This section provides comprehensive answers to all critical gaps and ambiguities that would prevent rebuilding the system.

---

### 14.1 Missing Model Definitions

#### 14.1.1 Recipient Model (Complete)

```typescript
// server/models/Recipient.ts
import mongoose from "mongoose";
import { Recipient } from "../../shared/campaign-schema.js";

const RecipientSchema = new mongoose.Schema<Recipient>({
  _id: { type: String, required: true },  // nanoid
  campaign_id: { type: String, required: true, index: true },
  user_id: { type: String, default: null, index: true },
  email: { type: String, required: true, index: true },
  personalization: { type: mongoose.Schema.Types.Mixed, default: {} },
  status: { 
    type: String, 
    enum: ["queued", "sent", "failed"],
    default: "queued",
    index: true
  },
  error: { type: String, default: null }
}, { _id: false });

// Compound indexes for efficient queries
RecipientSchema.index({ campaign_id: 1, status: 1 });
RecipientSchema.index({ campaign_id: 1, email: 1 }, { unique: true });

export const RecipientModel = mongoose.model<Recipient>("Recipient", RecipientSchema);
```

#### 14.1.2 CampaignEvent Model (Complete)

```typescript
// server/models/CampaignEvent.ts
import mongoose from "mongoose";
import { CampaignEvent } from "../../shared/campaign-schema.js";

const CampaignEventSchema = new mongoose.Schema<CampaignEvent>({
  _id: { type: String, required: true },  // nanoid
  campaign_id: { type: String, required: true, index: true },
  recipient_id: { type: String, default: null, index: true },
  type: { 
    type: String, 
    enum: ["processed", "delivered", "open", "click", "bounce", "spamreport", "blocked", "deferred", "dropped"],
    required: true,
    index: true
  },
  email: { type: String, required: true, index: true },
  ts: { type: Date, required: true, index: true },
  payload: { type: mongoose.Schema.Types.Mixed, default: {} },
  sg_event_id: { type: String, required: true, unique: true }  // Prevents duplicates
}, { _id: false });

// Compound indexes for analytics
CampaignEventSchema.index({ campaign_id: 1, type: 1 });
CampaignEventSchema.index({ campaign_id: 1, email: 1, type: 1 });
CampaignEventSchema.index({ ts: -1 });

export const CampaignEventModel = mongoose.model<CampaignEvent>("CampaignEvent", CampaignEventSchema);
```

#### 14.1.3 ExportJob Model (Complete)

```typescript
// server/models/ExportJob.ts
import mongoose, { Schema, Document } from 'mongoose';

const ExportJobLogSchema = new Schema({
  timestamp: { type: Date, required: true, default: Date.now },
  level: { type: String, enum: ['info', 'success', 'warning', 'error'], required: true },
  message: { type: String, required: true },
  contactEmail: { type: String },
  contactId: { type: String },
  error: { type: String },
}, { _id: false });

const FailedContactSchema = new Schema({
  userId: { type: String, required: true },
  email: { type: String, required: true },
  error: { type: String, required: true },
}, { _id: false });

const ExportJobSchema = new Schema({
  segmentId: { type: String, required: true },
  segmentName: { type: String, required: true },
  status: { 
    type: String, 
    enum: ['pending', 'processing', 'completed', 'failed', 'partial', 'paused', 'cancelled'],
    required: true,
    default: 'pending'
  },
  currentPhase: {
    type: String,
    enum: ['sync', 'tag', 'completed'],
    default: 'sync'
  },
  totalContacts: { type: Number, default: 0 },
  processedContacts: { type: Number, default: 0 },
  successfulContacts: { type: Number, default: 0 },
  failedContacts: { type: Number, default: 0 },
  progress: { type: Number, default: 0, min: 0, max: 100 },
  syncedContactIds: { type: [String], default: [] },
  logs: { type: [ExportJobLogSchema], default: [] },
  failedContactDetails: { type: [FailedContactSchema], default: [] },
  startedAt: { type: Date },
  completedAt: { type: Date },
  pausedAt: { type: Date },
  cancelledAt: { type: Date },
  checkpoint: { type: Schema.Types.Mixed },  // For resumable jobs
}, { timestamps: true });

ExportJobSchema.index({ segmentId: 1 });
ExportJobSchema.index({ status: 1 });
ExportJobSchema.index({ createdAt: -1 });

export const ExportJob = mongoose.model('ExportJob', ExportJobSchema);
```

---

### 14.2 Missing Service Implementations

#### 14.2.1 EnhancedUserAggregationService (Key Methods)

```typescript
// server/services/enhanced-user-aggregation-service.ts

export class EnhancedUserAggregationService {
  
  /**
   * Get optimized dashboard stats with caching
   */
  async getOptimizedDashboardStats(): Promise<{
    totalUsers: number;
    loyaltyUsers: number;
    newsletterUsers: number;
    usersWithPhone: number;
    emailConsentCount: number;
    smsConsentCount: number;
  }> {
    const client = new MongoClient(process.env.MONGODB_URI!);
    await client.connect();
    const usersDB = client.db('users');
    
    try {
      // Count loyalty users
      const loyaltyCount = await usersDB.collection('all_users_v2')
        .countDocuments({ userType: 'loyalty' });
      
      // Count newsletter users
      const newsletterCount = await usersDB.collection('all_users_newsletter')
        .countDocuments({});
      
      // Aggregation for additional stats on loyalty collection
      const statsResult = await usersDB.collection('all_users_v2').aggregate([
        {
          $group: {
            _id: null,
            usersWithPhone: { 
              $sum: { 
                $cond: [{ $and: [
                  { $ne: ['$contact.phone', null] },
                  { $ne: ['$contact.phone', ''] }
                ]}, 1, 0] 
              }
            },
            emailConsentCount: { 
              $sum: { $cond: ['$consents.consent_email', 1, 0] }
            },
            smsConsentCount: { 
              $sum: { $cond: ['$consents.consent_sms', 1, 0] }
            }
          }
        }
      ]).toArray();
      
      const stats = statsResult[0] || {};
      
      return {
        totalUsers: loyaltyCount + newsletterCount,
        loyaltyUsers: loyaltyCount,
        newsletterUsers: newsletterCount,
        usersWithPhone: stats.usersWithPhone || 0,
        emailConsentCount: stats.emailConsentCount || 0,
        smsConsentCount: stats.smsConsentCount || 0
      };
    } finally {
      await client.close();
    }
  }

  /**
   * Get aggregated users with filtering, pagination, and source selection
   */
  async getAggregatedUsers(options: {
    page: number;
    limit: number;
    search?: string;
    sortBy?: string;
    sortOrder?: 'asc' | 'desc';
    source?: 'all' | 'loyalty' | 'newsletter';
    filters?: Record<string, any>;
  }): Promise<{ users: any[]; total: number }> {
    const client = new MongoClient(process.env.MONGODB_URI!);
    await client.connect();
    const usersDB = client.db('users');
    
    try {
      const { page, limit, search, sortBy, sortOrder, source, filters } = options;
      
      // Build match query
      const matchQuery: any = {};
      
      if (search) {
        matchQuery.$or = [
          { email: { $regex: search, $options: 'i' } },
          { firstName: { $regex: search, $options: 'i' } },
          { lastName: { $regex: search, $options: 'i' } },
          { 'profile.firstName': { $regex: search, $options: 'i' } },
          { 'profile.lastName': { $regex: search, $options: 'i' } }
        ];
      }
      
      // Apply filters
      if (filters?.hasPhone === true) {
        matchQuery['contact.phone'] = { $exists: true, $ne: null, $ne: '' };
      }
      if (filters?.emailConsent === true) {
        matchQuery['consents.consent_email'] = true;
      }
      
      // Determine which collections to query
      let users: any[] = [];
      let total = 0;
      
      if (source === 'loyalty' || source === 'all') {
        const loyaltyUsers = await usersDB.collection('all_users_v2')
          .find(matchQuery)
          .sort({ [sortBy || 'createdAt']: sortOrder === 'asc' ? 1 : -1 })
          .skip(page * limit)
          .limit(limit)
          .toArray();
        
        users = loyaltyUsers.map(u => ({ ...u, _source: 'loyalty' }));
        total += await usersDB.collection('all_users_v2').countDocuments(matchQuery);
      }
      
      if (source === 'newsletter' || source === 'all') {
        const newsletterUsers = await usersDB.collection('all_users_newsletter')
          .find(matchQuery)
          .sort({ [sortBy || 'createdAt']: sortOrder === 'asc' ? 1 : -1 })
          .skip(page * limit)
          .limit(limit)
          .toArray();
        
        users = [...users, ...newsletterUsers.map(u => ({ ...u, _source: 'newsletter' }))];
        total += await usersDB.collection('all_users_newsletter').countDocuments(matchQuery);
      }
      
      return { users, total };
    } finally {
      await client.close();
    }
  }
}

export const enhancedUserAggregationService = new EnhancedUserAggregationService();
```

#### 14.2.2 UserEmailInteractionService (Complete)

```typescript
// server/services/user-email-interaction-service.ts
import { nanoid } from 'nanoid';
import { UserEmailInteractionModel } from '../models/UserEmailInteraction';
import { CampaignModel } from '../models/Campaign';

const MAX_RECENT_EVENTS = 50;

export class UserEmailInteractionService {
  
  /**
   * Process a webhook event and update user email interactions
   */
  async processWebhookEvent(event: any, campaignId?: string): Promise<void> {
    const email = event.email;
    if (!email) return;
    
    const emailLower = email.toLowerCase().trim();
    const eventType = event.event?.toLowerCase();
    const timestamp = new Date(event.timestamp * 1000);
    const sgEventId = event.sg_event_id || `${email}-${event.event}-${event.timestamp}`;
    
    // Check for duplicate event using sg_event_id
    const existingInteraction = await UserEmailInteractionModel.findOne({
      emailLower,
      'recentEvents.sgEventId': sgEventId
    });
    
    if (existingInteraction) return;  // Duplicate event
    
    // Get campaign info if available
    let campaignName: string | undefined;
    if (campaignId) {
      const campaign = await CampaignModel.findById(campaignId).select('name');
      campaignName = campaign?.name;
    }
    
    // Build update operations based on event type
    const updateOps: any = {
      $set: {
        email,
        emailLower,
        'metadata.updatedAt': new Date()
      },
      $setOnInsert: {
        _id: nanoid(),
        'metadata.createdAt': new Date()
      },
      $push: {
        recentEvents: {
          $each: [{ campaignId, campaignName, eventType, timestamp, sgEventId }],
          $slice: -MAX_RECENT_EVENTS
        }
      }
    };
    
    // Increment appropriate stats based on event type
    switch (eventType) {
      case 'processed':
        updateOps.$inc = { 'stats.totalSent': 1 };
        break;
      case 'delivered':
        updateOps.$inc = { 'stats.totalDelivered': 1 };
        break;
      case 'open':
        updateOps.$inc = { 'stats.totalOpens': 1 };
        if (campaignId) updateOps.$addToSet = { 'campaigns.opened': campaignId };
        break;
      case 'click':
        updateOps.$inc = { 'stats.totalClicks': 1 };
        if (campaignId) updateOps.$addToSet = { 'campaigns.clicked': campaignId };
        break;
      case 'bounce':
        updateOps.$inc = { 'stats.bounces': 1 };
        break;
      case 'spamreport':
        updateOps.$inc = { 'stats.spamReports': 1 };
        break;
    }
    
    await UserEmailInteractionModel.updateOne(
      { emailLower },
      updateOps,
      { upsert: true }
    );
    
    // Recalculate rates after update
    await this.updateEngagementRates(emailLower);
  }

  private async updateEngagementRates(emailLower: string): Promise<void> {
    const interaction = await UserEmailInteractionModel.findOne({ emailLower });
    if (!interaction) return;
    
    const delivered = interaction.stats?.totalDelivered || 0;
    const opens = interaction.stats?.totalOpens || 0;
    const clicks = interaction.stats?.totalClicks || 0;
    
    const openRate = delivered > 0 ? opens / delivered : 0;
    const clickRate = delivered > 0 ? clicks / delivered : 0;
    
    await UserEmailInteractionModel.updateOne(
      { emailLower },
      { 
        $set: {
          'engagement.openRate': openRate,
          'engagement.clickRate': clickRate
        }
      }
    );
  }
}

export const userEmailInteractionService = new UserEmailInteractionService();
```

---

### 14.3 Authentication System

The authentication system is **client-side only** using React Context with localStorage persistence.

#### 14.3.1 AuthContext Implementation

```typescript
// client/src/contexts/AuthContext.tsx
import React, { createContext, useContext, useState, useEffect } from 'react';

interface AuthContextType {
  isAuthenticated: boolean;
  login: (username: string, password: string) => boolean;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  // Check localStorage on app start
  useEffect(() => {
    const authStatus = localStorage.getItem('cdp-auth');
    if (authStatus === 'authenticated') {
      setIsAuthenticated(true);
    }
  }, []);

  const login = (username: string, password: string): boolean => {
    // Hardcoded admin credentials
    const validCredentials = [
      { username: 'admin', password: 'supersecrettt' },
      { username: 'bruno', password: 'bruno123' }
    ];
    
    const isValid = validCredentials.some(
      cred => cred.username === username && cred.password === password
    );
    
    if (isValid) {
      setIsAuthenticated(true);
      localStorage.setItem('cdp-auth', 'authenticated');
      localStorage.setItem('cdp-username', username);
      return true;
    }
    return false;
  };

  const logout = () => {
    setIsAuthenticated(false);
    localStorage.removeItem('cdp-auth');
    localStorage.removeItem('cdp-username');
  };

  return (
    <AuthContext.Provider value={{ isAuthenticated, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
}
```

**Note**: Backend APIs are NOT protected - this is an internal admin tool. Authentication is purely for UI access control.

---

### 14.4 Shared Schema Files

#### 14.4.1 SegmentRule Type (shared/schema.ts)

```typescript
// shared/schema.ts
import { z } from 'zod';

export const segmentRuleSchema = z.object({
  field: z.string(),
  operator: z.enum(["=", "!=", ">", ">=", "<", "<=", "in", "not_in", "contains", "not_contains", "between"]),
  value: z.union([
    z.string(), 
    z.number(), 
    z.array(z.string()),
    z.object({ from: z.string(), to: z.string() })  // For date range "between" operator
  ]),
  logicalOperator: z.enum(["AND", "OR"]).optional(),
});

export type SegmentRule = z.infer<typeof segmentRuleSchema>;
```

#### 14.4.2 Campaign Schema (shared/campaign-schema.ts)

```typescript
// shared/campaign-schema.ts
import { z } from "zod";

export const CampaignStatus = z.enum([
  "draft", "scheduled", "queued", "sending", "paused", "completed", "failed"
]);

export const RecipientStatus = z.enum(["queued", "sent", "failed"]);

export const CampaignEventType = z.enum([
  "processed", "delivered", "open", "click", "bounce", "spamreport", "blocked", "deferred", "dropped"
]);

export const CampaignStatsSchema = z.object({
  processed: z.number().default(0),
  delivered: z.number().default(0),
  opens: z.number().default(0),
  unique_opens: z.number().default(0),
  clicks: z.number().default(0),
  unique_clicks: z.number().default(0),
  bounces: z.number().default(0),
  spam: z.number().default(0),
  blocks: z.number().default(0),
  deferred: z.number().default(0),
});

export const RecipientSchema = z.object({
  _id: z.string(),
  campaign_id: z.string(),
  user_id: z.string().nullable().optional(),
  email: z.string().email(),
  personalization: z.record(z.any()),
  status: RecipientStatus,
  error: z.string().nullable().optional(),
});

export const CampaignEventSchema = z.object({
  _id: z.string(),
  campaign_id: z.string(),
  recipient_id: z.string().nullable().optional(),
  type: CampaignEventType,
  email: z.string().email(),
  ts: z.date(),
  payload: z.record(z.any()),
  sg_event_id: z.string(),  // Unique identifier from SendGrid
});

export type Recipient = z.infer<typeof RecipientSchema>;
export type CampaignEvent = z.infer<typeof CampaignEventSchema>;
```

---

### 14.5 Frontend Layout/Navigation

#### 14.5.1 App.tsx with Router and Sidebar

```typescript
// client/src/App.tsx
import { Switch, Route } from "wouter";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "./lib/queryClient";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import Sidebar from "@/components/Sidebar";
import Login from "@/pages/Login";

// Import all pages
import Dashboard from "@/pages/Dashboard";
import UserProfiles from "@/pages/UserProfiles";
import Segments from "@/pages/Segments";
import RuleEngine from "@/pages/RuleEngine";
import Campaigns from "@/pages/Campaigns";
import CampaignCreate from "@/pages/CampaignCreate";
import CampaignDetails from "@/pages/CampaignDetails";
import Jobs from "@/pages/Jobs";
import ExportJobs from "@/pages/ExportJobs";
import Settings from "@/pages/Settings";

function Router() {
  const { isAuthenticated } = useAuth();

  // Show login if not authenticated
  if (!isAuthenticated) {
    return <Login />;
  }

  return (
    <div className="flex h-screen bg-gray-50">
      <Sidebar />
      <div className="flex-1 overflow-auto">
        <Switch>
          <Route path="/" component={Dashboard} />
          <Route path="/users" component={UserProfiles} />
          <Route path="/rules" component={RuleEngine} />
          <Route path="/segments" component={Segments} />
          <Route path="/campaigns" component={Campaigns} />
          <Route path="/campaigns/new" component={CampaignCreate} />
          <Route path="/campaigns/:id" component={CampaignDetails} />
          <Route path="/jobs" component={Jobs} />
          <Route path="/export-jobs" component={ExportJobs} />
          <Route path="/settings" component={Settings} />
        </Switch>
      </div>
    </div>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <Router />
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App;
```

#### 14.5.2 Sidebar Component

```typescript
// client/src/components/Sidebar.tsx
import { Link, useLocation } from "wouter";
import { 
  BarChart3, Users, Settings2, Layers, Mail, 
  Download, Settings, Database, LogOut, Briefcase
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";

export default function Sidebar() {
  const [location] = useLocation();
  const { logout } = useAuth();

  const navigation = [
    { name: "Dashboard", href: "/", icon: BarChart3 },
    { name: "Customer Data", href: "/users", icon: Database },
    { name: "Rule Engine", href: "/rules", icon: Settings2 },
    { name: "Segments", href: "/segments", icon: Layers },
    { name: "Campaigns", href: "/campaigns", icon: Mail },
    { name: "Jobs", href: "/jobs", icon: Briefcase },
    { name: "Exports", href: "/exports", icon: Download },
    { name: "Settings", href: "/settings", icon: Settings },
  ];

  return (
    <div className="w-64 bg-white border-r border-gray-200 flex flex-col">
      <div className="p-6 border-b border-gray-200">
        <h1 className="text-xl font-medium text-gray-900">CDP Admin</h1>
        <p className="text-sm text-gray-500">Customer Data Platform</p>
      </div>
      
      <nav className="flex-1 p-4">
        <ul className="space-y-2">
          {navigation.map((item) => {
            const Icon = item.icon;
            const isActive = location === item.href;
            
            return (
              <li key={item.name}>
                <Link href={item.href} className={cn(
                  "flex items-center px-4 py-3 rounded-lg transition-colors",
                  isActive 
                    ? "bg-blue-600 bg-opacity-10 text-blue-600" 
                    : "text-gray-700 hover:bg-gray-100"
                )}>
                  <Icon className="w-5 h-5 mr-3" />
                  {item.name}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      
      <div className="p-4 border-t border-gray-200">
        <Button onClick={logout} variant="outline" size="sm" className="w-full">
          <LogOut className="w-4 h-4 mr-2" />
          Sign Out
        </Button>
      </div>
    </div>
  );
}
```

---

### 14.6 Ambiguities Clarified

#### 14.6.1 Campaign Recipient Email Population

**Question**: In `materializeRecipients()`, recipients have `email: ''` - how is it populated?

**Answer**: The email is populated by querying full user data from BOTH collections using `UserRepository`:

```typescript
// In materializeRecipients():
async materializeRecipients(campaignId: string) {
  // ... get segment userIds
  
  // Get full user data from BOTH collections
  const { userRepository } = await import('./user-repository');
  const users = await userRepository.findUsersByIds(
    segmentResult.userIds.slice(0, 10000),  // Limit to 10k
    'all'  // Query both collections
  );

  // Create recipient records with real email and personalization
  for (const [email, user] of uniqueEmails.entries()) {
    recipients.push({
      _id: nanoid(),
      campaign_id: campaignId,
      user_id: user._id || null,
      email: user.email || email,  // Email from user document
      personalization: {
        firstName: user.profile?.firstName || user.firstName || '',
        lastName: user.profile?.lastName || user.lastName || '',
        email: user.email || email,
        source: user._source
      },
      status: 'queued'
    });
  }
}
```

#### 14.6.2 SendGrid Personalization Fields

**Question**: What personalization fields are expected in SendGrid templates?

**Answer**: The `dynamicTemplateData` contains:

```typescript
personalization: {
  firstName: string;   // User's first name
  lastName: string;    // User's last name
  email: string;       // User's email
  source: 'loyalty' | 'newsletter';  // User source for conditional content
}
```

SendGrid templates should use these Handlebars variables:
- `{{firstName}}` - First name
- `{{lastName}}` - Last name
- `{{email}}` - Email address

#### 14.6.3 ActiveCampaign Field Mapping

**Question**: How are AC custom field IDs resolved from names?

**Answer**: The service fetches field mappings on initialization:

```typescript
// server/services/activecampaign-service.ts
private fieldIdMap: Map<string, string> = new Map();

private async initializeFieldMapping(): Promise<void> {
  if (this.fieldIdMap.size > 0) return;  // Already initialized
  
  // Fetch all custom fields from ActiveCampaign
  const response = await this.client.get('/api/3/fields');
  const fields = response.data.fields || [];
  
  // Build name → ID mapping
  for (const field of fields) {
    this.fieldIdMap.set(field.title.toLowerCase(), field.id);
  }
  
  console.log(`📋 Loaded ${this.fieldIdMap.size} AC field mappings`);
}

private convertFieldNamesToIds(fieldValues: Array<{ field: string; value: string }>) {
  return fieldValues.map(fv => {
    const fieldId = this.fieldIdMap.get(fv.field.toLowerCase());
    return { field: fieldId || fv.field, value: fv.value };
  }).filter(fv => fv.field);  // Remove unmapped fields
}
```

#### 14.6.4 Newsletter Source Collection

**Question**: Where does `manual_raw_contacts` come from?

**Answer**: This collection contains newsletter subscription data. It is:
- **NOT from Airbyte** - manually imported CSV/Excel data
- Contains ~450,000 newsletter subscriber records
- Structure matches this schema:

```typescript
interface ManualRawContact {
  email: string;
  first_name?: string;
  last_name?: string;
  phone?: string;
  country?: string;
  status: 'active' | 'unsubscribed';
  sms_consent?: boolean;
  created_at?: string;
  source?: string;
  tags?: string[];
}
```

Import process: Admin uploads CSV via Settings page or direct MongoDB import.

---

### 14.7 Error Handling Specifications

#### 14.7.1 SendGrid API Failures

```typescript
// In campaign-service.ts processCampaignSending():
for (const recipient of recipients) {
  try {
    await sendGridService.sendEmail({...});
    recipient.status = 'sent';
    await recipient.save();
  } catch (error) {
    // Mark recipient as failed but CONTINUE processing others
    recipient.status = 'failed';
    recipient.error = error instanceof Error ? error.message : String(error);
    await recipient.save();
    
    // Do NOT throw - continue with next recipient
  }
}
```

#### 14.7.2 Duplicate Webhook Prevention

```typescript
// CampaignEvent has unique index on sg_event_id
CampaignEventSchema.index({ sg_event_id: 1 }, { unique: true });

// In webhook handler:
await campaignEvent.save().catch(() => {});  // Ignore duplicate key errors
```

#### 14.7.3 Retry Logic

**There is NO automatic retry**. Failed sends can be retried by:
1. Re-queuing the campaign (resets all recipients to 'queued')
2. Manually via admin UI

#### 14.7.4 Partial Failures in Bulk Operations

```typescript
// Use ordered: false to continue on errors
await collection.insertMany(batch, { ordered: false });
// OR
await collection.bulkWrite(operations, { ordered: false });
```

---

### 14.8 SendGrid Webhook Payload Structure

```typescript
// Expected webhook event structure:
interface SendGridWebhookEvent {
  email: string;                    // Recipient email
  event: 'processed' | 'delivered' | 'open' | 'click' | 'bounce' | 'spamreport' | 'dropped' | 'deferred' | 'blocked';
  timestamp: number;                // Unix timestamp
  sg_event_id: string;              // Unique event ID
  sg_message_id: string;            // Message ID
  
  // Custom args passed during send
  campaign_id?: string;
  recipient_id?: string;
  
  // Event-specific fields
  url?: string;                     // For click events
  useragent?: string;               // For open/click events
  ip?: string;                      // Client IP
  reason?: string;                  // For bounce/drop events
  bounce_classification?: string;   // Bounce type
}
```

---

### 14.9 UserRepository Service (Complete Implementation)

```typescript
// server/services/user-repository.ts
import { MongoClient, Db } from 'mongodb';

export type UserSource = 'loyalty' | 'newsletter' | 'all';

export interface UserQueryOptions {
  source?: UserSource;
  page?: number;
  limit?: number;
  searchTerm?: string;
  filters?: Record<string, any>;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  projection?: Record<string, number>;
}

export interface UserQueryResult {
  users: any[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

const LOYALTY_COLLECTION = 'all_users_v2';
const NEWSLETTER_COLLECTION = 'all_users_newsletter';

export class UserRepository {
  private client: MongoClient | null = null;
  private db: Db | null = null;

  private async getDb(): Promise<Db> {
    if (!this.db) {
      this.client = new MongoClient(process.env.MONGODB_URI!, {
        serverSelectionTimeoutMS: 30000,
        socketTimeoutMS: 0,
        maxPoolSize: 10,
      });
      await this.client.connect();
      this.db = this.client.db('users');
    }
    return this.db;
  }

  async getUserCounts(): Promise<{ total: number; loyalty: number; newsletter: number }> {
    const db = await this.getDb();
    const [loyaltyCount, newsletterCount] = await Promise.all([
      db.collection(LOYALTY_COLLECTION).countDocuments(),
      db.collection(NEWSLETTER_COLLECTION).countDocuments()
    ]);
    return { total: loyaltyCount + newsletterCount, loyalty: loyaltyCount, newsletter: newsletterCount };
  }

  async findUsersByIds(userIds: string[], source: UserSource = 'all'): Promise<any[]> {
    const db = await this.getDb();
    const users: any[] = [];
    
    if (source === 'loyalty' || source === 'all') {
      const loyaltyUsers = await db.collection(LOYALTY_COLLECTION)
        .find({ _id: { $in: userIds } }).toArray();
      users.push(...loyaltyUsers.map(u => ({ ...u, _source: 'loyalty' })));
    }
    
    if (source === 'newsletter' || source === 'all') {
      const newsletterUsers = await db.collection(NEWSLETTER_COLLECTION)
        .find({ _id: { $in: userIds } }).toArray();
      users.push(...newsletterUsers.map(u => ({ ...u, _source: 'newsletter' })));
    }
    
    return users;
  }

  async getUserByEmail(email: string): Promise<any | null> {
    const db = await this.getDb();
    const emailLower = email.toLowerCase().trim();
    
    // Loyalty users take priority
    let user = await db.collection(LOYALTY_COLLECTION).findOne({ emailLower });
    if (user) return { ...user, _source: 'loyalty' };
    
    user = await db.collection(NEWSLETTER_COLLECTION).findOne({ emailLower });
    if (user) return { ...user, _source: 'newsletter' };
    
    return null;
  }

  async findUsers(options: UserQueryOptions = {}): Promise<UserQueryResult> {
    const { source = 'all', page = 1, limit = 50, searchTerm = '', filters = {}, sortBy = 'createdAt', sortOrder = 'desc' } = options;
    const db = await this.getDb();
    const matchConditions = this.buildMatchConditions(searchTerm, filters);
    const sortSpec: any = { [sortBy === 'createdAt' ? 'metadata.createdAt' : sortBy]: sortOrder === 'asc' ? 1 : -1 };
    const skip = (page - 1) * limit;

    if (source === 'loyalty') {
      const [users, total] = await Promise.all([
        db.collection(LOYALTY_COLLECTION).find(matchConditions).sort(sortSpec).skip(skip).limit(limit).toArray(),
        db.collection(LOYALTY_COLLECTION).countDocuments(matchConditions)
      ]);
      return { users: users.map(u => ({ ...u, _source: 'loyalty' })), pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
    } else if (source === 'newsletter') {
      const [users, total] = await Promise.all([
        db.collection(NEWSLETTER_COLLECTION).find(matchConditions).sort(sortSpec).skip(skip).limit(limit).toArray(),
        db.collection(NEWSLETTER_COLLECTION).countDocuments(matchConditions)
      ]);
      return { users: users.map(u => ({ ...u, _source: 'newsletter' })), pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
    } else {
      // Combined query with pagination across both collections
      const [loyaltyCount, newsletterCount] = await Promise.all([
        db.collection(LOYALTY_COLLECTION).countDocuments(matchConditions),
        db.collection(NEWSLETTER_COLLECTION).countDocuments(matchConditions)
      ]);
      const total = loyaltyCount + newsletterCount;
      let users: any[] = [];
      let remainingSkip = skip;
      let remainingLimit = limit;

      if (remainingSkip < loyaltyCount) {
        const loyaltyUsers = await db.collection(LOYALTY_COLLECTION)
          .find(matchConditions).sort(sortSpec).skip(remainingSkip).limit(remainingLimit).toArray();
        users = loyaltyUsers.map(u => ({ ...u, _source: 'loyalty' }));
        remainingLimit -= loyaltyUsers.length;
      } else {
        remainingSkip -= loyaltyCount;
      }

      if (remainingLimit > 0) {
        const newsletterUsers = await db.collection(NEWSLETTER_COLLECTION)
          .find(matchConditions).sort(sortSpec).skip(Math.max(0, remainingSkip)).limit(remainingLimit).toArray();
        users = [...users, ...newsletterUsers.map(u => ({ ...u, _source: 'newsletter' }))];
      }

      return { users, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
    }
  }

  private buildMatchConditions(searchTerm: string, filters: Record<string, any>): any {
    const conditions: any = {};
    if (searchTerm) {
      conditions.$or = [
        { email: { $regex: searchTerm, $options: 'i' } },
        { emailLower: { $regex: searchTerm.toLowerCase(), $options: 'i' } },
        { 'profile.firstName': { $regex: searchTerm, $options: 'i' } },
        { 'profile.lastName': { $regex: searchTerm, $options: 'i' } }
      ];
    }
    if (filters.hasPhone) conditions['contact.phone'] = { $exists: true, $nin: [null, ''] };
    if (filters.emailConsent !== undefined) conditions['consents.consent_email'] = filters.emailConsent;
    if (filters.smsConsent !== undefined) conditions['consents.consent_sms'] = filters.smsConsent;
    if (filters.userIds?.length > 0) conditions._id = { $in: filters.userIds };
    return conditions;
  }
}

export const userRepository = new UserRepository();
```

---

### 14.10 Campaign Routes (Complete Implementation)

```typescript
// server/routes/campaigns.ts
import { Express } from "express";
import { campaignService } from "../services/campaign-service.js";
import { sendGridService } from "../services/sendgrid-service.js";
import { CampaignCreateSchema, CampaignCloneSchema } from "../../shared/campaign-schema.js";
import { ZodError } from "zod";

export function registerCampaignRoutes(app: Express) {
  
  // Get SendGrid templates
  app.get("/api/sendgrid/templates", async (req, res) => {
    try {
      const templates = await sendGridService.getTemplates();
      res.json({ success: true, data: templates });
    } catch (error: any) {
      res.status(500).json({ success: false, error: "Failed to fetch templates", message: error.message });
    }
  });

  // List campaigns with pagination and filters
  app.get("/api/campaigns", async (req, res) => {
    try {
      const filters = {
        status: req.query.status as string,
        segment_id: req.query.segment_id as string,
        page: parseInt(req.query.page as string) || 0,
        limit: parseInt(req.query.limit as string) || 20,
      };
      const result = await campaignService.getCampaigns(filters);
      res.json({ 
        success: true, 
        data: result.campaigns,
        pagination: { page: filters.page, limit: filters.limit, total: result.total, totalPages: Math.ceil(result.total / filters.limit) }
      });
    } catch (error: any) {
      res.status(500).json({ success: false, error: "Failed to list campaigns" });
    }
  });

  // Create campaign
  app.post("/api/campaigns", async (req, res) => {
    try {
      const validatedData = CampaignCreateSchema.parse(req.body);
      const campaign = await campaignService.createCampaign(validatedData);
      res.status(201).json({ success: true, data: campaign });
    } catch (error: any) {
      if (error instanceof ZodError) {
        return res.status(400).json({ success: false, error: "Validation failed", details: error.errors });
      }
      res.status(500).json({ success: false, error: error.message || "Failed to create campaign" });
    }
  });

  // Get campaign details
  app.get("/api/campaigns/:id", async (req, res) => {
    try {
      const campaign = await campaignService.getCampaign(req.params.id);
      if (!campaign) return res.status(404).json({ success: false, error: "Campaign not found" });
      res.json({ success: true, data: campaign });
    } catch (error: any) {
      res.status(500).json({ success: false, error: "Failed to get campaign" });
    }
  });

  // Clone campaign
  app.post("/api/campaigns/:id/clone", async (req, res) => {
    try {
      const overrides = CampaignCloneSchema.parse(req.body);
      const clonedCampaign = await campaignService.cloneCampaign(req.params.id, overrides);
      res.status(201).json({ success: true, data: clonedCampaign });
    } catch (error: any) {
      if (error.message === 'Parent campaign not found') {
        return res.status(404).json({ success: false, error: "Parent campaign not found" });
      }
      res.status(500).json({ success: false, error: error.message || "Failed to clone campaign" });
    }
  });

  // Materialize recipients (create recipient records from segment)
  app.post("/api/campaigns/:id/materialize", async (req, res) => {
    try {
      const result = await campaignService.materializeRecipients(req.params.id);
      res.json({ success: true, data: { count: result.count, sample: result.sample } });
    } catch (error: any) {
      if (error.message === 'Campaign not found') return res.status(404).json({ success: false, error: "Campaign not found" });
      if (error.message === 'Segment contains no users') return res.status(422).json({ success: false, error: "Segment is empty" });
      res.status(500).json({ success: false, error: error.message || "Failed to materialize recipients" });
    }
  });

  // Queue campaign for sending
  app.post("/api/campaigns/:id/queue", async (req, res) => {
    try {
      const campaign = await campaignService.queueCampaign(req.params.id);
      res.json({ success: true, data: campaign });
    } catch (error: any) {
      if (error.message === 'Campaign not found') return res.status(404).json({ success: false, error: "Campaign not found" });
      if (error.message.includes('Only draft campaigns')) return res.status(400).json({ success: false, error: error.message });
      if (error.message.includes('No recipients')) return res.status(422).json({ success: false, error: error.message });
      res.status(500).json({ success: false, error: error.message || "Failed to queue campaign" });
    }
  });

  // Pause campaign
  app.post("/api/campaigns/:id/pause", async (req, res) => {
    try {
      const campaign = await campaignService.pauseCampaign(req.params.id);
      res.json({ success: true, data: campaign });
    } catch (error: any) {
      res.status(400).json({ success: false, error: error.message });
    }
  });

  // Resume campaign
  app.post("/api/campaigns/:id/resume", async (req, res) => {
    try {
      const campaign = await campaignService.resumeCampaign(req.params.id);
      res.json({ success: true, data: campaign });
    } catch (error: any) {
      res.status(400).json({ success: false, error: error.message });
    }
  });

  // Get campaign report with metrics
  app.get("/api/campaigns/:id/report", async (req, res) => {
    try {
      const [campaign, metrics] = await Promise.all([
        campaignService.getCampaign(req.params.id),
        campaignService.getCampaignMetrics(req.params.id)
      ]);
      if (!campaign) return res.status(404).json({ success: false, error: "Campaign not found" });
      
      const reportData = {
        campaign: { id: campaign._id, name: campaign.name, status: campaign.status, recipient_count: (campaign as any).recipient_count || 0 },
        stats: campaign.stats,
        metrics: {
          open_rate: Math.round(metrics.open_rate * 100 * 100) / 100,
          unique_open_rate: Math.round(metrics.unique_open_rate * 100 * 100) / 100,
          ctr: Math.round(metrics.ctr * 100 * 100) / 100,
          bounce_rate: Math.round(metrics.bounce_rate * 100 * 100) / 100,
        }
      };
      res.json({ success: true, data: reportData });
    } catch (error: any) {
      res.status(500).json({ success: false, error: "Failed to generate campaign report" });
    }
  });

  // SendGrid webhook endpoint
  app.post("/webhooks/sendgrid", async (req, res) => {
    try {
      const events = Array.isArray(req.body) ? req.body : [req.body];
      await campaignService.processWebhookEvent(events);
      res.status(200).json({ success: true });
    } catch (error: any) {
      console.error("Error processing SendGrid webhook:", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });
}
```

---

### 14.11 ActiveCampaign Export Routes (Complete)

```typescript
// server/routes/activecampaign-export.ts
import type { Express } from "express";
import { ExportJob } from "../models/ExportJob";
import { Segment } from "../models/Segment";
import { activeCampaignService } from "../services/activecampaign-service";
import { enhancedUserAggregationService } from "../services/enhanced-user-aggregation-service";

export function setupActiveCampaignExportRoutes(app: Express) {
  
  // Start export job for a segment
  app.post("/api/export/activecampaign/:segmentId", async (req, res) => {
    try {
      const { segmentId } = req.params;
      const segment = await Segment.findById(segmentId);
      if (!segment) return res.status(404).json({ success: false, error: "Segment not found" });

      // Create export job
      const job = new ExportJob({
        segmentId: (segment as any)._id.toString(),
        segmentName: segment.name,
        status: 'pending',
        totalContacts: 0,
        processedContacts: 0,
        progress: 0,
        logs: [{ timestamp: new Date(), level: 'info', message: 'Export job created' }],
        failedContactDetails: []
      });
      await job.save();

      // Start export in background (async)
      activeCampaignService.exportSegmentContacts((job as any)._id.toString(), segment).catch(console.error);

      res.json({ success: true, data: { job }, message: 'Export job started successfully' });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message || 'Failed to start export' });
    }
  });

  // List all export jobs
  app.get("/api/export/activecampaign/jobs", async (req, res) => {
    try {
      const { limit = 50, skip = 0, status } = req.query;
      const filter: any = {};
      if (status) filter.status = status;

      const jobs = await ExportJob.find(filter).sort({ createdAt: -1 }).limit(Number(limit)).skip(Number(skip)).lean();
      const total = await ExportJob.countDocuments(filter);

      res.json({ success: true, data: { jobs, total, limit: Number(limit), skip: Number(skip) } });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message || 'Failed to fetch export jobs' });
    }
  });

  // Get export job status
  app.get("/api/export/activecampaign/jobs/:jobId", async (req, res) => {
    try {
      const job = await ExportJob.findById(req.params.jobId);
      if (!job) return res.status(404).json({ success: false, error: "Export job not found" });
      res.json({ success: true, data: { job } });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message || 'Failed to get export job' });
    }
  });

  // Get export job logs
  app.get("/api/export/activecampaign/jobs/:jobId/logs", async (req, res) => {
    try {
      const job = await ExportJob.findById(req.params.jobId);
      if (!job) return res.status(404).json({ success: false, error: "Export job not found" });
      
      let logs = job.logs;
      const { level, limit = 100 } = req.query;
      if (level) logs = logs.filter(log => log.level === level);
      logs = logs.slice(-parseInt(limit as string, 10));

      res.json({ success: true, data: { logs } });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message || 'Failed to get export job logs' });
    }
  });

  // Cancel export job
  app.post("/api/export/activecampaign/jobs/:jobId/cancel", async (req, res) => {
    try {
      const job = await ExportJob.findById(req.params.jobId);
      if (!job) return res.status(404).json({ success: false, error: "Export job not found" });
      if (job.status !== 'pending' && job.status !== 'processing') {
        return res.status(400).json({ success: false, error: `Cannot cancel job with status: ${job.status}` });
      }

      const updatedJob = await ExportJob.findByIdAndUpdate(req.params.jobId, {
        status: 'cancelled',
        completedAt: new Date(),
        $push: { logs: { timestamp: new Date(), level: 'warning', message: 'Export job cancelled by user' } }
      }, { new: true });

      res.json({ success: true, data: { job: updatedJob }, message: "Export job cancelled successfully" });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message || "Failed to cancel export job" });
    }
  });

  // Retry failed contacts
  app.post("/api/export/activecampaign/jobs/:jobId/retry", async (req, res) => {
    try {
      const job = await ExportJob.findById(req.params.jobId);
      if (!job) return res.status(404).json({ success: false, error: "Export job not found" });
      if (job.failedContacts === 0) return res.status(400).json({ success: false, error: "No failed contacts to retry" });

      await ExportJob.findByIdAndUpdate(req.params.jobId, { status: 'processing' });
      const retryJobId = await activeCampaignService.retryFailedContacts(req.params.jobId);

      res.json({ success: true, data: { retryJobId }, message: 'Retry job started successfully' });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message || 'Failed to retry export' });
    }
  });

  // Download failed contacts as CSV
  app.get("/api/export/activecampaign/jobs/:jobId/failed-contacts", async (req, res) => {
    try {
      const job = await ExportJob.findById(req.params.jobId);
      if (!job) return res.status(404).json({ success: false, error: "Export job not found" });
      if (!job.failedContactDetails?.length) return res.status(404).json({ success: false, error: "No failed contacts" });

      const csvHeaders = 'Email,User ID,Failure Reason\n';
      const csvRows = job.failedContactDetails.map(c => `${c.email},${c.userId},"${c.error.replace(/"/g, '""')}"`).join('\n');

      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="failed-contacts-${job.segmentName}.csv"`);
      res.send(csvHeaders + csvRows);
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message });
    }
  });
}
```

---

### 14.12 ScheduledJobsService Methods (Complete)

```typescript
// server/services/scheduled-jobs-service.ts

async runGenerateNewsletterUsers(triggeredBy: 'scheduled' | 'manual' = 'manual'): Promise<string> {
  const job = new SystemJob({
    jobType: 'generate_newsletter_users',
    status: 'pending',
    triggeredBy,
    scheduledFor: triggeredBy === 'scheduled' ? new Date() : undefined,
    progress: 0,
    logs: []
  });

  await job.save();
  const jobId = (job._id as any).toString();

  // Execute asynchronously
  this.executeGenerateNewsletterUsers(jobId).catch(error => {
    console.error('Error in generate newsletter users:', error);
  });

  return jobId;
}

private async executeGenerateNewsletterUsers(jobId: string) {
  const startTime = Date.now();
  let builderService: any = null;

  try {
    await SystemJob.findByIdAndUpdate(jobId, { status: 'processing', startedAt: new Date(), progress: 5 });
    await this.addJobLog(jobId, { timestamp: new Date(), level: 'info', message: 'Starting NEWSLETTER users generation...' });

    const { UnifiedBuilderService } = await import('./unified-builder-service');
    builderService = new UnifiedBuilderService(process.env.MONGODB_URI!);
    await builderService.connect();

    const result = await builderService.generateNewsletterUsers(jobId);
    const executionTimeMs = Date.now() - startTime;

    if (result.success) {
      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'success',
        message: `Newsletter generation complete: ${result.stats.newsletterUsers} users, ${result.stats.duplicatesSkipped} skipped`
      });
      await SystemJob.findByIdAndUpdate(jobId, { status: 'completed', completedAt: new Date(), progress: 100, result: { executionTimeMs, ...result.stats } });
    } else {
      throw new Error('Newsletter generation failed');
    }
  } catch (error: any) {
    await this.addJobLog(jobId, { timestamp: new Date(), level: 'error', message: `Newsletter generation failed: ${error.message}` });
    await SystemJob.findByIdAndUpdate(jobId, { status: 'failed', completedAt: new Date(), error: error.message });
  } finally {
    if (builderService) await builderService.disconnect();
  }
}

async runRebuildProfileCache(triggeredBy: 'scheduled' | 'manual' = 'manual'): Promise<string> {
  const job = new SystemJob({
    jobType: 'rebuild_profile_cache',
    status: 'pending',
    triggeredBy,
    scheduledFor: triggeredBy === 'scheduled' ? new Date() : undefined,
    progress: 0,
    logs: []
  });

  await job.save();
  const jobId = (job._id as any).toString();

  this.executeRebuildProfileCache(jobId).catch(error => {
    console.error('Error in rebuild profile cache:', error);
  });

  return jobId;
}

private async executeRebuildProfileCache(jobId: string) {
  const startTime = Date.now();
  let builderService: any = null;

  try {
    await SystemJob.findByIdAndUpdate(jobId, { status: 'processing', startedAt: new Date(), progress: 5 });
    await this.addJobLog(jobId, { timestamp: new Date(), level: 'info', message: 'Starting SF profile cache rebuild...' });

    const { UnifiedBuilderService } = await import('./unified-builder-service');
    builderService = new UnifiedBuilderService(process.env.MONGODB_URI!);
    await builderService.connect();

    // Force rebuild of cache
    await builderService.buildAndCacheProfileMap(true);
    const executionTimeMs = Date.now() - startTime;

    await this.addJobLog(jobId, {
      timestamp: new Date(),
      level: 'success',
      message: `Profile cache rebuilt successfully in ${Math.round(executionTimeMs / 1000)}s`
    });
    await SystemJob.findByIdAndUpdate(jobId, { status: 'completed', completedAt: new Date(), progress: 100, result: { executionTimeMs } });
  } catch (error: any) {
    await this.addJobLog(jobId, { timestamp: new Date(), level: 'error', message: `Cache rebuild failed: ${error.message}` });
    await SystemJob.findByIdAndUpdate(jobId, { status: 'failed', completedAt: new Date(), error: error.message });
  } finally {
    if (builderService) await builderService.disconnect();
  }
}
```

---

### 14.13 Frontend Pages Structure

#### 14.13.1 Dashboard.tsx

```typescript
// Key structure elements:
// - Stats cards: Total Users (with loyalty/newsletter breakdown), Active Segments, Total Events, Total Purchases
// - Uses TanStack Query with 30-second refresh interval
// - Recent Activities section with timeline
// - Top Campaigns table

const { data: statsResponse } = useQuery({
  queryKey: ["/api/dashboard/stats"],
  refetchInterval: 30000,
  staleTime: 10000,
});

// Stats cards layout
<div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
  {/* Total Users card with loyalty/newsletter badges */}
  <div className="modern-card">
    <div className="text-2xl font-bold">{(stats.totalUsers / 1000).toFixed(0)}K</div>
    <Badge>Loyalty: {stats.loyaltyUsers}</Badge>
    <Badge>Newsletter: {stats.newsletterUsers}</Badge>
  </div>
  {/* Active Segments, Total Events, Total Purchases cards */}
</div>
```

#### 14.13.2 Segments.tsx

```typescript
// Table columns: Name, Description, User Count, Status, Last Calculated, Actions
// Actions: Recalculate, Export (JSON/CSV), Export to ActiveCampaign, Edit, Delete

// Key features:
// - Search/filter segments
// - Recalculate all segments button
// - Individual segment recalculation
// - Export progress dialog for ActiveCampaign exports

const columns = ['Name', 'Description', 'User Count', 'Status', 'Last Calculated', 'Actions'];

// Create segment modal fields: name, description, rules (via RuleBuilder)
```

#### 14.13.3 RuleEngine.tsx

```typescript
// Uses RuleBuilder component for visual rule construction
// Form fields: Segment Name, Description, Rules array
// Actions: Preview (shows matching users count), Save/Update

// Rule structure:
interface SegmentRule {
  field: string;      // email, firstName, country, consent_email, etc.
  operator: string;   // equals, not_equals, contains, is_empty, etc.
  value: any;         // string, number, or date
  logicalOperator?: 'AND' | 'OR';
}

// RuleBuilder allows adding/removing/reordering rules with drag-and-drop
```

#### 14.13.4 Campaigns.tsx

```typescript
// Table columns: Name, Status, Segment, Recipients, Delivered, Opens, Clicks, Created, Actions
// Status badges: draft (gray), scheduled (purple), sending (blue), completed (green), failed (red)

// Action buttons per campaign:
// - View Details, Edit, Clone, Delete
// - Queue (for draft), Pause/Resume (for sending)

const statusColors = {
  completed: "bg-green-500/10 text-green-700",
  failed: "bg-red-500/10 text-red-700",
  sending: "bg-blue-500/10 text-blue-700",
  draft: "bg-gray-500/10 text-gray-700",
};
```

#### 14.13.5 CampaignCreate.tsx

```typescript
// Form fields with validation:
const campaignCreateSchema = z.object({
  name: z.string().min(1, "Campaign name is required"),
  segment_id: z.string().min(1, "Please select a segment"),
  sendgrid_template_id: z.string().min(1, "Please select a template"),
  from_email: z.string().email("Invalid email address"),
  from_name: z.string().min(1, "Sender name is required"),
  subject_override: z.string().optional(),
  category: z.string().optional(),
  schedule_enabled: z.boolean().optional(),
  schedule_date: z.string().optional(),
  schedule_time: z.string().optional(),
});

// Segment selector: shows segment name and user count
// Template selector: fetches from /api/sendgrid/templates
// Schedule section: toggle to enable scheduling with date/time pickers
```

#### 14.13.6 CampaignDetails.tsx

```typescript
// Stats display cards: Processed, Delivered, Opens, Unique Opens, Clicks, Bounces
// Metrics: Open Rate, CTR, Bounce Rate (calculated)

// Action buttons based on status:
// - Draft: Materialize Recipients, Queue
// - Queued/Sending: Pause
// - Paused: Resume
// - Any: Clone, Delete, Download Report (CSV)

// Recipient table: email, personalization, status (queued/sent/failed), error message
```

#### 14.13.7 Jobs.tsx

```typescript
// Tab-based layout with 4 tabs:
// - Export Jobs (ActiveCampaign exports)
// - Sending Jobs (email sending - placeholder)
// - Campaign Jobs (placeholder)
// - System Jobs (Generate Users, Recalculate Segments)

<Tabs>
  <TabsList className="grid w-full grid-cols-4">
    <TabsTrigger value="export">Export Jobs</TabsTrigger>
    <TabsTrigger value="sending">Sending Jobs</TabsTrigger>
    <TabsTrigger value="campaigns">Campaign Jobs</TabsTrigger>
    <TabsTrigger value="system">System Jobs</TabsTrigger>
  </TabsList>
  <TabsContent value="export"><ExportJobsTab /></TabsContent>
  <TabsContent value="system"><SystemJobsTab /></TabsContent>
</Tabs>
```

#### 14.13.8 UserProfiles.tsx

```typescript
// Key features:
// - Debounced search (500ms delay)
// - Filters: hasPhone, hasName, emailConsent, smsConsent, country, gender, source (all/loyalty/newsletter)
// - Pagination with total count
// - User detail dialog with all profile fields

// Source filter options:
<Select value={filters.source} onValueChange={(v) => setFilters({ ...filters, source: v })}>
  <SelectItem value="all">All Sources</SelectItem>
  <SelectItem value="loyalty">Loyalty Only</SelectItem>
  <SelectItem value="newsletter">Newsletter Only</SelectItem>
</Select>

// Source badges in user list:
<Badge className={user._source === 'loyalty' ? 'bg-indigo-100' : 'bg-green-100'}>
  {user._source}
</Badge>
```

---

### 14.14 Vite/Express Static Serving Configuration

```typescript
// server/vite.ts - Complete implementation

import express, { type Express } from "express";
import fs from "fs";
import path from "path";
import { createServer as createViteServer, createLogger } from "vite";
import { type Server } from "http";
import viteConfig from "../vite.config";
import { nanoid } from "nanoid";

const viteLogger = createLogger();

// Development: Vite middleware for HMR
export async function setupVite(app: Express, server: Server) {
  const serverOptions = {
    middlewareMode: true,
    hmr: { server },
    allowedHosts: true as const,
  };

  const vite = await createViteServer({
    ...viteConfig,
    configFile: false,
    customLogger: {
      ...viteLogger,
      error: (msg, options) => {
        viteLogger.error(msg, options);
        process.exit(1);
      },
    },
    server: serverOptions,
    appType: "custom",
  });

  app.use(vite.middlewares);
  
  // Serve index.html for all routes (SPA fallback)
  app.use("*", async (req, res, next) => {
    const url = req.originalUrl;
    try {
      const clientTemplate = path.resolve(import.meta.dirname, "..", "client", "index.html");
      let template = await fs.promises.readFile(clientTemplate, "utf-8");
      template = template.replace(`src="/src/main.tsx"`, `src="/src/main.tsx?v=${nanoid()}"`);
      const page = await vite.transformIndexHtml(url, template);
      res.status(200).set({ "Content-Type": "text/html" }).end(page);
    } catch (e) {
      vite.ssrFixStacktrace(e as Error);
      next(e);
    }
  });
}

// Production: Static file serving
export function serveStatic(app: Express) {
  const distPath = path.resolve(import.meta.dirname, "public");

  if (!fs.existsSync(distPath)) {
    throw new Error(`Could not find the build directory: ${distPath}, make sure to build the client first`);
  }

  app.use(express.static(distPath));

  // SPA fallback for client-side routing
  app.use("*", (_req, res) => {
    res.sendFile(path.resolve(distPath, "index.html"));
  });
}
```

```typescript
// server/index.ts - Main entry point

import express from 'express';
import { createServer } from 'http';
import { registerRoutes } from './routes';
import { setupVite, serveStatic } from './vite';
import { scheduledJobsService } from './services/scheduled-jobs-service';

const app = express();
const server = createServer(app);

app.use(express.json({ limit: '10mb' }));

// Register API routes first
registerRoutes(app).then(async () => {
  // Setup frontend serving based on environment
  if (process.env.NODE_ENV === 'development') {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  // Initialize scheduled jobs (segment recalculation, user generation)
  scheduledJobsService.init();

  const PORT = process.env.PORT || 5000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on port ${PORT}`);
  });
});
```

---

### 14.15 SystemJob Model

```typescript
// server/models/SystemJob.ts
import mongoose, { Schema } from 'mongoose';

const SystemJobLogSchema = new Schema({
  timestamp: { type: Date, required: true, default: Date.now },
  level: { type: String, enum: ['info', 'success', 'warning', 'error'], required: true },
  message: { type: String, required: true },
  metadata: { type: Schema.Types.Mixed },
}, { _id: false });

const SystemJobSchema = new Schema({
  jobType: { 
    type: String, 
    enum: ['generate_users', 'generate_loyalty_users', 'generate_newsletter_users', 'rebuild_profile_cache', 'recalculate_segments'],
    required: true 
  },
  status: { 
    type: String, 
    enum: ['pending', 'processing', 'completed', 'failed', 'paused', 'cancelled'],
    required: true,
    default: 'pending'
  },
  triggeredBy: { type: String, enum: ['scheduled', 'manual'], required: true },
  scheduledFor: { type: Date },
  startedAt: { type: Date },
  completedAt: { type: Date },
  pausedAt: { type: Date },
  progress: { type: Number, default: 0, min: 0, max: 100 },
  result: { type: Schema.Types.Mixed },
  error: { type: String },
  logs: { type: [SystemJobLogSchema], default: [] },
}, { timestamps: true });

SystemJobSchema.index({ jobType: 1 });
SystemJobSchema.index({ status: 1 });
SystemJobSchema.index({ createdAt: -1 });

export const SystemJob = mongoose.model('SystemJob', SystemJobSchema);
```

---

**End of Document**
