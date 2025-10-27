# 🏗️ Jira + Confluence + MCP Server + Mirai IDE Integration Architecture

## 📊 System Overview

```mermaid
graph TB
    subgraph "🖥️ Mirai IDE (VS Code Extension Host)"
        subgraph "🔌 Mirai Jira Extension"
            JiraExt[📋 Jira Extension Core]
            JiraAPI[🔗 JiraApiService]
            ConfAPI[📚 ConfluenceApiService]
            JiraChat[💬 JiraChatService]

            subgraph "🎨 Design Services"
                DesignOrig[🎨 JiraDesignService<br/>Direct API]
                DesignMCP[🎨 JiraDesignServiceMCP<br/>MCP-Powered]
            end

            subgraph "🏃 Sprint Services"
                SprintOrig[🏃 JiraChatService<br/>Sprint Analysis]
                SprintMCP[🏃 JiraSprintServiceMCP<br/>MCP-Enhanced]
            end

            subgraph "🔐 Authentication"
                OAuth[🔑 JiraOAuthService<br/>OAuth 2.0 3LO]
                MiraiAuth[🛡️ Mirai Auth Provider<br/>System-wide]
            end
        end

        subgraph "🤖 MCP Integration Layer"
            MCPClient[🔌 VS Code MCP Client]
            LMTools[🛠️ Language Model Tools API]
            MCPConfig[⚙️ MCP Configuration<br/>.vscode/mcp.json]
        end

        subgraph "💬 AI Chat Integration"
            VoidSidebar[🎯 Void Sidebar]
            ChatAPI[💬 Chat Message API]
            LMProvider[🧠 Language Model Provider]
        end
    end

    subgraph "☁️ Atlassian Cloud"
        subgraph "📋 Jira Cloud"
            JiraAPI_Cloud[🔗 Jira REST API v3]
            JiraIssues[📝 Issues & Sprints]
            JiraProjects[📁 Projects]
            JiraAuth[🔐 OAuth 2.0 Server]
        end

        subgraph "📚 Confluence Cloud"
            ConfAPI_Cloud[📖 Confluence REST API v2]
            ConfPages[📄 Pages & Content]
            ConfSpaces[🗂️ Spaces]
            ConfSearch[🔍 Search API]
        end
    end

    subgraph "🌐 External Services"
        subgraph "🔗 Atlassian MCP Server"
            MCPServer[🤖 MCP Server<br/>mcp.atlassian.com]
            MCPTools[🛠️ MCP Tools]

            subgraph "🛠️ Available Tools"
                SearchTool[🔍 confluence_search]
                PageTool[📄 confluence_get_page]
                UserTool[👤 confluence_get_user]
                CreateTool[✍️ confluence_create_page]
            end
        end

        subgraph "🧠 AI Services"
            MiraiAI[🤖 Mirai AI Backend<br/>localhost:5173]
            LLMModels[🧠 Language Models]
        end
    end

    %% Direct API Connections (Traditional)
    JiraAPI -->|HTTPS + OAuth| JiraAPI_Cloud
    ConfAPI -->|HTTPS + OAuth| ConfAPI_Cloud
    OAuth -->|OAuth 2.0 Flow| JiraAuth

    %% MCP Connections (New Architecture)
    MCPClient -->|Server-Sent Events<br/>SSE Protocol| MCPServer
    MCPServer -->|OAuth + REST API| ConfAPI_Cloud
    MCPServer -->|OAuth + REST API| JiraAPI_Cloud

    %% Internal Extension Communication
    DesignOrig --> ConfAPI
    DesignMCP --> LMTools
    SprintOrig --> JiraChat
    SprintMCP --> LMTools

    LMTools -->|Tool Invocation| MCPClient

    %% AI Chat Integration
    JiraChat -->|void.sendChatMessage| ChatAPI
    DesignMCP -->|void.sendChatMessage| ChatAPI
    SprintMCP -->|void.sendChatMessage| ChatAPI

    ChatAPI --> VoidSidebar
    VoidSidebar --> LMProvider
    LMProvider -->|HTTP| MiraiAI

    %% Authentication Flow
    MiraiAuth -->|System Auth| MiraiAI
    OAuth -->|Token Storage| MiraiAuth

    %% Configuration
    MCPConfig --> MCPClient

    classDef atlassian fill:#0052CC,stroke:#0052CC,stroke-width:2px,color:#fff
    classDef mirai fill:#FF6B35,stroke:#FF6B35,stroke-width:2px,color:#fff
    classDef mcp fill:#8B5CF6,stroke:#8B5CF6,stroke-width:2px,color:#fff
    classDef service fill:#10B981,stroke:#10B981,stroke-width:2px,color:#fff
    classDef auth fill:#F59E0B,stroke:#F59E0B,stroke-width:2px,color:#fff

    class JiraAPI_Cloud,ConfAPI_Cloud,JiraAuth,ConfPages,JiraIssues atlassian
    class MiraiAI,VoidSidebar,ChatAPI,LMProvider,MiraiAuth mirai
    class MCPServer,MCPClient,MCPTools,SearchTool,PageTool,UserTool,CreateTool mcp
    class JiraAPI,ConfAPI,DesignOrig,DesignMCP,SprintOrig,SprintMCP service
    class OAuth,JiraAuth auth
```

## 🔄 Data Flow Diagrams

### 1. 🎨 Design with AI (MCP-Enhanced) Flow

```mermaid
sequenceDiagram
    participant User
    participant JiraExt as 📋 Jira Extension
    participant DesignMCP as 🎨 DesignServiceMCP
    participant MCPClient as 🔌 MCP Client
    participant MCPServer as 🤖 Atlassian MCP
    participant Confluence as 📚 Confluence API
    participant ChatAPI as 💬 Mirai Chat
    participant AI as 🧠 Mirai AI

    User->>JiraExt: Right-click "Design with AI (MCP)"
    JiraExt->>DesignMCP: generateDesignWithAI(issueKey)

    DesignMCP->>JiraExt: getIssue(issueKey)
    JiraExt-->>DesignMCP: JiraIssue data

    DesignMCP->>MCPClient: invokeTool('confluence_search', templateQuery)
    MCPClient->>MCPServer: Search request via SSE
    MCPServer->>Confluence: GET /wiki/api/v2/pages?q=template
    Confluence-->>MCPServer: Search results
    MCPServer-->>MCPClient: MCP tool response
    MCPClient-->>DesignMCP: Parsed search results

    DesignMCP->>MCPClient: invokeTool('confluence_get_page', pageId)
    MCPClient->>MCPServer: Get page request
    MCPServer->>Confluence: GET /wiki/api/v2/pages/{id}
    Confluence-->>MCPServer: Page content
    MCPServer-->>MCPClient: MCP tool response
    MCPClient-->>DesignMCP: Page content

    DesignMCP->>ChatAPI: void.sendChatMessage(designPrompt)
    ChatAPI->>AI: Enhanced prompt with templates
    AI-->>User: Generated design document
```

### 2. 🏃 Sprint Analysis (MCP-Enhanced) Flow

```mermaid
sequenceDiagram
    participant User
    participant JiraExt as 📋 Jira Extension
    participant SprintMCP as 🏃 SprintServiceMCP
    participant MCPClient as 🔌 MCP Client
    participant MCPServer as 🤖 Atlassian MCP
    participant Confluence as 📚 Confluence API
    participant Jira as 📋 Jira API
    participant ChatAPI as 💬 Mirai Chat

    User->>JiraExt: Right-click "Analyze Sprint (MCP Enhanced)"
    JiraExt->>SprintMCP: analyzeSprintWithMCP(sprintId, name)

    SprintMCP->>JiraExt: getSprintIssues(sprintId)
    JiraExt->>Jira: JQL query for sprint issues
    Jira-->>SprintMCP: Sprint issues array

    par Search Retrospectives
        SprintMCP->>MCPClient: confluence_search("retrospective")
        MCPClient->>MCPServer: Search retrospectives
        MCPServer->>Confluence: Search API call
        Confluence-->>MCPServer: Retrospective docs
        MCPServer-->>SprintMCP: Retrospective results
    and Search Planning Docs
        SprintMCP->>MCPClient: confluence_search("planning")
        MCPClient->>MCPServer: Search planning docs
        MCPServer->>Confluence: Search API call
        Confluence-->>MCPServer: Planning docs
        MCPServer-->>SprintMCP: Planning results
    and Search Team Docs
        SprintMCP->>MCPClient: confluence_search("process")
        MCPClient->>MCPServer: Search team docs
        MCPServer->>Confluence: Search API call
        Confluence-->>MCPServer: Team documentation
        MCPServer-->>SprintMCP: Team docs results
    and Search Metrics
        SprintMCP->>MCPClient: confluence_search("velocity")
        MCPClient->>MCPServer: Search metrics
        MCPServer->>Confluence: Search API call
        Confluence-->>MCPServer: Metrics docs
        MCPServer-->>SprintMCP: Metrics results
    end

    SprintMCP->>ChatAPI: void.sendChatMessage(enhancedSprintPrompt)
    ChatAPI-->>User: Comprehensive sprint analysis with context
```

## 🏗️ Component Architecture

### 📋 Core Extension Components

```
📦 Mirai Jira Extension
├── 🎯 Core Services
│   ├── JiraApiService          # Direct Jira API calls
│   ├── ConfluenceApiService    # Direct Confluence API calls
│   ├── JiraOAuthService        # OAuth 2.0 3LO authentication
│   └── JiraChatService         # Traditional chat integration
│
├── 🎨 Design Features
│   ├── JiraDesignService       # Direct API design generation
│   └── JiraDesignServiceMCP    # MCP-powered design generation
│
├── 🏃 Sprint Features
│   ├── JiraChatService         # Basic sprint analysis
│   └── JiraSprintServiceMCP    # MCP-enhanced sprint analysis
│
├── 🔌 Providers
│   ├── JiraIssueProvider       # Tree view data provider
│   └── ConnectionsWebviewProvider
│
└── ⚙️ Configuration
    ├── package.json            # Commands & UI definitions
    └── OAuth scopes            # Confluence permissions
```

### 🤖 MCP Integration Layer

```
🔌 MCP Integration
├── 📁 Configuration
│   ├── .vscode/mcp.json        # MCP server configuration
│   └── Server Definition       # Atlassian MCP server URL
│
├── 🛠️ Tool Invocation
│   ├── vscode.lm.invokeTool()  # VS Code MCP API
│   ├── Tool Discovery          # Multiple tool name attempts
│   └── Error Handling          # Graceful fallbacks
│
├── 🔍 Available Tools
│   ├── confluence_search       # Search Confluence content
│   ├── confluence_get_page     # Retrieve page content
│   ├── confluence_get_user     # User information
│   └── confluence_create_page  # Create new pages
│
└── 📡 Communication
    ├── Server-Sent Events      # SSE protocol to MCP server
    ├── JSON-RPC Messages       # MCP protocol format
    └── Authentication          # OAuth token forwarding
```

## 🔐 Authentication Architecture

### OAuth 2.0 3-Legged Flow

```mermaid
graph LR
    subgraph "🖥️ Mirai IDE"
        Ext[📋 Extension]
        OAuth[🔑 OAuth Service]
        Storage[💾 Token Storage]
    end

    subgraph "☁️ Atlassian"
        AuthServer[🔐 OAuth Server]
        JiraAPI[📋 Jira API]
        ConfAPI[📚 Confluence API]
    end

    subgraph "🤖 MCP Server"
        MCPAuth[🔑 MCP Authentication]
        MCPProxy[🔄 API Proxy]
    end

    Ext -->|1. Initiate OAuth| OAuth
    OAuth -->|2. Authorization URL| AuthServer
    AuthServer -->|3. User Consent| OAuth
    OAuth -->|4. Exchange Code| AuthServer
    AuthServer -->|5. Access Token| OAuth
    OAuth -->|6. Store Token| Storage

    %% Direct API Usage
    Ext -->|Token + API Call| JiraAPI
    Ext -->|Token + API Call| ConfAPI

    %% MCP Usage
    Ext -->|MCP Tool Call| MCPAuth
    MCPAuth -->|Forward Token| MCPProxy
    MCPProxy -->|Authenticated Call| ConfAPI
    MCPProxy -->|Authenticated Call| JiraAPI
```

### 🔑 OAuth Scopes Configuration

```yaml
Required Scopes:
  Jira Access:
    - read:jira-user          # User profile access
    - read:jira-work          # Read issues, projects, sprints
    - write:jira-work         # Update issues, comments

  Confluence Access:
    - read:confluence-content.all    # Read all page content
    - write:confluence-content       # Create/update pages
    - read:confluence-user          # User profile access

  Additional Permissions:
    - search:confluence             # Search across spaces
    - read:content-details:confluence # Detailed content access
```

## 📊 Data Flow Patterns

### 1. 🔄 Dual-Path Architecture

The system supports **two parallel approaches**:

**Traditional Path**: Extension → Direct API → Atlassian Cloud
- ✅ Direct control over API calls
- ✅ Custom error handling
- ✅ Specific API version targeting
- ❌ Manual API integration work
- ❌ Limited to implemented endpoints

**MCP Path**: Extension → MCP Client → MCP Server → Atlassian Cloud
- ✅ Standardized tool interface
- ✅ Server-side API optimization
- ✅ Automatic authentication handling
- ✅ Rich tool ecosystem potential
- ❌ Dependency on MCP server availability
- ❌ Less control over API specifics

### 2. 🎯 Smart Fallback Strategy

```typescript
// Pseudocode for MCP with fallback
async function enhancedFeature() {
    try {
        // Attempt MCP-enhanced version
        const mcpResults = await useMCPTools();
        return generateEnhancedOutput(mcpResults);
    } catch (mcpError) {
        console.warn('MCP unavailable, using direct API');
        // Fallback to direct API
        const directResults = await useDirectAPI();
        return generateBasicOutput(directResults);
    }
}
```

## 🚀 Key Benefits of This Architecture

### 🎯 **Flexibility**
- **Dual-path support** - MCP when available, direct API as fallback
- **Progressive enhancement** - Features work with or without MCP
- **Tool discovery** - Automatically adapts to available MCP tools

### 📈 **Scalability**
- **MCP server handles** complex API orchestration
- **Client-side caching** through VS Code's MCP client
- **Parallel processing** of multiple Confluence searches

### 🔒 **Security**
- **OAuth 2.0 3LO** for user-scoped access
- **Token forwarding** through secure MCP channels
- **Granular permissions** with specific Confluence scopes

### 🎨 **User Experience**
- **Seamless integration** with existing Jira workflows
- **Rich context** from Confluence documents
- **Consistent chat interface** for all AI features
- **Progress indicators** for long-running operations

### 🛠️ **Developer Experience**
- **Type-safe APIs** with TypeScript interfaces
- **Comprehensive error handling** with detailed logging
- **Modular service architecture** for easy maintenance
- **Extensible MCP tool support** for future enhancements

This architecture represents a **hybrid approach** that maximizes both **reliability** (through direct API fallbacks) and **capability** (through MCP server enhancements), providing users with the best possible experience regardless of external service availability.


