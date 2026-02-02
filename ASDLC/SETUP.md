# ASDLC Setup Guide

Complete guide for setting up AI-powered Software Development Life Cycle automation in any GitHub repository.

## Table of Contents

1. [Overview](#overview)
2. [Prerequisites](#prerequisites)
3. [Quick Start](#quick-start)
4. [Workflow Files Setup](#workflow-files-setup)
5. [Secrets Configuration](#secrets-configuration)
6. [How It Works](#how-it-works)
7. [Troubleshooting](#troubleshooting)
8. [Advanced Configuration](#advanced-configuration)

---

## Overview

ASDLC provides fully automated GitHub issue-to-implementation-to-merge workflows powered by Claude Code. The system handles:

- **Issue → Implementation**: Claude automatically implements features from GitHub issues
- **Auto-Review**: Automated code review with schema drift detection and security checks
- **Auto-Fix**: Claude automatically fixes blocking issues found in reviews
- **Auto-Merge**: Automatic PR merging and issue closure on approval
- **Webhook Notifications**: Integration with external systems (n8n, Slack, etc.)

**Total automation time**: Typically 5-10 minutes from issue creation to merged PR.

---

## Prerequisites

### Required Tools
- GitHub repository with Actions enabled
- Anthropic API key or Claude Code OAuth token
- Git and GitHub CLI (`gh`) installed locally

### Required Permissions
GitHub Actions needs these permissions in workflow files:
```yaml
permissions:
  contents: write      # Create branches, commit files
  pull-requests: write # Create and manage PRs
  issues: write        # Close issues, add comments
  id-token: write      # Required for Claude Code action
  actions: read        # Optional: Read CI results
```

---

## Quick Start

### 1. Copy ASDLC to Your Project

```bash
# Copy the entire ASDLC folder to your project root
cp -r /path/to/ExpenseGo/ASDLC /your/project/ASDLC

# Copy workflow files
cp -r /path/to/ExpenseGo/.github/workflows/*.yml /your/project/.github/workflows/

# Copy CLAUDE.md (project instructions)
cp /path/to/ExpenseGo/CLAUDE.md /your/project/CLAUDE.md
```

### 2. Configure GitHub Secrets

Go to your repository → Settings → Secrets and variables → Actions → New repository secret:

```
CLAUDE_CODE_OAUTH_TOKEN - Your Claude Code OAuth token
```

**How to get Claude Code OAuth token:**
```bash
claude auth login
cat ~/.config/claude/config.json | jq -r '.oauth_token'
```

### 3. Customize CLAUDE.md

Edit `CLAUDE.md` to match your project:
- Project name and description
- Tech stack (replace Express/React with your stack)
- Database type (PostgreSQL, MongoDB, etc.)
- Code conventions
- Testing requirements
- Any project-specific rules

### 4. Test the Workflow

Create a test issue:
```bash
gh issue create --title "Test: Add console.log" --body "@claude Add a console.log('Test') to the main file"
```

Watch the automation:
1. Check Actions tab for workflow runs
2. PR should be created automatically
3. Auto-review should run
4. PR should merge (if approved) or auto-fix should trigger (if issues found)

---

## Workflow Files Setup

### File Structure

```
.github/workflows/
├── claude.yml       # Main: Issue → Implementation
├── asdlc.yml        # Auto-review & Auto-fix
└── auto-merge.yml   # Auto-merge on approval
```

### claude.yml - Main Workflow

**Triggers:**
- `issues: [opened, assigned]` - New issues with `@claude`
- `issue_comment: [created]` - Comments with `@claude`
- `pull_request_review_comment: [created]` - PR review comments with `@claude`

**What it does:**
1. Posts acknowledgment comment
2. Runs Claude Code to implement the feature
3. Claude creates branch, commits, and creates PR
4. Posts completion comment with PR link
5. Sends success/failure webhook notifications

**Key Configuration:**
```yaml
claude_args: |
  --max-turns 100
  --permission-mode bypassPermissions

prompt: |
  # User's request here

  CRITICAL: After implementation, YOU MUST EXECUTE:
  gh pr create --base main --head <branch-name> \
    --title "feat: <description>" \
    --body "Fixes #<issue-number>"
```

**Why the forceful PR creation prompt:**
Claude tends to provide "Create PR" links instead of executing the command. The explicit, forceful instructions ensure Claude actually runs `gh pr create`.

### asdlc.yml - Auto-Review & Auto-Fix

**Triggers:**
- `pull_request: [opened, synchronize, ready_for_review, reopened]` - PRs with branch prefix `claude/`

**Jobs:**

#### 1. auto-review
Reviews the PR focusing on:
- Schema drift prevention (database migrations)
- Security vulnerabilities (OWASP Top 10)
- Code correctness
- Performance concerns
- Test coverage

**Critical Instructions:**
```yaml
prompt: |
  ⚠️ GitHub does NOT allow apps to approve their own PRs

  Use EXACTLY these commands:

  1. If ready to merge:
     gh pr review <number> --comment --body "✅ APPROVED FOR MERGE

     [review details]

     Final Verdict: ✅ APPROVED - READY FOR MERGE"

  2. If blocking issues:
     gh pr review <number> --request-changes --body "❌ CHANGES REQUESTED

     [blocking issues]"
```

**Why `--comment` instead of `--approve`:**
GitHub prevents apps from approving their own PRs. Since Claude creates the PR as `app/claude` and reviews as the same identity, it can only post COMMENTED reviews. Auto-merge is configured to accept both `approved` and `commented` states.

#### 2. auto-fix
Runs if blocking issues are found in the review.

**Critical Change:**
The auto-fix job **directly runs Claude Code** instead of posting a `@claude` comment.

**Why:**
GitHub Actions has a security feature: workflows triggered by `GITHUB_TOKEN` cannot trigger other workflows (prevents infinite loops). When auto-fix posted `@claude` using `GITHUB_TOKEN`, it wouldn't trigger `claude.yml`.

**Solution:**
```yaml
- name: Run Claude to fix issues
  uses: anthropics/claude-code-action@v1
  with:
    claude_code_oauth_token: ${{ secrets.CLAUDE_CODE_OAUTH_TOKEN }}
    prompt: |
      Fix the issues identified in the review.

      1. Read review comments from PR #<number>
      2. Checkout branch: <branch-name>
      3. Fix ALL BLOCKING issues
      4. Commit and push to SAME branch
      5. Auto-review will run again automatically
```

### auto-merge.yml - Auto-Merge on Approval

**Triggers:**
- `pull_request_review: [submitted]`

**Conditions:**
```yaml
if: |
  (github.event.review.state == 'approved' ||
   github.event.review.state == 'commented') &&
  contains(github.event.review.body, '✅ APPROVED FOR MERGE') &&
  !contains(github.event.review.body, '❌ CHANGES REQUESTED')
```

**Why accept `commented` state:**
GitHub prevents apps from approving their own PRs, so Claude can only post `commented` reviews. The marker `✅ APPROVED FOR MERGE` in the review body indicates approval.

**What it does:**
1. Enables auto-merge with squash
2. Waits for merge completion
3. Extracts linked issue number from branch name or PR body
4. Closes the linked issue
5. Sends webhook notification with:
   - `issue_number`
   - `pr_number`
   - `repository`
   - `merged_at` timestamp
   - `labels` (URL-encoded)

---

## Secrets Configuration

### Required Secrets

#### CLAUDE_CODE_OAUTH_TOKEN
**Used by:** `claude.yml`, `asdlc.yml`

**How to get it:**
```bash
# 1. Install Claude Code CLI
npm install -g @anthropic-ai/claude-code

# 2. Login (opens browser for OAuth)
claude auth login

# 3. Extract token
cat ~/.config/claude/config.json | jq -r '.oauth_token'
```

**Why OAuth instead of API key:**
OAuth tokens provide:
- GitHub integration (read CI results, comment on PRs)
- No rate limits for Claude Code features
- Automatic token refresh

### Optional Secrets

#### ANTHROPIC_API_KEY (Alternative)
If you don't have OAuth, you can use API key instead:

In workflow files, replace:
```yaml
claude_code_oauth_token: ${{ secrets.CLAUDE_CODE_OAUTH_TOKEN }}
```

With:
```yaml
anthropic_api_key: ${{ secrets.ANTHROPIC_API_KEY }}
```

**Limitations:**
- Cannot read GitHub CI results
- Cannot post comments/reviews directly
- Subject to API rate limits

---

## How It Works

### Complete Flow Diagram

```
┌─────────────────────────────────────────────────────────────┐
│ 1. CREATE ISSUE with @claude mention                        │
│    gh issue create --title "..." --body "@claude ..."       │
└────────────────────┬────────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────────┐
│ 2. CLAUDE.YML TRIGGERS (issue_comment / issues events)      │
│    - Posts acknowledgment: "Task acknowledged!"             │
│    - Runs Claude Code with max 100 turns                    │
└────────────────────┬────────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────────┐
│ 3. CLAUDE IMPLEMENTS FEATURE                                 │
│    - Reads codebase, understands patterns                   │
│    - Creates branch: claude/issue-{N}-{description}         │
│    - Writes code, commits changes                           │
│    - EXECUTES: gh pr create --base main --head <branch>     │
│      (NOT just provides a link!)                            │
└────────────────────┬────────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────────┐
│ 4. PR CREATED → ASDLC.YML AUTO-REVIEW TRIGGERS              │
│    Trigger: pull_request event on claude/* branches         │
└────────────────────┬────────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────────┐
│ 5. AUTO-REVIEW ANALYZES CODE                                 │
│    Checks:                                                   │
│    ✓ Schema drift (migrations required?)                    │
│    ✓ Security (OWASP Top 10)                                │
│    ✓ Code quality, performance, tests                       │
│                                                              │
│    Posts review using:                                       │
│    gh pr review --comment --body "✅ APPROVED FOR MERGE..." │
│    OR                                                        │
│    gh pr review --request-changes --body "❌ CHANGES..."    │
└────────────────────┬────────────────────────────────────────┘
                     │
           ┌─────────┴─────────┐
           │                   │
           ▼                   ▼
    ┌─────────────┐    ┌──────────────┐
    │ ✅ APPROVED │    │ ❌ BLOCKING  │
    │ FOR MERGE   │    │ ISSUES FOUND │
    └──────┬──────┘    └──────┬───────┘
           │                   │
           │                   ▼
           │          ┌─────────────────────────────────────┐
           │          │ 6. AUTO-FIX TRIGGERS                │
           │          │    - Directly runs Claude Code      │
           │          │    - Checks out PR branch           │
           │          │    - Fixes blocking issues          │
           │          │    - Commits & pushes to same branch│
           │          └──────────┬──────────────────────────┘
           │                     │
           │                     ▼
           │          ┌─────────────────────────────────────┐
           │          │ 7. AUTO-REVIEW RUNS AGAIN           │
           │          │    (on new push to PR branch)       │
           │          └──────────┬──────────────────────────┘
           │                     │
           └─────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────────┐
│ 8. AUTO-MERGE.YML TRIGGERS                                   │
│    Trigger: pull_request_review [submitted] event           │
│    Condition: Review contains "✅ APPROVED FOR MERGE"       │
└────────────────────┬────────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────────┐
│ 9. MERGE & CLEANUP                                           │
│    - Enables auto-merge (squash)                            │
│    - PR merges to main                                       │
│    - Branch deleted automatically                           │
│    - Extracts issue number from branch/PR body              │
│    - Closes linked issue                                     │
│    - Posts: "✅ Completed and merged in PR #X"              │
└────────────────────┬────────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────────┐
│ 10. WEBHOOK NOTIFICATION                                     │
│     GET: https://your-webhook-url?                          │
│       issue_number=N&                                        │
│       pr_number=X&                                           │
│       repository=owner/repo&                                 │
│       merged_at=2026-01-04T10:00:00Z&                       │
│       labels=label1&labels=label2                           │
│                                                              │
│     Response: {"message":"Workflow was started"}            │
└─────────────────────────────────────────────────────────────┘
```

### Timing Breakdown (Typical)

| Step | Time | Description |
|------|------|-------------|
| Issue created | 0:00 | User creates issue with `@claude` |
| Acknowledgment | 0:05 | Workflow starts, posts comment |
| Implementation | 0:30-3:00 | Claude analyzes, codes, commits |
| PR creation | 3:00 | Claude executes `gh pr create` |
| Auto-review start | 3:05 | Review workflow triggers |
| Auto-review complete | 5:00-8:00 | Review analysis and posting |
| Auto-merge | 8:05 | Merge happens if approved |
| Issue closure | 8:10 | Issue closed, webhook sent |

**Total: 5-10 minutes** for simple features, 10-20 minutes for complex changes.

---

## Troubleshooting

### Issue #1: Claude Doesn't Create PR

**Symptom:** Claude implements the feature, creates branch, but doesn't execute `gh pr create`.

**Cause:** Claude interprets "create PR" as "provide instructions" rather than "execute command".

**Fix:** Ensure `claude.yml` has forceful instructions:
```yaml
prompt: |
  3. **Create Pull Request - YOU MUST EXECUTE THIS COMMAND:**

  CRITICAL: You MUST run this command using the Bash tool.
  DO NOT just provide a link.

  gh pr create --base main --head <branch-name> \
    --title "feat: <description>" \
    --body "Fixes #${{ github.event.issue.number }}"

  VERIFICATION: After creating PR, confirm the PR number.
```

**Verification:**
```bash
# Check workflow logs
gh run view <run-id> --log | grep "gh pr create"
```

Should show Claude actually executing the command, not just mentioning it.

---

### Issue #2: Auto-Merge Doesn't Trigger

**Symptom:** Review says "✅ APPROVED FOR MERGE" but PR doesn't merge.

**Common Causes:**

#### A. Review state is COMMENTED instead of APPROVED
**Reason:** GitHub prevents apps from approving their own PRs.

**Verify:**
```bash
gh pr view <number> --json reviews --jq '.reviews[] | {author: .author.login, state: .state}'
```

Should show:
```json
{"author":"claude","state":"COMMENTED"}
```

**Fix:** Ensure `auto-merge.yml` accepts COMMENTED reviews:
```yaml
if: |
  (github.event.review.state == 'approved' ||
   github.event.review.state == 'commented') &&
  contains(github.event.review.body, '✅ APPROVED FOR MERGE')
```

#### B. Missing approval marker in review body
**Verify:**
```bash
gh pr view <number> --json reviews --jq '.reviews[].body' | grep "APPROVED FOR MERGE"
```

**Fix:** Ensure `asdlc.yml` instructs Claude to include the marker:
```yaml
gh pr review --comment --body "✅ APPROVED FOR MERGE

[review details]

Final Verdict: ✅ APPROVED - READY FOR MERGE"
```

#### C. Branch protection rules blocking merge
**Verify:**
```bash
gh api repos/:owner/:repo/branches/main/protection
```

**Fix:** Either:
1. Disable branch protection for `app/github-actions` bot
2. Or configure required status checks to pass before merge

---

### Issue #3: Auto-Fix Doesn't Trigger

**Symptom:** Review finds blocking issues but Claude doesn't fix them.

**Cause:** Auto-fix posts `@claude` comment using `GITHUB_TOKEN`, which can't trigger workflows.

**Verify:**
Check `asdlc.yml` auto-fix step:
```yaml
- name: Trigger Claude to fix issues  # ❌ OLD WAY
  run: |
    gh pr comment ... --body "@claude Fix issues..."
```

**Fix:** Auto-fix must directly run Claude Code:
```yaml
- name: Run Claude to fix issues  # ✅ CORRECT WAY
  uses: anthropics/claude-code-action@v1
  with:
    claude_code_oauth_token: ${{ secrets.CLAUDE_CODE_OAUTH_TOKEN }}
    prompt: |
      Fix the issues in PR #${{ github.event.pull_request.number }}
```

---

### Issue #4: Webhook Not Received

**Symptom:** PR merges successfully but webhook doesn't trigger in n8n/Slack/etc.

**Verify webhook was sent:**
```bash
gh run view <auto-merge-run-id> --log | grep "webhook"
```

Should show:
```
Sending webhook notification...
Webhook response: {"message":"Workflow was started"}
HTTP status: 200
✅ Webhook notification sent successfully
```

**If webhook was sent (HTTP 200):**
Problem is on receiving end (n8n, Slack, etc.):
1. Check webhook URL is correct in `auto-merge.yml`
2. Verify webhook receiver is active
3. Check receiver's execution logs
4. Verify any filters/conditions in receiver workflow

**If webhook failed (HTTP 4xx/5xx):**
1. Check webhook URL is accessible
2. Verify authentication if required
3. Check rate limits on receiving end

**If no webhook attempt:**
1. Verify issue number was extracted from branch/PR
2. Check `auto-merge.yml` has webhook step
3. Ensure webhook step runs after issue closure

---

### Issue #5: Schema Drift Not Detected

**Symptom:** Code uses new database columns but migrations aren't checked.

**Verify auto-review checks schema:**
```bash
gh run view <review-run-id> --log | grep -i "schema"
```

**Fix:** Ensure `asdlc.yml` auto-review includes:
```yaml
prompt: |
  2. **Schema drift prevention** - CRITICAL CHECK:
     - If `server/db/schema.ts` changed, verify migrations exist
     - Check migration SQL matches schema changes
     - Ensure code runs AFTER migration
     - Verify migration files committed in PR

  SCHEMA DRIFT BLOCKING ISSUE:
  If schema.ts changed but NO migrations present,
  this is a BLOCKING issue - request changes.
```

---

### Issue #6: Too Many API Calls / Rate Limits

**Symptom:** Workflows fail with "API rate limit exceeded".

**Solutions:**

1. **Reduce max-turns:**
```yaml
claude_args: |
  --max-turns 50  # Instead of 100
```

2. **Use caching:**
```yaml
- name: Checkout repository
  uses: actions/checkout@v4
  with:
    fetch-depth: 1  # Shallow clone
```

3. **Optimize prompts:**
- Be more specific about what to implement
- Provide file paths instead of "find the file"
- Include relevant code snippets in issue description

---

## Advanced Configuration

### Custom Webhook Endpoints

To add webhooks for different events:

**Success webhook (when Claude completes task):**
In `claude.yml`:
```yaml
- name: Notify success webhook
  if: success() && steps.claude.conclusion == 'success'
  run: |
    curl -X GET "https://your-webhook.com?issue=${{ github.event.issue.number }}"
```

**Failure webhook (when Claude fails):**
In `claude.yml`:
```yaml
- name: Notify failure webhook
  if: failure() && steps.claude.conclusion == 'failure'
  run: |
    curl -X GET "https://your-webhook.com/failure?issue=${{ github.event.issue.number }}"
```

**Merge webhook (when PR merges):**
Already included in `auto-merge.yml` - customize URL and parameters as needed.

---

### Custom Review Criteria

Add project-specific checks to `asdlc.yml`:

```yaml
prompt: |
  Review this PR focusing on:
  1. Code correctness
  2. Schema drift prevention
  3. Security (OWASP Top 10)

  # ADD YOUR CUSTOM CHECKS:
  4. API versioning (all endpoints must include /v1/ or /v2/)
  5. Error handling (all async functions must have try/catch)
  6. Logging (all mutations must log to audit trail)
  7. Documentation (all public APIs must have JSDoc)
```

---

### Branch Naming Patterns

To customize branch naming, update `claude.yml` prompt:

```yaml
1. **Create branch** with name:
   claude/issue-${{ github.event.issue.number }}-YYYYMMDD-<short-desc>
```

Then update `auto-merge.yml` extraction regex:
```bash
ISSUE_NUM=$(echo "$BRANCH_NAME" | grep -oP 'issue-\K\d+')
```

---

### Multiple Base Branches

To support different base branches (develop, staging, main):

In `claude.yml`:
```yaml
gh pr create --base ${{ github.event.issue.labels[0].name || 'main' }} \
  --head <branch-name>
```

Label issues with:
- `main` → merge to main
- `develop` → merge to develop
- `staging` → merge to staging

---

### Custom Commit Messages

Add to `claude.yml` prompt:
```yaml
Commit message format:
<type>(<scope>): <description>

Types: feat, fix, docs, refactor, test, chore
Scope: component name
Example: feat(auth): add JWT token refresh

Always include:
🤖 Generated with [Claude Code](https://claude.com/claude-code)

Co-Authored-By: Claude Sonnet 4.5 <noreply@anthropic.com>
```

---

## Best Practices

### 1. Issue Descriptions

**Good:**
```markdown
@claude Add user profile page

Requirements:
- Display user avatar, name, email
- Edit button opens modal with form
- Save button validates and updates user
- Use existing UserService.updateUser() API
- Match design in designs/profile-page.png
```

**Bad:**
```markdown
@claude add profile page
```

**Why:** Specific requirements lead to better implementations with fewer review iterations.

---

### 2. CLAUDE.md Maintenance

Update `CLAUDE.md` whenever you:
- Add new architectural patterns
- Change database schema structure
- Add new required checks (e2e tests, etc.)
- Establish new coding conventions

**Treat CLAUDE.md as living documentation** - it's Claude's onboarding document.

---

### 3. Monitoring Workflows

Set up notifications for workflow failures:

```bash
# Watch for failed runs
gh run watch --repo owner/repo

# Get failure summary
gh run list --status failure --limit 10
```

---

### 4. Cost Management

Claude Code usage costs:
- Input tokens: $3 per million
- Output tokens: $15 per million

**Typical costs per issue:**
- Simple (console.log): ~$0.10
- Medium (new API endpoint): ~$0.50-$1.00
- Complex (file upload feature): ~$2.00-$5.00

**To reduce costs:**
1. Be specific in issue descriptions (fewer exploration turns)
2. Provide file paths and code references
3. Use `--max-turns 50` for simple tasks
4. Review and close unnecessary workflow runs early

---

## Migration Guide

### From Manual Development

**Before ASDLC:**
```
1. Create issue
2. Assign developer
3. Developer implements (2-8 hours)
4. Create PR manually
5. Code review (manual, 1-24 hours wait)
6. Address review comments (1-4 hours)
7. Second review
8. Manual merge
9. Manual issue closure

Total: 1-3 days
```

**With ASDLC:**
```
1. Create issue with @claude
2. Wait 5-10 minutes
3. PR merged, issue closed

Total: 5-10 minutes
```

---

### From Other CI/CD Tools

If you're using Jenkins, CircleCI, GitLab CI, etc.:

**ASDLC is complementary**, not a replacement:
- Keep your existing build/test pipelines
- ASDLC adds AI-powered implementation
- Auto-review checks code before it hits your CI

**Integration pattern:**
```
Issue → ASDLC (implement) → PR Created →
Your CI (build/test) → ASDLC Auto-Review →
Auto-Merge (if both pass) → Your CI (deploy)
```

---

## Version History

### v2.0.0 (2026-01-04)
- **BREAKING:** Auto-fix now runs Claude directly instead of posting comment
- **BREAKING:** Auto-merge accepts COMMENTED reviews (GitHub app limitation)
- Added: Progress tracking with `track_progress: true`
- Added: Success/failure webhook notifications
- Added: Completion comments with PR links
- Fixed: Schema drift detection in auto-review
- Fixed: False positive blocking issue detection
- Fixed: Username mismatch (claude vs claude[bot])
- Fixed: Missing git checkout in auto-fix job

### v1.0.0 (2025-12-XX)
- Initial release
- Basic issue → PR workflow
- Manual review and merge

---

## Support & Contributing

### Getting Help

1. **Check logs first:**
```bash
gh run list --limit 5
gh run view <run-id> --log
```

2. **Search issues:**
```bash
gh issue list --search "auto-merge" --state all
```

3. **File a bug:**
```bash
gh issue create --title "Bug: Auto-merge not triggering" \
  --body "**Workflow run:** <run-url>

**Expected:** PR should merge
**Actual:** PR stayed open
**Logs:** [paste relevant logs]"
```

### Contributing

Improvements to ASDLC workflows:
1. Test changes in a fork first
2. Document all new features in this SETUP.md
3. Update CLAUDE.md if behavior changes
4. Include before/after examples

---

## Appendix

### A. Complete Workflow File Reference

See workflow files in `.github/workflows/`:
- `claude.yml` - Main implementation workflow
- `asdlc.yml` - Auto-review and auto-fix
- `auto-merge.yml` - Merge and webhook notifications

### B. Environment Variables

Available in all workflow jobs:
- `GITHUB_TOKEN` - GitHub API token (auto-provided)
- `GITHUB_REPOSITORY` - Format: `owner/repo`
- `GITHUB_ACTOR` - User who triggered workflow
- `GITHUB_RUN_ID` - Workflow run ID
- `GITHUB_RUN_NUMBER` - Sequential run number
- `CLAUDE_PROJECT_DIR` - Project root directory (Claude Code)

### C. GitHub Actions Limitations

**Known limitations:**
1. Apps cannot approve their own PRs → Use COMMENTED reviews with markers
2. GITHUB_TOKEN can't trigger workflows → Auto-fix runs Claude directly
3. Workflow runs count against included minutes
4. Maximum 6-hour runtime per job
5. Maximum 72-hour workflow runtime

### D. CLAUDE.md Template

Complete template in `ASDLC/templates/CLAUDE.md`.

Essential sections:
- **Project Overview** - What the project does
- **Quick Commands** - dev, build, test commands
- **Architecture** - Directory structure
- **Code Conventions** - Naming, style, git commits
- **Testing Requirements** - Coverage thresholds
- **Database** - Schema management workflow
- **ASDLC Integration** - How automation works

### E. Skill Guidelines

All ASDLC skills are in `ASDLC/skills/`:
- `code-reviewer/` - Code review guidelines
- `database-engineer/` - Schema change workflow
- `requirements-analyst/` - Issue analysis
- `test-engineer/` - Testing standards
- `ui-ux-designer/` - Design guidelines

Reference in prompts:
```yaml
prompt: |
  Use the code-reviewer and database-engineer skill guidelines.
```

---

## Quick Reference Card

### Create Issue
```bash
gh issue create --title "feat: Add X" --body "@claude Implement X by doing Y"
```

### Monitor Progress
```bash
gh run watch  # Live tail
gh run list --limit 5  # Recent runs
gh run view <id> --log  # Full logs
```

### Check PR Status
```bash
gh pr list --state open
gh pr view <number>
gh pr checks <number>  # CI status
```

### Manual Intervention
```bash
# If auto-fix fails, comment on PR:
gh pr comment <number> --body "@claude Fix the remaining issues"

# Or checkout and fix manually:
git checkout claude/issue-<N>-<desc>
# ... make fixes ...
git push
# Auto-review runs again automatically
```

### Cleanup
```bash
# Close stale PRs
gh pr close <number>

# Delete branch
git push origin --delete claude/issue-<N>-<desc>

# Cancel running workflow
gh run cancel <run-id>
```

---

**End of Setup Guide**

For questions or issues, refer to the [Troubleshooting](#troubleshooting) section or file a GitHub issue.
