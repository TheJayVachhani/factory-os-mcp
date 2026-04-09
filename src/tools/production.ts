import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { FactoryStore } from "../data/store.js";

export function registerProductionTools(server: McpServer): void {
  // --- get_line_status ---
  server.registerTool(
    "get_line_status",
    {
      title: "Line status",
      description: "Get current status of production lines — throughput, completion progress, operator count. Omit lineId to get all lines.",
      inputSchema: { lineId: z.string().optional().describe("Filter to a specific line ID (e.g. LINE-1)") },
    },
    async ({ lineId }) => {
      const store = FactoryStore.getInstance();
      const lines = lineId
        ? store.lines.filter((l) => l.id === lineId)
        : store.lines;

      if (lines.length === 0) {
        return { content: [{ type: "text", text: `No production line found with ID: ${lineId}` }], isError: true };
      }
      return { content: [{ type: "text", text: JSON.stringify(lines, null, 2) }] };
    }
  );

  // --- get_schedule_summary ---
  server.registerTool(
    "get_schedule_summary",
    {
      title: "Schedule summary",
      description: "Aggregate schedule across all production lines — total units scheduled vs completed, overall completion percentage.",
    },
    async () => {
      const store = FactoryStore.getInstance();
      const totalScheduled = store.lines.reduce((s, l) => s + l.scheduledUnits, 0);
      const totalCompleted = store.lines.reduce((s, l) => s + l.completedUnits, 0);
      const summary = {
        totalScheduled,
        totalCompleted,
        completionPct: Math.round((totalCompleted / totalScheduled) * 100),
        lineBreakdown: store.lines.map((l) => ({
          id: l.id,
          name: l.name,
          status: l.status,
          scheduled: l.scheduledUnits,
          completed: l.completedUnits,
          pct: Math.round((l.completedUnits / l.scheduledUnits) * 100),
        })),
      };
      return { content: [{ type: "text", text: JSON.stringify(summary, null, 2) }] };
    }
  );

  // --- flag_bottleneck ---
  server.registerTool(
    "flag_bottleneck",
    {
      title: "Flag bottleneck",
      description: "Find production lines with throughput below a given threshold (units per hour).",
      inputSchema: { throughputThreshold: z.number().describe("Minimum acceptable throughput per hour") },
    },
    async ({ throughputThreshold }) => {
      const store = FactoryStore.getInstance();
      const bottlenecks = store.lines.filter(
        (l) => l.status === "running" && l.throughputPerHour < throughputThreshold
      );
      if (bottlenecks.length === 0) {
        return { content: [{ type: "text", text: `All running lines are above ${throughputThreshold} units/hr.` }] };
      }
      return { content: [{ type: "text", text: JSON.stringify(bottlenecks, null, 2) }] };
    }
  );

  // --- update_line_status ---
  server.registerTool(
    "update_line_status",
    {
      title: "Update line status",
      description: "Change a production line's status (e.g. take a line down for maintenance or set it to idle). Returns the updated line.",
      inputSchema: {
        lineId: z.string().describe("The line ID to update (e.g. LINE-3)"),
        status: z.enum(["running", "idle", "maintenance", "down"]).describe("New status"),
        reason: z.string().optional().describe("Reason for the status change"),
      },
    },
    async ({ lineId, status, reason }) => {
      const store = FactoryStore.getInstance();
      const line = store.updateLineStatus(lineId, status);
      if (!line) {
        return { content: [{ type: "text", text: `Line ${lineId} not found.` }], isError: true };
      }
      const result = { ...line, statusChangeReason: reason ?? "No reason provided" };
      return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
    }
  );
}
