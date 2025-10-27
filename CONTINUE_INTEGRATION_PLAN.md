# Continue.dev Integration Plan for Void Editor

**Date:** October 8, 2025
**Status:** Planning Phase
**Complexity:** High - Enterprise-Grade Integration

---

## Executive Summary

This document outlines a comprehensive plan to replace Void's current chat service infrastructure with Continue.dev's proven LLM architecture. This is a complex, multi-phase integration that will modernize our LLM handling, provider management, and streaming infrastructure while maintaining backward compatibility with existing features.

**Key Goals:**
- Replace custom LLM implementation with Continue's battle-tested architecture
- Leverage Continue's extensive provider support (40+ LLM providers)
- Modernize streaming and error handling
- Improve maintainability and reduce custom code
- Maintain all existing Void features (MCP, tools, auth, etc.)

---

## Table of Contents

1. [Architecture Analysis](#1-architecture-analysis)
2. [Integration Strategy](#2-integration-strategy)
3. [Phase 1: Core Infrastructure](#3-phase-1-core-infrastructure)
4. [Phase 2: LLM Provider Migration](#4-phase-2-llm-provider-migration)
5. [Phase 3: Protocol & Messaging](#5-phase-3-protocol--messaging)
6. [Phase 4: UI Components](#6-phase-4-ui-components)
7. [Phase 5: Advanced Features](#7-phase-5-advanced-features)
8. [Testing Strategy](#8-testing-strategy)
9. [Rollback Plan](#9-rollback-plan)
10. [Timeline & Resources](#10-timeline--resources)

---

## 1. Architecture Analysis

### 1.1 Current Void Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    Void Current Stack                        │
├─────────────────────────────────────────────────────────────┤
│                                                              │
│  ┌──────────────────────────────────────────────────────┐  │
│  │         React UI Layer (SidebarChat.tsx)             │  │
│  │  - VoidInputBox2, ChatMarkdownRender                 │  │
│  │  - Message threading, selections                     │  │
│  └───────────────────┬──────────────────────────────────┘  │
│                      │                                      │
│  ┌───────────────────▼──────────────────────────────────┐  │
│  │      ChatThreadService (Service Layer)               │  │
│  │  - Thread management, checkpointing                  │  │
│  │  - Agent loop (_runChatAgent)                        │  │
│  │  - Tool orchestration                                │  │
│  └───────────────────┬──────────────────────────────────┘  │
│                      │                                      │
│  ┌───────────────────▼──────────────────────────────────┐  │
│  │      LLMMessageService (Messaging)                   │  │
│  │  - sendLLMMessage, IPC channel                       │  │
│  │  - Auth guard, request tracking                      │  │
│  └───────────────────┬──────────────────────────────────┘  │
│                      │                                      │
│  ┌───────────────────▼──────────────────────────────────┐  │
│  │  sendLLMMessage.impl.ts (Provider Layer)             │  │
│  │  - Direct provider implementations:                  │  │
│  │    * Anthropic, OpenAI, Gemini, Mistral             │  │
│  │    * Backend Proxy                                   │  │
│  │  - Tool extraction, streaming handling               │  │
│  └──────────────────────────────────────────────────────┘  │
│                                                              │
└─────────────────────────────────────────────────────────────┘

Current Issues:
✗ 15+ provider implementations manually maintained
✗ Custom streaming logic per provider
✗ Fragile tool extraction (XML/JSON)
✗ Limited error handling & retries
✗ No built-in token counting
✗ Backend Proxy is a workaround
```

### 1.2 Continue.dev Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                  Continue.dev Architecture                   │
├─────────────────────────────────────────────────────────────┤
│                                                              │
│  ┌──────────────────────────────────────────────────────┐  │
│  │         React GUI Layer (gui/src/)                    │  │
│  │  - mainInput components                               │  │
│  │  - StyledMarkdownPreview                             │  │
│  │  - modelSelection                                     │  │
│  └───────────────────┬──────────────────────────────────┘  │
│                      │                                      │
│  ┌───────────────────▼──────────────────────────────────┐  │
│  │         Core.ts (Orchestration)                      │  │
│  │  - ConfigHandler                                      │  │
│  │  - CodebaseIndexer                                    │  │
│  │  - llmStreamChat                                      │  │
│  │  - Message abort controllers                          │  │
│  └───────────────────┬──────────────────────────────────┘  │
│                      │                                      │
│  ┌───────────────────▼──────────────────────────────────┐  │
│  │    Protocol Layer (ToCoreProtocol/FromCoreProtocol)  │  │
│  │  - IMessenger abstraction                             │  │
│  │  - Type-safe message passing                          │  │
│  │  - Request/Response patterns                          │  │
│  └───────────────────┬──────────────────────────────────┘  │
│                      │                                      │
│  ┌───────────────────▼──────────────────────────────────┐  │
│  │         BaseLLM + Provider Implementations           │  │
│  │  40+ Providers in llm/llms/:                         │  │
│  │    * Anthropic.ts, OpenAI.ts, Gemini.ts              │  │
│  │    * Ollama.ts, Bedrock.ts, VertexAI.ts              │  │
│  │    * ContinueProxy.ts (managed backend)              │  │
│  │  - Unified streaming interface                        │  │
│  │  - Built-in retry logic, error handling              │  │
│  │  - Native tool support per provider                   │  │
│  └──────────────────────────────────────────────────────┘  │
│                                                              │
└─────────────────────────────────────────────────────────────┘

Continue Advantages:
✓ 40+ LLM providers maintained by Continue team
✓ Robust streaming with proper error handling
✓ Built-in token counting (llamaTokenizer)
✓ Provider-specific tool formatting
✓ AsyncGenerator patterns for streaming
✓ Extensive test coverage
✓ Active development & community
```

### 1.3 Key Architectural Differences

| Component | Void Current | Continue.dev | Integration Strategy |
|-----------|-------------|--------------|---------------------|
| **Provider Interface** | Custom per provider | BaseLLM abstract class | Adopt BaseLLM, wrap existing features |
| **Streaming** | Manual SSE parsing | AsyncGenerator pattern | Replace with Continue's streaming |
| **Tool Handling** | XML extraction wrapper | Provider-native tools | Hybrid: Use Continue's for supported, keep XML fallback |
| **Config Management** | VoidSettingsService | ConfigHandler + YAML | Map VoidSettings → Continue Config |
| **Message Protocol** | IPC Channel (Electron) | IMessenger abstraction | Bridge IMessenger to IPC |
| **Threading** | ChatThreadService | History manager + sessions | Keep ChatThreadService, use Continue for LLM calls |
| **Auth** | GlobalAuthService | Control Plane Auth | Keep Void auth, inject tokens to Continue |

---

## 2. Integration Strategy

### 2.1 Core Principles

1. **Incremental Migration**: Replace components incrementally, not big-bang
2. **Feature Parity**: Maintain all existing Void features during migration
3. **Backward Compatibility**: Existing user configs must continue to work
4. **Testability**: Each phase must be independently testable
5. **Rollback Safety**: Always maintain ability to rollback to previous implementation

### 2.2 Integration Layers

We'll create an **adapter layer** that bridges Void's existing architecture with Continue's components:

```typescript
┌───────────────────────────────────────────────────────┐
│              Void Existing Components                 │
│  (ChatThreadService, ToolsService, etc.)              │
└────────────────────┬──────────────────────────────────┘
                     │
┌────────────────────▼──────────────────────────────────┐
│          🔄 ADAPTER LAYER (New)                       │
│  - VoidToContinueBridge                               │
│  - ContinueLLMAdapter                                 │
│  - VoidMessengerAdapter                               │
│  - ConfigBridge (VoidSettings → Continue Config)     │
└────────────────────┬──────────────────────────────────┘
                     │
┌────────────────────▼──────────────────────────────────┐
│          Continue.dev Components                      │
│  (Core, llmStreamChat, BaseLLM, ConfigHandler)       │
└───────────────────────────────────────────────────────┘
```

### 2.3 Dependency Management

**Option A: NPM Package** (Recommended)
- Add `@continuedev/core` as a dependency
- Cleaner, easier updates
- Requires Continue to publish stable packages

**Option B: Git Submodule**
- More control, but harder to maintain
- Use only if Continue doesn't have stable npm releases

**Option C: Monorepo Integration**
- Copy Continue's core into Void's codebase
- Full control but high maintenance

**Decision: Option A** - We'll use Continue's npm packages and create adapter layers.

---

## 3. Phase 1: Core Infrastructure

**Goal:** Set up Continue's core dependencies and create the adapter layer foundation.

**Duration:** 2-3 weeks

### 3.1 Dependencies Setup

**File: `package.json`**
```json
{
  "dependencies": {
    "@continuedev/core": "^1.0.0",
    "@continuedev/config-yaml": "^1.0.0",
    "@continuedev/fetch": "^1.0.0",
    "@continuedev/llm-info": "^1.0.0",
    "web-tree-sitter": "^0.20.0"
  }
}
```

### 3.2 Create Adapter Layer Structure

**New Files to Create:**

```
src/vs/workbench/contrib/void/
├── continue-adapters/              # NEW DIRECTORY
│   ├── types.ts                    # Type bridges
│   ├── ConfigBridge.ts             # VoidSettings → Continue Config
│   ├── MessengerAdapter.ts         # IMessenger → IPC Channel
│   ├── LLMServiceAdapter.ts        # Wrap Continue's llmStreamChat
│   ├── ProviderAdapter.ts          # Map Void providers to Continue
│   └── util/
│       ├── tokenCounting.ts
│       └── errorHandling.ts
├── common/
│   └── continueTypes.ts            # Type definitions
```

### 3.3 ConfigBridge Implementation

**Purpose:** Map Void's settings to Continue's config format

```typescript
// ConfigBridge.ts
import { SerializedContinueConfig, ILLM } from '@continuedev/core';
import { IVoidSettingsService, ModelSelection, ProviderName } from '../common/voidSettingsTypes';

export class ConfigBridge {
  constructor(
    private voidSettingsService: IVoidSettingsService
  ) {}

  /**
   * Converts Void's settings to Continue's config format
   */
  toContinueConfig(): SerializedContinueConfig {
    const voidState = this.voidSettingsService.state;

    return {
      models: this.convertModels(voidState),
      selectedModelByRole: this.convertSelectedModels(voidState),
      // ... other config mappings
    };
  }

  private convertModels(voidState: any): ILLM[] {
    // Map each Void provider/model to Continue's LLM format
    const models: ILLM[] = [];

    for (const providerName in voidState.settingsOfProvider) {
      const providerSettings = voidState.settingsOfProvider[providerName];
      const continueProvider = this.mapProviderName(providerName);

      // Create Continue LLM instances
      models.push({
        providerName: continueProvider,
        model: providerSettings.modelName || 'default',
        apiKey: providerSettings.apiKey,
        // ... other mappings
      });
    }

    return models;
  }

  private mapProviderName(voidProvider: ProviderName): string {
    // Map Void provider names to Continue provider names
    const mapping: Record<ProviderName, string> = {
      'anthropic': 'anthropic',
      'openAI': 'openai',
      'gemini': 'gemini',
      'backendProxy': 'continue-proxy',
      // ... rest of mappings
    };

    return mapping[voidProvider] || voidProvider;
  }
}
```

### 3.4 MessengerAdapter Implementation

**Purpose:** Bridge Continue's IMessenger to Void's IPC channel

```typescript
// MessengerAdapter.ts
import { IMessenger, ToCoreProtocol, FromCoreProtocol } from '@continuedev/core/protocol';
import { IMainProcessService } from '../../../../platform/ipc/electron-sandbox/services';

export class VoidMessengerAdapter implements IMessenger<ToCoreProtocol, FromCoreProtocol> {
  constructor(
    private mainProcessService: IMainProcessService,
    private channelName: string = 'continue-channel'
  ) {}

  send<T extends keyof FromCoreProtocol>(
    messageType: T,
    data: FromCoreProtocol[T][0],
    messageId?: string
  ): string {
    const id = messageId || generateUuid();
    // Forward to Void's IPC
    this.mainProcessService.getChannel(this.channelName).call('send', {
      messageType,
      data,
      messageId: id
    });
    return id;
  }

  request<T extends keyof ToCoreProtocol>(
    messageType: T,
    data: ToCoreProtocol[T][0]
  ): Promise<ToCoreProtocol[T][1]> {
    return this.mainProcessService.getChannel(this.channelName).call('request', {
      messageType,
      data
    });
  }

  // ... other IMessenger methods
}
```

### 3.5 LLMServiceAdapter Implementation

**Purpose:** Wrap Continue's `llmStreamChat` for use in Void

```typescript
// LLMServiceAdapter.ts
import { Core, ChatMessage } from '@continuedev/core';
import { llmStreamChat } from '@continuedev/core/llm/streamChat';
import { IChatThreadService } from '../browser/chatThreadService';

export class ContinueLLMAdapter {
  constructor(
    private continueCore: Core,
    private chatThreadService: IChatThreadService
  ) {}

  async *streamChat(params: {
    messages: ChatMessage[];
    onChunk: (text: string) => void;
    abortSignal: AbortSignal;
  }): AsyncGenerator<ChatMessage> {
    const abortController = new AbortController();
    params.abortSignal.addEventListener('abort', () => abortController.abort());

    // Use Continue's streaming
    const generator = llmStreamChat(
      this.continueCore.configHandler,
      abortController,
      {
        data: {
          messages: params.messages,
          completionOptions: {},
          messageOptions: undefined,
        },
        messageId: generateUuid()
      },
      this.continueCore.ide,
      this.continueCore.messenger
    );

    for await (const chunk of generator) {
      params.onChunk(chunk.content);
      yield chunk;
    }
  }
}
```

---

## 4. Phase 2: LLM Provider Migration

**Goal:** Replace Void's provider implementations with Continue's BaseLLM

**Duration:** 3-4 weeks

### 4.1 Provider Migration Order

**Priority 1** (Most Used):
1. `backendProxy` → `continue-proxy`
2. `anthropic` → Continue's `Anthropic`
3. `openAI` → Continue's `OpenAI`

**Priority 2**:
4. `gemini` → Continue's `Gemini`
5. `ollama` → Continue's `Ollama`
6. `mistral` → Continue's `Mistral`

**Priority 3** (Less Common):
7. All other providers

### 4.2 Migration Strategy per Provider

**Step 1:** Create feature flag
```typescript
// voidSettingsTypes.ts
export interface GlobalSettings {
  useContinueProvider: {
    [K in ProviderName]?: boolean;
  };
}
```

**Step 2:** Implement provider adapter
```typescript
// providers/AnthropicAdapter.ts
import Anthropic from '@continuedev/core/llm/llms/Anthropic';
import { SendChatParams_Internal } from '../sendLLMMessage.impl';

export class AnthropicContinueAdapter {
  private anthropicLLM: Anthropic;

  constructor(config: { apiKey: string; modelName: string }) {
    this.anthropicLLM = new Anthropic({
      apiKey: config.apiKey,
      model: config.modelName,
    });
  }

  async streamChat(params: SendChatParams_Internal) {
    const { messages, onText, onFinalMessage, onError } = params;

    try {
      // Use Continue's Anthropic implementation
      const generator = this.anthropicLLM.streamChat(
        messages,
        params._setAborter,
        params.modelSelectionOptions
      );

      let fullText = '';
      for await (const chunk of generator) {
        fullText += chunk.content;
        onText({ fullText, fullReasoning: '', toolCall: undefined });
      }

      onFinalMessage({ fullText, fullReasoning: '', anthropicReasoning: null });
    } catch (error) {
      onError({ message: error.message, fullError: error });
    }
  }
}
```

**Step 3:** Add to provider router
```typescript
// sendLLMMessage.ts (modified)
export const sendLLMMessage = async (params: SendLLMMessageParams) => {
  const { providerName } = params;
  const useContinue = settingsService.state.globalSettings.useContinueProvider[providerName];

  if (useContinue) {
    // Use Continue's implementation
    const adapter = new ProviderAdapterFactory().create(providerName);
    return adapter.sendChat(params);
  } else {
    // Use legacy implementation
    const implementation = sendLLMMessageToProviderImplementation[providerName];
    return implementation.sendChat(params);
  }
};
```

### 4.3 Tool Handling Migration

Continue has **native tool support** for most providers. We need to:

1. **Identify which tools are supported natively**
   - Anthropic: ✓ Native
   - OpenAI: ✓ Native
   - Gemini: ✓ Native
   - Others: Use XML fallback

2. **Create unified tool interface**
```typescript
// tools/ContinueToolAdapter.ts
import { ToolDefinition } from '@continuedev/core';
import { InternalToolInfo } from '../common/prompt/prompts';

export class ContinueToolAdapter {
  static fromVoidTool(voidTool: InternalToolInfo): ToolDefinition {
    return {
      function: {
        name: voidTool.name,
        description: voidTool.description,
        parameters: {
          type: 'object',
          properties: voidTool.params,
        },
      },
    };
  }

  static toContinueTools(mcpTools: InternalToolInfo[]): ToolDefinition[] {
    return mcpTools.map(this.fromVoidTool);
  }
}
```

### 4.4 Token Counting Integration

Replace Void's custom token counting with Continue's llamaTokenizer:

```typescript
// util/tokenCounting.ts
import { countTokens } from '@continuedev/core/llm/countTokens';

export class TokenCounter {
  static count(text: string, model?: string): number {
    return countTokens(text, model);
  }

  static async countMessages(messages: ChatMessage[], model: string): Promise<number> {
    let total = 0;
    for (const msg of messages) {
      total += await countTokens(msg.content, model);
    }
    return total;
  }
}
```

---

## 5. Phase 3: Protocol & Messaging

**Goal:** Replace Void's IPC-based messaging with Continue's protocol

**Duration:** 2-3 weeks

### 5.1 Protocol Mapping

Map Void's message types to Continue's protocol:

| Void Message | Continue Protocol | Notes |
|--------------|-------------------|-------|
| `sendLLMMessage` | `llm/streamChat` | Direct mapping |
| `abortLLMMessage` | `abort` | Use Continue's abort |
| `listModels` | `llm/list` | New endpoint |
| Thread management | Custom (keep Void's) | Not in Continue |

### 5.2 Create Protocol Bridge

```typescript
// protocol/VoidToContinueProtocolBridge.ts
import { ToCoreProtocol } from '@continuedev/core/protocol';
import { MainSendLLMMessageParams } from '../common/sendLLMMessageTypes';

export class ProtocolBridge {
  /**
   * Convert Void's sendLLMMessage params to Continue's llm/streamChat
   */
  toStreamChatProtocol(
    voidParams: MainSendLLMMessageParams
  ): ToCoreProtocol['llm/streamChat'][0] {
    return {
      messages: this.convertMessages(voidParams.messages),
      completionOptions: {
        temperature: voidParams.modelSelectionOptions?.temperature,
        maxTokens: voidParams.modelSelectionOptions?.maxTokens,
      },
      messageOptions: undefined,
    };
  }

  private convertMessages(messages: any[]): ChatMessage[] {
    // Convert Void's message format to Continue's
    return messages.map(msg => ({
      role: msg.role,
      content: typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content),
    }));
  }
}
```

### 5.3 Streaming Response Adapter

```typescript
// streaming/StreamResponseAdapter.ts
export class StreamResponseAdapter {
  /**
   * Converts Continue's streaming chunks to Void's format
   */
  static adaptChunk(
    continueChunk: ChatMessage,
    onText: OnText,
    onFinalMessage: OnFinalMessage
  ) {
    // Continue returns full messages, Void expects incremental text
    // Maintain state to track what's been sent
    let sentLength = 0;

    return {
      onChunk: (chunk: ChatMessage) => {
        const newText = chunk.content.slice(sentLength);
        sentLength = chunk.content.length;

        onText({
          fullText: chunk.content,
          fullReasoning: '',
          toolCall: undefined,
        });
      },
      onComplete: (final: ChatMessage) => {
        onFinalMessage({
          fullText: final.content,
          fullReasoning: '',
          anthropicReasoning: null,
        });
      },
    };
  }
}
```

---

## 6. Phase 4: UI Components

**Goal:** Optionally adopt Continue's React components where beneficial

**Duration:** 3-4 weeks

### 6.1 Component Analysis

**Void Components** (Keep):
- `SidebarChat.tsx` - Deeply integrated with Void's threading
- `ChatMarkdownRender.tsx` - Custom rendering logic
- `VoidInputBox2` - Void-specific @ mentions
- Thread selector, checkpointing UI

**Continue Components** (Potentially Adopt):
- `StyledMarkdownPreview` - Better markdown rendering
- `ModelSelect` - Model selection UI
- `mainInput` components - Modern input handling

### 6.2 Selective Component Integration

**Strategy:** Import Continue components as standalone, not wholesale replacement

```typescript
// components/ContinueModelSelect.tsx
import { ModelSelect as ContinueModelSelect } from '@continuedev/gui/components';
import { useSettingsState } from '../util/services';

export const VoidModelSelect: React.FC = () => {
  const settings = useSettingsState();

  return (
    <ContinueModelSelect
      models={settings.availableModels}
      selectedModel={settings.selectedModel}
      onSelect={(model) => {
        // Bridge to Void's settings
        voidSettingsService.setModel(model);
      }}
    />
  );
};
```

### 6.3 Markdown Rendering Upgrade

```typescript
// components/EnhancedMarkdownRender.tsx
import { StyledMarkdownPreview } from '@continuedev/gui/components';
import { ChatMarkdownRender } from './ChatMarkdownRender';

export const EnhancedMarkdownRender: React.FC<{ content: string }> = ({ content }) => {
  const useContinueMarkdown = useFeatureFlag('continue-markdown');

  if (useContinueMarkdown) {
    return <StyledMarkdownPreview>{content}</StyledMarkdownPreview>;
  }

  return <ChatMarkdownRender content={content} />;
};
```

---

## 7. Phase 5: Advanced Features

**Goal:** Leverage Continue's advanced features (indexing, retrieval, etc.)

**Duration:** 4-6 weeks

### 7.1 Codebase Indexing

Continue has `CodebaseIndexer` - we could integrate this for better context:

```typescript
// indexing/VoidCodebaseIndexer.ts
import { CodebaseIndexer } from '@continuedev/core/indexing/CodebaseIndexer';

export class VoidIndexingService {
  private continueIndexer: CodebaseIndexer;

  async indexWorkspace(workspacePaths: string[]) {
    await this.continueIndexer.refreshCodebaseIndex(workspacePaths);
  }

  async searchCodebase(query: string): Promise<Chunk[]> {
    return this.continueIndexer.search(query);
  }
}
```

### 7.2 Context Providers

Continue has rich context providers (`@codebase`, `@docs`, etc.):

```typescript
// context/ContinueContextIntegration.ts
export class ContinueContextProvider {
  /**
   * Use Continue's context providers for @ mentions
   */
  async getContextItems(
    providerName: string,
    query: string
  ): Promise<ContextItem[]> {
    const provider = this.continueCore.getContextProvider(providerName);
    return provider.getContextItems(query);
  }
}
```

### 7.3 Embeddings & Reranking

```typescript
// embeddings/EmbeddingsAdapter.ts
export class ContinueEmbeddingsAdapter {
  async generateEmbeddings(chunks: string[]): Promise<number[][]> {
    const embeddingsProvider = this.continueCore.configHandler.config.embeddingsProvider;
    return embeddingsProvider.embed(chunks);
  }

  async rerank(query: string, chunks: Chunk[]): Promise<number[]> {
    const reranker = this.continueCore.configHandler.config.reranker;
    return reranker.rerank(query, chunks);
  }
}
```

---

## 8. Testing Strategy

### 8.1 Unit Tests

**New Test Files:**
- `ConfigBridge.test.ts` - Config conversion tests
- `MessengerAdapter.test.ts` - IMessenger bridge tests
- `ProviderAdapter.test.ts` - Each provider adapter
- `StreamResponseAdapter.test.ts` - Streaming conversion

**Test Example:**
```typescript
// ConfigBridge.test.ts
describe('ConfigBridge', () => {
  it('should convert Void settings to Continue config', () => {
    const voidSettings = createMockVoidSettings();
    const bridge = new ConfigBridge(voidSettings);
    const continueConfig = bridge.toContinueConfig();

    expect(continueConfig.models).toHaveLength(3);
    expect(continueConfig.selectedModelByRole.chat).toBeDefined();
  });
});
```

### 8.2 Integration Tests

Test the full flow with Continue integrated:

```typescript
// integration/ContinueLLMIntegration.test.ts
describe('Continue LLM Integration', () => {
  it('should stream chat messages using Continue', async () => {
    const adapter = new ContinueLLMAdapter(continueCore, chatThreadService);

    const chunks: string[] = [];
    const generator = adapter.streamChat({
      messages: [{ role: 'user', content: 'Hello' }],
      onChunk: (text) => chunks.push(text),
      abortSignal: new AbortController().signal,
    });

    for await (const chunk of generator) {
      expect(chunk.role).toBe('assistant');
    }

    expect(chunks.length).toBeGreaterThan(0);
  });
});
```

### 8.3 A/B Testing

Implement feature flags to test Continue vs legacy side-by-side:

```typescript
// featureFlags.ts
export const CONTINUE_FEATURE_FLAGS = {
  USE_CONTINUE_ANTHROPIC: false,
  USE_CONTINUE_OPENAI: false,
  USE_CONTINUE_STREAMING: false,
  USE_CONTINUE_TOKEN_COUNTING: false,
};
```

---

## 9. Rollback Plan

### 9.1 Feature Flag Strategy

Every phase must be behind a feature flag:

```typescript
// settings/continueIntegration.ts
export interface ContinueIntegrationSettings {
  enabled: boolean;
  providers: {
    [K in ProviderName]?: {
      useContinue: boolean;
    };
  };
  features: {
    useStreamingAdapter: boolean;
    useTokenCounting: boolean;
    useIndexing: boolean;
  };
}
```

### 9.2 Rollback Procedure

1. **Immediate Rollback** - Disable feature flag
2. **Partial Rollback** - Disable specific providers
3. **Full Rollback** - Remove Continue dependencies (if catastrophic)

**Rollback Checklist:**
- [ ] Set feature flag to `false`
- [ ] Clear any cached Continue configs
- [ ] Restart extension host
- [ ] Verify legacy providers working
- [ ] Monitor error rates

---

## 10. Timeline & Resources

### 10.1 Estimated Timeline

| Phase | Duration | Dependencies |
|-------|----------|--------------|
| **Phase 1: Core Infrastructure** | 2-3 weeks | None |
| **Phase 2: Provider Migration** | 3-4 weeks | Phase 1 complete |
| **Phase 3: Protocol & Messaging** | 2-3 weeks | Phase 1 complete |
| **Phase 4: UI Components** | 3-4 weeks | Phases 1-3 complete |
| **Phase 5: Advanced Features** | 4-6 weeks | Phases 1-4 complete |
| **Testing & Refinement** | 2-3 weeks | Ongoing |
| **Documentation & Training** | 1-2 weeks | Final phase |

**Total Estimated Duration:** 17-25 weeks (4-6 months)

### 10.2 Resource Requirements

**Development Team:**
- 2 Senior Engineers (Full-time)
- 1 QA Engineer (Full-time for testing phases)
- 1 Technical Writer (Part-time for documentation)

**Infrastructure:**
- Staging environment for Continue testing
- A/B testing infrastructure
- Monitoring & logging enhancements

### 10.3 Risk Assessment

| Risk | Impact | Probability | Mitigation |
|------|--------|-------------|------------|
| Continue API breaking changes | High | Medium | Pin to specific versions, maintain adapter layer |
| Performance regression | High | Low | Benchmark each phase, A/B test |
| Feature incompatibility | Medium | Medium | Maintain legacy code paths |
| User config migration issues | High | Medium | Extensive migration testing, rollback plan |
| Dependency conflicts | Medium | Low | Careful dependency management |

---

## 11. Implementation Checklist

### Phase 1: Core Infrastructure ✓
- [ ] Add Continue dependencies to package.json
- [ ] Create adapter layer directory structure
- [ ] Implement ConfigBridge
- [ ] Implement MessengerAdapter
- [ ] Implement LLMServiceAdapter
- [ ] Write unit tests for adapters
- [ ] Feature flag setup

### Phase 2: Provider Migration
- [ ] Migrate backendProxy → continue-proxy
- [ ] Migrate anthropic → Continue Anthropic
- [ ] Migrate openAI → Continue OpenAI
- [ ] Migrate gemini → Continue Gemini
- [ ] Migrate ollama → Continue Ollama
- [ ] Tool handling adapter
- [ ] Token counting integration
- [ ] Provider migration tests

### Phase 3: Protocol & Messaging
- [ ] Protocol mapping implementation
- [ ] Create ProtocolBridge
- [ ] StreamResponseAdapter
- [ ] IPC → IMessenger bridge
- [ ] Protocol tests

### Phase 4: UI Components
- [ ] Evaluate Continue UI components
- [ ] Integrate ModelSelect
- [ ] Integrate StyledMarkdownPreview (optional)
- [ ] UI integration tests

### Phase 5: Advanced Features
- [ ] CodebaseIndexer integration
- [ ] Context providers integration
- [ ] Embeddings adapter
- [ ] Reranking integration
- [ ] Advanced feature tests

### Testing & Deployment
- [ ] End-to-end tests
- [ ] Performance benchmarks
- [ ] A/B testing setup
- [ ] Staged rollout plan
- [ ] Monitoring dashboards

### Documentation
- [ ] Architecture documentation
- [ ] Migration guide for developers
- [ ] User-facing changelog
- [ ] Troubleshooting guide

---

## 12. Success Metrics

### 12.1 Technical Metrics

- **Code Reduction:** Target 40% reduction in LLM provider code
- **Test Coverage:** Maintain >80% coverage in adapted components
- **Performance:** No regression in streaming latency (<5% variance)
- **Error Rate:** <1% increase in LLM call failures
- **Build Time:** No significant increase in build time

### 12.2 User Experience Metrics

- **Feature Parity:** 100% of existing features working
- **Config Migration:** 99%+ successful migrations
- **User Reports:** <5% increase in bug reports
- **Response Time:** Perceived latency improvement (qualitative)

---

## 13. Post-Integration Roadmap

After successful integration, we can leverage Continue's ecosystem:

1. **Regular Updates** - Stay current with Continue's releases
2. **New Providers** - Automatically get new providers Continue adds
3. **Community Features** - Contribute back to Continue project
4. **Advanced Features** - Leverage Continue's roadmap (MCP improvements, etc.)

---

## 14. Decision Log

| Date | Decision | Rationale | Approved By |
|------|----------|-----------|-------------|
| Oct 8, 2025 | Use adapter pattern | Maintains flexibility, easier rollback | - |
| Oct 8, 2025 | Incremental migration | Reduces risk, allows testing per phase | - |
| Oct 8, 2025 | Keep Void's threading | Too deeply integrated, Continue doesn't have equivalent | - |

---

## 15. Appendix

### A. Key Files to Modify

**Existing Void Files:**
- `src/vs/workbench/contrib/void/electron-main/llmMessage/sendLLMMessage.impl.ts` - Add Continue provider routing
- `src/vs/workbench/contrib/void/common/sendLLMMessageService.ts` - Integrate adapter
- `src/vs/workbench/contrib/void/browser/chatThreadService.ts` - Use Continue for LLM calls
- `src/vs/workbench/contrib/void/common/voidSettingsTypes.ts` - Add Continue settings

**New Files to Create:**
- All files in `continue-adapters/` directory (see Phase 1)
- Test files for each adapter
- Migration utilities

### B. Continue.dev Resources

- **GitHub:** https://github.com/continuedev/continue
- **Docs:** https://continue.dev/docs
- **Discord:** https://discord.gg/continue
- **Core Package:** `@continuedev/core`

### C. Example Migrations

See separate files:
- `CONTINUE_MIGRATION_ANTHROPIC_EXAMPLE.md`
- `CONTINUE_MIGRATION_TESTING_EXAMPLE.md`

---

## Conclusion

This integration plan provides a comprehensive, phased approach to replacing Void's chat service with Continue.dev's architecture. The key to success is:

1. **Incremental Migration** - One component at a time
2. **Adapter Pattern** - Maintains flexibility
3. **Feature Flags** - Easy rollback
4. **Comprehensive Testing** - Catch issues early
5. **Clear Timeline** - Manage expectations

**Next Steps:**
1. Review and approve this plan
2. Set up development environment
3. Begin Phase 1: Core Infrastructure
4. Schedule weekly sync meetings to track progress

---

**Document Version:** 1.0
**Last Updated:** October 8, 2025
**Authors:** AI Planning Assistant
**Status:** Awaiting Approval

