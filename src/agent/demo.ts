// ============================================================
// Factory OS Demo Agent
// A CLI agent that connects to the Factory OS MCP server
// and runs a scripted demo scenario using Claude via the
// Anthropic API with automatic tool execution.
//
// Usage:
//   ANTHROPIC_API_KEY=sk-... npx tsx src/agent/demo.ts
//
// Prerequisites:
//   npm install @anthropic-ai/sdk @modelcontextprotocol/sdk
// ============================================================

import Anthropic from "@anthropic-ai/sdk";
import { mcpTools } from "@anthropic-ai/sdk/helpers/beta/mcp";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

// --- Configuration ---
const MODEL = "claude-sonnet-4-20250514";
const MAX_TOKENS = 4096;

// --- Pretty printing ---
const CYAN = "\x1b[36m";
const GREEN = "\x1b[32m";
const YELLOW = "\x1b[33m";
const DIM = "\x1b[2m";
const BOLD = "\x1b[1m";
const RESET = "\x1b[0m";

function printBanner(): void {
  console.log(`
${CYAN}${BOLD}╔══════════════════════════════════════════════════════════╗
║           Factory OS — Agentic Demo Agent                ║
║     MCP Server + Claude API + Autonomous Tool Use        ║
╚══════════════════════════════════════════════════════════╝${RESET}
`);
}

function printStep(step: number, title: string): void {
  console.log(`\n${YELLOW}${BOLD}━━━ Step ${step}: ${title} ━━━${RESET}\n`);
}

function printToolCall(name: string, args: Record<string, unknown>): void {
  const argsStr = Object.keys(args).length > 0 ? ` ${DIM}${JSON.stringify(args)}${RESET}` : "";
  console.log(`  ${DIM}🔧 Tool call: ${CYAN}${name}${RESET}${argsStr}`);
}

function printAgentResponse(text: string): void {
  console.log(`\n${GREEN}${text}${RESET}\n`);
}

function printUserPrompt(prompt: string): void {
  console.log(`${BOLD}User:${RESET} ${prompt}`);
}

// --- Demo scenario prompts ---
const SYSTEM_PROMPT = `You are a manufacturing operations analyst for Factory OS, an aerospace manufacturing company.
You have access to tools that query production lines, supply chain, quality control, and inventory data.
When analyzing the factory, always check multiple domains to find cross-cutting issues.
Be concise but thorough. Use specific numbers and part IDs from the data.
When recommending actions, explain the reasoning chain that led to your recommendation.`;

const DEMO_STEPS: { title: string; prompt: string }[] = [
  {
    title: "Factory Triage",
    prompt:
      "Run a full factory triage. Check all production lines, identify any supply chain delays, review inventory for items below reorder point, and summarize quality trends. Flag anything that needs immediate attention.",
  },
  {
    title: "Supply Chain Disruption Analysis",
    prompt:
      'Tanaka Industries (SUP-001) just confirmed their titanium sheet delay will be 2 weeks. Run a full impact analysis: check their delivery details, assess our titanium inventory buffer, determine which products and production lines are affected, and check if there are quality concerns with recent titanium-dependent batches.',
  },
  {
    title: "Decision & Action",
    prompt:
      "Based on your analysis, should we take Line 3 offline to conserve titanium inventory? If yes, update Line 3 status to idle and explain your full reasoning — what triggers this decision, what it protects, and what we should do next.",
  },
];

// --- Main agent loop ---
async function main(): Promise<void> {
  printBanner();

  // 1. Connect to MCP server
  console.log(`${DIM}Connecting to Factory OS MCP server...${RESET}`);
  const transport = new StdioClientTransport({
    command: "npx",
    args: ["tsx", "./src/index.ts"],
  });

  const mcpClient = new Client({ name: "factory-os-demo-agent", version: "1.0.0" });
  await mcpClient.connect(transport);

  const { tools: availableTools } = await mcpClient.listTools();
  console.log(
    `${GREEN}✓ Connected. ${availableTools.length} tools available: ${availableTools.map((t) => t.name).join(", ")}${RESET}\n`
  );

  // 2. Initialize Anthropic client
  const anthropic = new Anthropic();

  // 3. Build conversation history across steps (multi-turn)
  const messages: Anthropic.Beta.BetaMessageParam[] = [];

  // 4. Run each demo step
  for (let i = 0; i < DEMO_STEPS.length; i++) {
    const step = DEMO_STEPS[i];
    printStep(i + 1, step.title);
    printUserPrompt(step.prompt);

    // Add user message to conversation
    messages.push({ role: "user", content: step.prompt });

    // Build tools — cast client to any to bridge MCP SDK version type mismatch
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const tools = mcpTools(availableTools, mcpClient as any);

    // Create the tool runner
    const runner = anthropic.beta.messages.toolRunner({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      system: SYSTEM_PROMPT,
      messages,
      tools,
    });

    // Iterate the runner to show tool calls in real time as they happen
    let finalResponse: Anthropic.Beta.BetaMessage | null = null;
    for await (const message of runner) {
      for (const block of message.content) {
        if (block.type === "tool_use") {
          printToolCall(block.name, block.input as Record<string, unknown>);
        }
      }
      finalResponse = message;
    }

    // Extract text from the final response
    const agentText = (finalResponse?.content ?? [])
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n");

    printAgentResponse(agentText);

    // Add assistant response to conversation history for multi-turn context
    if (finalResponse) {
      messages.push({ role: "assistant", content: finalResponse.content });
    }

    // Pause between steps for readability during recording
    if (i < DEMO_STEPS.length - 1) {
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  }

  // 5. Cleanup
  console.log(`\n${DIM}Disconnecting from MCP server...${RESET}`);
  await mcpClient.close();
  console.log(`${GREEN}✓ Demo complete.${RESET}\n`);
}

main().catch((err) => {
  console.error("Agent error:", err);
  process.exit(1);
});
