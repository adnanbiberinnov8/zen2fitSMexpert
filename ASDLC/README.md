# ASDLC Framework

**AI-powered Software Development Life Cycle**

A comprehensive framework for integrating Claude Code into your development workflow via GitHub Actions, with specialized skills for each SDLC phase.

## 📖 **[→ Complete Setup Guide (SETUP.md)](./SETUP.md)**

**New to ASDLC?** Start with **[SETUP.md](./SETUP.md)** for detailed installation, configuration, and troubleshooting.

## 🎯 Overview

ASDLC transforms how teams build software by providing AI agents specialized for each development phase with **fully automated workflows** from issue to deployment.

### Automated Workflow

```
┌──────────────┐
│ Create Issue │
│   @claude    │
└──────┬───────┘
       │
       ▼
┌──────────────────┐
│ Claude Implements│
│   & Creates PR   │
└──────┬───────────┘
       │
       ▼
┌──────────────────┐
│ Review Agent     │
│ Auto-Reviews PR  │
└──────┬───────────┘
       │
   ┌───┴────┐
   │        │
   ▼        ▼
┌─────┐  ┌──────────┐
│ ❌  │  │ ✅ PASS  │
│FAIL │  │Auto-Merge│
└─────┘  └────┬─────┘
              │
              ▼
       ┌──────────────┐
       │ Close Issue  │
       │  as Complete │
       └──────────────┘
```

### SDLC Phases

```
┌─────────────┐   ┌─────────────┐   ┌─────────────┐   ┌─────────────┐
│ Requirements│ → │ Architecture│ → │Implementation│ → │   Review    │
│   Analyst   │   │  Architect  │   │  Implementer │   │  Reviewer   │
└─────────────┘   └─────────────┘   └─────────────┘   └─────────────┘
                                          ↓
┌─────────────┐   ┌─────────────┐   ┌─────────────┐
│   DevOps    │ ← │Documentation│ ← │   Testing   │
│  Engineer   │   │  Generator  │   │  Engineer   │
└─────────────┘   └─────────────┘   └─────────────┘
```

## 📦 What's Included

### Skills (10 specialized agents)
| Skill | Purpose |
|-------|---------|
| `asdlc-orchestrator` | Coordinates workflows, routes tasks |
| `requirements-analyst` | PRDs, user stories, BRSDs |
| `architect` | System design, ADRs, API specs |
| `ui-ux-designer` | Modern UI/UX design, slick interfaces |
| `code-implementer` | Feature development, bug fixes |
| `code-reviewer` | PR reviews, security audits |
| `database-engineer` | Schema migrations, preventing schema drift |
| `test-engineer` | Unit, integration, E2E tests |
| `doc-generator` | API docs, READMEs, changelogs |
| `context-manager` | Maintains CONTEXT.md, prevents reinvention |
| `devops-engineer` | CI/CD, deployment, infrastructure |

### Workflows (3 GitHub Actions)
- **`claude.yml`** - Main: Issue → Implementation → PR creation
- **`asdlc.yml`** - Auto-review & auto-fix for PRs
- **`auto-merge.yml`** - Automated PR merging and webhook notifications

**See [SETUP.md](./SETUP.md#workflow-files-setup) for detailed workflow configuration.**

### Plugins (MCP Servers)
- GitHub, Slack, Linear, Sentry integrations
- Database and filesystem access
- Browser automation for testing

### Templates
- `CLAUDE.md` - Project configuration template

## 🚀 Quick Start

### 1. Install Claude GitHub App

```bash
# In your terminal with Claude Code
claude
/install-github-app
```

### 2. Add Workflows to Your Repo

```bash
# Copy workflow files
mkdir -p .github/workflows
cp asdlc-framework/workflows/*.yml .github/workflows/
```

### 3. Configure Secrets

```bash
gh secret set ANTHROPIC_API_KEY --body "sk-ant-xxx"
```

### 4. Add CLAUDE.md to Your Repo

```bash
cp asdlc-framework/templates/CLAUDE.md ./CLAUDE.md
# Edit CLAUDE.md with your project specifics
```

### 5. Start Using!

```markdown
# In any issue or PR comment:
@claude implement this feature
@claude review this PR
@claude write tests for this
@claude update the documentation
```

## 🤖 Fully Automated Workflow (No Human in the Loop)

ASDLC provides a **zero-touch deployment pipeline** from issue creation to production:

### How It Works

1. **Create an Issue** with `@claude` in the title or body
   ```
   Title: @claude Add user authentication
   Body: Implement JWT-based authentication for the API
   ```

2. **Claude Implements** the feature automatically:
   - Analyzes requirements
   - Writes code following project conventions
   - Creates tests
   - Creates a PR with branch name `claude/issue-N-feature-name`
   - Links PR to issue with "Fixes #N"

3. **Review Agent** automatically reviews the PR:
   - Checks code correctness and logic
   - Security vulnerability scan (OWASP Top 10)
   - Performance analysis
   - Test coverage validation
   - If passing: Approves with `✅ APPROVED FOR MERGE`
   - If failing: Requests changes with detailed feedback

4. **Auto-Merge** on approval:
   - PR automatically merges to main
   - Branch automatically deleted
   - Issue automatically closed as completed

### Configuration Requirements

For automation to work, ensure:

✅ Branch names start with `claude/` (e.g., `claude/issue-123-add-feature`)
✅ PR descriptions include `Fixes #N` or `Closes #N`
✅ Review approval includes the marker `✅ APPROVED FOR MERGE`
✅ Repository settings allow auto-merge

### Workflow Files

```yaml
# .github/workflows/claude.yml
# Handles @claude mentions in issues, creates PRs

# .github/workflows/asdlc.yml
# Auto-reviews PRs from Claude with review agent

# .github/workflows/auto-merge.yml
# Merges approved PRs and closes linked issues
```

## 💬 Commands Reference

| Command | Action |
|---------|--------|
| `@claude triage` | Analyze and label issue |
| `@claude plan` | Create implementation plan |
| `@claude implement` | Code the solution |
| `@claude review` | Review PR changes |
| `@claude test` | Generate/run tests |
| `@claude document` | Update documentation |
| `@claude deploy` | Prepare deployment |

### Usage Examples

**Fully Automated (Recommended):**
```markdown
# In issue title or body:
@claude implement this feature
```
This triggers the full automated pipeline.

**Manual Review Override:**
```markdown
# In PR comment:
@claude review this PR
```
Manually request a review instead of waiting for auto-review.

## 📁 Directory Structure

```
asdlc-framework/
├── skills/
│   ├── asdlc-orchestrator/
│   │   └── SKILL.md
│   ├── requirements-analyst/
│   │   ├── SKILL.md
│   │   └── references/
│   │       └── brsd-template.md
│   ├── architect/
│   │   └── SKILL.md
│   ├── ui-ux-designer/
│   │   └── SKILL.md
│   ├── code-implementer/
│   │   └── SKILL.md
│   ├── code-reviewer/
│   │   └── SKILL.md
│   ├── database-engineer/
│   │   └── SKILL.md
│   ├── test-engineer/
│   │   └── SKILL.md
│   ├── doc-generator/
│   │   └── SKILL.md
│   ├── context-manager/
│   │   └── SKILL.md
│   └── devops-engineer/
│       └── SKILL.md
├── workflows/
│   ├── asdlc.yml
│   ├── docs-sync.yml
│   └── security-review.yml
├── plugins/
│   ├── mcp-config.json
│   └── README.md
├── templates/
│   └── CLAUDE.md
└── README.md
```

## 🔧 Critical Design Decisions

### Why Auto-Merge Accepts COMMENTED Reviews

**Problem:** GitHub prevents apps from approving their own PRs.

**Solution:** Auto-merge checks for `✅ APPROVED FOR MERGE` marker in review body instead of review state.

Since Claude creates PRs as `app/claude` and reviews as the same identity, it can only post COMMENTED reviews, not APPROVED reviews. The workflow accepts both states:

```yaml
if: |
  (github.event.review.state == 'approved' ||
   github.event.review.state == 'commented') &&
  contains(github.event.review.body, '✅ APPROVED FOR MERGE')
```

### Why Auto-Fix Runs Claude Directly

**Problem:** GitHub Actions security prevents workflows triggered by `GITHUB_TOKEN` from triggering other workflows.

**Solution:** Auto-fix directly invokes `claude-code-action` instead of posting `@claude` comment.

When auto-fix posted `@claude` using `GITHUB_TOKEN`, it wouldn't trigger `claude.yml`. The fix job now runs Claude directly:

```yaml
- name: Run Claude to fix issues
  uses: anthropics/claude-code-action@v1
  with:
    prompt: |
      Fix the issues in PR #${{ github.event.pull_request.number }}
```

### Why PR Creation Instructions Are Forceful

**Problem:** Claude tends to provide "Create PR" links instead of executing `gh pr create`.

**Solution:** Extremely explicit, forceful instructions in prompt:

```yaml
CRITICAL: You MUST run this command using the Bash tool.
DO NOT just provide a link.

gh pr create --base main --head <branch-name> ...

VERIFICATION: After creating PR, confirm the PR number.
```

**See [SETUP.md § Troubleshooting](./SETUP.md#troubleshooting) for complete details.**

---

## ⚙️ Configuration Options

### Workflow Customization

Edit `asdlc.yml` to customize:

```yaml
# Change model
model: claude-sonnet-4-20250514  # or claude-opus-4-5-20251101

# Adjust turn limits
claude_args: |
  --max-turns 25

# Modify allowed tools
--allowed-tools Bash(git:*) View GlobTool GrepTool
```

### MCP Plugins

Enable/disable plugins in `mcp-config.json`:

```json
{
  "mcpServers": {
    "github": { ... },
    "slack": { ... }  // Remove if not using Slack
  }
}
```

## 🛡️ Preventing Common Issues

### Schema Drift Prevention

**Problem:** Database schema gets out of sync with application code, causing runtime errors like "column does not exist" or "Failed to get [resource]".

**Solution:** Always follow the Database Schema Management workflow:

```bash
# 1. Update schema file
Edit server/db/schema.ts

# 2. Generate migration
npm run db:generate

# 3. Review and apply migration
npm run db:migrate

# 4. Commit schema + migration files together
git add server/db/schema.ts server/db/migrations/
git commit -m "feat: add new columns"
```

**Review Checklist:**
- [ ] Schema changes include migration files
- [ ] Migration SQL matches schema changes
- [ ] Code using new columns only runs after migration
- [ ] Migration files committed in PR

**See:** `ASDLC/skills/database-engineer/SKILL.md` for detailed guidelines

### Other Common Issues

**Missing Test Coverage:**
- Auto-review checks for test coverage
- Minimum 80% line coverage required
- Tests must be included in PR

**Security Vulnerabilities:**
- OWASP Top 10 checks in auto-review
- No secrets in code (use environment variables)
- Input validation on all endpoints

**Breaking Changes:**
- Backward compatibility checks in review
- API versioning for breaking changes
- Database migrations must be reversible

## 🔒 Security

- API keys stored in GitHub Secrets
- Minimal tool permissions by default
- Security review workflow for all PRs
- OWASP Top 10 checklist built-in
- Schema changes reviewed for data safety

## 📊 Metrics & Monitoring

Track ASDLC effectiveness:

- PR review turnaround time
- Issue triage accuracy
- Test coverage improvements
- Documentation freshness
- Security issues caught

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Submit a PR

## 📚 Resources

- [Claude Code Documentation](https://docs.anthropic.com/claude-code)
- [GitHub Actions Guide](https://code.claude.com/docs/en/github-actions)
- [MCP Protocol](https://modelcontextprotocol.io)

## License

MIT
