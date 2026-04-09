import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { FactoryStore } from "../data/store.js";

export function registerInventoryTools(server: McpServer): void {
  // --- get_inventory_levels ---
  server.registerTool(
    "get_inventory_levels",
    {
      title: "Get Inventory Levels",
      description: "Query current inventory levels. Filter by part number or show only items below reorder point.",
      inputSchema: {
        partNumber: z.string().optional().describe("Filter by part number (e.g. PART-TI-SHEET)"),
        belowReorder: z.boolean().optional().describe("If true, only return items at or below reorder point"),
      },
    },
    async ({ partNumber, belowReorder }) => {
      const store = FactoryStore.getInstance();
      let items = store.inventory;
      if (partNumber) items = items.filter((i) => i.partNumber === partNumber);
      if (belowReorder) items = store.getItemsBelowReorder();

      return { content: [{ type: "text", text: JSON.stringify(items, null, 2) }] };
    }
  );

  // --- get_bom ---
  server.registerTool(
    "get_bom",
    {
      title: "Get BOM",
      description: "Get the full bill of materials for a product, including component part numbers and quantities per unit.",
      inputSchema: { productId: z.string().describe("Product ID (e.g. PROD-A1, PROD-B2, PROD-C3)") },
    },
    async ({ productId }) => {
      const store = FactoryStore.getInstance();
      const bom = store.getBOM(productId);
      if (!bom) {
        return { content: [{ type: "text", text: `No BOM found for product: ${productId}` }], isError: true };
      }
      return { content: [{ type: "text", text: JSON.stringify(bom, null, 2) }] };
    }
  );

  // --- check_bom_availability ---
  server.registerTool(
    "check_bom_availability",
    {
      title: "Check BOM Availability",
      description: "Check whether current inventory can support building a given quantity of a product. Returns per-component availability and any shortfalls.",
      inputSchema: {
        productId: z.string().describe("Product ID to check"),
        quantity: z.number().describe("Number of units you want to build"),
      },
    },
    async ({ productId, quantity }) => {
      const store = FactoryStore.getInstance();
      const bom = store.getBOM(productId);
      if (!bom) {
        return { content: [{ type: "text", text: `No BOM found for product: ${productId}` }], isError: true };
      }

      const availability = bom.components.map((comp) => {
        const inv = store.getInventoryByPart(comp.partNumber);
        const required = comp.quantity * quantity;
        const onHand = inv?.quantityOnHand ?? 0;
        const shortfall = Math.max(0, required - onHand);
        return {
          partNumber: comp.partNumber,
          description: inv?.description ?? "Unknown part",
          requiredPerUnit: comp.quantity,
          totalRequired: required,
          onHand,
          shortfall,
          sufficient: shortfall === 0,
          supplier: inv?.supplierId ?? "Unknown",
        };
      });

      const canBuild = availability.every((a) => a.sufficient);
      const maxBuildable = Math.min(
        ...availability.map((a) => Math.floor(a.onHand / (a.requiredPerUnit || 1)))
      );

      const result = {
        productId,
        productName: bom.productName,
        requestedQuantity: quantity,
        canFulfill: canBuild,
        maxBuildableUnits: maxBuildable,
        componentAvailability: availability,
        shortfalls: availability.filter((a) => !a.sufficient),
      };
      return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
    }
  );

  // --- get_reorder_alerts ---
  server.registerTool(
    "get_reorder_alerts",
    {
      title: "Get Reorder Alerts",
      description: "Returns all inventory items currently at or below their reorder point.",
    },
    async () => {
      const store = FactoryStore.getInstance();
      const alerts = store.getItemsBelowReorder();
      if (alerts.length === 0) {
        return { content: [{ type: "text", text: "All inventory items are above reorder points." }] };
      }
      const result = alerts.map((i) => ({
        partNumber: i.partNumber,
        description: i.description,
        onHand: i.quantityOnHand,
        reorderPoint: i.reorderPoint,
        deficit: i.reorderPoint - i.quantityOnHand,
        supplierId: i.supplierId,
        supplierName: FactoryStore.getInstance().getSupplierById(i.supplierId)?.name ?? "Unknown",
      }));
      return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
    }
  );
}
