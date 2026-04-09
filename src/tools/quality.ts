import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { FactoryStore } from "../data/store.js";

export function registerQualityTools(server: McpServer): void {
  // --- get_inspections ---
  server.registerTool(
    "get_inspections",
    {
      title: "Get Inspections",
      description: "Query quality inspection records. Filter by line or batch ID. Returns most recent first.",
      inputSchema: {
        lineId: z.string().optional().describe("Filter by production line ID"),
        batchId: z.string().optional().describe("Filter by batch ID"),
        limit: z.number().optional().describe("Max records to return (default: 20)"),
      },
    },
    async ({ lineId, batchId, limit }) => {
      const store = FactoryStore.getInstance();
      let inspections = store.inspections;
      if (lineId) inspections = store.getInspectionsByLine(lineId);
      if (batchId) inspections = store.getInspectionsByBatch(batchId);

      inspections = inspections
        .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
        .slice(0, limit ?? 20);

      return { content: [{ type: "text", text: JSON.stringify(inspections, null, 2) }] };
    }
  );

  // --- get_defect_summary ---
  server.registerTool(
    "get_defect_summary",
    {
      title: "Get Defect Summary",
      description: "Aggregate defect counts by type and severity across inspections. Optionally filter by line.",
      inputSchema: { lineId: z.string().optional().describe("Filter by production line ID") },
    },
    async ({ lineId }) => {
      const store = FactoryStore.getInstance();
      const inspections = lineId
        ? store.getInspectionsByLine(lineId)
        : store.inspections;

      const summary: Record<string, { critical: number; major: number; minor: number; total: number }> = {};
      for (const insp of inspections) {
        for (const d of insp.defectTypes) {
          if (!summary[d.type]) summary[d.type] = { critical: 0, major: 0, minor: 0, total: 0 };
          summary[d.type][d.severity] += d.count;
          summary[d.type].total += d.count;
        }
      }

      const sorted = Object.entries(summary)
        .sort(([, a], [, b]) => b.total - a.total)
        .map(([type, counts]) => ({ type, ...counts }));

      return { content: [{ type: "text", text: JSON.stringify({ inspectionCount: inspections.length, defectsByType: sorted }, null, 2) }] };
    }
  );

  // --- flag_quality_issues ---
  server.registerTool(
    "flag_quality_issues",
    {
      title: "Flag Quality Issues",
      description: "Find batches with pass rate below a given threshold.",
      inputSchema: { passRateThreshold: z.number().describe("Minimum acceptable pass rate (0-1, e.g. 0.85)") },
    },
    async ({ passRateThreshold }) => {
      const store = FactoryStore.getInstance();
      const flagged = store.inspections
        .filter((i) => i.passRate < passRateThreshold)
        .sort((a, b) => a.passRate - b.passRate);

      if (flagged.length === 0) {
        return { content: [{ type: "text", text: `All batches are above ${passRateThreshold} pass rate.` }] };
      }
      return { content: [{ type: "text", text: JSON.stringify(flagged, null, 2) }] };
    }
  );

  // --- get_root_cause_candidates ---
  server.registerTool(
    "get_root_cause_candidates",
    {
      title: "Get Root Cause Candidates",
      description: "Cross-reference a batch's defects with supplier and production line data to suggest root cause candidates.",
      inputSchema: { batchId: z.string().describe("Batch ID to investigate (e.g. BATCH-302)") },
    },
    async ({ batchId }) => {
      const store = FactoryStore.getInstance();
      const inspections = store.getInspectionsByBatch(batchId);
      if (inspections.length === 0) {
        return { content: [{ type: "text", text: `No inspections found for batch: ${batchId}` }], isError: true };
      }

      const lineId = inspections[0].lineId;
      const line = store.getLineById(lineId);
      const allDefects = inspections.flatMap((i) => i.defectTypes);
      const hasMaterialFlaw = allDefects.some((d) => d.type === "material_flaw");

      let supplierCandidates: object[] = [];
      if (hasMaterialFlaw && line) {
        const bom = store.boms.find((b) => b.productId === line.currentProduct);
        if (bom) {
          const partNumbers = bom.components.map((c) => c.partNumber);
          const relevantSuppliers = store.suppliers.filter((s) =>
            s.components.some((c) => partNumbers.includes(c))
          );
          supplierCandidates = relevantSuppliers.map((s) => ({
            supplierId: s.id,
            name: s.name,
            status: s.status,
            onTimeRate: s.onTimeRate,
            components: s.components.filter((c) => partNumbers.includes(c)),
            delayReason: s.delayReason ?? null,
          }));
        }
      }

      const result = {
        batchId,
        lineId,
        lineName: line?.name ?? "Unknown",
        inspections: inspections.map((i) => ({
          id: i.id,
          passRate: i.passRate,
          disposition: i.disposition,
          defects: i.defectTypes,
        })),
        rootCauseAnalysis: {
          materialFlawDetected: hasMaterialFlaw,
          supplierCandidates,
          lineStatus: line?.status ?? "unknown",
          recommendation: hasMaterialFlaw
            ? "Material flaw defects suggest incoming material quality issue. Investigate flagged suppliers and check recent receiving inspection records."
            : "Defects appear process-related. Review line tooling calibration and operator procedures.",
        },
      };
      return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
    }
  );
}
