# 🎨 Design with AI - Jira Integration

This feature enables AI-powered design document generation for Jira tickets that contain "Design" in their title, leveraging Confluence as both a template provider and knowledge base.

## 🎯 Overview

"Design with AI" automatically generates comprehensive design documents by:

1. **Template Discovery** - Searches Confluence for existing design templates and document structures
2. **Knowledge Gathering** - Searches Confluence for domain-specific information related to the ticket
3. **AI Generation** - Combines ticket requirements, templates, and knowledge to create detailed design documents

## 🚀 How to Use

### Prerequisites

- ✅ Jira OAuth authentication configured with Confluence scopes:
  - `read:confluence-content.summary` - Read Confluence pages
  - `write:confluence-content` - Write Confluence content
- ✅ Jira ticket with "Design" in the title/summary
- ✅ Void chat available for AI interaction

### Access Methods

#### Method 1: Context Menu (Recommended)

1. Open the **Jira** view in VS Code sidebar
2. Navigate to any Jira issue that contains **"Design"** in the title
3. **Right-click** on the design issue
4. Select **"Design with AI"** from the context menu
5. The AI will analyze the ticket and generate a design document

#### Method 2: Command Palette

1. Press `Cmd+Shift+P` (Mac) or `Ctrl+Shift+P` (Windows/Linux)
2. Type: **"Mirai Jira: Design with AI"**
3. Enter the Jira issue key (e.g., `PROJ-123`)
4. View AI-generated design in the chat

## 🧠 How It Works

### Step-by-Step Process

```
1. Detect Design Issue (title contains "Design")
   ↓
2. Fetch Jira Ticket Details
   ↓
3. Search Confluence for Design Templates
   ↓
4. Search Confluence for Related Knowledge
   ↓
5. Generate Comprehensive AI Prompt
   ↓
6. Send to Void Chat for AI Processing
   ↓
7. AI Creates Professional Design Document
```

### Confluence Integration

#### Template Discovery
The system searches for design templates using these queries:
- `title~"design template" OR title~"system design"`
- `title~"architecture" AND (title~"template" OR title~"example")`
- `content~"design document template" AND type=page`
- `label="design-template" OR label="template"`

#### Knowledge Discovery
The system searches for related information using:
- **Ticket Title**: Key terms from the Jira ticket summary
- **Components**: Technical areas mentioned in the ticket
- **Labels**: Tags and categories from the ticket
- **Project Space**: Content from the same project space
- **Description Terms**: Important keywords from ticket description

### AI Prompt Structure

The generated prompt includes:

1. **Jira Ticket Context**
   - Issue summary, description, components
   - Priority, status, assignee information
   - Project details and labels

2. **Design Templates Found**
   - Template structures and formats
   - Proven patterns from existing designs
   - Organizational design standards

3. **Related Knowledge**
   - Domain-specific information
   - Existing architectural decisions
   - Requirements and constraints
   - Best practices and patterns

4. **Generation Instructions**
   - Comprehensive section requirements
   - Technical specification guidelines
   - Implementation planning structure
   - Testing and risk assessment needs

## 📋 Generated Design Document Sections

The AI creates design documents with these standard sections:

### 1. Executive Summary
- Brief overview of design requirements
- Key objectives and success criteria

### 2. Requirements Analysis
- Functional requirements from ticket
- Non-functional requirements
- Constraints and assumptions

### 3. System Architecture
- High-level architecture overview
- Component interactions
- Data flow descriptions

### 4. Technical Specifications
- Detailed technical requirements
- API specifications (if applicable)
- Database schema changes
- Integration points

### 5. Implementation Plan
- Development phases
- Task breakdown
- Dependencies and timeline

### 6. Testing Strategy
- Unit testing approach
- Integration testing plan
- User acceptance criteria

### 7. Risk Assessment
- Potential risks and mitigation
- Technical challenges
- External dependencies

### 8. Conclusion & Next Steps
- Summary of design approach
- Immediate next actions
- Long-term considerations

## 🎨 Conditional Visibility

The "Design with AI" option only appears for Jira issues that:
- ✅ Have **"Design"** in the title/summary (case-insensitive)
- ✅ Are accessible through the Jira tree view
- ✅ Have proper authentication configured

Regular issues will continue to show:
- 💬 "Discuss with AI"
- 🧮 "Estimate Work"
- 🔍 "Discover Repositories with AI"

Design issues will show **all four options** including "Design with AI".

## ⚙️ Configuration

### OAuth Scopes Required

Ensure your Atlassian OAuth app includes these Confluence scopes:

```javascript
// In oauth.config.js or environment variables
const scopes = [
  'read:jira-user',
  'read:jira-work',
  'write:jira-work',
  'read:confluence-content.summary',  // NEW: Read Confluence pages
  'write:confluence-content'          // NEW: Write Confluence content
];
```

### Confluence URL Detection

The system automatically detects Confluence URL by:
1. Taking the Jira base URL from configuration
2. Converting `/jira` to `/wiki` in the domain
3. Using Confluence REST API endpoints

Example:
- Jira URL: `https://company.atlassian.net/jira`
- Confluence URL: `https://company.atlassian.net/wiki/rest/api`

## 🔧 Troubleshooting

### Common Issues

**"Confluence integration not configured"**
- Verify OAuth scopes include Confluence permissions
- Check that Confluence is accessible with current token
- Ensure base URL configuration is correct

**"No design templates found"**
- This is normal - the system will use standard design structure
- Consider creating design templates in Confluence for better results
- Use labels like "design-template" to help discovery

**"Design with AI option not visible"**
- Ensure the Jira issue title contains "Design" (case-insensitive)
- Refresh the Jira tree view
- Check that the issue is properly loaded

**"Failed to search Confluence"**
- Verify OAuth token has Confluence permissions
- Check network connectivity to Confluence
- Ensure user has access to relevant Confluence spaces

### Debug Information

Enable debug logging by checking the VS Code Developer Console for:
- `[DesignService]` - Design generation logs
- `[Confluence]` - Confluence API interaction logs
- `[DesignService] Found X design templates` - Template discovery results
- `[DesignService] Found X relevant knowledge articles` - Knowledge search results

## 🎯 Best Practices

### For Better Template Discovery
1. **Create Design Templates** in Confluence with titles containing:
   - "Design Template"
   - "System Design"
   - "Architecture Template"

2. **Use Labels** on template pages:
   - `design-template`
   - `template`
   - `architecture`

3. **Organize Templates** in dedicated spaces or sections

### For Better Knowledge Discovery
1. **Use Descriptive Titles** in Confluence pages
2. **Tag Content** with relevant labels matching your Jira components
3. **Maintain Project Spaces** with technical documentation
4. **Include Requirements** and architectural decision documents

### For Better Design Generation
1. **Write Detailed Ticket Descriptions** with clear requirements
2. **Use Relevant Components** and labels in Jira tickets
3. **Reference Existing Documentation** in ticket descriptions
4. **Include Acceptance Criteria** in ticket descriptions

## 🔗 Integration Points

- **Jira API**: Ticket details and metadata
- **Confluence API**: Template and knowledge search
- **Void Chat**: AI-powered design generation
- **VS Code**: Context menu and command palette integration

## 📈 Future Enhancements

Potential future improvements:
- Direct Confluence page creation from generated designs
- Template recommendation based on project type
- Design document versioning and updates
- Integration with architecture decision records (ADRs)
- Custom template creation from successful designs



