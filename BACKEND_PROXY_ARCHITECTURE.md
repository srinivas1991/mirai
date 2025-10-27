# Backend Proxy Server Architecture

## Overview

The Mirai backend proxy server (`/Users/srinivaskattimani/Desktop/mirai`) acts as a centralized gateway for all LLM provider communications from VSCode OSS (`/Users/srinivaskattimani/Desktop/void`). It provides a unified interface to multiple AI providers while handling authentication, token usage tracking, credit management, and message format translation.

## System Architecture

```
┌────────────────────────────────────────────────────────────────┐
│                    VSCode OSS (Void Codebase)                  │
│  /Users/srinivaskattimani/Desktop/void                         │
│                                                                 │
│  ┌──────────────────────────────────────────────────────────┐ │
│  │  sendLLMMessage.ts                                        │ │
│  │  - Collects user messages, tools, settings               │ │
│  │  - Determines provider (backendProxy)                    │ │
│  │  - Streams responses via callbacks                       │ │
│  └────────────────┬─────────────────────────────────────────┘ │
│                   │                                            │
│  ┌────────────────▼─────────────────────────────────────────┐ │
│  │  sendLLMMessage.impl.ts                                   │ │
│  │  - _sendBackendProxyChat()                               │ │
│  │  - Sends HTTP POST to backend proxy                      │ │
│  │  - Handles streaming response                            │ │
│  └────────────────┬─────────────────────────────────────────┘ │
└───────────────────┼──────────────────────────────────────────┘
                    │
                    │ HTTP POST
                    │ /api/vscode/chat or /api/vscode/fim
                    │
┌───────────────────▼──────────────────────────────────────────┐
│              Mirai Backend Proxy Server                       │
│  /Users/srinivaskattimani/Desktop/mirai                       │
│                                                                │
│  ┌──────────────────────────────────────────────────────────┐│
│  │ 1. API Routes (app/routes/)                              ││
│  │    - Receives VSCode requests                            ││
│  │    - Validates authentication                            ││
│  │    - Validates request format                            ││
│  └────────────────┬─────────────────────────────────────────┘│
│                   │                                           │
│  ┌────────────────▼─────────────────────────────────────────┐│
│  │ 2. Message Translator                                    ││
│  │    app/lib/vscode-proxy/message-translator.ts            ││
│  │    - Converts VSCode format to internal format           ││
│  │    - Maps provider names (openAI → OpenAI)               ││
│  │    - Extracts system messages                            ││
│  │    - Validates request structure                         ││
│  └────────────────┬─────────────────────────────────────────┘│
│                   │                                           │
│  ┌────────────────▼─────────────────────────────────────────┐│
│  │ 3. Provider Adapter Service                              ││
│  │    app/lib/vscode-proxy/provider-adapter.ts              ││
│  │    - Routes to correct provider implementation           ││
│  │    - Handles credit checking/deduction                   ││
│  │    - Manages streaming callbacks                         ││
│  │    - Tracks token usage                                  ││
│  └────────────────┬─────────────────────────────────────────┘│
│                   │                                           │
│  ┌────────────────▼─────────────────────────────────────────┐│
│  │ 4. Provider Implementations                              ││
│  │    app/lib/vscode-proxy/provider-implementations.ts      ││
│  │    - sendAnthropicChat()                                 ││
│  │    - sendOpenAIChat()                                    ││
│  │    - sendGeminiChat()                                    ││
│  │    - sendOllamaChat()                                    ││
│  │    - sendMistralFIM()                                    ││
│  │    Uses native SDKs:                                     ││
│  │    • @anthropic-ai/sdk                                   ││
│  │    • openai                                              ││
│  │    • @google/genai                                       ││
│  │    • ollama                                              ││
│  │    • @mistralai/mistralai                                ││
│  └────────────────┬─────────────────────────────────────────┘│
│                   │                                           │
│  ┌────────────────▼─────────────────────────────────────────┐│
│  │ 5. XML Tool Extractor (for non-native tool support)     ││
│  │    app/lib/vscode-proxy/xml-tool-extractor.ts            ││
│  │    - Extracts tool calls from XML-formatted text         ││
│  │    - Parses <bash>, <read_file>, <web_search>, etc.     ││
│  │    - Falls back when native tools unavailable            ││
│  └────────────────┬─────────────────────────────────────────┘│
│                   │                                           │
│  ┌────────────────▼─────────────────────────────────────────┐│
│  │ 6. Model Capabilities                                    ││
│  │    app/lib/vscode-proxy/model-capabilities.ts            ││
│  │    - Defines capabilities per model                      ││
│  │    - Context windows, token limits                       ││
│  │    - Tool support detection                              ││
│  │    - System message handling                             ││
│  └──────────────────────────────────────────────────────────┘│
│                                                                │
│  ┌──────────────────────────────────────────────────────────┐│
│  │ Supporting Services                                       ││
│  │ • Credit Manager - tracks usage, enforces limits         ││
│  │ • Auth Bridge - validates Mirai tokens                   ││
│  │ • Provider Database - stores API keys, settings          ││
│  │ • Prisma - database ORM for persistence                  ││
│  └──────────────────────────────────────────────────────────┘│
└───────────────────┬──────────────────────────────────────────┘
                    │
                    ▼
        ┌───────────────────────┐
        │  External LLM APIs    │
        │  • Anthropic          │
        │  • OpenAI             │
        │  • Google Gemini      │
        │  • Local Ollama       │
        │  • Mistral            │
        │  • Groq, DeepSeek, etc│
        └───────────────────────┘
```

## Core Components

### 1. Message Translator (`message-translator.ts`)

**Purpose**: Translate between VSCode message format and Mirai's internal format.

**Key Functions**:

```typescript
// Translate VSCode chat request to internal format
translateVSCodeChatRequest(vscodeRequest, userId)

// Translate VSCode FIM (Fill-In-Middle) request
translateVSCodeFIMRequest(vscodeRequest, userId)

// Convert streaming chunks to VSCode format
translateStreamChunk(chunk, modelName)

// Map provider names between formats
mapProviderName(vscodeProviderName) // openAI → OpenAI
```

**Provider Name Mapping**:
```typescript
const providerNameMapping = {
  'anthropic' → 'Anthropic',
  'openAI' → 'OpenAI',
  'gemini' → 'Google',
  'mistral' → 'Mistral',
  'groq' → 'Groq',
  'deepseek' → 'Deepseek',
  'xAI' → 'xAI',
  'ollama' → 'Ollama',
  // ... more
};
```

**Message Format Conversion**:

VSCode Format:
```typescript
{
  role: 'user' | 'assistant' | 'system' | 'tool',
  content: string,
  tool_calls?: [...],
  tool_call_id?: string
}
```

Internal Format:
```typescript
{
  role: 'user' | 'assistant' | 'system' | 'tool',
  content: string,
  tool_calls?: [...],
  tool_call_id?: string,
  // Additional metadata for tracking
}
```

### 2. Provider Implementations (`provider-implementations.ts`)

**Purpose**: Direct SDK integrations with each LLM provider.

**Supported Providers**:

#### Anthropic (Claude)
```typescript
sendAnthropicChat({
  messages,
  separateSystemMessage, // System message handled separately
  tools,                 // Native Anthropic tool format
  onText,               // Streaming callback
  onFinalMessage,       // Completion callback
  onError,              // Error callback
  settingsOfProvider,   // API key, config
  modelName,            // claude-3-5-sonnet-20241022, etc.
})
```

Features:
- Native tool support (`anthropic-style`)
- Streaming with `anthropic.messages.stream()`
- Reasoning block extraction (`thinking` blocks)
- Token usage reporting

#### OpenAI (GPT)
```typescript
sendOpenAIChat({
  messages,
  tools,          // Native OpenAI tool format
  onText,
  onFinalMessage,
  modelName,      // gpt-4, gpt-4-turbo, etc.
})
```

Features:
- Native tool support (`openai-style`)
- Streaming with `openai.chat.completions.create()`
- Tool call delta accumulation
- Token estimation

#### Google Gemini
```typescript
sendGeminiChat({
  messages,
  separateSystemMessage, // System instruction
  onText,
  onFinalMessage,
  modelName,            // gemini-2.0-flash-exp, etc.
})
```

Features:
- System instruction support
- Streaming with `genAI.models.generateContentStream()`
- Message format conversion (role: 'model' vs 'assistant')

#### Ollama (Local Models)
```typescript
sendOllamaChat({
  messages,
  onText,
  onFinalMessage,
  modelName,     // Local model name
})

sendOllamaFIM({ // Fill-in-middle for autocomplete
  prefix,
  suffix,
  stopTokens,
})
```

Features:
- Local model support
- No API key required
- FIM (Fill-In-Middle) for autocomplete
- Configurable endpoint

#### Mistral
```typescript
sendMistralFIM({
  prefix,
  suffix,
  stopTokens,
  modelName,     // codestral-latest, etc.
})
```

Features:
- Native FIM support for code completion
- OpenAI-compatible chat API
- Specialized for code tasks

**OpenAI-Compatible Providers**:

These providers use `sendOpenAIChat()` with different endpoints:
- **Groq**: Fast inference for Llama, Mixtral models
- **DeepSeek**: Coding-specialized models
- **xAI**: Grok models
- **Mistral**: Chat endpoints

### 3. Provider Adapter Service (`provider-adapter.ts`)

**Purpose**: Orchestrate provider calls with authentication, credit management, and error handling.

**Key Class**: `VSCodeProxyService`

```typescript
class VSCodeProxyService {
  // Handle chat completion request
  async handleChatCompletion(
    request: InternalChatRequest,
    callbacks: StreamCallbacks
  ): Promise<CompletionResult>

  // Handle FIM request for autocomplete
  async handleFIMCompletion(
    request: InternalFIMRequest,
    callbacks: StreamCallbacks
  ): Promise<FIMResult>

  // Get model capabilities
  getModelCapabilities(
    providerName: string,
    modelName: string
  ): ModelCapabilities

  // Check provider availability
  isProviderAvailable(providerName: string): boolean
}
```

**Request Flow**:

1. **Validate Request**
   - Check required fields (messages, providerName, modelName)
   - Validate user authentication
   - Check credit balance

2. **Load Provider Settings**
   - Fetch API keys from database
   - Load provider-specific configuration
   - Get model capabilities

3. **Deduct Credits** (Pre-charge)
   - Estimate token usage
   - Deduct estimated credits
   - Track usage session

4. **Execute Provider Call**
   - Route to appropriate implementation
   - Handle streaming callbacks
   - Apply XML tool extraction if needed

5. **Report Final Usage**
   - Calculate actual tokens used
   - Refund overcharged credits
   - Log usage to database

6. **Error Handling**
   - Refund credits on error
   - Log error details
   - Return user-friendly message

### 4. XML Tool Extractor (`xml-tool-extractor.ts`)

**Purpose**: Extract tool calls from XML-formatted text for providers without native tool support.

**Supported Tool Tags**:
```xml
<bash>command here</bash>
<read_file>path/to/file</read_file>
<write_file>path/to/file</write_file>
<web_search>query here</web_search>
<str_replace_editor>content</str_replace_editor>
<computer>action</computer>
<file_search>pattern</file_search>
<list_files>directory</list_files>
<create_folder>path</create_folder>
<move_file>source to dest</move_file>
<copy_file>source to dest</copy_file>
<delete_file>path</delete_file>
```

**How It Works**:

```typescript
extractXMLToolsWrapper(onText, onFinalMessage, chatMode)
```

1. **Streaming Detection**: As text streams, detect XML tool tags
2. **Buffer Management**: Buffer partial tags during streaming
3. **Tag Matching**: Match complete opening and closing tags
4. **Content Extraction**: Extract tool name and parameters
5. **Tool Call Object**: Create `RawToolCallObj` with parsed data
6. **Text Cleanup**: Remove tool XML from visible text

**Example**:

Input stream:
```
Here's the solution:
<bash>
npm install axios
</bash>
This will install axios...
```

Output:
- `fullText`: "Here's the solution:\nThis will install axios..."
- `toolCall`: `{ name: 'bash', rawParams: { command: 'npm install axios' } }`

**When to Use**:
- Provider lacks native tool support
- Chat mode is 'agent' or 'gather'
- Model doesn't support function calling

### 5. Model Capabilities (`model-capabilities.ts`)

**Purpose**: Define capabilities and constraints for each model.

**Capability Structure**:

```typescript
interface ModelCapabilities {
  modelName: string;
  recognizedModelName: string;
  contextWindow: number;           // Max tokens
  reservedOutputTokenSpace: number; // Max output tokens
  supportsSystemMessage: 'system-role' | 'developer-role' | 'separated' | false;
  specialToolFormat?: 'openai-style' | 'anthropic-style' | 'gemini-style';
  supportsFIM: boolean;            // Fill-in-middle
  reasoningCapabilities?: {
    canIOReasoning: boolean;
    openSourceThinkTags?: { start: string; end: string };
  };
  additionalOpenAIPayload?: any;  // Extra parameters
}
```

**Example Capabilities**:

**Claude 3.5 Sonnet**:
```typescript
{
  contextWindow: 200000,
  reservedOutputTokenSpace: 8192,
  supportsSystemMessage: 'separated',
  specialToolFormat: 'anthropic-style',
  supportsFIM: false,
  reasoningCapabilities: {
    canIOReasoning: true,
  }
}
```

**GPT-4o**:
```typescript
{
  contextWindow: 128000,
  reservedOutputTokenSpace: 16384,
  supportsSystemMessage: 'system-role',
  specialToolFormat: 'openai-style',
  supportsFIM: false,
}
```

**Codestral (Mistral)**:
```typescript
{
  contextWindow: 32000,
  reservedOutputTokenSpace: 8192,
  supportsSystemMessage: 'system-role',
  specialToolFormat: 'openai-style',
  supportsFIM: true, // ✅ Supports FIM
}
```

**Provider Capabilities**:

```typescript
interface ProviderCapabilities {
  supportsChat: boolean;
  supportsFIM: boolean;
  supportsTools: boolean;
  supportsReasoning: boolean;
  supportsStreaming: boolean;
  providerReasoningIOSettings?: { ... };
}
```

### 6. Auth Bridge (`auth-bridge.ts`)

**Purpose**: Validate Mirai authentication tokens from VSCode requests.

**Authentication Flow**:

1. VSCode sends request with `Authorization: Bearer <token>`
2. Auth bridge validates token against Mirai user database
3. Extracts user ID and permissions
4. Checks subscription status and credit balance
5. Returns validated user context or error

### 7. Credit Manager

**Purpose**: Track and manage user credit consumption.

**Key Operations**:

```typescript
// Check if user has sufficient credits
await creditManager.hasCredits(userId, estimatedCost)

// Deduct credits (pre-charge)
await creditManager.deductCredits(userId, amount, metadata)

// Refund credits (on error or overcharge)
await creditManager.refundCredits(userId, amount, reason)

// Get usage statistics
await creditManager.getUsageStats(userId)
```

**Token-to-Credit Conversion**:
- Input tokens: 1 token = 0.01 credits
- Output tokens: 1 token = 0.02 credits
- (Configurable per provider/model)

## Request/Response Flow

### Chat Completion Request

**1. VSCode OSS → Backend Proxy**

```typescript
POST /api/vscode/chat

Headers:
  Authorization: Bearer <mirai_token>
  Content-Type: application/json

Body:
{
  "messages": [
    { "role": "system", "content": "You are a helpful assistant" },
    { "role": "user", "content": "Explain quantum computing" }
  ],
  "providerName": "anthropic",
  "modelName": "claude-3-5-sonnet-20241022",
  "temperature": 0.7,
  "max_tokens": 4000,
  "stream": true,
  "tools": [...], // Optional MCP tools
  "chatMode": "agent"
}
```

**2. Message Translation**

```typescript
// Translate to internal format
const internalRequest = {
  messages: [...],           // Processed messages
  providerName: "Anthropic", // Normalized
  modelName: "claude-3-5-sonnet-20241022",
  userId: "user_123",        // From token
  systemMessage: "You are...", // Extracted
  temperature: 0.7,
  maxTokens: 4000,
  tools: [...],
  chatMode: "agent"
}
```

**3. Provider Execution**

```typescript
// Load provider settings (API keys)
const settings = await db.getProviderSettings(userId)

// Check/deduct credits
await creditManager.deductCredits(userId, estimatedTokens)

// Call provider implementation
await sendAnthropicChat({
  messages: internalRequest.messages,
  separateSystemMessage: internalRequest.systemMessage,
  tools: convertedTools,
  settingsOfProvider: settings,
  modelName: internalRequest.modelName,
  onText: ({ fullText, toolCall }) => {
    // Stream back to VSCode
    stream.write(translateStreamChunk({
      type: 'content',
      delta: fullText
    }))
  },
  onFinalMessage: ({ fullText, tokenUsage }) => {
    // Report usage, refund if needed
    await creditManager.reportUsage(userId, tokenUsage)
  }
})
```

**4. Streaming Response**

```typescript
// Stream chunks in VSCode-compatible format
data: {"id":"chunk_1","object":"chat.completion.chunk","created":1234567890,"model":"claude-3-5-sonnet-20241022","choices":[{"index":0,"delta":{"role":"assistant","content":"Quantum"}}]}

data: {"id":"chunk_2","object":"chat.completion.chunk","created":1234567890,"model":"claude-3-5-sonnet-20241022","choices":[{"index":0,"delta":{"content":" computing"}}]}

// ... more chunks

data: {"id":"chunk_final","object":"chat.completion.chunk","created":1234567890,"model":"claude-3-5-sonnet-20241022","choices":[{"index":0,"delta":{},"finish_reason":"stop"}],"usage":{"prompt_tokens":50,"completion_tokens":200,"total_tokens":250}}

data: [DONE]
```

### FIM (Fill-In-Middle) Request

**Used for**: Code autocomplete in VSCode

```typescript
POST /api/vscode/fim

Body:
{
  "prefix": "function calculateSum(a, b) {\n  return ",
  "suffix": ";\n}",
  "providerName": "mistral",
  "modelName": "codestral-latest",
  "temperature": 0.1,
  "stopTokens": ["\n", ";"]
}
```

**Response**:
```json
{
  "id": "fim_123",
  "text": "a + b",
  "finishReason": "stop",
  "usage": {
    "promptTokens": 20,
    "completionTokens": 3,
    "totalTokens": 23
  }
}
```

## Tool Support Architecture

### Native Tool Support

**Providers with Native Tools**:
- Anthropic (Claude): `anthropic-style`
- OpenAI (GPT): `openai-style`
- Google (Gemini): `gemini-style`
- OpenAI-compatible (Groq, Mistral, DeepSeek): `openai-style`

**Tool Format Conversion**:

MCP Tool Definition:
```typescript
{
  name: "read_file",
  description: "Read contents of a file",
  input_schema: {
    type: "object",
    properties: {
      path: { type: "string", description: "File path" }
    },
    required: ["path"]
  }
}
```

Anthropic Format:
```typescript
{
  name: "read_file",
  description: "Read contents of a file",
  input_schema: {
    type: "object",
    properties: {
      path: { type: "string", description: "File path" }
    },
    required: ["path"]
  }
}
```

OpenAI Format:
```typescript
{
  type: "function",
  function: {
    name: "read_file",
    description: "Read contents of a file",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "File path" }
      },
      required: ["path"]
    }
  }
}
```

### XML Tool Extraction (Fallback)

**When**: Provider doesn't support native tools

**Process**:
1. System prompt instructs model to use XML format
2. Model generates: `<read_file>path/to/file</read_file>`
3. XML extractor detects tags during streaming
4. Parses tool name and parameters
5. Creates tool call object
6. Removes XML from visible output

## Configuration

### VSCode OSS Configuration

Location: `src/vs/workbench/contrib/void/electron-main/llmMessage/sendLLMMessage.impl.ts`

```typescript
// Backend proxy configuration
if (providerName === 'backendProxy') {
  const thisConfig = settingsOfProvider.backendProxy
  const endpoint = thisConfig.endpoint || 'http://localhost:3002'

  // Send request to backend proxy
  const response = await fetch(`${endpoint}/api/vscode/chat`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${miraiToken}`
    },
    body: JSON.stringify({
      messages,
      providerName: actualProviderName,
      modelName,
      temperature,
      max_tokens,
      stream: true,
      tools: toolsArray,
      chatMode
    })
  })
}
```

### Mirai Backend Configuration

**Environment Variables**:
```env
# Database
DATABASE_URL=postgresql://...

# API Keys (stored in database per user)
# Retrieved dynamically from llm_provider_settings table

# Server
PORT=3002
NODE_ENV=production

# Credits
DEFAULT_CREDIT_BALANCE=1000
CREDIT_REFILL_RATE=100/day
```

**Database Schema**:

```sql
-- User LLM provider settings
CREATE TABLE llm_provider_settings (
  id UUID PRIMARY KEY,
  user_id UUID REFERENCES users(id),
  provider_name VARCHAR(50), -- 'Anthropic', 'OpenAI', etc.
  api_key TEXT,
  endpoint TEXT,
  config JSONB,
  created_at TIMESTAMP,
  updated_at TIMESTAMP
);

-- Credit tracking
CREATE TABLE credit_transactions (
  id UUID PRIMARY KEY,
  user_id UUID REFERENCES users(id),
  amount DECIMAL,
  type VARCHAR(20), -- 'deduction', 'refund', 'purchase'
  metadata JSONB,
  created_at TIMESTAMP
);

-- Token usage logs
CREATE TABLE token_usage_logs (
  id UUID PRIMARY KEY,
  user_id UUID REFERENCES users(id),
  provider_name VARCHAR(50),
  model_name VARCHAR(100),
  prompt_tokens INTEGER,
  completion_tokens INTEGER,
  total_tokens INTEGER,
  cost_credits DECIMAL,
  metadata JSONB,
  created_at TIMESTAMP
);
```

## Error Handling

### Common Error Scenarios

**1. Authentication Failure**
```json
{
  "error": {
    "message": "Invalid authentication token",
    "code": "AUTH_INVALID",
    "type": "authentication_error"
  },
  "status": 401
}
```

**2. Insufficient Credits**
```json
{
  "error": {
    "message": "Insufficient credits. Required: 50, Available: 10",
    "code": "INSUFFICIENT_CREDITS",
    "type": "credit_error"
  },
  "status": 402
}
```

**3. Provider API Key Missing**
```json
{
  "error": {
    "message": "Anthropic API key not configured. Please add your API key in settings.",
    "code": "PROVIDER_NOT_CONFIGURED",
    "type": "configuration_error"
  },
  "status": 400
}
```

**4. Rate Limit**
```json
{
  "error": {
    "message": "Rate limit exceeded. Please try again in 60 seconds.",
    "code": "RATE_LIMIT_EXCEEDED",
    "type": "rate_limit_error"
  },
  "status": 429
}
```

**5. Model Not Supported**
```json
{
  "error": {
    "message": "Model 'gpt-5' not recognized for provider OpenAI",
    "code": "MODEL_NOT_FOUND",
    "type": "validation_error"
  },
  "status": 400
}
```

### Error Recovery

**Credit Refunds**:
- Automatic refund on provider API errors
- Refund overcharged credits based on actual usage
- Refund if request fails before completion

**Retry Logic** (VSCode side):
- Exponential backoff for network errors
- Max 3 retries with 1s, 2s, 4s delays
- Don't retry on authentication or validation errors

## Performance Optimization

### Streaming

**Benefits**:
- Immediate response to user
- Lower perceived latency
- Progressive UI updates

**Implementation**:
```typescript
// Server-Sent Events (SSE) streaming
response.setHeader('Content-Type', 'text/event-stream');
response.setHeader('Cache-Control', 'no-cache');
response.setHeader('Connection', 'keep-alive');

// Stream chunks as they arrive
stream.on('chunk', (chunk) => {
  response.write(`data: ${JSON.stringify(chunk)}\n\n`);
});

stream.on('end', () => {
  response.write('data: [DONE]\n\n');
  response.end();
});
```

### Caching

**Model Capabilities Cache**:
- Cache model capabilities in memory
- Avoid repeated lookups
- Invalidate on configuration change

**Provider Settings Cache**:
- Cache API keys per user session
- Reduce database queries
- Clear on settings update

### Connection Pooling

- Reuse HTTP connections to providers
- Reduce handshake overhead
- Configure per-provider pools

## Security Considerations

### API Key Management

**Storage**:
- API keys encrypted at rest in database
- Never logged in plain text
- Masked in error messages

**Access**:
- Keys only accessible to authenticated users
- Per-user isolation (no shared keys)
- Admin cannot view user keys

### Request Validation

**Input Sanitization**:
- Validate all input fields
- Check message content length
- Sanitize file paths in tool calls

**Rate Limiting**:
- Per-user request limits
- Per-provider rate limits
- Sliding window algorithm

### Token Security

**Mirai Auth Tokens**:
- JWT with expiration
- Validated on every request
- Revocable via database

## Monitoring and Logging

### Metrics Tracked

**Per Request**:
- Request/response latency
- Token usage (input/output)
- Provider errors
- Credit deductions

**Per User**:
- Daily/monthly token usage
- Credit balance
- Provider usage distribution
- Error rate

**Per Provider**:
- Request volume
- Success rate
- Average latency
- Token consumption

### Logging

**Log Levels**:
- `DEBUG`: Detailed request/response data
- `INFO`: Request start/end, provider calls
- `WARN`: Retries, near-limit warnings
- `ERROR`: Provider errors, failed requests

**Log Format**:
```json
{
  "level": "info",
  "timestamp": "2025-10-14T12:34:56.789Z",
  "component": "vscode-proxy.provider-adapter",
  "userId": "user_123",
  "providerName": "Anthropic",
  "modelName": "claude-3-5-sonnet-20241022",
  "requestId": "req_abc123",
  "message": "Chat completion started",
  "metadata": {
    "messageCount": 5,
    "hasTools": true,
    "stream": true
  }
}
```

## Development Workflow

### Local Development Setup

1. **Start Mirai Backend**:
```bash
cd /Users/srinivaskattimani/Desktop/mirai
npm install
npm run dev  # Runs on port 3002
```

2. **Configure VSCode OSS**:
```typescript
// In Void settings
{
  "backendProxy": {
    "endpoint": "http://localhost:3002"
  }
}
```

3. **Set Model Selection**:
```typescript
modelSelection = {
  providerName: 'backendProxy',
  modelName: 'claude-3-5-sonnet-20241022'
}
```

### Testing

**Unit Tests**:
```bash
# Test message translation
npm test app/lib/vscode-proxy/message-translator.test.ts

# Test provider implementations
npm test app/lib/vscode-proxy/provider-implementations.test.ts

# Test XML tool extraction
npm test app/lib/vscode-proxy/xml-tool-extractor.test.ts
```

**Integration Tests**:
```bash
# Test end-to-end chat flow
npm test tests/integration/vscode-chat.test.ts

# Test FIM completion
npm test tests/integration/vscode-fim.test.ts
```

### Debugging

**Enable Debug Logs**:
```env
DEBUG=vscode-proxy:*
LOG_LEVEL=debug
```

**VSCode OSS Console**:
```typescript
// In sendLLMMessage.impl.ts
console.log('🎯 [Backend Proxy] Request:', requestPayload);
console.log('📡 [Backend Proxy] Response:', responseData);
```

**Mirai Backend Logs**:
```typescript
logger.debug('Received chat request:', {
  provider: request.providerName,
  model: request.modelName,
  messageCount: request.messages.length
});
```

## Deployment

### Production Architecture

```
┌────────────────┐
│  VSCode OSS    │
│  (Client)      │
└────────┬───────┘
         │
         │ HTTPS
         ▼
┌────────────────┐
│  Load Balancer │
│  (Nginx/Traefik│
└────────┬───────┘
         │
         │
    ┌────┴────┐
    │         │
    ▼         ▼
┌────────┐ ┌────────┐
│ Mirai  │ │ Mirai  │
│ Node 1 │ │ Node 2 │
│ :3002  │ │ :3002  │
└────┬───┘ └───┬────┘
     │         │
     └────┬────┘
          │
          ▼
    ┌──────────┐
    │PostgreSQL│
    │ Database │
    └──────────┘
```

### Environment Configuration

**Production**:
```env
NODE_ENV=production
PORT=3002
DATABASE_URL=postgresql://prod-db:5432/mirai
REDIS_URL=redis://prod-redis:6379
LOG_LEVEL=info
ENABLE_METRICS=true
RATE_LIMIT_ENABLED=true
```

### Scaling Considerations

**Horizontal Scaling**:
- Multiple Mirai backend instances
- Stateless design (no in-memory session)
- Shared database for provider settings

**Vertical Scaling**:
- Increase memory for caching
- More CPU for concurrent streams
- Faster disk for database

**Database Optimization**:
- Index on `user_id`, `provider_name`
- Partition token usage logs by date
- Archive old credit transactions

## Troubleshooting

### Common Issues

**Issue**: "Backend proxy not responding"
```
Solution:
1. Check Mirai backend is running: curl http://localhost:3002/health
2. Verify endpoint in VSCode settings
3. Check firewall/network connectivity
4. Review backend logs for errors
```

**Issue**: "Invalid authentication token"
```
Solution:
1. Re-authenticate in VSCode (Accounts → Sign in)
2. Check token expiration
3. Verify database connection
4. Clear VSCode token cache
```

**Issue**: "Provider API key not found"
```
Solution:
1. Add API key in Mirai settings
2. Verify key is stored in database
3. Check provider name spelling (case-sensitive)
4. Ensure user has permission to access provider
```

**Issue**: "Streaming stops mid-response"
```
Solution:
1. Check network stability
2. Increase request timeout
3. Review backend logs for errors
4. Verify provider API status
```

## Future Enhancements

### Planned Features

1. **Response Caching**
   - Cache identical requests
   - Configurable TTL
   - Per-user cache isolation

2. **Batch Requests**
   - Support multiple messages in one request
   - Reduce HTTP overhead
   - Better for code analysis tasks

3. **Provider Fallback**
   - Automatic fallback to backup provider
   - Configurable fallback rules
   - Preserve tool calls across fallback

4. **Advanced Monitoring**
   - Real-time dashboard
   - Cost analytics
   - Performance graphs

5. **Multi-Model Orchestration**
   - Route different tasks to best model
   - Parallel model calls
   - Result synthesis

## License

Copyright 2025 Glass Devtools, Inc. All rights reserved.
Licensed under the Apache License, Version 2.0.

