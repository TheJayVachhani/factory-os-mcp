# Factory OS Demo Agent — Setup & Recording Guide

## What this does

A CLI agent that:
1. Spawns your Factory OS MCP server as a child process
2. Connects to it via stdio using the MCP client SDK
3. Sends the Anthropic API (Claude) a sequence of 3 prompts
4. Claude autonomously decides which MCP tools to call at each step
5. Tool calls and results are printed in real time with color coding
6. The conversation carries context across all 3 steps (multi-turn)

The result: a terminal recording showing an AI agent triaging a factory, investigating a supply chain disruption, and taking corrective action — all through your MCP server.

---

## Setup

### 1. Install additional dependencies

From your `factory-os-mcp` project root:

```bash
npm install @anthropic-ai/sdk
```

You already have `@modelcontextprotocol/sdk` from the server setup.

### 2. Add the agent file

Copy `demo-agent.ts` into your project:

```
factory-os-mcp/
├── src/
│   ├── agent/
│   │   └── demo.ts        ← the demo agent
│   ├── index.ts            ← your MCP server entry point
│   ├── data/
│   ├── tools/
│   ├── resources/
│   └── prompts/
```

### 3. Set your API key

```bash
# Windows (PowerShell)
$env:ANTHROPIC_API_KEY = "sk-ant-..."

# Windows (CMD)
set ANTHROPIC_API_KEY=sk-ant-...

# Mac/Linux
export ANTHROPIC_API_KEY=sk-ant-...
```

### 4. Add a script to package.json

```json
{
  "scripts": {
    "demo": "tsx src/agent/demo.ts"
  }
}
```

### 5. Run it

```bash
npm run demo
```

You should see:
- Banner with "Factory OS — Agentic Demo Agent"
- MCP server connecting, listing all 16 tools
- Step 1: Factory Triage → agent calls 4+ tools, synthesizes a report
- Step 2: Disruption Analysis → agent chains 5+ tools across domains
- Step 3: Decision & Action → agent calls update_line_status, explains reasoning
- "Demo complete"

---

## Recording workflow

### Pre-recording checklist

- [ ] `npm run demo` works end-to-end (do a dry run first)
- [ ] Terminal font is large enough (16pt+) for screen recording
- [ ] Use a clean terminal (Windows Terminal with dark theme works well)
- [ ] Close all other windows / notifications
- [ ] API key is set in environment

### Recording on Windows

**Option A: Windows built-in (Snipping Tool)**
1. Open Snipping Tool → click video camera icon
2. Select your terminal window
3. Hit Record
4. Run `npm run demo`
5. Stop recording when "Demo complete" appears

**Option B: Xbox Game Bar**
1. Click on your terminal to focus it
2. Press `Win + Alt + R` to start recording
3. Run `npm run demo`
4. Press `Win + Alt + R` again to stop
5. File saves to `Videos/Captures/`

**Option C: OBS Studio (recommended for polish)**
1. Add a Window Capture source → select your terminal
2. Optionally add an Audio Input source if you want voiceover
3. Start Recording → run `npm run demo` → Stop Recording

### Terminal tips for clean recordings

```bash
# Windows Terminal: increase font size
# Settings → Profiles → Defaults → Appearance → Font size → 16

# Or use PowerShell zoom
# Ctrl + Mouse Scroll Up to zoom in
```

### Recommended terminal dimensions

- **Width:** 120+ columns (so JSON tool results don't wrap)
- **Height:** 40+ rows (so you see the full agent response without scrolling)

---

## Customizing the demo

### Change the model

In `demo-agent.ts`, update the MODEL constant:

```typescript
const MODEL = "claude-sonnet-4-20250514";  // fast, cheaper
// or
const MODEL = "claude-opus-4-6";           // most capable, slower
```

Sonnet is recommended for the demo — it's fast enough to keep the recording snappy.

### Add or modify demo steps

Edit the `DEMO_STEPS` array in `demo-agent.ts`:

```typescript
const DEMO_STEPS = [
  {
    title: "Your Step Title",
    prompt: "Your prompt here...",
  },
  // ...
];
```

### Slow down for recording

The 2-second pause between steps can be adjusted:

```typescript
await new Promise((resolve) => setTimeout(resolve, 3000)); // 3 seconds
```

---

## Troubleshooting

**"Error: spawn npx ENOENT"**
→ Make sure `npx` is on your PATH. Try using the full path or switch to `node --import tsx src/index.ts`.

**"401 Unauthorized" from Anthropic API**
→ Check that `ANTHROPIC_API_KEY` is set correctly in your terminal session.

**Server connects but tools return empty**
→ Run `npm run inspect` to test your MCP server independently first.

**Agent doesn't call enough tools**
→ Adjust the SYSTEM_PROMPT to be more explicit about checking multiple domains.

**Recording is blurry**
→ Record at native resolution (1920x1080 minimum). Don't resize the recording after.
