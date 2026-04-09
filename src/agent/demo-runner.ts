// ============================================================
// Factory OS — Demo Runner
// Shared execution engine for all demo scenarios.
// Emits typed events instead of printing to stdout,
// so the same logic can power both the CLI demos and the web GUI.
// ============================================================

import Anthropic from "@anthropic-ai/sdk";
import { mcpTools } from "@anthropic-ai/sdk/helpers/beta/mcp";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { SCENARIOS, SCENARIO_ORDER } from "./scenarios.js";
import type { ScenarioConfig, ScenarioId } from "./scenarios.js";

// Re-export for consumers
export type { ScenarioId, ScenarioConfig };

// ---- Event types -------------------------------------------------------

export interface StepStartEvent {
  type: "step_start";
  scenarioId: ScenarioId;
  stepIndex: number;
  stepTotal: number;
  title: string;
}

export interface UserPromptEvent {
  type: "user_prompt";
  scenarioId: ScenarioId;
  stepIndex: number;
  prompt: string;
}

export interface ToolCallEvent {
  type: "tool_call";
  scenarioId: ScenarioId;
  stepIndex: number;
  toolName: string;
  args: Record<string, unknown>;
}

export interface AgentResponseEvent {
  type: "agent_response";
  scenarioId: ScenarioId;
  stepIndex: number;
  text: string;
}

export interface ScenarioStartEvent {
  type: "scenario_start";
  scenarioId: ScenarioId;
  label: string;
}

export interface ScenarioCompleteEvent {
  type: "scenario_complete";
  scenarioId: ScenarioId;
}

export interface AllCompleteEvent {
  type: "all_complete";
}

export interface ErrorEvent {
  type: "error";
  scenarioId: ScenarioId | null;
  message: string;
}

export type DemoEvent =
  | StepStartEvent
  | UserPromptEvent
  | ToolCallEvent
  | AgentResponseEvent
  | ScenarioStartEvent
  | ScenarioCompleteEvent
  | AllCompleteEvent
  | ErrorEvent;

export type EventCallback = (event: DemoEvent) => void;

// ---- Constants ---------------------------------------------------------

const MODEL = "claude-sonnet-4-20250514";
const MAX_TOKENS = 4096;
const STEP_PAUSE_MS = 2000;

// ---- DemoRunner --------------------------------------------------------

export class DemoRunner {
  private abortController: AbortController | null = null;
  private _running = false;

  get running(): boolean {
    return this._running;
  }

  stop(): void {
    this.abortController?.abort();
  }

  async run(scenario: ScenarioConfig, emit: EventCallback): Promise<void> {
    this.abortController = new AbortController();
    this._running = true;
    try {
      await this._runScenario(scenario, emit, this.abortController);
    } finally {
      this._running = false;
    }
  }

  async runAll(emit: EventCallback): Promise<void> {
    this.abortController = new AbortController();
    this._running = true;
    try {
      for (const id of SCENARIO_ORDER) {
        if (this.abortController.signal.aborted) break;
        await this._runScenario(SCENARIOS[id], emit, this.abortController);
      }
      emit({ type: "all_complete" });
    } finally {
      this._running = false;
    }
  }

  private async _runScenario(
    scenario: ScenarioConfig,
    emit: EventCallback,
    abort: AbortController
  ): Promise<void> {
    const transport = new StdioClientTransport({
      command: "npx",
      args: ["tsx", "./src/index.ts"],
    });

    const mcpClient = new Client({ name: scenario.clientName, version: "1.0.0" });

    try {
      await mcpClient.connect(transport);
      const { tools: availableTools } = await mcpClient.listTools();

      const anthropic = new Anthropic();
      const messages: Anthropic.Beta.BetaMessageParam[] = [];

      emit({ type: "scenario_start", scenarioId: scenario.id, label: scenario.label });

      for (let i = 0; i < scenario.steps.length; i++) {
        if (abort.signal.aborted) break;

        const step = scenario.steps[i];

        emit({
          type: "step_start",
          scenarioId: scenario.id,
          stepIndex: i,
          stepTotal: scenario.steps.length,
          title: step.title,
        });

        emit({
          type: "user_prompt",
          scenarioId: scenario.id,
          stepIndex: i,
          prompt: step.prompt,
        });

        messages.push({ role: "user", content: step.prompt });

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const tools = mcpTools(availableTools, mcpClient as any);
        const runner = anthropic.beta.messages.toolRunner({
          model: MODEL,
          max_tokens: MAX_TOKENS,
          system: scenario.systemPrompt,
          messages,
          tools,
        });

        let finalResponse: Anthropic.Beta.BetaMessage | null = null;
        for await (const message of runner) {
          if (abort.signal.aborted) break;
          for (const block of message.content) {
            if (block.type === "tool_use") {
              emit({
                type: "tool_call",
                scenarioId: scenario.id,
                stepIndex: i,
                toolName: block.name,
                args: block.input as Record<string, unknown>,
              });
            }
          }
          finalResponse = message;
        }

        const agentText = (finalResponse?.content ?? [])
          .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
          .map((b) => b.text)
          .join("\n");

        emit({
          type: "agent_response",
          scenarioId: scenario.id,
          stepIndex: i,
          text: agentText,
        });

        if (finalResponse) {
          messages.push({ role: "assistant", content: finalResponse.content });
        }

        if (i < scenario.steps.length - 1 && !abort.signal.aborted) {
          await new Promise<void>((resolve) => setTimeout(resolve, STEP_PAUSE_MS));
        }
      }

      emit({ type: "scenario_complete", scenarioId: scenario.id });
    } catch (err) {
      emit({
        type: "error",
        scenarioId: scenario.id,
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      await mcpClient.close().catch(() => {});
    }
  }
}
