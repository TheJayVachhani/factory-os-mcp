// ============================================================
// Factory OS — Quality Crisis Investigation Demo Agent
// Scenario: Line 3 has had 3 consecutive batch failures.
// Agent traces defects to root cause, quarantines suspect
// inventory, and recommends corrective action.
//
// Usage: npm run demo:quality
// ============================================================

import Anthropic from "@anthropic-ai/sdk";
import { mcpTools } from "@anthropic-ai/sdk/helpers/beta/mcp";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const MODEL = "claude-sonnet-4-20250514";
const MAX_TOKENS = 4096;

const CYAN = "\x1b[36m";
const GREEN = "\x1b[32m";
const YELLOW = "\x1b[33m";
const RED = "\x1b[31m";
const DIM = "\x1b[2m";
const BOLD = "\x1b[1m";
const RESET = "\x1b[0m";

function printBanner(): void {
  console.log(`
${RED}${BOLD}╔══════════════════════════════════════════════════════════╗
║        Factory OS — Quality Crisis Investigation         ║
║     Scenario: Line 3 Consecutive Batch Failures          ║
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

const SYSTEM_PROMPT = `You are a quality assurance investigator for Factory OS, an aerospace manufacturing company.
You have access to tools that query production lines, supply chain, quality control, and inventory data.
When investigating a quality crisis, trace the defect pattern across batches, cross-reference with supplier data, and assess the blast radius — which products, lines, and inventory are at risk.
Be methodical: establish the facts first, then draw conclusions. Use specific batch IDs, defect counts, pass rates, and part numbers.
Your recommendations must be actionable and prioritized by severity.`;

const DEMO_STEPS: { title: string; prompt: string }[] = [
  {
    title: "Defect Pattern Analysis",
    prompt:
      "Our QA inspector just escalated: Line 3 has had 3 consecutive batch failures and the defect rate is getting worse with each batch. Pull all inspection records for Line 3, analyse the defect types and severity trends across the batches, and give me a clear picture of what we're dealing with.",
  },
  {
    title: "Root Cause Tracing",
    prompt:
      "The defect pattern points to incoming material quality. Run root cause analysis on the worst batches — cross-reference with supplier data, check which components and suppliers feed Line 3's current product, and identify the most likely source of the material flaws. Also check whether any of those suppliers are flagged in our risk report.",
  },
  {
    title: "Blast Radius & Corrective Action",
    prompt:
      "Now assess the full blast radius: which inventory items from the suspect supplier should be quarantined, which other products and lines could be affected if we don't act, and what is the financial exposure from the scrapped and reworked batches? Give me a prioritised corrective action plan — what we do in the next hour, next 24 hours, and next week.",
  },
];

async function main(): Promise<void> {
  printBanner();

  console.log(`${DIM}Connecting to Factory OS MCP server...${RESET}`);
  const transport = new StdioClientTransport({
    command: "npx",
    args: ["tsx", "./src/index.ts"],
  });

  const mcpClient = new Client({ name: "factory-os-quality-agent", version: "1.0.0" });
  await mcpClient.connect(transport);

  const { tools: availableTools } = await mcpClient.listTools();
  console.log(
    `${GREEN}✓ Connected. ${availableTools.length} tools available.${RESET}\n`
  );

  const anthropic = new Anthropic();
  const messages: Anthropic.Beta.BetaMessageParam[] = [];

  for (let i = 0; i < DEMO_STEPS.length; i++) {
    const step = DEMO_STEPS[i];
    printStep(i + 1, step.title);
    printUserPrompt(step.prompt);

    messages.push({ role: "user", content: step.prompt });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const tools = mcpTools(availableTools, mcpClient as any);

    const runner = anthropic.beta.messages.toolRunner({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      system: SYSTEM_PROMPT,
      messages,
      tools,
    });

    let finalResponse: Anthropic.Beta.BetaMessage | null = null;
    for await (const message of runner) {
      for (const block of message.content) {
        if (block.type === "tool_use") {
          printToolCall(block.name, block.input as Record<string, unknown>);
        }
      }
      finalResponse = message;
    }

    const agentText = (finalResponse?.content ?? [])
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n");

    printAgentResponse(agentText);

    if (finalResponse) {
      messages.push({ role: "assistant", content: finalResponse.content });
    }

    if (i < DEMO_STEPS.length - 1) {
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  }

  console.log(`\n${DIM}Disconnecting from MCP server...${RESET}`);
  await mcpClient.close();
  console.log(`${GREEN}✓ Quality investigation complete.${RESET}\n`);
}

main().catch((err) => {
  console.error("Agent error:", err);
  process.exit(1);
});
