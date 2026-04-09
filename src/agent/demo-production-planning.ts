// ============================================================
// Factory OS — Production Planning Demo Agent
// Scenario: Incoming order for 5 units of PROD-B2 (Boreas B2
// ISR Platform). Agent evaluates feasibility, surfaces
// constraints, and delivers a go/no-go with a delivery plan.
//
// Usage: npm run demo:planning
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
const MAGENTA = "\x1b[35m";
const DIM = "\x1b[2m";
const BOLD = "\x1b[1m";
const RESET = "\x1b[0m";

function printBanner(): void {
  console.log(`
${MAGENTA}${BOLD}╔══════════════════════════════════════════════════════════╗
║         Factory OS — Production Planning Agent           ║
║     Scenario: Incoming Order — Boreas B2 ISR Platform    ║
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

const SYSTEM_PROMPT = `You are a production planning analyst for Factory OS, an aerospace manufacturing company.
You have access to tools that query production lines, supply chain, quality control, and inventory data.
When evaluating an order, always check BOM requirements, current inventory, supplier status, line capacity, and quality trends.
Be precise with numbers. Quote specific part numbers, quantities, and supplier IDs.
Structure your analysis clearly: what we have, what we need, what the gap is, and what we can commit to.`;

const DEMO_STEPS: { title: string; prompt: string }[] = [
  {
    title: "Order Intake & BOM Analysis",
    prompt:
      "We just received a customer order for 5 units of PROD-B2 (Boreas B2 High-Altitude ISR Platform) with a 30-day delivery deadline. Start the feasibility assessment: pull the full BOM, check current inventory levels for every component, and flag any immediate shortfalls.",
  },
  {
    title: "Capacity & Supply Chain Assessment",
    prompt:
      "Now assess our production capacity. Which lines can build PROD-B2, what is their current status and load, and what is the realistic throughput we can achieve in 30 days? Also check whether any of the suppliers for PROD-B2 components are delayed or at risk.",
  },
  {
    title: "Go / No-Go & Delivery Commitment",
    prompt:
      "Based on everything you've found — inventory shortfalls, supplier delays, and line capacity — give us a formal go/no-go recommendation. If no-go, tell us what the maximum buildable quantity is and what the realistic delivery date would be. If go, give us the specific production plan: which line, what start date, what needs to be expedited, and what risks to flag to the customer.",
  },
];

async function main(): Promise<void> {
  printBanner();

  console.log(`${DIM}Connecting to Factory OS MCP server...${RESET}`);
  const transport = new StdioClientTransport({
    command: "npx",
    args: ["tsx", "./src/index.ts"],
  });

  const mcpClient = new Client({ name: "factory-os-planning-agent", version: "1.0.0" });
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
  console.log(`${GREEN}✓ Planning assessment complete.${RESET}\n`);
}

main().catch((err) => {
  console.error("Agent error:", err);
  process.exit(1);
});
