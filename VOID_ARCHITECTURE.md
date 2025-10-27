# Void/Mirai Editor - Complete Architecture Documentation

**Version:** 1.4.9 (Release 0044)
**Based on:** VSCode OSS Fork
**Purpose:** Open-source AI-powered code editor (Cursor alternative)

---

## Table of Contents

1. [Executive Overview](#executive-overview)
2. [High-Level Architecture](#high-level-architecture)
3. [Repository Structure](#repository-structure)
4. [Core AI Architecture](#core-ai-architecture)
5. [Process Architecture](#process-architecture)
6. [AI Message Flow](#ai-message-flow)
7. [Service Architecture](#service-architecture)
8. [Extension System](#extension-system)
9. [Build System](#build-system)
10. [Key Components Deep Dive](#key-components-deep-dive)

---

## Executive Overview

Void (branded as "Mirai") is a production-grade, open-source AI code editor built as a fork of Microsoft's VSCode. It provides:

- 🤖 **Multi-Provider AI Integration**: OpenAI, Anthropic, Google, Mistral, Groq, Ollama, and more
- 🛠️ **AI Tool Calling**: File operations, code search, terminal commands, Git integration
- ⚡ **Smart Code Editing**: Fast Apply (search/replace) and Slow Apply (full rewrites)
- 🔌 **MCP Support**: Model Context Protocol for extensibility
- 🎯 **Vector DB Integration**: Semantic code search and context retrieval
- 💬 **Multi-threaded Chat**: Conversation management with full context

**Key Metrics:**
- 📊 1M+ lines of code
- 🔧 70+ workbench services
- 🤖 100+ supported AI models
- 🌐 10+ AI providers
- 📦 100+ built-in extensions
- 🔤 60+ programming languages

---

## High-Level Architecture

```mermaid
graph TB
    subgraph "Void/Mirai Editor"
        subgraph "VSCode Foundation"
            A[Monaco Editor] --> B[Workbench Shell]
            B --> C[Platform Services]
            C --> D[Base Utilities]
        end

        subgraph "AI Layer"
            E[Void Contrib] --> F[AI Services]
            F --> G[LLM Integration]
            G --> H[Tool System]
        end

        subgraph "Extensions"
            I[Built-in Extensions]
            J[Language Features]
            K[Mirai Extensions]
        end

        B -.-> E
        E --> I
    end

    subgraph "External Services"
        L[OpenAI]
        M[Anthropic]
        N[Google AI]
        O[Ollama Local]
        P[MCP Servers]
    end

    G --> L
    G --> M
    G --> N
    G --> O
    H --> P

    style E fill:#ff6b6b
    style F fill:#ff6b6b
    style G fill:#ff6b6b
    style H fill:#ff6b6b
```

---

## Repository Structure

```mermaid
graph LR
    subgraph "Repository Root"
        A[/src/vs/] --> B[base/]
        A --> C[platform/]
        A --> D[editor/]
        A --> E[workbench/]

        E --> F[browser/]
        E --> G[services/]
        E --> H[contrib/]

        H --> I[void/]
        H --> J[files/]
        H --> K[terminal/]
        H --> L[debug/]

        I --> M[browser/]
        I --> N[common/]
        I --> O[electron-main/]

        ROOT[/] --> P[extensions/]
        ROOT --> Q[build/]
        ROOT --> R[cli/]
        ROOT --> S[test/]
    end

    style I fill:#4ecdc4
    style M fill:#ffe66d
    style N fill:#ffe66d
    style O fill:#ffe66d
```

### Directory Breakdown

| Path | Purpose | Files |
|------|---------|-------|
| `/src/vs/base/` | Foundation utilities, DOM helpers, async primitives | 464 files |
| `/src/vs/platform/` | Cross-platform services (file system, IPC, telemetry) | 635 files |
| `/src/vs/editor/` | Monaco Editor core | 1,130 files |
| `/src/vs/workbench/` | Application shell and features | 2,988 files |
| `/src/vs/workbench/contrib/void/` | **🎯 Void AI features** | 150+ files |
| `/src/vs/workbench/services/` | Workbench-level services | 624 files |
| `/extensions/` | Built-in and custom extensions | 100+ extensions |
| `/build/` | Build system and tooling | 200+ files |
| `/cli/` | Rust-based CLI | 67 Rust files |

---

## Core AI Architecture

```mermaid
graph TB
    subgraph "Void AI System (/src/vs/workbench/contrib/void/)"
        subgraph "Browser Process (UI)"
            A1[sidebarPane.ts<br/>Chat Interface]
            A2[editCodeService.ts<br/>Code Editing]
            A3[autocompleteService.ts<br/>AI Completions]
            A4[toolsService.ts<br/>Tool Orchestrator]
            A5[chatThreadService.ts<br/>Conversation Manager]
            A6[React Components<br/>UI Layer]
        end

        subgraph "Common (Shared)"
            B1[sendLLMMessageService.ts<br/>LLM Abstraction]
            B2[modelCapabilities.ts<br/>100+ Model Configs]
            B3[toolsServiceTypes.ts<br/>Tool Definitions]
            B4[mcpService.ts<br/>MCP Integration]
            B5[voidSettingsService.ts<br/>Settings Manager]
            B6[prompts.ts<br/>System Prompts]
        end

        subgraph "Electron Main (Node.js)"
            C1[sendLLMMessage.ts<br/>Provider Implementations]
            C2[mcpChannel.ts<br/>MCP IPC Channel]
            C3[voidSCMMainService.ts<br/>Git Integration]
        end
    end

    A1 --> A5
    A5 --> B1
    A2 --> B1
    A3 --> B1
    A4 --> B3
    B1 --> C1
    A4 --> C2
    B4 --> C2

    C1 --> D[AI Providers<br/>OpenAI, Anthropic, etc.]
    C2 --> E[MCP Servers<br/>External Tools]

    A6 -.-> A1
    A6 -.-> A2

    style A1 fill:#ff6b6b
    style A2 fill:#ff6b6b
    style A4 fill:#ff6b6b
    style B1 fill:#4ecdc4
    style B2 fill:#4ecdc4
    style C1 fill:#95e1d3
```

### Key Components

#### 1. Browser Process Components

| Component | File | Responsibility |
|-----------|------|----------------|
| **Sidebar** | `sidebarPane.ts` | Main chat interface, thread management |
| **Code Editor** | `editCodeService.ts` | Fast/Slow Apply, diff visualization |
| **Autocomplete** | `autocompleteService.ts` | AI-powered code completion |
| **Tools** | `toolsService.ts` | Tool execution orchestration |
| **Threads** | `chatThreadService.ts` | Multi-conversation management |
| **UI** | `react/` | React components (Sidebar, Settings, etc.) |

#### 2. Common (Shared) Components

| Component | File | Responsibility |
|-----------|------|----------------|
| **LLM Service** | `sendLLMMessageService.ts` | Unified LLM interface |
| **Model DB** | `modelCapabilities.ts` | Model configurations (1,675 lines) |
| **Tools Types** | `toolsServiceTypes.ts` | Tool type definitions |
| **MCP Service** | `mcpService.ts` | Model Context Protocol |
| **Settings** | `voidSettingsService.ts` | Configuration management |
| **Prompts** | `prompts.ts` | System prompts (1,083 lines) |

#### 3. Electron Main Components

| Component | File | Responsibility |
|-----------|------|----------------|
| **LLM Impl** | `sendLLMMessage.ts` | Provider SDK integrations |
| **MCP Channel** | `mcpChannel.ts` | IPC for MCP servers |
| **SCM** | `voidSCMMainService.ts` | Source control operations |

---

## Process Architecture

```mermaid
graph TB
    subgraph "Electron Application"
        subgraph "Main Process (Node.js)"
            M1[sendLLMMessage.ts<br/>LLM API Calls]
            M2[mcpChannel.ts<br/>MCP Servers]
            M3[File System Access<br/>Native Operations]
            M4[Terminal Execution]
            M5[Git Operations]
        end

        subgraph "IPC Channel (Electron)"
            IPC[ProxyResolver Pattern<br/>Type-Safe IPC]
        end

        subgraph "Renderer Process (Chromium)"
            R1[Monaco Editor<br/>Code Editing]
            R2[Workbench UI<br/>Sidebar, Panels]
            R3[React Components<br/>Chat Interface]
            R4[Services Layer<br/>Business Logic]
            R5[No Node.js Access<br/>Security Sandbox]
        end
    end

    subgraph "External APIs"
        E1[OpenAI API]
        E2[Anthropic API]
        E3[Google AI API]
        E4[Ollama Local]
    end

    R4 -->|Request| IPC
    IPC -->|Forward| M1
    M1 -->|Response| IPC
    IPC -->|Stream| R4

    M1 --> E1
    M1 --> E2
    M1 --> E3
    M1 --> E4

    R4 -->|Tool Call| IPC
    IPC -->|Execute| M2
    M2 -->|Result| IPC

    style M1 fill:#95e1d3
    style R4 fill:#ff6b6b
    style IPC fill:#ffe66d
```

### Why Multi-Process?

| Aspect | Main Process | Renderer Process |
|--------|-------------|------------------|
| **Language** | Node.js (full access) | JavaScript (sandboxed) |
| **Capabilities** | File system, network, native APIs | DOM, UI rendering |
| **LLM Calls** | ✅ Yes (avoids CORS/CSP) | ❌ No (security restrictions) |
| **Node Modules** | ✅ Direct import | ❌ Must bundle or proxy |
| **Security** | Trusted | Sandboxed |

**Key Design Decision:**
All LLM API calls happen in the main process to:
1. Avoid CORS issues with local providers (Ollama)
2. Bypass Content Security Policy restrictions
3. Access Node.js libraries (SDK packages)
4. Secure API key handling

---

## AI Message Flow

```mermaid
sequenceDiagram
    participant User
    participant Sidebar as Sidebar UI<br/>(React)
    participant Thread as chatThreadService
    participant LLMService as sendLLMMessageService
    participant IPC as IPC Channel
    participant Main as sendLLMMessage.ts<br/>(Main Process)
    participant Provider as AI Provider<br/>(OpenAI/Anthropic)
    participant Tools as toolsService
    participant Editor as editCodeService

    User->>Sidebar: Type message & send
    Sidebar->>Thread: addMessage(text)
    Thread->>LLMService: sendMessage(messages, options)
    LLMService->>IPC: Proxy request to main
    IPC->>Main: Execute in main process
    Main->>Provider: HTTP/SDK call

    Provider-->>Main: Stream response
    Main-->>IPC: Forward stream
    IPC-->>LLMService: Emit events
    LLMService-->>Thread: Update message
    Thread-->>Sidebar: Re-render

    alt Tool Call Detected
        Provider-->>Main: Tool call in response
        Main-->>Tools: executeTool(name, args)

        alt Code Edit Tool
            Tools->>Editor: applyEdit(file, changes)
            Editor->>Editor: Create DiffZone
            Editor->>Editor: Apply changes
            Editor-->>Tools: Edit complete
        end

        alt File Read Tool
            Tools->>Tools: readFile(path)
            Tools-->>Main: File contents
        end

        Tools-->>Main: Tool result
        Main->>Provider: Continue with result
        Provider-->>Main: Final response
    end

    Main-->>Sidebar: Display complete
```

### Message Flow Stages

1. **User Input** → React component captures
2. **Thread Management** → `chatThreadService` adds to conversation
3. **LLM Request** → `sendLLMMessageService` prepares request
4. **IPC Transfer** → Message sent to main process
5. **Provider Call** → SDK call to AI provider
6. **Streaming Response** → Real-time updates via IPC
7. **Tool Execution** → If tool calls detected
8. **UI Update** → React re-renders with response

---

## Service Architecture

```mermaid
graph TB
    subgraph "Void AI Services"
        A[sidebarPane.ts<br/>Sidebar UI Service]
        B[chatThreadService.ts<br/>Thread Manager]
        C[editCodeService.ts<br/>Code Editor]
        D[toolsService.ts<br/>Tool Orchestrator]
        E[autocompleteService.ts<br/>Completions]
        F[voidSettingsService.ts<br/>Configuration]
    end

    subgraph "VSCode Platform Services"
        G[IFileService<br/>File Operations]
        H[IEditorService<br/>Editor Management]
        I[ITextModelService<br/>Text Models]
        J[ICommandService<br/>Commands]
        K[ITerminalService<br/>Terminal]
        L[IConfigurationService<br/>Settings]
    end

    subgraph "Custom Workbench Services"
        M[aiEngine<br/>AI Abstraction]
        N[aiIndex<br/>Code Indexing]
        O[aiTools<br/>Tool Definitions]
        P[vectorDb<br/>Embeddings]
    end

    A --> B
    B --> C
    B --> D
    C --> D
    D --> E

    A --> F
    C --> G
    C --> H
    C --> I
    D --> J
    D --> K

    B --> M
    D --> N
    D --> O
    D --> P

    style A fill:#ff6b6b
    style B fill:#ff6b6b
    style C fill:#ff6b6b
    style D fill:#ff6b6b
```

### Service Registration Pattern

```typescript
// 1. Define interface
export interface IMyService {
  readonly _serviceBrand: undefined;
  doSomething(): Promise<void>;
}

// 2. Implement service
class MyService implements IMyService {
  readonly _serviceBrand: undefined;

  constructor(
    @IFileService private readonly fileService: IFileService,
    @IEditorService private readonly editorService: IEditorService
  ) {}

  async doSomething(): Promise<void> {
    // Implementation
  }
}

// 3. Register as singleton
registerSingleton(IMyService, MyService, InstantiationType.Delayed);
```

### Service Dependency Graph

```mermaid
graph LR
    A[User Action] --> B[Action/Command]
    B --> C[Service Layer]
    C --> D[Platform Services]
    D --> E[Base Utilities]

    C --> F[Other Services]
    F --> D

    style C fill:#4ecdc4
```

---

## Code Editing Flow

```mermaid
stateDiagram-v2
    [*] --> UserAction: User clicks Apply / Cmd+K

    UserAction --> DetermineMode: Check settings

    DetermineMode --> FastApply: Fast Apply enabled
    DetermineMode --> SlowApply: Fast Apply disabled

    FastApply --> PromptLLM_Fast: Send search/replace prompt
    SlowApply --> PromptLLM_Slow: Send full rewrite prompt

    PromptLLM_Fast --> CreateDiffZone
    PromptLLM_Slow --> CreateDiffZone

    CreateDiffZone --> StreamResponse: Create DiffZone on file

    StreamResponse --> ParseBlocks: Parse LLM output

    ParseBlocks --> ApplySearchReplace: If Fast Apply
    ParseBlocks --> ApplyFullRewrite: If Slow Apply

    ApplySearchReplace --> ComputeDiff
    ApplyFullRewrite --> ComputeDiff

    ComputeDiff --> ShowRedGreen: Display diff zones

    ShowRedGreen --> WaitApproval: User reviews

    WaitApproval --> Accept: User accepts
    WaitApproval --> Reject: User rejects
    WaitApproval --> AcceptAll: Accept all

    Accept --> ApplyToModel: Update ITextModel
    Reject --> Discard
    AcceptAll --> ApplyAllToModel

    ApplyToModel --> [*]
    ApplyAllToModel --> [*]
    Discard --> [*]
```

### Fast Apply Format

```
<<<<<<< ORIGINAL
function oldCode() {
  return 42;
}
=======
function newCode() {
  return 'updated';
}
>>>>>>> UPDATED
```

### DiffZone Lifecycle

```mermaid
graph LR
    A[Create DiffZone] --> B[Stream LLM]
    B --> C[Parse Blocks]
    C --> D[Compute Diffs]
    D --> E[Show Red/Green]
    E --> F[User Approval]
    F --> G[Apply/Reject]
    G --> H[Cleanup DiffZone]

    style D fill:#ffe66d
    style E fill:#4ecdc4
```

---

## Extension System

```mermaid
graph TB
    subgraph "Extension Architecture"
        A[Extension Host Process]

        subgraph "Built-in Extensions (60+)"
            B1[Language Packs<br/>TypeScript, Python, etc.]
            B2[Language Features<br/>IntelliSense, Formatting]
            B3[Themes<br/>Color Schemes]
            B4[Debuggers<br/>Debug Adapters]
        end

        subgraph "Mirai Custom Extensions"
            C1[mirai-jira<br/>Jira Integration]
            C2[mirai-figma<br/>Figma Integration]
            C3[mirai-auth<br/>Authentication]
        end

        subgraph "Language Servers"
            D1[TypeScript Server]
            D2[HTML Server]
            D3[CSS Server]
        end
    end

    A --> B1
    A --> B2
    A --> C1
    A --> C2
    B2 --> D1
    B2 --> D2

    style C1 fill:#ff6b6b
    style C2 fill:#ff6b6b
    style C3 fill:#ff6b6b
```

### Mirai-Jira Extension Architecture

```mermaid
graph TB
    subgraph "mirai-jira Extension"
        A[extension.ts<br/>Main Entry]
        B[jiraIssueProvider.ts<br/>Issue Tree View]
        C[jiraApiService.ts<br/>REST API Client]
        D[jiraOAuthService.ts<br/>OAuth 2.0 Flow]
        E[jiraDesignServiceMCP.ts<br/>MCP Server]
        F[confluenceApiService.ts<br/>Confluence API]
    end

    subgraph "External Services"
        G[Jira Cloud API]
        H[Confluence API]
        I[OAuth Provider]
    end

    A --> B
    A --> C
    A --> D
    B --> C
    C --> D
    D --> I
    C --> G
    E --> C
    F --> H

    style E fill:#4ecdc4
```

### Extension Contribution Points

| Type | Purpose | Example |
|------|---------|---------|
| **Commands** | Register executable commands | "Create Jira Issue" |
| **Views** | Add tree views to sidebar | Issue list |
| **Configuration** | Add settings | API tokens |
| **Languages** | Define language support | Syntax highlighting |
| **Themes** | Color schemes | Mirai Dark theme |

---

## Build System

```mermaid
graph TB
    subgraph "Build Pipeline"
        A[Source Files<br/>TypeScript]

        B[Gulp Tasks]
        B1[gulpfile.compile.js]
        B2[gulpfile.vscode.js]
        B3[gulpfile.extensions.js]

        C[Compilation Steps]
        C1[TypeScript → JavaScript]
        C2[React → Bundled JS]
        C3[CSS Processing]
        C4[Asset Copying]

        D[Output]
        D1[/out/<br/>Compiled JS]
        D2[/dist/<br/>Packaged App]
    end

    A --> B
    B --> B1
    B --> B2
    B --> B3

    B1 --> C1
    B2 --> C2
    B2 --> C3
    B3 --> C4

    C1 --> D1
    C2 --> D1
    C3 --> D1
    C4 --> D1

    D1 --> D2

    style B fill:#ffe66d
    style D1 fill:#95e1d3
```

### Build Commands

```bash
# Development
npm run watch              # Watch mode (client + extensions)
npm run watch-client       # Watch client only
npm run watch-extensions   # Watch extensions only
npm run buildreact         # Build React components

# Compilation
npm run compile            # Full compilation
npm run compile-build      # Production build with mangling
npm run compile-web        # Web version

# Testing
npm run test-browser       # Browser tests
npm run test-node          # Node tests
npm run smoketest          # Integration tests
```

### React Build Process

```mermaid
graph LR
    A[React Source<br/>/react/src/] --> B[build.js<br/>esbuild]
    B --> C[Bundle JS<br/>with Tailwind]
    C --> D[/react/out/<br/>index.js]
    D --> E[Loaded by<br/>Webview]

    style B fill:#4ecdc4
```

**Key Points:**
- Uses `esbuild` (not webpack) for speed
- Tailwind CSS bundled with `scope-tailwind`
- Watch mode: `npm run watchreact`
- Multiple entry points (sidebar, settings, onboarding)

---

## Tool System Architecture

```mermaid
graph TB
    subgraph "Tool Execution Flow"
        A[LLM Requests Tool]
        B[toolsService.executeTool]

        subgraph "Tool Categories"
            C1[File Tools<br/>read, write, search]
            C2[Code Tools<br/>apply, navigate]
            C3[Terminal Tools<br/>execute commands]
            C4[Git Tools<br/>commit, branch]
            C5[MCP Tools<br/>external services]
        end

        D[Tool Result]
        E[Return to LLM]
    end

    A --> B
    B --> C1
    B --> C2
    B --> C3
    B --> C4
    B --> C5

    C1 --> D
    C2 --> D
    C3 --> D
    C4 --> D
    C5 --> D

    D --> E
    E -.-> A

    style B fill:#ff6b6b
```

### Tool Types (toolsService.ts)

```typescript
interface Tool {
  name: string;
  description: string;
  parameters: JSONSchema;
  execute: (args: any) => Promise<ToolResult>;
}
```

### Available Tools

| Category | Tools | Description |
|----------|-------|-------------|
| **File** | `read_file`, `write_file`, `list_dir`, `search_files` | File system operations |
| **Code** | `apply_edit`, `search_symbol`, `get_definition` | Code manipulation |
| **Terminal** | `run_command`, `get_output` | Shell execution |
| **Git** | `git_status`, `git_commit`, `git_diff` | Version control |
| **MCP** | Dynamic from MCP servers | External integrations |

### Tool Execution Sequence

```mermaid
sequenceDiagram
    participant LLM
    participant toolsService
    participant VSCodeService
    participant FileSystem

    LLM->>toolsService: Call tool: read_file
    toolsService->>toolsService: Validate parameters
    toolsService->>VSCodeService: Get IFileService
    VSCodeService->>FileSystem: Read file
    FileSystem-->>VSCodeService: File contents
    VSCodeService-->>toolsService: Return data
    toolsService->>toolsService: Format result
    toolsService-->>LLM: Tool result
    LLM->>LLM: Continue generation
```

---

## Model Capabilities System

```mermaid
graph TB
    subgraph "Model Configuration (modelCapabilities.ts - 1,675 lines)"
        A[Model Database]

        subgraph "Provider Configs"
            B1[OpenAI<br/>15+ models]
            B2[Anthropic<br/>Claude family]
            B3[Google<br/>Gemini family]
            B4[Mistral<br/>Open models]
            B5[Groq<br/>Fast inference]
            B6[Ollama<br/>Local models]
            B7[Others<br/>10+ providers]
        end

        subgraph "Capabilities"
            C1[Context Window<br/>128K, 200K, etc.]
            C2[Tool Support<br/>Function calling]
            C3[Vision<br/>Image inputs]
            C4[Max Output<br/>Token limits]
            C5[Streaming<br/>SSE support]
        end
    end

    A --> B1
    A --> B2
    A --> B3
    A --> B4
    A --> B5
    A --> B6
    A --> B7

    B1 --> C1
    B1 --> C2
    B1 --> C3
    B1 --> C4
    B1 --> C5

    style A fill:#4ecdc4
```

### Model Selection Logic

```mermaid
graph LR
    A[User Action] --> B{Feature Type}
    B -->|Chat| C[Chat Model Config]
    B -->|Autocomplete| D[Autocomplete Model]
    B -->|Ctrl+K| E[Edit Model]
    B -->|Apply| F[Apply Model]

    C --> G[voidSettingsService]
    D --> G
    E --> G
    F --> G

    G --> H[Get Provider Config]
    H --> I[modelCapabilities.ts]
    I --> J[Return Model Capabilities]

    J --> K[sendLLMMessageService]
    K --> L[Execute with Model]

    style G fill:#ffe66d
    style I fill:#4ecdc4
```

---

## Data Flow Architecture

```mermaid
graph TB
    subgraph "User Layer"
        A[UI Actions]
        A1[Chat Input]
        A2[Code Selection]
        A3[Command Palette]
    end

    subgraph "Service Layer"
        B[Business Logic]
        B1[chatThreadService]
        B2[editCodeService]
        B3[toolsService]
    end

    subgraph "Integration Layer"
        C[External Integrations]
        C1[sendLLMMessageService]
        C2[mcpService]
        C3[voidSettingsService]
    end

    subgraph "Platform Layer"
        D[VSCode Platform]
        D1[IFileService]
        D2[IEditorService]
        D3[ITextModelService]
    end

    subgraph "External Layer"
        E[External Services]
        E1[AI Providers]
        E2[MCP Servers]
        E3[File System]
    end

    A1 --> B1
    A2 --> B2
    A3 --> B3

    B1 --> C1
    B2 --> C1
    B3 --> C2

    B1 --> C3
    B2 --> C3

    B2 --> D1
    B2 --> D2
    B2 --> D3

    C1 --> E1
    C2 --> E2
    D1 --> E3

    style B1 fill:#ff6b6b
    style B2 fill:#ff6b6b
    style C1 fill:#4ecdc4
```

---

## Key Components Deep Dive

### 1. sendLLMMessage.ts (Main Process)

**Purpose:** Implements actual LLM API calls for all providers

**Location:** `/src/vs/workbench/contrib/void/electron-main/llmMessage/sendLLMMessage.ts`

**Supported Providers:**
- OpenAI (GPT-4, GPT-4o, GPT-3.5)
- Anthropic (Claude 3.5 Sonnet, Opus, Haiku)
- Google (Gemini 1.5 Pro, Flash)
- Mistral (Large, Medium, Small)
- Groq (Fast inference)
- Ollama (Local models)
- OpenRouter (Aggregator)
- Together AI
- Azure OpenAI
- AWS Bedrock

**Key Features:**
- Streaming support via Server-Sent Events
- Tool/function calling
- Token counting
- Error handling & retries
- Rate limiting

### 2. toolsService.ts (Browser)

**Purpose:** Orchestrates AI tool execution

**Location:** `/src/vs/workbench/contrib/void/browser/toolsService.ts`

**Lines:** 675 lines

**Tool Categories:**
1. **File Operations**: Read, write, search, list
2. **Code Navigation**: Find definitions, references
3. **Code Editing**: Apply changes, refactor
4. **Terminal**: Execute commands
5. **Git**: Status, commit, diff, branch
6. **MCP**: Dynamic tools from external servers

**Key Methods:**
```typescript
executeTool(name: string, args: any): Promise<ToolResult>
getAvailableTools(): Tool[]
registerTool(tool: Tool): void
```

### 3. editCodeService.ts (Browser)

**Purpose:** Handles all code editing operations

**Location:** `/src/vs/workbench/contrib/void/browser/editCodeService.ts`

**Key Concepts:**
- **DiffZone**: Region showing red/green diff
- **DiffArea**: Generic line range tracker
- **Fast Apply**: Search/replace blocks
- **Slow Apply**: Full file rewrite
- **Streaming Edits**: Real-time diff updates

**Workflow:**
```mermaid
graph LR
    A[Create DiffZone] --> B[Stream LLM]
    B --> C[Parse Response]
    C --> D[Apply to Model]
    D --> E[Show Diff]
    E --> F[Wait Approval]
    F --> G[Commit/Reject]
```

### 4. modelCapabilities.ts (Common)

**Purpose:** Central database of model configurations

**Location:** `/src/vs/workbench/contrib/void/common/modelCapabilities.ts`

**Lines:** 1,675 lines

**Structure:**
```typescript
interface ModelCapability {
  provider: string;
  model: string;
  contextWindow: number;
  maxOutput: number;
  supportsTools: boolean;
  supportsVision: boolean;
  supportsStreaming: boolean;
  pricing?: { input: number; output: number };
}
```

**Why Important:**
- Determines which features are available
- Validates token limits
- Enables smart model selection
- Supports 100+ models across 10+ providers

### 5. chatThreadService.ts (Browser)

**Purpose:** Manages conversation threads

**Location:** `/src/vs/workbench/contrib/void/browser/chatThreadService.ts`

**Features:**
- Multi-thread support
- Message history persistence
- Context management
- Thread switching
- Auto-save

**Data Structure:**
```typescript
interface Thread {
  id: string;
  name: string;
  messages: Message[];
  createdAt: Date;
  updatedAt: Date;
}

interface Message {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  toolCalls?: ToolCall[];
  timestamp: Date;
}
```

### 6. prompts.ts (Common)

**Purpose:** System prompts and instructions

**Location:** `/src/vs/workbench/contrib/void/common/prompt/prompts.ts`

**Lines:** 1,083 lines

**Prompt Types:**
1. **System Prompt**: Base instructions for AI
2. **Tool Prompts**: Instructions for each tool
3. **Fast Apply Prompt**: Search/replace format
4. **Slow Apply Prompt**: Full rewrite format
5. **Context Prompts**: How to use provided context

---

## VSCode Core Concepts

```mermaid
graph TB
    subgraph "VSCode Architecture"
        A[Workbench<br/>Main Shell]

        subgraph "Parts"
            B1[Editor Part<br/>Code Editors]
            B2[Sidebar Part<br/>File Explorer]
            B3[Panel Part<br/>Terminal, Output]
            B4[Statusbar Part]
            B5[Titlebar Part]
        end

        subgraph "Editors"
            C1[ICodeEditor<br/>Visual Instance]
            C2[ITextModel<br/>File Content]
            C3[URI<br/>File Path]
        end

        subgraph "Services"
            D1[File Service]
            D2[Editor Service]
            D3[Configuration]
            D4[Commands]
        end
    end

    A --> B1
    A --> B2
    A --> B3
    A --> B4
    A --> B5

    B1 --> C1
    C1 --> C2
    C2 --> C3

    A --> D1
    A --> D2
    A --> D3
    A --> D4

    style A fill:#ffe66d
```

### Key Concepts

| Concept | Description | Type |
|---------|-------------|------|
| **Editor** | Visual editor instance (what you see) | `ICodeEditor` |
| **Model** | In-memory file representation | `ITextModel` |
| **URI** | File path/identifier | `URI` |
| **Service** | Singleton class providing functionality | Interface |
| **Action** | Executable command | `Action` |
| **Contribution** | Feature module | Contribution point |
| **Workbench** | Main application shell | Container |

### Editor vs Model

```mermaid
graph LR
    A[User Opens file.ts] --> B[Create ITextModel<br/>Content in memory]
    B --> C[Create ICodeEditor<br/>Visual instance]

    D[User opens file.ts<br/>in split view] --> C

    style B fill:#4ecdc4
    style C fill:#ff6b6b

    note1[One Model<br/>Shared Content]
    note2[Two Editors<br/>Different Views]

    B -.-> note1
    C -.-> note2
```

---

## Technology Stack

### Core Technologies

| Layer | Technology | Purpose |
|-------|-----------|---------|
| **Runtime** | Electron 34.3.2 | Desktop application framework |
| **Editor** | Monaco Editor | Code editor component |
| **Language** | TypeScript 5.8 | Type-safe development |
| **UI Framework** | React 19.1 | UI components |
| **Styling** | Tailwind CSS 3.4 | Utility-first CSS |
| **Build** | Gulp + esbuild | Build pipeline |
| **CLI** | Rust (Cargo) | Command-line interface |

### AI & ML Libraries

| Library | Purpose | Version |
|---------|---------|---------|
| `@anthropic-ai/sdk` | Anthropic API | 0.40.0 |
| `openai` | OpenAI API | 4.96.0 |
| `@google/genai` | Google AI | 0.13.0 |
| `@mistralai/mistralai` | Mistral API | 1.6.0 |
| `ollama` | Local models | 0.5.15 |
| `groq-sdk` | Groq API | 0.20.1 |
| `@modelcontextprotocol/sdk` | MCP | 1.11.2 |

### Development Tools

| Tool | Purpose |
|------|---------|
| **eslint** | Code linting |
| **stylelint** | CSS linting |
| **playwright** | E2E testing |
| **mocha** | Unit testing |
| **webpack** | Module bundling |
| **typescript-eslint** | TS linting |

---

## Configuration Files

```mermaid
graph TB
    subgraph "Configuration Hierarchy"
        A[product.json<br/>Product Branding]
        B[package.json<br/>Dependencies]
        C[tsconfig.json<br/>TypeScript Config]
        D[gulpfile.js<br/>Build Tasks]
        E[.vscode/mcp.json<br/>MCP Servers]

        F[User Settings<br/>~/.mirai-editor/]
        G[Workspace Settings<br/>.vscode/settings.json]
    end

    A --> H[Final Configuration]
    B --> H
    C --> H
    D --> H
    E --> H
    F --> H
    G --> H

    style H fill:#4ecdc4
```

### Key Configuration Files

| File | Purpose |
|------|---------|
| `product.json` | Product metadata (name, IDs, URLs) |
| `package.json` | NPM dependencies and scripts |
| `tsconfig.json` | TypeScript compiler options |
| `eslint.config.js` | Linting rules |
| `gulpfile.js` | Build pipeline entry point |
| `.vscode/mcp.json` | MCP server configurations |
| `mirai-extensions.code-workspace` | Multi-root workspace |

---

## Performance & Optimization

### Build Performance

```mermaid
graph LR
    A[Source Change] --> B{Watch Mode?}
    B -->|Yes| C[Incremental Build]
    B -->|No| D[Full Build]

    C --> E[Update Only Changed]
    D --> F[Rebuild Everything]

    E --> G[Fast Reload<br/>~2-5 seconds]
    F --> H[Slow Reload<br/>~30-60 seconds]

    style C fill:#95e1d3
    style G fill:#95e1d3
```

**Optimization Strategies:**
1. **Incremental compilation**: Only rebuild changed files
2. **Code splitting**: Separate vendor bundles
3. **Lazy loading**: Load extensions on demand
4. **Watch mode**: Continuous incremental builds
5. **Source maps**: Fast debugging without rebuild

### Runtime Performance

**Memory Management:**
- Dispose patterns for cleanup
- Lazy service instantiation
- Model sharing across editors
- Efficient event emitters

**LLM Streaming:**
- Server-Sent Events for real-time updates
- Incremental rendering
- Token-by-token processing
- Cancel tokens for abort

---

## Security & Privacy

```mermaid
graph TB
    subgraph "Security Layers"
        A[User Data]

        B[Local Processing<br/>No data retention]

        C[Direct API Calls<br/>No proxy]

        D[Secure Storage<br/>OS Keychain]

        E[Sandboxed Renderer<br/>Limited access]

        F[Trusted Main Process<br/>API keys protected]
    end

    A --> B
    B --> C
    C --> D

    A --> E
    E --> F
    F --> D

    style D fill:#95e1d3
    style F fill:#95e1d3
```

### Security Features

1. **No Data Retention**: Messages sent directly to providers
2. **Local-First**: Option to use Ollama (fully local)
3. **API Key Storage**: OS-level secure storage
4. **Sandboxed Renderer**: Chromium security model
5. **Process Isolation**: Main/renderer separation
6. **HTTPS Only**: All API calls encrypted

---

## Deployment & Distribution

```mermaid
graph TB
    A[Source Code] --> B[Build Process]

    B --> C[Compile TypeScript]
    B --> D[Bundle Extensions]
    B --> E[Package Assets]

    C --> F[Minify & Mangle]
    D --> F
    E --> F

    F --> G{Platform}

    G -->|macOS| H[.dmg / .app]
    G -->|Windows| I[.exe / .msi]
    G -->|Linux| J[.deb / .rpm / AppImage]

    H --> K[Code Signing]
    I --> K
    J --> K

    K --> L[Distribution]

    style F fill:#ffe66d
    style K fill:#95e1d3
```

### Build Artifacts

| Platform | Formats | Location |
|----------|---------|----------|
| **macOS** | .dmg, .app | `/dist/mac/` |
| **Windows** | .exe, .msi | `/dist/win/` |
| **Linux** | .deb, .rpm, AppImage | `/dist/linux/` |

### CI/CD Pipeline

Located in `/build/azure-pipelines/`:
- Automated builds
- Cross-platform compilation
- Testing (unit, integration, smoke)
- Code signing
- Release automation

---

## Development Workflow

```mermaid
graph TB
    A[Clone Repository] --> B[Install Dependencies]
    B --> C[npm install]

    C --> D{Development Task}

    D -->|Core Dev| E[npm run watch]
    D -->|React Dev| F[npm run watchreact]
    D -->|Extension Dev| G[npm run watch-extensions]

    E --> H[Run Application<br/>./scripts/code.sh]
    F --> H
    G --> H

    H --> I[Test Changes]

    I --> J{Tests Pass?}
    J -->|No| K[Fix Issues]
    J -->|Yes| L[Create PR]

    K --> I

    style H fill:#4ecdc4
```

### Quick Start

```bash
# 1. Clone & Install
git clone https://github.com/voideditor/void.git
cd void
npm install

# 2. Build React components
npm run buildreact

# 3. Start watch mode
npm run watch

# 4. In new terminal, run app
./scripts/code.sh

# 5. (Optional) Watch React separately
npm run watchreact
```

### Common Commands

| Command | Purpose |
|---------|---------|
| `npm run watch` | Watch core + extensions |
| `npm run watchreact` | Watch React components |
| `npm run compile` | Full compilation |
| `npm run test-node` | Run Node tests |
| `npm run test-browser` | Run browser tests |
| `npm run smoketest` | Integration tests |
| `./scripts/code.sh` | Launch development build |

---

## Testing Architecture

```mermaid
graph TB
    subgraph "Test Layers"
        A[Unit Tests<br/>Mocha]
        B[Browser Tests<br/>Playwright]
        C[Integration Tests<br/>Smoke Tests]
        D[Extension Tests<br/>vscode-test]
    end

    subgraph "Test Targets"
        E[Core Services]
        F[UI Components]
        G[LLM Integration]
        H[File Operations]
    end

    A --> E
    B --> F
    C --> G
    D --> H

    style A fill:#ffe66d
    style B fill:#ffe66d
    style C fill:#ffe66d
```

### Test Structure

| Type | Framework | Location | Command |
|------|-----------|----------|---------|
| **Unit** | Mocha | `/test/unit/node/` | `npm run test-node` |
| **Browser** | Playwright | `/test/unit/browser/` | `npm run test-browser` |
| **Integration** | Custom | `/test/smoke/` | `npm run smoketest` |
| **Extensions** | vscode-test | Extension dirs | `npm run test-extension` |

---

## Troubleshooting Guide

### Common Issues

| Issue | Solution |
|-------|----------|
| **Build fails** | Run `npm install` again, check Node version |
| **React not updating** | Run `npm run buildreact` manually |
| **Extension not loading** | Check `extensions/` compilation |
| **LLM calls fail** | Verify API keys in settings |
| **MCP server errors** | Check `.vscode/mcp.json` config |
| **Watch mode not working** | Kill all watch processes, restart |

### Debug Mode

```bash
# Launch with DevTools open
./scripts/code.sh --inspect-brk

# Launch with specific extension path
./scripts/code.sh --extensionDevelopmentPath=/path/to/ext

# Launch with verbose logging
./scripts/code.sh --verbose
```

---

## Future Architecture Considerations

### Planned Enhancements

```mermaid
graph TB
    A[Current State] --> B[Future Enhancements]

    B --> C1[Better MCP Integration<br/>More servers]
    B --> C2[Vector DB<br/>Enhanced search]
    B --> C3[Multi-agent<br/>Parallel tasks]
    B --> C4[Web Version<br/>Browser-based]
    B --> C5[Plugin System<br/>Community extensions]

    style B fill:#ffe66d
    style C1 fill:#95e1d3
    style C2 fill:#95e1d3
    style C3 fill:#95e1d3
    style C4 fill:#95e1d3
    style C5 fill:#95e1d3
```

---

## Resources & Links

### Official Documentation
- [VSCode Source Organization](https://github.com/microsoft/vscode/wiki/Source-Code-Organization)
- [Monaco Editor API](https://microsoft.github.io/monaco-editor/)
- [Electron Documentation](https://www.electronjs.org/docs)

### Void Resources
- [GitHub Repository](https://github.com/voideditor/void)
- [Website](https://voideditor.com)
- [Discord Community](https://discord.gg/RSNjgaugJs)
- [Contributing Guide](./HOW_TO_CONTRIBUTE.md)
- [Codebase Guide](./VOID_CODEBASE_GUIDE.md)

### AI Provider Documentation
- [OpenAI API](https://platform.openai.com/docs)
- [Anthropic API](https://docs.anthropic.com)
- [Google AI](https://ai.google.dev/docs)
- [Ollama](https://ollama.ai/docs)
- [MCP Specification](https://modelcontextprotocol.io)

---

## Appendix: File Statistics

### Source Code Distribution

| Directory | TypeScript | CSS | JSON | Other | Total |
|-----------|-----------|-----|------|-------|-------|
| `/src/vs/base/` | 403 | 36 | - | 25 | 464 |
| `/src/vs/platform/` | 583 | - | - | 52 | 635 |
| `/src/vs/editor/` | 818 | - | 121 | 191 | 1,130 |
| `/src/vs/workbench/` | 2,620 | 158 | 58 | 152 | 2,988 |
| `/src/vs/workbench/contrib/void/` | ~150 | 3 | 5 | 10 | ~170 |
| `/extensions/` | ~1,500 | ~50 | ~800 | ~1,000 | ~3,350 |

### Key File Sizes

| File | Lines | Purpose |
|------|-------|---------|
| `modelCapabilities.ts` | 1,675 | Model configurations |
| `prompts.ts` | 1,083 | System prompts |
| `toolsService.ts` | 675 | Tool orchestration |
| `sendLLMMessage.ts` | 189 | LLM implementations |

---

## Glossary

| Term | Definition |
|------|------------|
| **Contribution** | A feature module in VSCode architecture |
| **DiffZone** | Visual region showing code changes (red/green) |
| **Editor** | Visual instance of code editor (ICodeEditor) |
| **Fast Apply** | Search/replace based code editing |
| **IPC** | Inter-Process Communication between main/renderer |
| **MCP** | Model Context Protocol for AI extensibility |
| **Model** | In-memory representation of file (ITextModel) |
| **Service** | Singleton class providing functionality |
| **Slow Apply** | Full file rewrite code editing |
| **Tool Call** | AI invoking external functionality |
| **URI** | Universal Resource Identifier (file path) |
| **Workbench** | Main VSCode application shell |

---

**Document Version:** 1.0
**Last Updated:** 2025-01-XX
**Maintained By:** Void/Mirai Team

---

*This documentation is generated for the Void/Mirai Editor codebase. For the latest updates, visit [github.com/voideditor/void](https://github.com/voideditor/void).*







