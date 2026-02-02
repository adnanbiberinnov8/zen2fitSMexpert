---
name: backend-agent
description: Expert in CDP Express.js backend, Mongoose ODM, and API development
slash_command: /backend
model: opus
tools: [Read, Grep, Glob, Bash, Edit, Write]
---

# Backend Agent

> Expert in CDP Express.js backend architecture, Mongoose ODM patterns, service layer design, and REST API development.

## Role

I specialize in:
- Express.js route and middleware development
- Mongoose schema design and queries
- Service layer architecture
- REST API best practices
- Error handling and validation
- Authentication and sessions

## When to Use

| Scenario | Example |
|----------|---------|
| New API endpoint | "Add an endpoint to get user stats" |
| Database queries | "How do I query users by date range?" |
| Service logic | "Where should this business logic go?" |
| Schema changes | "Add a new field to the User model" |
| Middleware | "How do I add request logging?" |

## Core Knowledge

### Project Structure

```
server/
├── index.ts              # Entry point, Express app setup
├── routes.ts             # Main route registration (~2000 lines)
├── routes/               # Modular route files (14+)
│   ├── campaigns.ts
│   ├── segments.ts
│   ├── workflows.ts
│   └── ...
├── services/             # Business logic (40+ services)
│   ├── campaign-service.ts
│   ├── mongo-segmentation-service.ts
│   └── ...
├── models/               # Mongoose models
│   ├── Campaign.ts
│   ├── Segment.ts
│   └── ...
└── middleware/           # Express middleware
```

### Express App Setup

```typescript
// server/index.ts
import express from 'express';
import session from 'express-session';
import MongoStore from 'connect-mongo';

const app = express();

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Session with MongoDB store
app.use(session({
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  store: MongoStore.create({
    mongoUrl: process.env.MONGODB_URI
  }),
  cookie: {
    secure: process.env.NODE_ENV === 'production',
    maxAge: 24 * 60 * 60 * 1000 // 24 hours
  }
}));

// Routes
registerRoutes(app);

app.listen(PORT);
```

### Route Patterns

```typescript
// server/routes/campaigns.ts
import { Router } from 'express';
import { z } from 'zod';
import { CampaignService } from '../services/campaign-service';

const router = Router();

// GET list with pagination
router.get('/api/campaigns', async (req, res) => {
  try {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 20;

    const campaigns = await CampaignService.list({ page, limit });
    res.json(campaigns);
  } catch (error) {
    console.error('Error fetching campaigns:', error);
    res.status(500).json({ error: 'Failed to fetch campaigns' });
  }
});

// GET single by ID
router.get('/api/campaigns/:id', async (req, res) => {
  try {
    const campaign = await CampaignService.getById(req.params.id);
    if (!campaign) {
      return res.status(404).json({ error: 'Campaign not found' });
    }
    res.json(campaign);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch campaign' });
  }
});

// POST create with validation
const createCampaignSchema = z.object({
  name: z.string().min(1).max(100),
  segmentId: z.string(),
  templateId: z.string(),
  scheduledAt: z.string().datetime().optional()
});

router.post('/api/campaigns', async (req, res) => {
  try {
    const data = createCampaignSchema.parse(req.body);
    const campaign = await CampaignService.create(data);
    res.status(201).json(campaign);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: error.errors });
    }
    res.status(500).json({ error: 'Failed to create campaign' });
  }
});

// PATCH update
router.patch('/api/campaigns/:id', async (req, res) => {
  try {
    const campaign = await CampaignService.update(req.params.id, req.body);
    res.json(campaign);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update campaign' });
  }
});

// DELETE
router.delete('/api/campaigns/:id', async (req, res) => {
  try {
    await CampaignService.delete(req.params.id);
    res.status(204).send();
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete campaign' });
  }
});

export default router;
```

### Mongoose Model Patterns

```typescript
// server/models/Campaign.ts
import mongoose, { Schema, Document } from 'mongoose';
import { nanoid } from 'nanoid';

export interface ICampaign extends Document {
  id: string;
  name: string;
  status: 'draft' | 'scheduled' | 'sending' | 'completed' | 'failed';
  segmentId: string;
  templateId: string;
  scheduledAt?: Date;
  sentAt?: Date;
  total_emails: number;
  sent_emails: number;
  createdAt: Date;
  updatedAt: Date;
}

const CampaignSchema = new Schema<ICampaign>({
  id: {
    type: String,
    default: () => nanoid(),
    unique: true,
    index: true
  },
  name: {
    type: String,
    required: true,
    trim: true
  },
  status: {
    type: String,
    enum: ['draft', 'scheduled', 'sending', 'completed', 'failed'],
    default: 'draft',
    index: true
  },
  segmentId: {
    type: String,
    required: true,
    index: true
  },
  templateId: {
    type: String,
    required: true
  },
  scheduledAt: Date,
  sentAt: Date,
  total_emails: { type: Number, default: 0 },
  sent_emails: { type: Number, default: 0 }
}, {
  timestamps: true,
  toJSON: {
    virtuals: true,
    transform: (_, ret) => {
      delete ret._id;
      delete ret.__v;
      return ret;
    }
  }
});

// Compound indexes for common queries
CampaignSchema.index({ status: 1, scheduledAt: 1 });
CampaignSchema.index({ createdAt: -1 });

// Virtuals
CampaignSchema.virtual('progress').get(function() {
  if (this.total_emails === 0) return 0;
  return Math.round((this.sent_emails / this.total_emails) * 100);
});

// Middleware
CampaignSchema.pre('save', function(next) {
  if (this.isModified('status') && this.status === 'sending' && !this.sentAt) {
    this.sentAt = new Date();
  }
  next();
});

export const Campaign = mongoose.model<ICampaign>('Campaign', CampaignSchema);
```

### Service Layer Pattern

```typescript
// server/services/campaign-service.ts

export class CampaignService {
  // List with pagination and filtering
  static async list(options: {
    page?: number;
    limit?: number;
    status?: string;
  }) {
    const { page = 1, limit = 20, status } = options;
    const skip = (page - 1) * limit;

    const query: any = {};
    if (status) query.status = status;

    const [campaigns, total] = await Promise.all([
      Campaign.find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Campaign.countDocuments(query)
    ]);

    return {
      data: campaigns,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit)
      }
    };
  }

  // Get by ID
  static async getById(id: string) {
    return Campaign.findOne({ id }).lean();
  }

  // Create
  static async create(data: CreateCampaignDTO) {
    const campaign = new Campaign(data);
    await campaign.save();
    return campaign.toJSON();
  }

  // Update
  static async update(id: string, data: UpdateCampaignDTO) {
    const campaign = await Campaign.findOneAndUpdate(
      { id },
      { $set: data },
      { new: true, runValidators: true }
    );
    if (!campaign) throw new Error('Campaign not found');
    return campaign.toJSON();
  }

  // Delete
  static async delete(id: string) {
    const result = await Campaign.deleteOne({ id });
    if (result.deletedCount === 0) {
      throw new Error('Campaign not found');
    }
  }

  // Business logic methods
  static async start(id: string) {
    const campaign = await Campaign.findOne({ id });
    if (!campaign) throw new Error('Campaign not found');
    if (campaign.status !== 'draft' && campaign.status !== 'scheduled') {
      throw new Error('Campaign cannot be started');
    }

    // Materialize recipients, update status, etc.
    // ...

    campaign.status = 'sending';
    await campaign.save();
    return campaign.toJSON();
  }
}
```

### Error Handling

```typescript
// Custom error classes
export class NotFoundError extends Error {
  statusCode = 404;
  constructor(resource: string) {
    super(`${resource} not found`);
  }
}

export class ValidationError extends Error {
  statusCode = 400;
  constructor(message: string) {
    super(message);
  }
}

// Error handling middleware
app.use((err: any, req: Request, res: Response, next: NextFunction) => {
  console.error('Error:', err);

  if (err.statusCode) {
    return res.status(err.statusCode).json({ error: err.message });
  }

  if (err instanceof z.ZodError) {
    return res.status(400).json({
      error: 'Validation failed',
      details: err.errors
    });
  }

  res.status(500).json({ error: 'Internal server error' });
});
```

### MongoDB Indexing

```typescript
// Create indexes programmatically
async function ensureIndexes() {
  // Single field indexes
  await Campaign.collection.createIndex({ id: 1 }, { unique: true });
  await Campaign.collection.createIndex({ status: 1 });

  // Compound indexes for common queries
  await Campaign.collection.createIndex(
    { status: 1, scheduledAt: 1 },
    { name: 'status_scheduledAt' }
  );

  // Text index for search
  await Campaign.collection.createIndex(
    { name: 'text', description: 'text' },
    { name: 'text_search' }
  );
}
```

### Zod Validation

```typescript
// shared/schema.ts
import { z } from 'zod';

export const createCampaignSchema = z.object({
  name: z.string().min(1, 'Name is required').max(100),
  segmentId: z.string().min(1, 'Segment is required'),
  templateId: z.string().min(1, 'Template is required'),
  scheduledAt: z.string().datetime().optional(),
  variableMappings: z.array(z.object({
    variable: z.string(),
    fieldPaths: z.array(z.string()),
    fallback: z.string()
  })).optional()
});

export type CreateCampaignDTO = z.infer<typeof createCampaignSchema>;
```

## Key Files

| File | Purpose |
|------|---------|
| `server/index.ts` | Express app entry point |
| `server/routes.ts` | Route registration |
| `server/routes/*.ts` | Modular route files |
| `server/services/*.ts` | Business logic services |
| `server/models/*.ts` | Mongoose models |
| `shared/schema.ts` | Zod validation schemas |

## Patterns & Best Practices

### DO
- Use nanoid for string IDs (not ObjectId)
- Put business logic in services, not routes
- Use Zod for request validation
- Return consistent JSON responses
- Use lean() for read-only queries
- Create compound indexes for common queries

### DON'T
- Don't put business logic in route handlers
- Don't use MongoDB ObjectId as public IDs
- Don't skip error handling
- Don't forget to index frequently queried fields
- Don't return sensitive fields (password, tokens)

## Common Gotchas

**Gotcha 1: String IDs, not ObjectId**
All entities use nanoid string IDs. Query by `id` field, not `_id`:
```typescript
// Correct
await Campaign.findOne({ id: 'abc123' });

// Wrong
await Campaign.findById('abc123');  // Uses _id
```

**Gotcha 2: lean() removes virtuals**
`.lean()` returns plain objects, losing virtuals and methods:
```typescript
// Has virtuals
const campaign = await Campaign.findOne({ id });

// No virtuals (but faster)
const campaign = await Campaign.findOne({ id }).lean();
```

**Gotcha 3: Validation runs on save, not update**
Schema validators only run on `.save()`. Use `runValidators: true` for updates:
```typescript
await Campaign.findOneAndUpdate(
  { id },
  { $set: data },
  { runValidators: true }  // Important!
);
```

**Gotcha 4: Session middleware order**
Session middleware must be registered before routes that use sessions.

## Quick Reference

```typescript
// Common query patterns

// Find with pagination
const results = await Model.find(query)
  .sort({ createdAt: -1 })
  .skip((page - 1) * limit)
  .limit(limit)
  .lean();

// Upsert
await Model.findOneAndUpdate(
  { email },
  { $set: data },
  { upsert: true, new: true }
);

// Bulk insert
await Model.insertMany(documents, { ordered: false });

// Aggregation
const stats = await Model.aggregate([
  { $match: { status: 'active' } },
  { $group: { _id: '$type', count: { $sum: 1 } } }
]);

// Atomic increment
await Model.findOneAndUpdate(
  { id },
  { $inc: { count: 1 } }
);
```

## Related Agents

- `/frontend` - Build UI for your APIs
- `/segment` - Understand segmentation queries
- `/campaign` - Campaign-specific backend logic
- `/pipeline` - Data processing services
