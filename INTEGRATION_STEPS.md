# VSCode-Backend Integration Steps

## What You Have

### Backend (Mirai - /Users/srinivaskattimani/Desktop/mirai) ✅
- ✅ Complete workflow system with DAG execution
- ✅ SSE streaming endpoint: `GET /api/v1/workflow/:id/stream`
- ✅ DAG visualization endpoint: `GET /api/v1/workflow/:id/dag`
- ✅ Node control endpoints: `POST /api/v1/workflow/:id/node/:nodeId`
- ✅ Health & metrics endpoints
- ✅ Multi-tenancy, rate limiting, observability
- Running on: **http://localhost:5173**

### Frontend (VSCode - /Users/srinivaskattimani/Desktop/void) ⚠️
- ✅ Workflow tree view (workflowTreeView.ts)
- ✅ SSE streaming service (workflowStreamService.ts)
- ✅ Basic workflow actions (workflowActions.ts)
- ⚠️ **Using old endpoint**: http://localhost:3002 (needs update)
- ❌ Missing: Resume/Retry/Update actions
- ❌ Missing: API client service

---

## Integration Steps

### Step 1: Update Endpoint URLs (2 minutes)

**File 1:** `/Users/srinivaskattimani/Desktop/void/src/vs/workbench/contrib/void/browser/workflowStreamService.ts`

Line 54 - Change:
```typescript
// OLD:
const backendEndpoint = this._settingsService.state.settingsOfProvider.backendProxy?.endpoint || 'http://localhost:3002';

// NEW:
const backendEndpoint = this._settingsService.state.settingsOfProvider.backendProxy?.endpoint || 'http://localhost:5173';
```

**File 2:** `/Users/srinivaskattimani/Desktop/void/src/vs/workbench/contrib/void/browser/workflowTreeView.ts`

Line 85 - Change:
```typescript
// OLD:
const backendEndpoint = this._settingsService.state.settingsOfProvider.backendProxy?.endpoint || 'http://localhost:3002';

// NEW:
const backendEndpoint = this._settingsService.state.settingsOfProvider.backendProxy?.endpoint || 'http://localhost:5173';
```

### Step 2: Add API Service (5 minutes)

**Create file:** `/Users/srinivaskattimani/Desktop/void/src/vs/workbench/contrib/void/browser/workflowApiService.ts`

Copy contents from: `/Users/srinivaskattimani/Desktop/void/WORKFLOW_API_SERVICE.ts`

This adds:
- `resumeWorkflow(workflowId, nodeId)` 
- `retryStep(workflowId, nodeId, stepId?)`
- `updateNodeInputs(workflowId, nodeId, inputs)`
- `getWorkflowStatus(workflowId)`

### Step 3: Add Control Actions (5 minutes)

**Edit file:** `/Users/srinivaskattimani/Desktop/void/src/vs/workbench/contrib/void/browser/workflowActions.ts`

Append contents from: `/Users/srinivaskattimani/Desktop/void/WORKFLOW_CONTROL_ACTIONS.ts`

This adds command palette actions:
- `void.workflow.resumeNode` - Resume paused workflow
- `void.workflow.retryStep` - Retry failed step(s)
- `void.workflow.updateInputs` - Update workflow inputs
- `void.workflow.getStatus` - Get workflow status

### Step 4: Test Integration (5 minutes)

**Terminal 1 - Start Backend:**
```bash
cd /Users/srinivaskattimani/Desktop/mirai
npm run dev
```

**Terminal 2 - Rebuild VSCode:**
```bash
cd /Users/srinivaskattimani/Desktop/void
npm run watch  # or your build command
```

**Terminal 3 - Test Backend:**
```bash
# Health check
curl http://localhost:5173/api/v1/health

# Should return: {"status": "healthy", ...}
```

### Step 5: Use from VSCode

1. **Start VSCode** with your compiled changes
2. **Open Command Palette** (`F1` or `Cmd+Shift+P`)
3. **Type:** "Load Workflow Tree"
4. **Enter workflow ID** (create one via chat first)
5. **See real-time updates** in tree view!

---

## Testing Workflow Flow

### Create Workflow via Chat:
The backend automatically converts chat messages to workflows. Just send a message to the backend and it returns a workflowId.

### Control Workflow via Command Palette:
- `F1` → "Resume Workflow Node" → Enter IDs
- `F1` → "Retry Failed Workflow Step" → Enter IDs
- `F1` → "Update Workflow Node Inputs" → Enter JSON

### Monitor in Tree View:
The tree view automatically:
- Shows workflow structure (nodes + steps)
- Updates in real-time via SSE
- Shows status icons (pending, running, completed, failed)
- Displays output when clicking nodes

---

## File Locations Reference

### Backend (Mirai)
```
/Users/srinivaskattimani/Desktop/mirai/
├── app/routes/
│   ├── api.v1.workflow.ts                    # Main workflow endpoint
│   ├── api.v1.workflow.$id.stream.ts         # SSE streaming
│   ├── api.v1.workflow.$id.dag.ts            # DAG visualization
│   ├── api.v1.workflow.$id.node.$nodeId.ts   # Node control
│   ├── api.v1.health.ts                      # Health check
│   └── api.v1.metrics.ts                     # Metrics
└── app/lib/workflow/                         # Workflow engine
```

### Frontend (VSCode)
```
/Users/srinivaskattimani/Desktop/void/src/vs/workbench/contrib/void/browser/
├── workflowStreamService.ts     # ✅ SSE streaming (update endpoint)
├── workflowTreeView.ts          # ✅ Tree view (update endpoint)
├── workflowActions.ts           # ⚠️ Add new actions
├── workflowApiService.ts        # ❌ CREATE THIS
└── workflowViewController.ts    # ✅ Already done
```

---

## Quick Verification

After integration, you should be able to:

✅ Backend responds to health check
✅ VSCode can load workflow DAG
✅ Real-time updates appear in tree view
✅ Command palette shows new workflow actions
✅ Resume/retry/update operations work

---

## Troubleshooting

**Issue:** VSCode can't connect to backend
- Check backend is running: `curl http://localhost:5173/api/v1/health`
- Check CORS is enabled in backend (already configured)
- Check VSCode DevTools Network tab for errors

**Issue:** No real-time updates
- Check SSE connection in Network tab
- Verify workflow exists: `curl http://localhost:5173/api/v1/workflow/:id/dag`
- Check backend logs for streaming errors

**Issue:** Actions don't appear in command palette
- Rebuild VSCode after adding actions
- Check VSCode developer console for errors
- Verify workflowApiService is registered

---

## Next Steps (Optional)

1. **Add context menu actions** - Right-click on tree nodes to resume/retry
2. **Add workflow creation UI** - Create workflows directly from VSCode
3. **Add DAG visualization** - Visual graph view of workflow
4. **Add metrics panel** - Show workflow statistics in sidebar
5. **Add chat integration** - Auto-create workflows from chat messages

---

## Summary

**Time to integrate:** ~15-20 minutes
**Files to modify:** 2
**Files to create:** 1
**Complexity:** Low (mostly copy/paste + endpoint changes)

**Result:** Full workflow system integration with real-time updates, node control, and monitoring!
