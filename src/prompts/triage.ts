import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

export function registerPrompts(server: McpServer): void {
  // --- Factory triage ---
  server.registerPrompt(
    "factory_triage",
    {
      title: "Factory triage",
      description: "Comprehensive factory status check — scans all domains and flags issues.",
    },
    async () => ({
      messages: [
        {
          role: "user" as const,
          content: {
            type: "text" as const,
            text: `Run a full factory triage. Please:
1. Use get_line_status to check all production lines
2. Use get_delayed_suppliers to find supply chain issues
3. Use get_reorder_alerts to check inventory levels
4. Use get_defect_summary to review quality trends
5. Synthesize everything into a concise factory status report. Flag any issues that need attention and recommend actions.`,
          },
        },
      ],
    })
  );

  // --- Supply chain disruption analysis ---
  server.registerPrompt(
    "supply_chain_disruption",
    {
      title: "Supply chain disruption analysis",
      description: "Analyze the impact of a supplier delay across production, inventory, and quality.",
      argsSchema: { supplierId: z.string().describe("The delayed supplier's ID (e.g. SUP-001)") },
    },
    async ({ supplierId }) => ({
      messages: [
        {
          role: "user" as const,
          content: {
            type: "text" as const,
            text: `Supplier ${supplierId} has signaled a delay. Please run a full impact analysis:
1. Use get_supplier_status with supplierId "${supplierId}" to check delay details
2. Use get_inventory_levels to check buffer stock for their components
3. Use check_bom_availability for each product that uses their components to assess production impact
4. Use get_line_status to see which production lines will be affected
5. Use get_inspections to check if there were recent quality issues with this supplier's materials
6. Summarize the impact, estimate how many days of production buffer remain, and recommend next steps (reschedule, source alternatives, etc.).`,
          },
        },
      ],
    })
  );

  // --- Quality investigation ---
  server.registerPrompt(
    "quality_investigation",
    {
      title: "Quality investigation",
      description: "Deep-dive investigation into quality issues for a specific batch.",
      argsSchema: { batchId: z.string().describe("Batch ID to investigate (e.g. BATCH-302)") },
    },
    async ({ batchId }) => ({
      messages: [
        {
          role: "user" as const,
          content: {
            type: "text" as const,
            text: `Investigate quality issues for batch ${batchId}:
1. Use get_inspections with batchId "${batchId}" to see all inspection records
2. Use get_root_cause_candidates with batchId "${batchId}" to identify potential root causes
3. Use get_defect_summary for the affected line to see if this is a trend or isolated incident
4. Provide a root cause assessment, severity rating, and recommended corrective actions.`,
          },
        },
      ],
    })
  );

  // --- Production planning ---
  server.registerPrompt(
    "production_planning",
    {
      title: "Production planning",
      description: "Assess whether the factory can fulfill an order for a given product and quantity.",
      argsSchema: {
        productId: z.string().describe("Product ID (e.g. PROD-A1)"),
        quantity: z.string().describe("Number of units to build"),
      },
    },
    async ({ productId, quantity }) => ({
      messages: [
        {
          role: "user" as const,
          content: {
            type: "text" as const,
            text: `Can we fulfill an order for ${quantity} units of ${productId}? Please assess:
1. Use get_bom to understand what components are needed
2. Use check_bom_availability with productId "${productId}" and quantity ${quantity} to check inventory
3. Use get_line_status to see which lines can handle this product and their current load
4. Use get_delayed_suppliers to check if any component suppliers are delayed
5. Provide a go/no-go recommendation with timeline estimate, flag any risks, and suggest mitigation if needed.`,
          },
        },
      ],
    })
  );
}
