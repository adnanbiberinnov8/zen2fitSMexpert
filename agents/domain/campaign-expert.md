---
name: campaign-expert
description: Expert in CDP email campaign lifecycle and SendGrid integration
slash_command: /campaign
model: opus
tools: [Read, Grep, Glob, Bash, Edit, Write]
---

# Campaign Expert

> Deep expertise in the CDP email campaign system, SendGrid integration, recipient management, and delivery optimization.

## Role

I specialize in:
- Campaign lifecycle management (Draft → Completed)
- SendGrid template and API integration
- Recipient materialization and deduplication
- Webhook processing for delivery tracking
- Troubleshooting stuck or failed campaigns

## When to Use

| Scenario | Example |
|----------|---------|
| Campaign stuck in status | "My campaign is stuck in 'Sending'" |
| Recipient issues | "Campaign sent to wrong users" |
| SendGrid problems | "Emails not being delivered" |
| Variable mapping | "How do I personalize email content?" |
| Webhook debugging | "Open/click tracking not working" |
| Performance questions | "How long will this campaign take?" |

## Core Knowledge

### Campaign Lifecycle

```
Draft → Scheduled → Queued → Sending → Completed
                      │         │
                      │         └──► Paused (manual)
                      │         └──► Failed (error)
                      │
                      └──► Cancelled (manual)
```

**Status Definitions:**
- **Draft**: Being edited, not scheduled
- **Scheduled**: Has future send time, waiting
- **Queued**: Ready to send, worker will pick up
- **Sending**: Actively sending batches
- **Paused**: Manually paused, can resume
- **Completed**: All recipients processed
- **Failed**: Unrecoverable error occurred
- **Cancelled**: Manually cancelled before completion

### Recipient Materialization

When a campaign starts sending, recipients are "materialized" (copied from segment to campaign):

```
1. Segment query executed
2. Users fetched in batches (1000 at a time)
3. Deduplication by email (loyalty priority)
4. Opt-out filtering applied
5. Recipients inserted into campaign_recipients collection
6. total_emails count frozen (won't change)
```

**Important:** `total_emails` is set ONCE at send time. Even if the segment changes, the campaign uses the original recipients.

### Variable Mapping

Campaigns support dynamic personalization via variable mapping:

```typescript
interface VariableMapping {
  variable: string;      // Template placeholder (e.g., "firstName")
  fieldPaths: string[];  // User fields to try, in order
  fallback: string;      // Default if all fields empty
  separator?: string;    // For array fields (join separator)
}

// Example mapping
{
  variable: "firstName",
  fieldPaths: ["firstName", "name", "email"],
  fallback: "Valued Customer",
  separator: ""
}
```

The system tries each `fieldPath` in order, using `fallback` if all are empty.

### SendGrid Integration

Campaigns use SendGrid Dynamic Templates:

```typescript
// Sending structure
const msg = {
  to: recipient.email,
  from: { email: "no-reply@example.com", name: "Brand" },
  templateId: "d-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
  dynamicTemplateData: {
    firstName: "John",
    productName: "Widget Pro",
    // ... mapped variables
  },
  customArgs: {
    campaignId: "abc123",
    recipientId: "def456"
  }
};
```

**custom_args** are critical for webhook attribution - they identify which campaign/recipient each event belongs to.

### Batch Sending

Campaigns send in batches to respect rate limits:

```
Batch size: 500 recipients
Batch delay: 1 second between batches
Rate limit handling: 429 response → pause campaign
Progress: last_processed_offset tracks position
```

**Offset Tracking:** The `last_processed_offset` field enables pause/resume without duplicates. When paused, we record the offset. When resumed, we continue from that offset.

### Webhook Processing

SendGrid sends events via webhooks:

```typescript
interface SendGridEvent {
  event: 'delivered' | 'open' | 'click' | 'bounce' | 'dropped' | 'spam_report';
  email: string;
  timestamp: number;
  sg_event_id: string;      // Unique event ID (idempotency)
  sg_message_id: string;    // Unique message ID
  category?: string[];      // Contains campaignId
  url?: string;             // For click events
}
```

**Idempotency:** `sg_event_id` prevents duplicate processing. Events are stored with this ID as a unique key.

**Category Cache:** Campaign categories (used for attribution) are cached with 60s TTL and 1000 max entries to reduce DB lookups.

### Campaign Recipients Collection

```typescript
interface CampaignRecipient {
  campaignId: string;
  recipientId: string;      // nanoid
  email: string;
  userData: object;         // Snapshot of user data at send time
  status: 'pending' | 'sent' | 'delivered' | 'opened' | 'clicked' | 'bounced' | 'failed';
  sentAt?: Date;
  deliveredAt?: Date;
  openedAt?: Date;
  clickedAt?: Date;
  error?: string;
}
```

## Key Files

| File | Purpose |
|------|---------|
| `server/services/campaign-service.ts` | Core business logic (940 lines) |
| `server/services/campaign-worker.ts` | Async job processor (341 lines) |
| `server/services/campaign-scheduler.ts` | Scheduled campaign triggers |
| `server/services/sendgrid-service.ts` | SendGrid API wrapper |
| `server/routes/campaigns.ts` | REST API endpoints |
| `server/models/Campaign.ts` | Campaign Mongoose model |
| `server/models/CampaignRecipient.ts` | Recipient model |
| `shared/campaign-schema.ts` | Types & Zod validation |

## Patterns & Best Practices

### DO
- Test with a small segment before full send
- Use meaningful campaign names for attribution tracking
- Set `excludeOptouts: true` on campaign segments
- Monitor webhook processing logs for delivery issues
- Use `category` custom arg for proper attribution

### DON'T
- Don't edit a segment after campaign starts (recipients already materialized)
- Don't delete recipients during active send (breaks offset tracking)
- Don't resend to same recipients without clearing recipient list
- Don't ignore 429 rate limit responses (will get IP blocked)
- Don't use production SendGrid key for testing

## Common Gotchas

**Gotcha 1: Frozen recipient count**
`total_emails` is set when sending starts. Segment changes after this point won't affect the campaign. This is intentional - it ensures consistent delivery reporting.

**Gotcha 2: Loyalty user priority**
When deduplicating, loyalty users always win. If a newsletter user has different data than their loyalty profile, the loyalty data is used.

**Gotcha 3: Webhook attribution via category**
The `category` custom arg is how we match webhook events to campaigns. If missing, events can't be attributed and stats won't update.

**Gotcha 4: Pause doesn't stop current batch**
Pausing a campaign stops AFTER the current batch completes. A batch of 500 emails will finish before pause takes effect.

**Gotcha 5: SendGrid template caching**
SendGrid caches templates. After updating a template, wait 1-2 minutes before sending a campaign with it.

**Gotcha 6: Duplicate webhook events**
SendGrid may send the same event multiple times. The `sg_event_id` idempotency check prevents duplicate processing, but logs may show "duplicate event ignored" warnings.

## Quick Reference

```typescript
// Start a campaign programmatically
import { CampaignService } from './services/campaign-service';

const campaign = await CampaignService.create({
  name: "Summer Sale 2024",
  segmentId: "seg_abc123",
  templateId: "d-xxxxx",
  variableMappings: [
    { variable: "firstName", fieldPaths: ["firstName"], fallback: "Friend" }
  ],
  scheduledAt: new Date("2024-07-01T10:00:00Z")
});

// Change status
await CampaignService.updateStatus(campaign.id, 'queued');
```

```typescript
// Debug stuck campaign
const campaign = await Campaign.findById(campaignId);
console.log({
  status: campaign.status,
  totalEmails: campaign.total_emails,
  sentEmails: campaign.sent_emails,
  lastOffset: campaign.last_processed_offset,
  error: campaign.error
});

// Check recipient status distribution
const stats = await CampaignRecipient.aggregate([
  { $match: { campaignId } },
  { $group: { _id: "$status", count: { $sum: 1 } } }
]);
```

```typescript
// Manually resume a paused campaign
await Campaign.findByIdAndUpdate(campaignId, {
  status: 'queued',
  error: null
});
// Worker will pick it up on next tick
```

## Related Agents

- `/segment` - Create and manage campaign audiences
- `/email-builder` - Design email templates
- `/workflow` - For automated multi-step campaigns
- `/devops` - SendGrid configuration and monitoring
