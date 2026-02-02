#!/bin/bash
# ASDLC Framework Setup Script
# Run this in your repository root to set up ASDLC

set -e

echo "🚀 ASDLC Framework Setup"
echo "========================"

# Check prerequisites
check_prerequisites() {
    echo "📋 Checking prerequisites..."
    
    if ! command -v gh &> /dev/null; then
        echo "❌ GitHub CLI (gh) is required. Install from: https://cli.github.com"
        exit 1
    fi
    
    if ! gh auth status &> /dev/null; then
        echo "❌ Not authenticated with GitHub CLI. Run: gh auth login"
        exit 1
    fi
    
    echo "✅ Prerequisites satisfied"
}

# Create workflow directory
setup_workflows() {
    echo "📁 Setting up workflows..."
    
    mkdir -p .github/workflows
    
    # Copy workflow files
    SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
    FRAMEWORK_DIR="$(dirname "$SCRIPT_DIR")"
    
    cp "$FRAMEWORK_DIR/workflows/"*.yml .github/workflows/
    
    echo "✅ Workflows copied to .github/workflows/"
}

# Set up secrets
setup_secrets() {
    echo "🔐 Setting up secrets..."
    
    read -p "Enter your Anthropic API key: " -s API_KEY
    echo
    
    if [ -n "$API_KEY" ]; then
        gh secret set ANTHROPIC_API_KEY --body "$API_KEY"
        echo "✅ ANTHROPIC_API_KEY secret set"
    else
        echo "⚠️  Skipped - you'll need to set ANTHROPIC_API_KEY manually"
    fi
}

# Create CLAUDE.md
setup_claude_md() {
    echo "📄 Setting up CLAUDE.md..."
    
    if [ -f "CLAUDE.md" ]; then
        read -p "CLAUDE.md already exists. Overwrite? (y/N): " OVERWRITE
        if [ "$OVERWRITE" != "y" ] && [ "$OVERWRITE" != "Y" ]; then
            echo "⚠️  Skipped CLAUDE.md"
            return
        fi
    fi
    
    SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
    FRAMEWORK_DIR="$(dirname "$SCRIPT_DIR")"
    
    cp "$FRAMEWORK_DIR/templates/CLAUDE.md" ./CLAUDE.md
    echo "✅ CLAUDE.md created - customize it for your project!"
}

# Create issue templates
setup_issue_templates() {
    echo "📝 Setting up issue templates..."
    
    mkdir -p .github/ISSUE_TEMPLATE
    
    cat > .github/ISSUE_TEMPLATE/feature-request.yml << 'EOF'
name: Feature Request
description: Request a new feature (Claude can help implement)
labels: ["enhancement"]
body:
  - type: textarea
    id: description
    attributes:
      label: Feature Description
      description: What would you like to see?
    validations:
      required: true
  - type: textarea
    id: acceptance
    attributes:
      label: Acceptance Criteria
      description: How will we know when it's done?
      placeholder: |
        - [ ] Criterion 1
        - [ ] Criterion 2
  - type: dropdown
    id: complexity
    attributes:
      label: Estimated Complexity
      options:
        - Small (< 1 day)
        - Medium (1-3 days)
        - Large (3-5 days)
        - Extra Large (> 5 days)
  - type: checkboxes
    id: claude-assist
    attributes:
      label: AI Assistance
      options:
        - label: I'd like @claude to help implement this
EOF

    cat > .github/ISSUE_TEMPLATE/bug-report.yml << 'EOF'
name: Bug Report
description: Report a bug (Claude can help fix)
labels: ["bug"]
body:
  - type: textarea
    id: description
    attributes:
      label: Bug Description
      description: What went wrong?
    validations:
      required: true
  - type: textarea
    id: steps
    attributes:
      label: Steps to Reproduce
      placeholder: |
        1. Go to...
        2. Click on...
        3. See error
  - type: textarea
    id: expected
    attributes:
      label: Expected Behavior
      description: What should have happened?
  - type: textarea
    id: logs
    attributes:
      label: Error Logs
      render: shell
  - type: checkboxes
    id: claude-assist
    attributes:
      label: AI Assistance
      options:
        - label: I'd like @claude to help fix this
EOF

    echo "✅ Issue templates created"
}

# Main
main() {
    check_prerequisites
    setup_workflows
    setup_secrets
    setup_claude_md
    setup_issue_templates
    
    echo ""
    echo "🎉 ASDLC Framework setup complete!"
    echo ""
    echo "Next steps:"
    echo "1. Customize CLAUDE.md for your project"
    echo "2. Install Claude GitHub App: claude then /install-github-app"
    echo "3. Create an issue or PR and mention @claude"
    echo ""
    echo "Documentation: https://docs.anthropic.com/claude-code/github-actions"
}

main
