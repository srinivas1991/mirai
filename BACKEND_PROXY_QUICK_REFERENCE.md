# Backend Proxy Quick Reference

Quick reference guide for the Mirai backend proxy server integration with VSCode OSS.

## Architecture Overview

```
VSCode OSS (void)     →  HTTP POST  →  Mirai Backend (mirai)  →  LLM APIs
/desktop/void         →  /api/chat  →  /desktop/mirai         →  Anthropic, OpenAI, etc.
```

## Key Files

### VSCode OSS (`/desktop/void`)
- `src/vs/workbench/contrib/void/electron-main/llmMessage/sendLLMMessage.impl.ts` - Backend proxy client
- `src/vs/workbench/contrib/void/common/modelCapabilities.ts` - Model configurations

### Mirai Backend (`/desktop/mirai`)
- `app/lib/vscode-proxy/message-translator.ts` - Format conversion
- `app/lib/vscode-proxy/provider-implementations.ts` - LLM SDK integrations
- `app/lib/vscode-proxy/provider-adapter.ts` - Request orchestration
- `app/lib/vscode-proxy/xml-tool-extractor.ts` - Tool extraction fallback
- `app/lib/vscode-proxy/model-capabilities.ts` - Model specs

## Request Flow

```
1. User types in VSCode
2. sendLLMMessage() collects context
3. HTTP POST to Mirai backend /api/vscode/chat
4. Message translator: VSCode format → Internal format
5. Provider adapter: Route to correct implementation
6. Provider implementation: Call LLM SDK
7. Stream response back to VSCode
8. Token usage tracked & credits deducted
```

## API Endpoints

### Chat Completion
```http
POST /api/vscode/chat
Authorization: Bearer <mirai_token>
Content-Type: application/json

{
  "messages": [...],
  "providerName": "anthropic",
  "modelName": "claude-3-5-sonnet-20241022",
  "temperature": 0.7,
  "stream": true
}
```

### FIM (Autocomplete)
```http
POST /api/vscode/fim

{
  "prefix": "function add(a, b) { return ",
  "suffix": "; }",
  "providerName": "mistral",
  "modelName": "codestral-latest"
}
```

## Provider Implementations

| Provider | Chat | FIM | Native Tools | Format |
|----------|------|-----|--------------|--------|
| Anthropic | ✅ | ❌ | ✅ | anthropic-style |
| OpenAI | ✅ | ❌ | ✅ | openai-style |
| Gemini | ✅ | ❌ | ✅ | gemini-style |
| Ollama | ✅ | ✅ | ❌ | XML fallback |
| Mistral | ✅ | ✅ | ✅ | openai-style |
| Groq | ✅ | ❌ | ✅ | openai-style |
| DeepSeek | ✅ | ❌ | ✅ | openai-style |

## Provider Name Mapping

| VSCode Name | Mirai Name | Notes |
|-------------|------------|-------|
| `anthropic` | `Anthropic` | Claude models |
| `openAI` | `OpenAI` | GPT models |
| `gemini` | `Google` | Gemini models |
| `mistral` | `Mistral` | Mistral/Codestral |
| `groq` | `Groq` | Fast inference |
| `deepseek` | `Deepseek` | Code-specialized |
| `xAI` | `xAI` | Grok models |
| `ollama` | `Ollama` | Local models |

## Tool Support

### Native Tools (Best)
- Providers: Anthropic, OpenAI, Gemini, Mistral, Groq
- Format: JSON schema → Provider-specific format
- Streaming: Full support with incremental updates

### XML Tools (Fallback)
- Providers: Ollama, custom models
- Format: `<tool_name>params</tool_name>`
- Extraction: Real-time during streaming
- Available tools: `bash`, `read_file`, `write_file`, `web_search`, etc.

## Common Operations

### Enable Backend Proxy (VSCode)

```typescript
// In void settings
modelSelection = {
  providerName: 'backendProxy',
  modelName: 'claude-3-5-sonnet-20241022'
}

settingsOfProvider = {
  backendProxy: {
    endpoint: 'http://localhost:3002'
  }
}
```

### Add Provider (Mirai Backend)

```typescript
// 1. Add SDK dependency
npm install @provider/sdk

// 2. Create implementation in provider-implementations.ts
const sendProviderChat = async (params: SendChatParams) => {
  // ... SDK integration
}

// 3. Register in export
export const sendLLMMessageToProviderImplementation = {
  myProvider: {
    sendChat: sendProviderChat,
    sendFIM: null,
  }
}

// 4. Add capabilities in model-capabilities.ts
// 5. Add name mapping in message-translator.ts
```

### Handle Streaming

```typescript
// VSCode side (sendLLMMessage.impl.ts)
const response = await fetch(endpoint, { ... })
const reader = response.body.getReader()

while (true) {
  const { done, value } = await reader.read()
  if (done) break

  const chunk = JSON.parse(value)
  const text = chunk.choices[0]?.delta?.content || ''
  fullText += text

  onText({ fullText, fullReasoning: '' })
}

// Mirai side (provider-implementations.ts)
stream.on('text', (textDelta: string) => {
  currentFullText += textDelta
  onText({ fullText: currentFullText, fullReasoning: '' })
})
```

### Extract XML Tools

```typescript
// Automatic in provider-implementations.ts
const { newOnText, newOnFinalMessage } = extractXMLToolsWrapper(
  onText,
  onFinalMessage,
  chatMode
)

// Model generates: <bash>npm install</bash>
// Extracted: { name: 'bash', rawParams: { command: 'npm install' } }
```

## Configuration

### Environment Variables (Mirai)
```env
DATABASE_URL=postgresql://localhost:5432/mirai
PORT=3002
NODE_ENV=development
LOG_LEVEL=debug
```

### Database Tables
- `llm_provider_settings` - User API keys per provider
- `credit_transactions` - Credit usage tracking
- `token_usage_logs` - Token consumption logs
- `users` - User accounts & authentication

## Error Handling

### Common Errors

| Error | Code | Solution |
|-------|------|----------|
| Invalid token | 401 | Re-authenticate in VSCode |
| Insufficient credits | 402 | Purchase more credits |
| API key missing | 400 | Add provider API key in settings |
| Rate limit | 429 | Wait and retry |
| Model not found | 400 | Check model name spelling |

### Error Response Format
```json
{
  "error": {
    "message": "Human-readable error",
    "code": "ERROR_CODE",
    "type": "error_type"
  },
  "status": 400
}
```

## Development

### Start Development Servers

```bash
# Terminal 1: Mirai backend
cd /Users/srinivaskattimani/Desktop/mirai
npm run dev  # Port 3002

# Terminal 2: VSCode OSS
cd /Users/srinivaskattimani/Desktop/void
./scripts/code.sh  # Launches VSCode
```

### Test Request
```bash
curl -X POST http://localhost:3002/api/vscode/chat \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{
    "messages": [{"role": "user", "content": "Hello"}],
    "providerName": "anthropic",
    "modelName": "claude-3-5-sonnet-20241022",
    "stream": false
  }'
```

### Enable Debug Logging

VSCode OSS:
```typescript
// In sendLLMMessage.impl.ts
console.log('🎯 [Backend Proxy] Sending:', payload)
```

Mirai Backend:
```env
DEBUG=vscode-proxy:*
LOG_LEVEL=debug
```

## Performance Tips

1. **Streaming**: Always use `stream: true` for better UX
2. **Caching**: Cache model capabilities in memory
3. **Connection Pooling**: Reuse HTTP connections
4. **Token Estimation**: Pre-estimate to avoid credit issues
5. **Batch Requests**: Group multiple operations when possible

## Monitoring

### Key Metrics
- Request latency (p50, p95, p99)
- Token usage per request
- Error rate by provider
- Credit consumption rate
- Active streaming connections

### Logging
```typescript
logger.info('Chat completion', {
  userId,
  provider,
  model,
  tokens: { input, output },
  latency: 1234ms
})
```

## Security Checklist

- ✅ API keys encrypted at rest
- ✅ Token validation on every request
- ✅ Per-user credit limits
- ✅ Rate limiting enabled
- ✅ Input sanitization
- ✅ HTTPS in production
- ✅ No sensitive data in logs

## Troubleshooting

### Issue: Backend proxy not responding
```bash
# Check if backend is running
curl http://localhost:3002/health

# Check VSCode settings
cat ~/.config/Code/User/settings.json | grep backendProxy

# View backend logs
tail -f /var/log/mirai/backend.log
```

### Issue: Streaming stops
- Check network stability
- Increase timeout settings
- Review provider API status
- Check credit balance

### Issue: Tool calls not working
- Verify `specialToolFormat` in model capabilities
- Check `chatMode` is 'agent' or 'gather'
- Enable XML extraction fallback
- Review tool definition format

## Quick Commands

```bash
# Restart backend
pm2 restart mirai-backend

# View logs
pm2 logs mirai-backend --lines 100

# Check database
psql $DATABASE_URL -c "SELECT * FROM llm_provider_settings WHERE user_id='...'"

# Test provider
npm run test:provider anthropic

# Clear cache
redis-cli FLUSHDB
```

## Resources

- **Full Documentation**: `BACKEND_PROXY_ARCHITECTURE.md`
- **VSCode OSS Repo**: `/Users/srinivaskattimani/Desktop/void`
- **Mirai Backend Repo**: `/Users/srinivaskattimani/Desktop/mirai`
- **Provider SDKs**:
  - Anthropic: https://github.com/anthropics/anthropic-sdk-typescript
  - OpenAI: https://github.com/openai/openai-node
  - Gemini: https://github.com/google/generative-ai-js

## Support

- GitHub Issues: File bugs and feature requests
- Discord: Community support channel
- Docs: https://docs.mirai.ai/vscode-proxy
- Email: support@mirai.ai

