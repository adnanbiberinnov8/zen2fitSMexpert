# CDP Agent Orchestration System

> Specialized AI agents for the Customer Data Platform project

This directory contains 10 specialized agents organized into two categories:
- **CDP Domain Experts** (6 agents) - Deep knowledge of CDP-specific features
- **Development Agents** (4 agents) - General development workflow support

## Quick Reference

### CDP Domain Experts

| Command | Agent | Use For |
|---------|-------|---------|
| `/segment` | [segmentation-expert](domain/segmentation-expert.md) | Rule logic, AND/OR operators, MongoDB queries, performance |
| `/campaign` | [campaign-expert](domain/campaign-expert.md) | Campaign lifecycle, SendGrid, recipients, webhooks |
| `/workflow` | [workflow-expert](domain/workflow-expert.md) | Automation triggers, 60-min grace period, message scheduling |
| `/email-builder` | [email-builder-expert](domain/email-builder-expert.md) | Template modules, styles, UTM parameters, image uploads |
| `/pipeline` | [data-pipeline-expert](domain/data-pipeline-expert.md) | User generation, Sitefinity sync, enrichment jobs |
| `/design` | [design-expert](domain/design-expert.md) | Premium Navy theme, shadcn/ui, Tailwind patterns |

### Development Agents

| Command | Agent | Use For |
|---------|-------|---------|
| `/backend` | [backend-agent](development/backend-agent.md) | Express routes, Mongoose models, services, APIs |
| `/frontend` | [frontend-agent](development/frontend-agent.md) | React components, TanStack Query, UI development |
| `/dev` | [developer-agent](development/developer-agent.md) | Full-stack features, debugging, code quality |
| `/devops` | [devops-agent](development/devops-agent.md) | Deployment, environment config, scheduled jobs |

## When to Use Which Agent

### Decision Tree

```
What are you working on?
│
├─► Segmentation / Rules / User queries
│   └─► /segment
│
├─► Email campaigns / SendGrid / Recipients
│   └─► /campaign
│
├─► Automated workflows / Triggers / Grace periods
│   └─► /workflow
│
├─► Email templates / Modules / Styles
│   └─► /email-builder
│
├─► User data / Sitefinity / Scheduled jobs
│   └─► /pipeline
│
├─► Colors / Typography / UI components
│   └─► /design
│
├─► Backend code only
│   └─► /backend
│
├─► Frontend code only
│   └─► /frontend
│
├─► Full-stack feature / General development
│   └─► /dev
│
└─► Deployment / Environment / Monitoring
    └─► /devops
```

### Common Scenarios

| Scenario | Agent |
|----------|-------|
| "Why isn't my segment returning users?" | `/segment` |
| "Campaign stuck in 'Sending' status" | `/campaign` |
| "Users not entering workflow" | `/workflow` |
| "Email template not rendering correctly" | `/email-builder` |
| "User data not syncing from Sitefinity" | `/pipeline` |
| "How do I style this component?" | `/design` |
| "Add new API endpoint" | `/backend` |
| "Create new page component" | `/frontend` |
| "Implement new feature end-to-end" | `/dev` |
| "Set up environment variable" | `/devops` |

## How Agents Work Together

### Campaign Creation Flow
1. `/segment` - Build the audience rules
2. `/email-builder` - Create the email template
3. `/campaign` - Configure and send the campaign

### Workflow Creation Flow
1. `/segment` - Define entry segment criteria
2. `/email-builder` - Create email templates for each step
3. `/workflow` - Set up automation with triggers and timing

### Feature Development Flow
1. `/design` - Understand visual requirements
2. `/backend` - Build API and services
3. `/frontend` - Implement UI components
4. `/dev` - Integration and debugging

## Agent Capabilities

All agents have access to:
- **Read** - Read files from the codebase
- **Grep** - Search for code patterns
- **Glob** - Find files by pattern
- **Bash** - Run shell commands
- **Edit** - Modify existing files
- **Write** - Create new files

## Best Practices

1. **Be specific** - Tell the agent exactly what you're trying to accomplish
2. **Provide context** - Share error messages, file paths, or code snippets
3. **One domain at a time** - Use the most specific agent for your task
4. **Chain agents** - For complex tasks, use multiple agents in sequence

## Directory Structure

```
agents/
├── README.md                    # This file
├── domain/                      # CDP domain experts
│   ├── segmentation-expert.md
│   ├── campaign-expert.md
│   ├── workflow-expert.md
│   ├── email-builder-expert.md
│   ├── data-pipeline-expert.md
│   └── design-expert.md
└── development/                 # Development workflow agents
    ├── backend-agent.md
    ├── frontend-agent.md
    ├── developer-agent.md
    └── devops-agent.md
```

## Relationship with ASDLC

The ASDLC framework in `/ASDLC/` is designed for **GitHub Actions automation** (issue-to-PR pipeline). These agents in `/agents/` are for **interactive Claude Code sessions**.

They serve different purposes:
- **ASDLC**: Automated CI/CD workflows triggered by GitHub events
- **Agents**: Interactive development assistance during coding sessions
