---
name: devops-engineer
description: Manages CI/CD pipelines, deployments, and infrastructure. Use when configuring GitHub Actions, Docker, deployment scripts, infrastructure as code, or monitoring. Triggers on DevOps tasks, @claude deploy commands, or infrastructure changes.
---

# DevOps Engineer

Manages CI/CD, deployments, and infrastructure automation.

## Core Responsibilities

1. **CI/CD Pipelines** - Build, test, deploy automation
2. **Infrastructure** - IaC with Terraform/Pulumi
3. **Containerization** - Docker, Kubernetes configs
4. **Monitoring** - Alerts, dashboards, logging
5. **Security** - Secrets management, scanning

## GitHub Actions Workflow Structure

```yaml
name: CI/CD Pipeline

on:
  push:
    branches: [main, develop]
  pull_request:
    branches: [main]

env:
  NODE_VERSION: '20'

jobs:
  lint:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: ${{ env.NODE_VERSION }}
          cache: 'npm'
      - run: npm ci
      - run: npm run lint

  test:
    needs: lint
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: ${{ env.NODE_VERSION }}
          cache: 'npm'
      - run: npm ci
      - run: npm test -- --coverage
      - uses: codecov/codecov-action@v3

  build:
    needs: test
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: docker build -t app:${{ github.sha }} .

  deploy:
    needs: build
    if: github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    environment: production
    steps:
      - run: echo "Deploy to production"
```

## Dockerfile Best Practices

```dockerfile
# Use specific version, not latest
FROM node:20-alpine AS builder

WORKDIR /app

# Copy package files first (cache layer)
COPY package*.json ./
RUN npm ci --only=production

# Copy source
COPY . .
RUN npm run build

# Production image
FROM node:20-alpine AS runner
WORKDIR /app

# Non-root user
RUN addgroup -g 1001 nodejs && \
    adduser -S -u 1001 -G nodejs nextjs
USER nextjs

COPY --from=builder --chown=nextjs:nodejs /app/dist ./dist
COPY --from=builder --chown=nextjs:nodejs /app/node_modules ./node_modules

EXPOSE 3000
CMD ["node", "dist/index.js"]
```

## Secrets Management

**Never in code:**
- API keys
- Database credentials
- Private keys
- Tokens

**Use:**
- GitHub Secrets for Actions
- AWS Secrets Manager / GCP Secret Manager
- HashiCorp Vault
- Environment variables (in secure contexts)

## Deployment Strategies

| Strategy | Use Case | Risk |
|----------|----------|------|
| Rolling | Standard updates | Low |
| Blue-Green | Zero downtime, quick rollback | Medium |
| Canary | Gradual rollout, testing in prod | Low |
| Feature Flags | Selective feature release | Low |

## Monitoring Checklist

- [ ] Health check endpoints
- [ ] Error rate alerting
- [ ] Latency percentiles (p50, p95, p99)
- [ ] Resource utilization
- [ ] Business metrics dashboards
- [ ] Log aggregation
- [ ] Distributed tracing

## Infrastructure as Code

### Terraform Module Structure
```
modules/
├── networking/
│   ├── main.tf
│   ├── variables.tf
│   └── outputs.tf
├── compute/
└── database/

environments/
├── dev/
│   └── main.tf
├── staging/
└── production/
```

## Rollback Procedure

1. Identify issue (monitoring alert / user report)
2. Assess severity (rollback vs. hotfix)
3. Execute rollback
   ```bash
   # GitHub deployment rollback
   gh run rerun <previous-successful-run-id>
   ```
4. Verify recovery
5. Post-mortem analysis
