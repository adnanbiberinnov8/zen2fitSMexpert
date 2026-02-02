# ASDLC Plugins

This directory contains MCP (Model Context Protocol) server configurations for extending Claude Code's capabilities in the ASDLC workflow.

## Available Plugins

### Core Integrations

| Plugin | Purpose | Required Secrets |
|--------|---------|------------------|
| **github** | Repo, issues, PRs management | `GITHUB_TOKEN` |
| **filesystem** | Local code access | None |
| **postgres** | Database operations | `DATABASE_URL` |

### Communication

| Plugin | Purpose | Required Secrets |
|--------|---------|------------------|
| **slack** | Team notifications | `SLACK_BOT_TOKEN`, `SLACK_TEAM_ID` |

### Project Management

| Plugin | Purpose | Required Secrets |
|--------|---------|------------------|
| **clickup** | Task management sync | `CLICKUP_API_KEY`, `CLICKUP_TEAM_ID`, `CLICKUP_LICENSE_KEY` |

### Monitoring

| Plugin | Purpose | Required Secrets |
|--------|---------|------------------|
| **sentry** | Error tracking | `SENTRY_AUTH_TOKEN`, `SENTRY_ORG` |

### Testing

| Plugin | Purpose | Required Secrets |
|--------|---------|------------------|
| **puppeteer** | Browser automation | None |

## Setup

### 1. Install MCP Servers

```bash
# Install all MCP servers globally
npm install -g @modelcontextprotocol/server-github
npm install -g @modelcontextprotocol/server-filesystem
npm install -g @modelcontextprotocol/server-postgres
npm install -g @modelcontextprotocol/server-slack
npm install -g @taazkareem/clickup-mcp-server
npm install -g mcp-server-sentry
npm install -g @modelcontextprotocol/server-puppeteer
```

### 2. Configure Secrets

Add required secrets to your GitHub repository:

```bash
# Using GitHub CLI
gh secret set GITHUB_TOKEN --body "your-github-pat"
gh secret set SLACK_BOT_TOKEN --body "xoxb-your-token"
gh secret set CLICKUP_API_KEY --body "pk_xxx"
gh secret set CLICKUP_TEAM_ID --body "12345678"
gh secret set CLICKUP_LICENSE_KEY --body "your-license-key"
gh secret set SENTRY_AUTH_TOKEN --body "sntrys_xxx"
```

### 3. Use in Workflows

Reference MCP config in GitHub Actions:

```yaml
- name: Run Claude with MCP
  uses: anthropics/claude-code-action@v1
  with:
    anthropic_api_key: ${{ secrets.ANTHROPIC_API_KEY }}
    mcp_config: .github/mcp-config.json
```

### 4. Use Locally with Claude Code

```bash
# Copy config to Claude Code directory
cp plugins/mcp-config.json ~/.claude/mcp-config.json

# Or specify in project
claude --mcp-config plugins/mcp-config.json
```

## Custom MCP Servers

You can add custom MCP servers for your specific needs:

```json
{
  "mcpServers": {
    "custom-api": {
      "command": "node",
      "args": ["./scripts/custom-mcp-server.js"],
      "env": {
        "API_KEY": "${CUSTOM_API_KEY}"
      }
    }
  }
}
```

## Plugin Usage by ASDLC Phase

| Phase | Plugins Used |
|-------|--------------|
| Requirements | github, clickup, slack |
| Architecture | github, filesystem |
| Implementation | github, filesystem, postgres |
| Review | github, sentry |
| Testing | github, puppeteer, postgres |
| Documentation | github, filesystem |
| DevOps | github, slack, sentry |
