import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { FactoryStore } from "./data/store.js";
import { registerProductionTools } from "./tools/production.js";
import { registerSupplyChainTools } from "./tools/supply-chain.js";
import { registerQualityTools } from "./tools/quality.js";
import { registerInventoryTools } from "./tools/inventory.js";
import { registerResources } from "./resources/factory-state.js";
import { registerPrompts } from "./prompts/triage.js";

// Initialize server
const server = new McpServer({
  name: "factory-os",
  version: "1.0.0",
});

// Seed the in-memory data store
FactoryStore.getInstance().seed();

// Register all capabilities
registerProductionTools(server);
registerSupplyChainTools(server);
registerQualityTools(server);
registerInventoryTools(server);
registerResources(server);
registerPrompts(server);

// Connect via stdio transport
const transport = new StdioServerTransport();
await server.connect(transport);
console.error("Factory OS MCP Server running on stdio");
