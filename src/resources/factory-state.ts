import { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import { FactoryStore } from "../data/store.js";

export function registerResources(server: McpServer): void {

  // --- Factory overview (static resource) ---
  server.registerResource(
    "factory-overview",
    "factory:///overview",
    {
      title: "Factory overview",
      description: "High-level factory summary across all domains",
      mimeType: "application/json",
    },
    async (uri) => {
      const s = FactoryStore.getInstance();
      const overview = {
        production: {
          totalLines: s.lines.length,
          running: s.lines.filter((l) => l.status === "running").length,
          idle: s.lines.filter((l) => l.status === "idle").length,
          maintenance: s.lines.filter((l) => l.status === "maintenance").length,
          down: s.lines.filter((l) => l.status === "down").length,
        },
        supplyChain: {
          totalSuppliers: s.suppliers.length,
          active: s.suppliers.filter((sup) => sup.status === "active").length,
          delayed: s.suppliers.filter((sup) => sup.status === "delayed").length,
          atRisk: s.suppliers.filter((sup) => sup.status === "at-risk").length,
        },
        quality: {
          totalInspections: s.inspections.length,
          avgPassRate:
            Math.round(
              (s.inspections.reduce((sum, i) => sum + i.passRate, 0) / s.inspections.length) * 100
            ) / 100,
          holdCount: s.inspections.filter((i) => i.disposition === "hold").length,
          scrapCount: s.inspections.filter((i) => i.disposition === "scrap").length,
        },
        inventory: {
          totalItems: s.inventory.length,
          belowReorderPoint: s.getItemsBelowReorder().length,
        },
      };
      return {
        contents: [{
          uri: uri.href,
          mimeType: "application/json",
          text: JSON.stringify(overview, null, 2),
        }],
      };
    }
  );

  // --- Production lines (list) ---
  server.registerResource(
    "production-lines",
    "factory:///production/lines",
    { title: "Production lines", description: "All production line data", mimeType: "application/json" },
    async (uri) => ({
      contents: [{
        uri: uri.href,
        mimeType: "application/json",
        text: JSON.stringify(FactoryStore.getInstance().lines, null, 2),
      }],
    })
  );

  // --- Production line by ID (template) ---
  server.registerResource(
    "production-line",
    new ResourceTemplate("factory:///production/lines/{lineId}", { list: undefined }),
    { title: "Production line", description: "Specific production line by ID", mimeType: "application/json" },
    async (uri, { lineId }) => {
      const line = FactoryStore.getInstance().getLineById(lineId as string);
      return {
        contents: [{
          uri: uri.href,
          mimeType: "application/json",
          text: JSON.stringify(line ?? { error: "Line not found" }, null, 2),
        }],
      };
    }
  );

  // --- Suppliers (list) ---
  server.registerResource(
    "suppliers",
    "factory:///supply-chain/suppliers",
    { title: "Suppliers", description: "All supplier data", mimeType: "application/json" },
    async (uri) => ({
      contents: [{
        uri: uri.href,
        mimeType: "application/json",
        text: JSON.stringify(FactoryStore.getInstance().suppliers, null, 2),
      }],
    })
  );

  // --- Supplier by ID (template) ---
  server.registerResource(
    "supplier",
    new ResourceTemplate("factory:///supply-chain/suppliers/{supplierId}", { list: undefined }),
    { title: "Supplier", description: "Specific supplier by ID", mimeType: "application/json" },
    async (uri, { supplierId }) => {
      const supplier = FactoryStore.getInstance().getSupplierById(supplierId as string);
      return {
        contents: [{
          uri: uri.href,
          mimeType: "application/json",
          text: JSON.stringify(supplier ?? { error: "Supplier not found" }, null, 2),
        }],
      };
    }
  );

  // --- Inspections (list) ---
  server.registerResource(
    "inspections",
    "factory:///quality/inspections",
    { title: "Inspections", description: "All quality inspection records", mimeType: "application/json" },
    async (uri) => ({
      contents: [{
        uri: uri.href,
        mimeType: "application/json",
        text: JSON.stringify(FactoryStore.getInstance().inspections, null, 2),
      }],
    })
  );

  // --- Inventory (list) ---
  server.registerResource(
    "inventory",
    "factory:///inventory/levels",
    { title: "Inventory levels", description: "Current inventory levels for all items", mimeType: "application/json" },
    async (uri) => ({
      contents: [{
        uri: uri.href,
        mimeType: "application/json",
        text: JSON.stringify(FactoryStore.getInstance().inventory, null, 2),
      }],
    })
  );

  // --- BOM by product (template) ---
  server.registerResource(
    "bom",
    new ResourceTemplate("factory:///inventory/bom/{productId}", { list: undefined }),
    { title: "Bill of materials", description: "BOM for a specific product", mimeType: "application/json" },
    async (uri, { productId }) => {
      const bom = FactoryStore.getInstance().getBOM(productId as string);
      return {
        contents: [{
          uri: uri.href,
          mimeType: "application/json",
          text: JSON.stringify(bom ?? { error: "BOM not found" }, null, 2),
        }],
      };
    }
  );
}
