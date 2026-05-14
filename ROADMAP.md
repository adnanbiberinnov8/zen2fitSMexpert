# Roadmap — Social Media Expert

Living document. Reorder, prune, or rescope as we learn. Each phase has explicit success criteria so we know when to call it done.

## Vision

Enterprise-grade AI social media post generator: brand-consistent images that follow the brandbook, captions that match brand voice, and a tight iteration loop so users can refine to perfection in seconds. Instagram-first; multi-platform later.

## Status (2026-05-14)

| Phase | Status |
|---|---|
| 0 — Foundation (Chunk 1) | ✅ Done — `feat/image-quality` |
| 1 — Quick wins + live audit | 🔜 Next |
| 2 — Brandbook visual schema | 🔮 Planned |
| 3 — Image prompt builder + LLM intent rewriter | 🔮 Planned |
| 4 — fal.ai service redesign | 🔮 Planned |
| 5 — Series consistency | 🔮 Planned |
| 6 — Quality validation loop | 🔮 Planned |
| 7 — Iteration UX | 🔮 Planned |
| 8 — Hashtag intelligence | 🔮 Planned |
| 9 — Multi-platform publishing | ⏸ Deferred |
| 10 — CDP cleanup | ⏸ Deferred |

**Sequencing rationale:** image quality is the user's #1 priority. Schema (Phase 2) and prompt builder (Phase 3) are foundational; nothing downstream works well without them. Iteration UX (Phase 7) comes AFTER quality because no point iterating fast on bad outputs. Hashtags and multi-platform are independent surfaces that can run later in parallel.

---

## Phase 0 — Foundation (DONE)

Shipped on `feat/image-quality` (`30d3e62`):

- Single-source `contentToneSchema` (no more enum drift across skills)
- Cleaned ~13 chatty/leaky `console.log` statements
- Rejected stories at `/api/instagram/schedule` + defensive scheduler guard
- Added init log for the existing daily Instagram token refresh job
- Documented why brandbook is intentionally injected in two separate Anthropic calls
- Hid CDP UI surface (Sidebar + App.tsx routes); `/` redirects to `/social-media`

---

## Phase 1 — Quick Wins + Live Audit (1 day)

**Goal:** ship visible improvements before architecture work starts. Validate audit findings against real outputs.

**Deliverables:**
- Pass `tone` parameter into image prompt (currently silently dropped — `social-media-agent.ts:194,196`)
- Pass `gender` to model selection on social posts (only email does this — `social-media-agent.ts:219, 294, 367, 532`)
- Strip markdown formatting (`**`, `##`) before sending visual direction to fal.ai
- Resolve multiple `is_active=true` brandbook rows in DB + harden `getActiveBrandbook` to enforce single-active
- **Live browser audit together:** generate 10 varied posts (post / story / carousel, with/without face, with/without explicit imagePrompt). Document outputs with screenshots. Validate or revise the audit's priorities.

**Success criteria:**
- Visible tonal difference in generated images between `luxurious` and `playful` for same topic
- Gender-appropriate model auto-picked for social posts
- No leaked `**Photography Style:**` markdown tokens in fal.ai prompts
- Exactly one row with `is_active=true` in `brandbook` table; constraint or service guard prevents duplicates
- Audit findings re-prioritized based on what we saw

---

## Phase 2 — Brandbook Visual Schema (2–3 days)

**Goal:** replace markdown-soup visual identity with typed structured data. Foundation for everything downstream.

**Deliverables:**
- Schema migration on `brandbookTable`:
  - `visualIdentity jsonb` — `{ photographyStyle, lighting, mood, subjects, lensLanguage, palette: [{name, hex, role}], composition: { square, portrait, story, landscape }, doList, dontList }`
  - `styleReferenceImages jsonb` — array of approved hero shot URLs
  - `productAssets jsonb` — per-SKU reference URLs (`{ sku, name, imageUrl }[]`)
- Migration script: lift existing Visual Direction from `agent_configs.creative-director.instructions` into structured fields
- Brandbook UI: structured form editor (color pickers, dropdowns, image uploaders) — no more markdown prose
- Service: `brandbookService.getVisualIdentity()` returns typed object
- Delete the regex extraction in `social-media-agent.ts:32` and `fal-ai-service.ts:49`

**Success criteria:**
- Brandbook UI shows typed fields, not a markdown text area
- `visualIdentity.palette` contains real hex values, validated
- Old regex code removed, no callers left
- Existing posts still generate without code changes (back-compat tested)

---

## Phase 3 — Image Prompt Builder + LLM Intent Rewriter (3–4 days)

**Goal:** stop concatenating raw strings. Single typed function builds every image prompt. Add an LLM pass that converts marketing intent → cinematographic prompt.

**Deliverables:**
- New service: `server/services/image-prompt-builder.ts`
  - `buildImagePrompt({ intent, platform, format, brandbook, references, tone }) → { prompt, negatives, referenceImageUrl, styleAnchorUrl, seed }`
- LLM "intent rewriter" pass:
  - Anthropic call: raw `topic` + structured brandbook + platform → cinematographic prompt (subject, setting, lighting, mood, composition, lens language)
  - Replaces inline `Social media ${platform} post about ${topic}` interpolation at `social-media-agent.ts:213`
- Negatives properly separated from positives
- All callers route through builder: `social-media-agent.ts` (3 skills), `creative-director-agent.ts`, `ai-images.ts` routes

**Success criteria:**
- No more inline string concatenation for image prompts in any call site
- Generated prompts are structured and human-readable (logged for inspection)
- A/B test: builder-generated vs old-style on 10 same briefs → builder wins majority of side-by-sides

---

## Phase 4 — fal.ai Service Redesign (2 days)

**Goal:** explicit modes, real reference handling, seed control, proper error surfacing.

**Deliverables:**
- Replace `useEdit` boolean with explicit `mode: 'generate' | 'edit-face' | 'edit-product' | 'style-anchored'`
- Add `seed`, `styleAnchorUrl`, `negativePrompt` parameters to all generation entry points
- Per-image timeout drop: 5 min → 90 s (Nano Banana finishes ~15 s typical)
- Stop swallowing carousel per-slide failures: mark post `partial`, surface in UI, allow retry-failed
- Right-model routing: lifestyle photo / product hero / illustration / UI mockup → different fal.ai paths
- Persist seed on `generatedImagesTable` for reproducibility

**Success criteria:**
- Same seed → visually similar regeneration (manual eyeball test)
- Carousel partial failures are visible to the user, not silently dropped
- Product photos preserve identity (manual test with one real product)
- 90% of single-image generations return in <30 s

---

## Phase 5 — Series Consistency (2 days)

**Goal:** multi-image sets share visual identity. Single biggest visible quality lever.

**Deliverables:**
- New columns on `socialMediaPostsTable` and `generatedImagesTable`: `series_id`, `seed`, `style_anchor_url`
- Carousels: first slide = anchor; subsequent slides reference anchor via fal.ai image-to-image (sequential, not parallel)
- Multi-platform fanouts (`AIChat.tsx:316-352`): same seed + anchor across IG / TikTok / LinkedIn variants
- Progress UI for sequential carousel generation (slower but coherent)

**Success criteria:**
- A 5-slide carousel looks like one campaign, not 5 strangers (manual eyeball)
- Multi-platform variants of same brief are recognizable as the same brand moment

---

## Phase 6 — Quality Validation Loop (2–3 days)

**Goal:** never silently ship bad images. Vision-based check with auto-retry.

**Deliverables:**
- Post-generation Anthropic vision call: `{ image_url, requested_intent, brand_palette }`
- Scoring (0–100) on: subject presence, unwanted-text presence, palette adherence, brand-fit
- Auto-retry once if score < 60 OR text artifacts detected
- New `qa_report jsonb` column on `generatedImagesTable`
- Simple metrics view: success rate, retry rate, common failure modes

**Success criteria:**
- <5% of shipped images contain unwanted text artifacts (measured over 100+ generations)
- QA score visible per post in UI
- Aggregate metrics trend visible week-over-week

---

## Phase 7 — Iteration UX (3–4 days)

**Goal:** tight feedback loop so users iterate to perfection in seconds. Originally Chunk 2 in the first plan; comes after quality is solid.

**Deliverables:**
- Real-time job notification: SSE or short-poll on `system_jobs`; chat bubble updates in place when job finishes (no more "tracking in Jobs page" then silence)
- A/B variant generation: 3 variants per brief by default, side-by-side chooser, "keep this one" action
- Regenerate-with-feedback: per-post-tile menu — "regenerate caption / image / both with feedback: ___"
- Image versioning: history preserved on `generatedImagesTable`, never overwritten

**Success criteria:**
- User knows generation completed within 2 s of fal.ai returning
- 3 variants generated in roughly the same wall time as 1 used to take (parallel)
- "Make it more luxurious" produces a measurably different second take

---

## Phase 8 — Hashtag Intelligence (2–3 days, phased)

**Goal:** stop guessing hashtags from vibes.

**8A — Brand bank:**
- New `hashtagBank` table per-brand (`{ brandId, tag, category, isApproved }`)
- UI in Brandbook to add/remove brand-approved tags
- Caption-gen prompt seeded with the bank

**8B — Real signal:**
- Integrate hashtag ranking (Display Purposes / RiteTag / IG autocomplete scrape)
- Annotate bank with volume tiers (popular / niche / branded)

**8C — Performance loop (deferred until post volume):**
- Ingest Instagram Insights for published posts
- Learn which tags drove reach; decay older data

**Success criteria:**
- Hashtags chosen from real list, not LLM hallucination
- Brand-specific tags always present in output
- After 30+ published posts, reach-by-tag metric available

---

## Phase 9 — Multi-Platform Publishing (deferred)

**Goal:** TikTok / LinkedIn / X / Facebook publishing alongside Instagram. Don't start until Phase 6 is solid — image quality should be brand-consistent across platforms first.

**Deliverables:**
- `IPublisher` interface abstraction
- Generic `scheduledPostsTable` (currently IG-only via `instagramConnectionId NOT NULL`)
- Per-platform OAuth flows + connection tables
- Per-platform publishing implementations

**Success criteria:**
- Same brief → posts on 4 platforms with one click
- Per-platform format adaptation (cover image cropping, caption length, etc.)

---

## Phase 10 — CDP Cleanup (deferred)

**Goal:** delete the dead code we hid in Phase 0.

**Deliverables:**
- Remove pages: Dashboard, Segments, Campaigns, Workflows, etc.
- Remove backend routes that no client uses
- Stop schedulers we don't need (campaign, segment recalc, pixel queue, abandoned cart)
- Drop unused DB tables (after exporting just-in-case backup)
- Remove unused services + dependencies

**Why deferred:** Email Builder + brandbook still use some of this surface. Removing too early risks breakage. Wait until image-quality work is solid and we know what's truly unused.

---

## Open Decisions

| Question | When to decide |
|---|---|
| Phase 2: drop existing brandbook rows or migrate? (3 rows in DB, 1 active) | Before starting Phase 2 |
| Phase 3: which Anthropic model for intent rewriter? Sonnet 4.5 (fast) vs Opus 4.7 (better) | Before starting Phase 3 |
| Phase 6: vision check ~doubles per-generation cost. Acceptable? | Before starting Phase 6 |
| Phase 7: 3 A/B variants = 3× fal.ai cost. Cap, or per-brand setting? | Before starting Phase 7 |
| Phase 9: when does IG-only actually start hurting users? | Defer until users complain |
| Phase 10: how aggressive on deletion? | After Phase 6 |

---

## Out of Scope

- Migration off Replit/Railway (infra stable, not a quality lever)
- Email-builder major redesign (kept for cross-channel reuse; not the primary surface)
- New auth providers (current passport-local + Replit OIDC works)
- Mobile app (web-first for now)

---

## Branch Strategy

- `main` — released, stable
- `feat/image-quality` — current foundation + Phase 1+ work lands here
- `backup/pre-image-quality-refactor` — d2208ee snapshot, rollback safety net
- New feature branches per phase if work overlaps (e.g. `feat/brandbook-schema` for Phase 2)
- PR each phase against `main` once success criteria met
