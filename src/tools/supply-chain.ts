import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { FactoryStore } from "../data/store.js";

export function registerSupplyChainTools(server: McpServer): void {
  // --- get_supplier_status ---
  server.registerTool(
    "get_supplier_status",
    {
      title: "Get Supplier Status",
      description: "Query supplier details by ID or country. Omit both to get all suppliers.",
      inputSchema: {
        supplierId: z.string().optional().describe("Filter by supplier ID (e.g. SUP-001)"),
        country: z.string().optional().describe("Filter by country name"),
      },
    },
    async ({ supplierId, country }) => {
      const store = FactoryStore.getInstance();
      let suppliers = store.suppliers;
      if (supplierId) suppliers = suppliers.filter((s) => s.id === supplierId);
      if (country) suppliers = store.getSuppliersByCountry(country);

      if (suppliers.length === 0) {
        return { content: [{ type: "text", text: "No suppliers found matching criteria." }], isError: true };
      }
      return { content: [{ type: "text", text: JSON.stringify(suppliers, null, 2) }] };
    }
  );

  // --- get_delayed_suppliers ---
  server.registerTool(
    "get_delayed_suppliers",
    {
      title: "Get Delayed Suppliers",
      description: "Returns all suppliers with status 'delayed' or 'at-risk', including delay reasons.",
    },
    async () => {
      const store = FactoryStore.getInstance();
      const delayed = store.getDelayedSuppliers();
      if (delayed.length === 0) {
        return { content: [{ type: "text", text: "No delayed or at-risk suppliers." }] };
      }
      return { content: [{ type: "text", text: JSON.stringify(delayed, null, 2) }] };
    }
  );

  // --- get_supplier_risk_report ---
  server.registerTool(
    "get_supplier_risk_report",
    {
      title: "Get Supplier Risk Report",
      description: "Ranked supplier risk report — sorted by on-time rate (worst first). Flags single-source component dependencies.",
    },
    async () => {
      const store = FactoryStore.getInstance();
      const ranked = [...store.suppliers].sort((a, b) => a.onTimeRate - b.onTimeRate);

      // Find single-source components
      const componentSupplierCount: Record<string, string[]> = {};
      for (const s of store.suppliers) {
        for (const c of s.components) {
          if (!componentSupplierCount[c]) componentSupplierCount[c] = [];
          componentSupplierCount[c].push(s.name);
        }
      }
      const singleSource = Object.entries(componentSupplierCount)
        .filter(([, suppliers]) => suppliers.length === 1)
        .map(([component, suppliers]) => ({ component, soleSupplier: suppliers[0] }));

      const report = {
        suppliersByRisk: ranked.map((s) => ({
          id: s.id,
          name: s.name,
          country: s.country,
          onTimeRate: s.onTimeRate,
          status: s.status,
          delayReason: s.delayReason ?? null,
        })),
        singleSourceRisks: singleSource,
      };
      return { content: [{ type: "text", text: JSON.stringify(report, null, 2) }] };
    }
  );

  // --- check_lead_times ---
  server.registerTool(
    "check_lead_times",
    {
      title: "Check Lead Times",
      description: "Get lead times from all suppliers that provide a given component.",
      inputSchema: { componentId: z.string().describe("Part number to check (e.g. PART-TI-SHEET)") },
    },
    async ({ componentId }) => {
      const store = FactoryStore.getInstance();
      const suppliers = store.getSuppliersForComponent(componentId);
      if (suppliers.length === 0) {
        return { content: [{ type: "text", text: `No suppliers found for component: ${componentId}` }], isError: true };
      }
      const result = suppliers.map((s) => ({
        supplierId: s.id,
        name: s.name,
        country: s.country,
        leadTimeDays: s.leadTimeDays,
        status: s.status,
        nextExpectedDelivery: s.nextExpectedDelivery,
      }));
      return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
    }
  );
}
