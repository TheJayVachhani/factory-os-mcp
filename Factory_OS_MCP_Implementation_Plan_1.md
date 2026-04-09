# Factory OS MCP Server — Implementation Plan

> **Context:** 15.S08 solo project · TypeScript · Claude Code in VS Code · 4-week timeline

---

## 1. Project Setup

### 1.1 Initialize the project

```bash
mkdir factory-os-mcp && cd factory-os-mcp
npm init -y
npm pkg set type="module"
npm install @modelcontextprotocol/sdk zod
npm install -D typescript @types/node tsx
npx tsc --init
```

Update `tsconfig.json`:
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "Node16",
    "moduleResolution": "Node16",
    "outDir": "./dist",
    "rootDir": "./src",
    "strict": true,
    "esModuleInterop": true,
    "declaration": true
  },
  "include": ["src/**/*"]
}
```

### 1.2 Project structure

```
factory-os-mcp/
├── src/
│   ├── index.ts                 # Entry point — MCP server init + stdio transport
│   ├── server.ts                # McpServer config, tool/resource registration
│   ├── data/
│   │   ├── seed.ts              # Generates simulated factory dataset
│   │   ├── store.ts             # In-memory data store (singleton)
│   │   └── types.ts             # TypeScript interfaces for all domain objects
│   ├── tools/
│   │   ├── production.ts        # Production line tools
│   │   ├── supply-chain.ts      # Supply chain tools
│   │   ├── quality.ts           # Quality control tools
│   │   └── inventory.ts         # Inventory & BOM tools
│   ├── resources/
│   │   └── factory-state.ts     # URI-addressable resource definitions
│   └── prompts/
│       └── triage.ts            # Prompt templates for common factory queries
├── package.json
├── tsconfig.json
├── CLAUDE.md                    # Claude Code project instructions
└── README.md
```

### 1.3 Claude Code setup

Create a `CLAUDE.md` at the project root — Claude Code reads this automatically for project context:

```markdown
# Factory OS MCP Server

## What this is
An MCP server exposing manufacturing operations (production, supply chain, QC, inventory) as typed tools and URI resources. Built with the official MCP TypeScript SDK.

## Tech stack
- TypeScript, Node.js
- @modelcontextprotocol/sdk (v2.x)
- Zod for schema validation
- stdio transport (local dev)

## Key patterns
- All tools use Zod schemas for input validation
- Data lives in an in-memory store seeded on startup (no external DB)
- Resources use URI format: factory:///{domain}/{id}
- Console.error for logging (never console.log — breaks stdio transport)

## Running
- `npm run dev` — starts server with tsx
- `npm run build` — compiles to dist/
- `npm run start` — runs compiled server
```

### 1.4 Register as a Claude Code MCP server

After the server runs, register it so Claude Code can use it:

```bash
claude mcp add factory-os -- npx tsx /path/to/factory-os-mcp/src/index.ts
```

Or add to your project's `.mcp.json`:

```json
{
  "mcpServers": {
    "factory-os": {
      "type": "stdio",
      "command": "npx",
      "args": ["tsx", "./src/index.ts"]
    }
  }
}
```

Verify with `/mcp` in the Claude Code chat panel.

---

## 2. Data Model (Week 1)

### 2.1 Core types — `src/data/types.ts`

Define these interfaces (model on your Jaivel experience):

```typescript
// Production
interface ProductionLine {
  id: string;
  name: string;                    // "Line-1 Fuselage Assembly"
  status: "running" | "idle" | "maintenance" | "down";
  currentProduct: string;
  scheduledUnits: number;
  completedUnits: number;
  throughputPerHour: number;
  shiftEnd: string;                // ISO datetime
  operatorCount: number;
}

// Supply Chain
interface Supplier {
  id: string;
  name: string;
  country: string;
  components: string[];            // component IDs they supply
  leadTimeDays: number;
  onTimeRate: number;              // 0-1
  status: "active" | "delayed" | "at-risk" | "inactive";
  lastDelivery: string;
  nextExpectedDelivery: string;
  delayReason?: string;
}

// Quality Control
interface QualityInspection {
  id: string;
  lineId: string;
  batchId: string;
  timestamp: string;
  inspectorId: string;
  defectsFound: number;
  defectTypes: DefectEntry[];
  passRate: number;                // 0-1
  disposition: "pass" | "rework" | "scrap" | "hold";
}

interface DefectEntry {
  type: string;                    // "surface_scratch" | "dimensional_oor" | "material_flaw" ...
  severity: "critical" | "major" | "minor";
  count: number;
}

// Inventory & BOM
interface InventoryItem {
  id: string;
  partNumber: string;
  description: string;
  quantityOnHand: number;
  reorderPoint: number;
  reorderQuantity: number;
  unitCost: number;
  supplierId: string;
  location: string;                // warehouse location code
  lastRestocked: string;
}

interface BOMEntry {
  productId: string;
  productName: string;
  components: { partNumber: string; quantity: number; }[];
}
```

### 2.2 Seed data — `src/data/seed.ts`

Generate realistic simulated data:
- **5 production lines** (fuselage, wing, avionics, final assembly, test)
- **12-15 suppliers** across 8+ countries (mirror your 35+ supplier network at reduced scale)
- **30-50 quality inspections** across recent batches
- **40-60 inventory items** with realistic part numbers
- **3-4 BOMs** for different airframe variants

Make one supplier deliberately delayed and one inventory item below reorder point — this seeds the demo scenario.

### 2.3 In-memory store — `src/data/store.ts`

Simple singleton pattern:

```typescript
class FactoryStore {
  private static instance: FactoryStore;
  lines: ProductionLine[] = [];
  suppliers: Supplier[] = [];
  inspections: QualityInspection[] = [];
  inventory: InventoryItem[] = [];
  boms: BOMEntry[] = [];

  static getInstance(): FactoryStore { ... }
  seed(): void { /* populate from seed.ts */ }
}
```

---

## 3. MCP Tools (Week 2)

Each tool file exports a registration function that takes the `McpServer` instance and calls `server.registerTool(...)`.

### 3.1 Production tools — `src/tools/production.ts`

| Tool Name | Input Schema | What It Does |
|-----------|-------------|--------------|
| `get_line_status` | `{ lineId?: string }` | Returns status of one or all production lines |
| `get_schedule_summary` | `{}` | Aggregate: units scheduled vs completed across all lines |
| `flag_bottleneck` | `{ throughputThreshold: number }` | Returns lines performing below threshold |
| `update_line_status` | `{ lineId: string, status: string, reason?: string }` | Simulate status change (e.g., take line down for maintenance) |

### 3.2 Supply chain tools — `src/tools/supply-chain.ts`

| Tool Name | Input Schema | What It Does |
|-----------|-------------|--------------|
| `get_supplier_status` | `{ supplierId?: string, country?: string }` | Query supplier(s) by ID or country |
| `get_delayed_suppliers` | `{}` | Returns all suppliers with status "delayed" or "at-risk" |
| `get_supplier_risk_report` | `{}` | Ranked list by on-time rate, highlights single-source dependencies |
| `check_lead_times` | `{ componentId: string }` | Lead time for all suppliers of a given component |

### 3.3 Quality control tools — `src/tools/quality.ts`

| Tool Name | Input Schema | What It Does |
|-----------|-------------|--------------|
| `get_inspections` | `{ lineId?: string, batchId?: string, limit?: number }` | Query inspection records |
| `get_defect_summary` | `{ lineId?: string }` | Aggregate defect counts by type and severity |
| `flag_quality_issues` | `{ passRateThreshold: number }` | Returns batches below pass-rate threshold |
| `get_root_cause_candidates` | `{ batchId: string }` | Cross-references defects with supplier and line data |

### 3.4 Inventory & BOM tools — `src/tools/inventory.ts`

| Tool Name | Input Schema | What It Does |
|-----------|-------------|--------------|
| `get_inventory_levels` | `{ partNumber?: string, belowReorder?: boolean }` | Query stock, optionally filter to items below reorder point |
| `get_bom` | `{ productId: string }` | Returns full bill of materials for a product |
| `check_bom_availability` | `{ productId: string, quantity: number }` | Checks if inventory supports building N units |
| `get_reorder_alerts` | `{}` | All items at or below reorder point |

### Tool implementation pattern

```typescript
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { FactoryStore } from "../data/store.js";

export function registerProductionTools(server: McpServer): void {
  server.registerTool(
    "get_line_status",
    {
      title: "Line status",
      description: "Get current status of production lines. Returns throughput, completion, and operator data.",
      inputSchema: { lineId: z.string().optional().describe("Filter to a specific line ID") },
    },
    async ({ lineId }) => {
      const store = FactoryStore.getInstance();
      const lines = lineId
        ? store.lines.filter(l => l.id === lineId)
        : store.lines;

      if (lines.length === 0) {
        return {
          content: [{ type: "text", text: `No line found with ID: ${lineId}` }],
          isError: true,
        };
      }
      return {
        content: [{ type: "text", text: JSON.stringify(lines, null, 2) }],
      };
    }
  );

  // ... more tools
}
```

> **Note:** The SDK v2 uses `server.registerTool()` (not `server.tool()`), with a metadata object as the second argument containing `title`, `description`, and `inputSchema`. The same pattern applies to `server.registerResource()` and `server.registerPrompt()`. All scaffold files in Appendix A use the correct v2 API.

---

## 4. MCP Resources (Week 2)

Resources provide URI-addressable read access to factory state. Define in `src/resources/factory-state.ts`.

### Resource URIs

| URI Pattern | Description |
|-------------|-------------|
| `factory:///overview` | High-level factory summary (all domains) |
| `factory:///production/lines` | All production line data |
| `factory:///production/lines/{lineId}` | Specific line |
| `factory:///supply-chain/suppliers` | All suppliers |
| `factory:///supply-chain/suppliers/{supplierId}` | Specific supplier |
| `factory:///quality/inspections` | Recent inspections |
| `factory:///inventory/levels` | Current inventory |
| `factory:///inventory/bom/{productId}` | BOM for a product |

### Resource template pattern

```typescript
import { ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";

// Static resource
server.registerResource(
  "factory-overview",
  "factory:///overview",
  {
    title: "Factory overview",
    description: "High-level factory summary across all domains",
    mimeType: "application/json",
  },
  async (uri) => {
    const store = FactoryStore.getInstance();
    return {
      contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify(overview) }],
    };
  }
);

// Dynamic resource (URI template)
server.registerResource(
  "production-line",
  new ResourceTemplate("factory:///production/lines/{lineId}", { list: undefined }),
  {
    title: "Production line",
    description: "Status and data for a specific production line",
    mimeType: "application/json",
  },
  async (uri, { lineId }) => {
    const store = FactoryStore.getInstance();
    const line = store.lines.find(l => l.id === lineId);
    return {
      contents: [{
        uri: uri.href,
        mimeType: "application/json",
        text: JSON.stringify(line ?? { error: "Line not found" }, null, 2)
      }]
    };
  }
);
```

---

## 5. Prompt Templates (Week 2-3)

Register prompt templates for common factory scenarios in `src/prompts/triage.ts`:

| Prompt Name | Description |
|-------------|-------------|
| `factory_triage` | "What's the current state of the factory? Flag any issues." |
| `supply_chain_disruption` | "A supplier is delayed. Walk through impact analysis." |
| `quality_investigation` | "Investigate quality issues on a given batch." |
| `production_planning` | "Can we fulfill an order for N units of product X?" |

```typescript
server.registerPrompt(
  "supply_chain_disruption",
  {
    title: "Supply chain disruption analysis",
    description: "Analyze the impact of a supplier delay across production, inventory, and quality",
    argsSchema: { supplierId: z.string().describe("The delayed supplier's ID") },
  },
  async ({ supplierId }) => ({
    messages: [{
      role: "user",
      content: {
        type: "text",
        text: `Supplier ${supplierId} has signaled a delay. Please:
1. Use get_supplier_status to check the details
2. Use get_inventory_levels to check buffer stock for their components
3. Use check_bom_availability to assess which products are affected
4. Use get_line_status to see which lines depend on those components
5. Summarize the impact and recommend next steps.`
      }
    }]
  })
);
```

---

## 6. Entry Point — `src/index.ts`

```typescript
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { FactoryStore } from "./data/store.js";
import { registerProductionTools } from "./tools/production.js";
import { registerSupplyChainTools } from "./tools/supply-chain.js";
import { registerQualityTools } from "./tools/quality.js";
import { registerInventoryTools } from "./tools/inventory.js";
import { registerResources } from "./resources/factory-state.js";
import { registerPrompts } from "./prompts/triage.js";

const server = new McpServer({
  name: "factory-os",
  version: "1.0.0",
});

// Seed data
FactoryStore.getInstance().seed();

// Register all capabilities
registerProductionTools(server);
registerSupplyChainTools(server);
registerQualityTools(server);
registerInventoryTools(server);
registerResources(server);
registerPrompts(server);

// Start stdio transport
const transport = new StdioServerTransport();
await server.connect(transport);
console.error("Factory OS MCP Server running on stdio"); // stderr, not stdout!
```

---

## 7. Demo Scenario (Week 3)

Script a compelling walkthrough for the presentation. The agent should:

1. **Start broad:** "What's the current state of the factory?"
   → Agent calls `get_line_status`, `get_delayed_suppliers`, `get_reorder_alerts`, `get_defect_summary`
   → Synthesizes a factory dashboard in natural language

2. **Trigger a disruption:** "Titanium supplier Tanaka Industries (Japan) just flagged a 2-week delay."
   → Agent uses the `supply_chain_disruption` prompt template
   → Checks inventory buffers, BOM dependencies, affected lines

3. **Cross-domain reasoning:** Agent identifies that Line 3 (wing assembly) will run out of titanium sheet in 4 days, recommends rescheduling to pull forward fuselage work on Line 1, and flags a quality concern from the last batch of the alternative supplier

4. **Action:** Agent calls `update_line_status` to take Line 3 to idle and explains the rationale

This demonstrates exactly why this needs to be agentic — no single dashboard could chain these inferences.

---

## 8. Week-by-Week Execution Plan

### Week 1: Data Foundation
- [ ] Project init, dependencies, tsconfig
- [ ] Define all TypeScript interfaces in `types.ts`
- [ ] Build seed data generator with realistic factory scenarios
- [ ] Implement in-memory store
- [ ] Create `CLAUDE.md` for Claude Code context
- [ ] Verify project compiles and store loads

### Week 2: MCP Server Core
- [ ] Scaffold `server.ts` and `index.ts`
- [ ] Implement all production tools (4 tools)
- [ ] Implement all supply chain tools (4 tools)
- [ ] Implement all quality tools (4 tools)
- [ ] Implement all inventory/BOM tools (4 tools)
- [ ] Implement URI resources
- [ ] Implement prompt templates
- [ ] Register server with Claude Code via `claude mcp add`
- [ ] Test each tool manually through Claude Code chat

### Week 3: Integration + Demo
- [ ] Script the demo scenario end-to-end
- [ ] Test cross-domain reasoning chains
- [ ] Fix edge cases (empty results, invalid IDs, etc.)
- [ ] Add error handling and input validation
- [ ] Record or rehearse the demo walkthrough
- [ ] Start presentation deck

### Week 4: Polish + Deliverables
- [ ] Finalize presentation deck
- [ ] Write project write-up
- [ ] Clean up code, add README
- [ ] Practice presentation
- [ ] Submit

---

## 9. Claude Code Workflow Tips

- **Use `/mcp` command** to verify your server is connected and see available tools
- **Never use `console.log`** in your MCP server — it corrupts the stdio JSON-RPC transport. Use `console.error` for all logging
- **Test tools incrementally** — register one tool, verify it works through Claude Code, then add the next
- **Use the MCP Inspector** for fast iteration: `npx @modelcontextprotocol/inspector` — it connects to your server and lets you test tools, resources, and prompts interactively without going through an LLM
- **Use `CLAUDE.md`** to give Claude Code context about your project architecture so it can help you implement faster
- **If the server crashes**, check Claude Code's output panel in VS Code for error logs
- **Restart after changes** — stdio servers need to be restarted when code changes. Use `tsx --watch` during development:

```json
// package.json scripts
{
  "dev": "tsx --watch src/index.ts",
  "build": "tsc",
  "start": "node dist/index.js",
  "inspect": "npx @modelcontextprotocol/inspector node -- --import tsx src/index.ts"
}
```

---

## 10. Key Dependencies

| Package | Version | Purpose |
|---------|---------|---------|
| `@modelcontextprotocol/sdk` | ^2.x | MCP server SDK (McpServer, StdioServerTransport) |
| `zod` | ^3.x | Input schema validation for tools |
| `typescript` | ^5.x | Type safety |
| `tsx` | ^4.x | Dev-time TypeScript execution |

Zero external data dependencies. No databases, no APIs, no auth. Everything runs locally with simulated data.

---

## Appendix A: Complete Scaffold Code

> **How to use this:** Copy each file into the corresponding path in your project. Every file is fully functional — the server will compile and run as-is after `npm install`. You can then iterate on each file in Claude Code.

### A.0 Bootstrap script

Run this once to create the entire project structure:

```bash
mkdir -p factory-os-mcp/src/{data,tools,resources,prompts}
cd factory-os-mcp
npm init -y
npm pkg set type="module"
npm install @modelcontextprotocol/sdk zod
npm install -D typescript @types/node tsx
```

---

### A.1 `tsconfig.json`

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "Node16",
    "moduleResolution": "Node16",
    "outDir": "./dist",
    "rootDir": "./src",
    "strict": true,
    "esModuleInterop": true,
    "declaration": true,
    "skipLibCheck": true
  },
  "include": ["src/**/*"]
}
```

---

### A.2 `package.json` scripts (merge into your generated package.json)

```json
{
  "type": "module",
  "scripts": {
    "dev": "tsx --watch src/index.ts",
    "build": "tsc",
    "start": "node dist/index.js",
    "inspect": "npx @modelcontextprotocol/inspector node -- --import tsx src/index.ts"
  }
}
```

> **Important:** `"type": "module"` is required for ES module imports (the `.js` extensions in import paths). The bootstrap script sets this via `npm pkg set type="module"`, but double-check it's there.

---

### A.3 `.mcp.json` (project root — registers server with Claude Code)

```json
{
  "mcpServers": {
    "factory-os": {
      "type": "stdio",
      "command": "npx",
      "args": ["tsx", "./src/index.ts"]
    }
  }
}
```

---

### A.4 `CLAUDE.md`

```markdown
# Factory OS MCP Server

## What this is
An MCP server exposing manufacturing operations (production, supply chain, QC, inventory)
as typed tools and URI resources. Built with the official MCP TypeScript SDK v2.

## Tech stack
- TypeScript, Node.js, ES modules
- @modelcontextprotocol/sdk v2.x (McpServer, StdioServerTransport)
- Zod for tool input schema validation
- stdio transport for local dev

## Key patterns
- SDK v2 API: use registerTool(), registerResource(), registerPrompt() — NOT .tool()/.resource()/.prompt()
- All tools use Zod schemas for input validation
- Data lives in an in-memory store seeded on startup — no external DB
- Resources use URI format: factory:///domain/entity or factory:///domain/entity/{id}
- NEVER use console.log — it breaks the stdio JSON-RPC transport. Use console.error only.
- Each domain (production, supply-chain, quality, inventory) has its own tool file
- Use isError: true in tool results when returning error conditions

## Architecture
src/index.ts          → entry point, wires transport
src/data/types.ts     → all TypeScript interfaces
src/data/store.ts     → singleton in-memory store
src/data/seed.ts      → realistic simulated factory data
src/tools/*.ts        → tool registration functions (one per domain)
src/resources/*.ts    → URI resource definitions
src/prompts/*.ts      → prompt templates for common agent workflows

## Running
- npm run dev     → tsx --watch (auto-restart on changes)
- npm run build   → tsc compile
- npm run start   → run compiled JS
- npm run inspect → MCP Inspector (test tools interactively without an LLM)

## Testing with Claude Code
- /mcp to verify server is connected
- Ask: "What's the current state of the factory?" to test cross-domain tools
- Seed data includes a deliberately delayed supplier and a below-reorder inventory item
```

---

### A.5 `src/data/types.ts`

```typescript
// ============================================================
// Factory OS — Domain Types
// ============================================================

export type LineStatus = "running" | "idle" | "maintenance" | "down";
export type SupplierStatus = "active" | "delayed" | "at-risk" | "inactive";
export type DefectSeverity = "critical" | "major" | "minor";
export type Disposition = "pass" | "rework" | "scrap" | "hold";

// --- Production ---

export interface ProductionLine {
  id: string;
  name: string;
  status: LineStatus;
  currentProduct: string;
  scheduledUnits: number;
  completedUnits: number;
  throughputPerHour: number;
  shiftEnd: string;
  operatorCount: number;
}

// --- Supply Chain ---

export interface Supplier {
  id: string;
  name: string;
  country: string;
  components: string[];
  leadTimeDays: number;
  onTimeRate: number;
  status: SupplierStatus;
  lastDelivery: string;
  nextExpectedDelivery: string;
  delayReason?: string;
}

// --- Quality Control ---

export interface DefectEntry {
  type: string;
  severity: DefectSeverity;
  count: number;
}

export interface QualityInspection {
  id: string;
  lineId: string;
  batchId: string;
  timestamp: string;
  inspectorId: string;
  defectsFound: number;
  defectTypes: DefectEntry[];
  passRate: number;
  disposition: Disposition;
}

// --- Inventory & BOM ---

export interface InventoryItem {
  id: string;
  partNumber: string;
  description: string;
  quantityOnHand: number;
  reorderPoint: number;
  reorderQuantity: number;
  unitCost: number;
  supplierId: string;
  location: string;
  lastRestocked: string;
}

export interface BOMComponent {
  partNumber: string;
  quantity: number;
}

export interface BOMEntry {
  productId: string;
  productName: string;
  components: BOMComponent[];
}
```

---

### A.6 `src/data/seed.ts`

```typescript
import type {
  ProductionLine,
  Supplier,
  QualityInspection,
  InventoryItem,
  BOMEntry,
} from "./types.js";

// ============================================================
// Simulated factory data — modeled on aerospace manufacturing
// ============================================================

export function seedProductionLines(): ProductionLine[] {
  return [
    {
      id: "LINE-1",
      name: "Line 1 — Fuselage Assembly",
      status: "running",
      currentProduct: "PROD-A1",
      scheduledUnits: 12,
      completedUnits: 7,
      throughputPerHour: 1.2,
      shiftEnd: new Date(Date.now() + 6 * 3600000).toISOString(),
      operatorCount: 8,
    },
    {
      id: "LINE-2",
      name: "Line 2 — Avionics Integration",
      status: "running",
      currentProduct: "PROD-A1",
      scheduledUnits: 12,
      completedUnits: 9,
      throughputPerHour: 1.5,
      shiftEnd: new Date(Date.now() + 6 * 3600000).toISOString(),
      operatorCount: 6,
    },
    {
      id: "LINE-3",
      name: "Line 3 — Wing Assembly",
      status: "running",
      currentProduct: "PROD-B2",
      scheduledUnits: 8,
      completedUnits: 3,
      throughputPerHour: 0.6,
      shiftEnd: new Date(Date.now() + 6 * 3600000).toISOString(),
      operatorCount: 10,
    },
    {
      id: "LINE-4",
      name: "Line 4 — Final Assembly",
      status: "idle",
      currentProduct: "PROD-A1",
      scheduledUnits: 6,
      completedUnits: 0,
      throughputPerHour: 0,
      shiftEnd: new Date(Date.now() + 6 * 3600000).toISOString(),
      operatorCount: 4,
    },
    {
      id: "LINE-5",
      name: "Line 5 — Flight Test Prep",
      status: "maintenance",
      currentProduct: "PROD-C3",
      scheduledUnits: 4,
      completedUnits: 2,
      throughputPerHour: 0,
      shiftEnd: new Date(Date.now() + 6 * 3600000).toISOString(),
      operatorCount: 3,
    },
  ];
}

export function seedSuppliers(): Supplier[] {
  return [
    {
      id: "SUP-001",
      name: "Tanaka Industries",
      country: "Japan",
      components: ["PART-TI-SHEET", "PART-TI-TUBE"],
      leadTimeDays: 28,
      onTimeRate: 0.72,
      status: "delayed",
      lastDelivery: "2026-03-10",
      nextExpectedDelivery: "2026-04-20",
      delayReason: "Raw material shortage from upstream smelter; 2-week slip on titanium sheet allocation",
    },
    {
      id: "SUP-002",
      name: "AeroComposites GmbH",
      country: "Germany",
      components: ["PART-CF-PANEL", "PART-CF-SPAR"],
      leadTimeDays: 21,
      onTimeRate: 0.95,
      status: "active",
      lastDelivery: "2026-03-22",
      nextExpectedDelivery: "2026-04-12",
    },
    {
      id: "SUP-003",
      name: "Meridian Avionics",
      country: "United States",
      components: ["PART-FCC", "PART-NAV-MOD", "PART-COMM-UNIT"],
      leadTimeDays: 14,
      onTimeRate: 0.91,
      status: "active",
      lastDelivery: "2026-03-25",
      nextExpectedDelivery: "2026-04-08",
    },
    {
      id: "SUP-004",
      name: "Bharat Precision Castings",
      country: "India",
      components: ["PART-TURB-BLADE", "PART-MOUNT-BRKT"],
      leadTimeDays: 35,
      onTimeRate: 0.83,
      status: "active",
      lastDelivery: "2026-03-05",
      nextExpectedDelivery: "2026-04-09",
    },
    {
      id: "SUP-005",
      name: "SkyFast Fasteners",
      country: "United Kingdom",
      components: ["PART-HEX-BOLT", "PART-RIVET-AL", "PART-RIVET-TI"],
      leadTimeDays: 7,
      onTimeRate: 0.98,
      status: "active",
      lastDelivery: "2026-03-28",
      nextExpectedDelivery: "2026-04-04",
    },
    {
      id: "SUP-006",
      name: "ChinaWing Materials",
      country: "China",
      components: ["PART-AL-SHEET", "PART-AL-EXTRUSION"],
      leadTimeDays: 18,
      onTimeRate: 0.87,
      status: "active",
      lastDelivery: "2026-03-18",
      nextExpectedDelivery: "2026-04-05",
    },
    {
      id: "SUP-007",
      name: "Dassault Hydraulics",
      country: "France",
      components: ["PART-HYD-PUMP", "PART-HYD-LINE"],
      leadTimeDays: 25,
      onTimeRate: 0.89,
      status: "active",
      lastDelivery: "2026-03-12",
      nextExpectedDelivery: "2026-04-06",
    },
    {
      id: "SUP-008",
      name: "Toray Advanced Films",
      country: "Japan",
      components: ["PART-THERM-WRAP", "PART-SEAL-TAPE"],
      leadTimeDays: 12,
      onTimeRate: 0.94,
      status: "active",
      lastDelivery: "2026-03-26",
      nextExpectedDelivery: "2026-04-07",
    },
    {
      id: "SUP-009",
      name: "Alenia Landing Gear",
      country: "Italy",
      components: ["PART-LG-STRUT", "PART-LG-WHEEL"],
      leadTimeDays: 42,
      onTimeRate: 0.78,
      status: "at-risk",
      lastDelivery: "2026-02-20",
      nextExpectedDelivery: "2026-04-15",
      delayReason: "Quality hold on last shipment — awaiting re-inspection",
    },
    {
      id: "SUP-010",
      name: "Elbit Wiring Systems",
      country: "Israel",
      components: ["PART-WIRE-HARNESS", "PART-CONNECTOR"],
      leadTimeDays: 16,
      onTimeRate: 0.92,
      status: "active",
      lastDelivery: "2026-03-20",
      nextExpectedDelivery: "2026-04-05",
    },
    {
      id: "SUP-011",
      name: "Samsung Aero Displays",
      country: "South Korea",
      components: ["PART-MFD", "PART-HUD-UNIT"],
      leadTimeDays: 20,
      onTimeRate: 0.96,
      status: "active",
      lastDelivery: "2026-03-15",
      nextExpectedDelivery: "2026-04-04",
    },
    {
      id: "SUP-012",
      name: "Embraer Seating Co",
      country: "Brazil",
      components: ["PART-SEAT-FRAME", "PART-SEAT-FABRIC"],
      leadTimeDays: 30,
      onTimeRate: 0.85,
      status: "active",
      lastDelivery: "2026-03-01",
      nextExpectedDelivery: "2026-04-01",
    },
  ];
}

export function seedInspections(): QualityInspection[] {
  return [
    {
      id: "QC-001", lineId: "LINE-1", batchId: "BATCH-101",
      timestamp: "2026-03-28T09:15:00Z", inspectorId: "INS-A",
      defectsFound: 2,
      defectTypes: [
        { type: "surface_scratch", severity: "minor", count: 1 },
        { type: "dimensional_oor", severity: "major", count: 1 },
      ],
      passRate: 0.94, disposition: "pass",
    },
    {
      id: "QC-002", lineId: "LINE-3", batchId: "BATCH-302",
      timestamp: "2026-03-28T11:30:00Z", inspectorId: "INS-B",
      defectsFound: 5,
      defectTypes: [
        { type: "material_flaw", severity: "critical", count: 2 },
        { type: "surface_scratch", severity: "minor", count: 3 },
      ],
      passRate: 0.71, disposition: "hold",
    },
    {
      id: "QC-003", lineId: "LINE-2", batchId: "BATCH-201",
      timestamp: "2026-03-27T14:00:00Z", inspectorId: "INS-A",
      defectsFound: 0,
      defectTypes: [],
      passRate: 1.0, disposition: "pass",
    },
    {
      id: "QC-004", lineId: "LINE-3", batchId: "BATCH-301",
      timestamp: "2026-03-27T08:45:00Z", inspectorId: "INS-C",
      defectsFound: 3,
      defectTypes: [
        { type: "material_flaw", severity: "major", count: 2 },
        { type: "weld_porosity", severity: "critical", count: 1 },
      ],
      passRate: 0.78, disposition: "rework",
    },
    {
      id: "QC-005", lineId: "LINE-1", batchId: "BATCH-102",
      timestamp: "2026-03-29T10:00:00Z", inspectorId: "INS-B",
      defectsFound: 1,
      defectTypes: [
        { type: "fastener_torque", severity: "minor", count: 1 },
      ],
      passRate: 0.97, disposition: "pass",
    },
    {
      id: "QC-006", lineId: "LINE-4", batchId: "BATCH-401",
      timestamp: "2026-03-26T16:20:00Z", inspectorId: "INS-A",
      defectsFound: 4,
      defectTypes: [
        { type: "alignment_error", severity: "major", count: 2 },
        { type: "surface_scratch", severity: "minor", count: 2 },
      ],
      passRate: 0.82, disposition: "rework",
    },
    {
      id: "QC-007", lineId: "LINE-5", batchId: "BATCH-501",
      timestamp: "2026-03-25T13:00:00Z", inspectorId: "INS-C",
      defectsFound: 0,
      defectTypes: [],
      passRate: 1.0, disposition: "pass",
    },
    {
      id: "QC-008", lineId: "LINE-3", batchId: "BATCH-303",
      timestamp: "2026-03-29T15:30:00Z", inspectorId: "INS-B",
      defectsFound: 6,
      defectTypes: [
        { type: "material_flaw", severity: "critical", count: 3 },
        { type: "dimensional_oor", severity: "major", count: 2 },
        { type: "surface_scratch", severity: "minor", count: 1 },
      ],
      passRate: 0.65, disposition: "scrap",
    },
  ];
}

export function seedInventory(): InventoryItem[] {
  return [
    { id: "INV-001", partNumber: "PART-TI-SHEET", description: "Titanium sheet 6Al-4V, 1.2mm", quantityOnHand: 18, reorderPoint: 40, reorderQuantity: 100, unitCost: 1250, supplierId: "SUP-001", location: "WH-A-01", lastRestocked: "2026-03-10" },
    { id: "INV-002", partNumber: "PART-TI-TUBE", description: "Titanium tubing 6Al-4V, 25mm OD", quantityOnHand: 85, reorderPoint: 30, reorderQuantity: 60, unitCost: 420, supplierId: "SUP-001", location: "WH-A-02", lastRestocked: "2026-03-10" },
    { id: "INV-003", partNumber: "PART-CF-PANEL", description: "Carbon fiber panel, 2m x 1m", quantityOnHand: 120, reorderPoint: 50, reorderQuantity: 80, unitCost: 890, supplierId: "SUP-002", location: "WH-B-01", lastRestocked: "2026-03-22" },
    { id: "INV-004", partNumber: "PART-CF-SPAR", description: "Carbon fiber spar, 3m", quantityOnHand: 65, reorderPoint: 25, reorderQuantity: 40, unitCost: 1650, supplierId: "SUP-002", location: "WH-B-02", lastRestocked: "2026-03-22" },
    { id: "INV-005", partNumber: "PART-FCC", description: "Flight control computer", quantityOnHand: 14, reorderPoint: 10, reorderQuantity: 20, unitCost: 28500, supplierId: "SUP-003", location: "WH-C-01", lastRestocked: "2026-03-25" },
    { id: "INV-006", partNumber: "PART-NAV-MOD", description: "Navigation module GPS/INS", quantityOnHand: 22, reorderPoint: 12, reorderQuantity: 24, unitCost: 14200, supplierId: "SUP-003", location: "WH-C-02", lastRestocked: "2026-03-25" },
    { id: "INV-007", partNumber: "PART-TURB-BLADE", description: "Turbine blade, single crystal", quantityOnHand: 200, reorderPoint: 100, reorderQuantity: 300, unitCost: 3200, supplierId: "SUP-004", location: "WH-D-01", lastRestocked: "2026-03-05" },
    { id: "INV-008", partNumber: "PART-HEX-BOLT", description: "Hex bolt AN3-5A, aerospace grade", quantityOnHand: 5000, reorderPoint: 2000, reorderQuantity: 8000, unitCost: 1.8, supplierId: "SUP-005", location: "WH-E-01", lastRestocked: "2026-03-28" },
    { id: "INV-009", partNumber: "PART-RIVET-AL", description: "Aluminum rivet AN470AD4", quantityOnHand: 12000, reorderPoint: 5000, reorderQuantity: 15000, unitCost: 0.35, supplierId: "SUP-005", location: "WH-E-02", lastRestocked: "2026-03-28" },
    { id: "INV-010", partNumber: "PART-AL-SHEET", description: "Aluminum alloy 2024-T3 sheet, 1.6mm", quantityOnHand: 95, reorderPoint: 40, reorderQuantity: 80, unitCost: 380, supplierId: "SUP-006", location: "WH-A-03", lastRestocked: "2026-03-18" },
    { id: "INV-011", partNumber: "PART-HYD-PUMP", description: "Hydraulic pump, 3000 PSI", quantityOnHand: 8, reorderPoint: 6, reorderQuantity: 12, unitCost: 9800, supplierId: "SUP-007", location: "WH-F-01", lastRestocked: "2026-03-12" },
    { id: "INV-012", partNumber: "PART-WIRE-HARNESS", description: "Main wiring harness assembly", quantityOnHand: 11, reorderPoint: 8, reorderQuantity: 16, unitCost: 6500, supplierId: "SUP-010", location: "WH-C-03", lastRestocked: "2026-03-20" },
    { id: "INV-013", partNumber: "PART-LG-STRUT", description: "Main landing gear strut", quantityOnHand: 4, reorderPoint: 6, reorderQuantity: 10, unitCost: 45000, supplierId: "SUP-009", location: "WH-G-01", lastRestocked: "2026-02-20" },
    { id: "INV-014", partNumber: "PART-MFD", description: "Multi-function display 8x10", quantityOnHand: 18, reorderPoint: 10, reorderQuantity: 20, unitCost: 12400, supplierId: "SUP-011", location: "WH-C-04", lastRestocked: "2026-03-15" },
    { id: "INV-015", partNumber: "PART-SEAT-FRAME", description: "Pilot seat frame, crashworthy", quantityOnHand: 12, reorderPoint: 8, reorderQuantity: 16, unitCost: 4200, supplierId: "SUP-012", location: "WH-H-01", lastRestocked: "2026-03-01" },
    { id: "INV-016", partNumber: "PART-MOUNT-BRKT", description: "Engine mount bracket, forged", quantityOnHand: 30, reorderPoint: 15, reorderQuantity: 30, unitCost: 2100, supplierId: "SUP-004", location: "WH-D-02", lastRestocked: "2026-03-05" },
    { id: "INV-017", partNumber: "PART-RIVET-TI", description: "Titanium rivet, flush head", quantityOnHand: 3500, reorderPoint: 2000, reorderQuantity: 6000, unitCost: 1.2, supplierId: "SUP-005", location: "WH-E-03", lastRestocked: "2026-03-28" },
    { id: "INV-018", partNumber: "PART-THERM-WRAP", description: "Thermal protection wrap, 0.5mm", quantityOnHand: 45, reorderPoint: 20, reorderQuantity: 40, unitCost: 560, supplierId: "SUP-008", location: "WH-A-04", lastRestocked: "2026-03-26" },
    { id: "INV-019", partNumber: "PART-AL-EXTRUSION", description: "Aluminum extrusion 6061-T6, L-channel 3m", quantityOnHand: 50, reorderPoint: 20, reorderQuantity: 40, unitCost: 290, supplierId: "SUP-006", location: "WH-A-05", lastRestocked: "2026-03-18" },
    { id: "INV-020", partNumber: "PART-LG-WHEEL", description: "Landing gear wheel assembly, 8in", quantityOnHand: 7, reorderPoint: 6, reorderQuantity: 12, unitCost: 8900, supplierId: "SUP-009", location: "WH-G-02", lastRestocked: "2026-02-20" },
  ];
}

export function seedBOMs(): BOMEntry[] {
  return [
    {
      productId: "PROD-A1",
      productName: "Atlas A1 — Light Utility Airframe",
      components: [
        { partNumber: "PART-AL-SHEET", quantity: 14 },
        { partNumber: "PART-CF-PANEL", quantity: 6 },
        { partNumber: "PART-FCC", quantity: 1 },
        { partNumber: "PART-NAV-MOD", quantity: 1 },
        { partNumber: "PART-HYD-PUMP", quantity: 2 },
        { partNumber: "PART-WIRE-HARNESS", quantity: 1 },
        { partNumber: "PART-LG-STRUT", quantity: 2 },
        { partNumber: "PART-MFD", quantity: 2 },
        { partNumber: "PART-SEAT-FRAME", quantity: 2 },
        { partNumber: "PART-HEX-BOLT", quantity: 340 },
        { partNumber: "PART-RIVET-AL", quantity: 1200 },
      ],
    },
    {
      productId: "PROD-B2",
      productName: "Boreas B2 — High-Altitude ISR Platform",
      components: [
        { partNumber: "PART-TI-SHEET", quantity: 10 },
        { partNumber: "PART-TI-TUBE", quantity: 8 },
        { partNumber: "PART-CF-PANEL", quantity: 12 },
        { partNumber: "PART-CF-SPAR", quantity: 4 },
        { partNumber: "PART-FCC", quantity: 2 },
        { partNumber: "PART-NAV-MOD", quantity: 2 },
        { partNumber: "PART-TURB-BLADE", quantity: 24 },
        { partNumber: "PART-HYD-PUMP", quantity: 2 },
        { partNumber: "PART-WIRE-HARNESS", quantity: 2 },
        { partNumber: "PART-MFD", quantity: 3 },
        { partNumber: "PART-HEX-BOLT", quantity: 520 },
        { partNumber: "PART-RIVET-TI", quantity: 2000 },
        { partNumber: "PART-THERM-WRAP", quantity: 8 },
      ],
    },
    {
      productId: "PROD-C3",
      productName: "Cirrus C3 — Cargo Delivery UAV",
      components: [
        { partNumber: "PART-AL-SHEET", quantity: 8 },
        { partNumber: "PART-AL-EXTRUSION", quantity: 6 },
        { partNumber: "PART-CF-PANEL", quantity: 4 },
        { partNumber: "PART-FCC", quantity: 1 },
        { partNumber: "PART-NAV-MOD", quantity: 1 },
        { partNumber: "PART-MOUNT-BRKT", quantity: 4 },
        { partNumber: "PART-WIRE-HARNESS", quantity: 1 },
        { partNumber: "PART-LG-WHEEL", quantity: 3 },
        { partNumber: "PART-HEX-BOLT", quantity: 200 },
        { partNumber: "PART-RIVET-AL", quantity: 800 },
      ],
    },
  ];
}
```

---

### A.7 `src/data/store.ts`

```typescript
import type {
  ProductionLine,
  Supplier,
  QualityInspection,
  InventoryItem,
  BOMEntry,
} from "./types.js";

import {
  seedProductionLines,
  seedSuppliers,
  seedInspections,
  seedInventory,
  seedBOMs,
} from "./seed.js";

export class FactoryStore {
  private static instance: FactoryStore;

  lines: ProductionLine[] = [];
  suppliers: Supplier[] = [];
  inspections: QualityInspection[] = [];
  inventory: InventoryItem[] = [];
  boms: BOMEntry[] = [];

  private constructor() {}

  static getInstance(): FactoryStore {
    if (!FactoryStore.instance) {
      FactoryStore.instance = new FactoryStore();
    }
    return FactoryStore.instance;
  }

  seed(): void {
    this.lines = seedProductionLines();
    this.suppliers = seedSuppliers();
    this.inspections = seedInspections();
    this.inventory = seedInventory();
    this.boms = seedBOMs();
    console.error(
      `[FactoryStore] Seeded: ${this.lines.length} lines, ${this.suppliers.length} suppliers, ` +
      `${this.inspections.length} inspections, ${this.inventory.length} inventory items, ${this.boms.length} BOMs`
    );
  }

  // --- Convenience query helpers ---

  getLineById(id: string): ProductionLine | undefined {
    return this.lines.find((l) => l.id === id);
  }

  getSupplierById(id: string): Supplier | undefined {
    return this.suppliers.find((s) => s.id === id);
  }

  getSuppliersByCountry(country: string): Supplier[] {
    return this.suppliers.filter(
      (s) => s.country.toLowerCase() === country.toLowerCase()
    );
  }

  getDelayedSuppliers(): Supplier[] {
    return this.suppliers.filter(
      (s) => s.status === "delayed" || s.status === "at-risk"
    );
  }

  getInspectionsByLine(lineId: string): QualityInspection[] {
    return this.inspections.filter((i) => i.lineId === lineId);
  }

  getInspectionsByBatch(batchId: string): QualityInspection[] {
    return this.inspections.filter((i) => i.batchId === batchId);
  }

  getInventoryByPart(partNumber: string): InventoryItem | undefined {
    return this.inventory.find((i) => i.partNumber === partNumber);
  }

  getItemsBelowReorder(): InventoryItem[] {
    return this.inventory.filter((i) => i.quantityOnHand <= i.reorderPoint);
  }

  getBOM(productId: string): BOMEntry | undefined {
    return this.boms.find((b) => b.productId === productId);
  }

  getSuppliersForComponent(partNumber: string): Supplier[] {
    return this.suppliers.filter((s) => s.components.includes(partNumber));
  }

  updateLineStatus(lineId: string, status: ProductionLine["status"]): ProductionLine | undefined {
    const line = this.getLineById(lineId);
    if (line) {
      line.status = status;
      if (status === "idle" || status === "maintenance" || status === "down") {
        line.throughputPerHour = 0;
      }
    }
    return line;
  }
}
```

---

### A.8 `src/tools/production.ts`

```typescript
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
```

---

### A.9 `src/tools/supply-chain.ts`

```typescript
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
      inputSchema: { supplierId: z.string().optional().describe("Filter by supplier ID (e.g. SUP-001)"),
      country: z.string().optional().describe("Filter by country name"), },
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
```

---

### A.10 `src/tools/quality.ts`

```typescript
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
      inputSchema: { lineId: z.string().optional().describe("Filter by production line ID"),
      batchId: z.string().optional().describe("Filter by batch ID"),
      limit: z.number().optional().describe("Max records to return (default: 20)"), },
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

      // If material flaws found, check which suppliers feed this line's product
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
```

---

### A.11 `src/tools/inventory.ts`

```typescript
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
      inputSchema: { partNumber: z.string().optional().describe("Filter by part number (e.g. PART-TI-SHEET)"),
      belowReorder: z.boolean().optional().describe("If true, only return items at or below reorder point"), },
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
      title: "Get Bom",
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
      title: "Check Bom Availability",
      description: "Check whether current inventory can support building a given quantity of a product. Returns per-component availability and any shortfalls.",
      inputSchema: { productId: z.string().describe("Product ID to check"),
      quantity: z.number().describe("Number of units you want to build"), },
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
```

---

### A.12 `src/resources/factory-state.ts`

```typescript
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
```

---

### A.13 `src/prompts/triage.ts`

```typescript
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
```

---

### A.14 `src/index.ts` (entry point)

```typescript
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
```

---

### A.15 Quick-start verification

After copying all files, run:

```bash
# From project root
npm run dev
```

You should see on stderr:
```
[FactoryStore] Seeded: 5 lines, 12 suppliers, 8 inspections, 20 inventory items, 3 BOMs
Factory OS MCP Server running on stdio
```

Then in Claude Code (VS Code), run `/mcp` to verify the server is connected. Test with:
> "What's the current state of the factory?"

The agent should call multiple tools and return a synthesized status report.

---

### A.16 `README.md`

```markdown
# Factory OS MCP Server

An MCP (Model Context Protocol) server that exposes manufacturing operations data
across four domains — production, supply chain, quality control, and inventory —
as typed tools, URI resources, and prompt templates.

Built for 15.S08 (AI Agents and the Agentic Web) at MIT Sloan.

## Quick start

```bash
npm install
npm run dev
```

## Testing

**MCP Inspector** (interactive, no LLM needed):
```bash
npm run inspect
```

**Claude Code** (VS Code):
1. Open the project in VS Code with Claude Code extension
2. The `.mcp.json` registers the server automatically
3. Run `/mcp` to verify the connection
4. Ask: "What's the current state of the factory?"

## Architecture

| Layer | Files | Description |
|-------|-------|-------------|
| Entry | `src/index.ts` | Wires McpServer to stdio transport |
| Data | `src/data/` | Types, seed data, in-memory store |
| Tools | `src/tools/` | 16 tools across 4 domains |
| Resources | `src/resources/` | 8 URI-addressable factory state endpoints |
| Prompts | `src/prompts/` | 4 prompt templates for common agent workflows |

## Tools (16)

**Production:** get_line_status, get_schedule_summary, flag_bottleneck, update_line_status
**Supply chain:** get_supplier_status, get_delayed_suppliers, get_supplier_risk_report, check_lead_times
**Quality:** get_inspections, get_defect_summary, flag_quality_issues, get_root_cause_candidates
**Inventory:** get_inventory_levels, get_bom, check_bom_availability, get_reorder_alerts

## Demo scenario

The seed data is pre-configured with scenario hooks for a live demo:
1. Tanaka Industries (Japan) has a 2-week titanium delay
2. Titanium sheet inventory is below reorder point
3. Line 3 (wing assembly) shows material flaw defects
4. All three issues are connected — the agent can chain reasoning across domains

## Tech stack

TypeScript · MCP SDK v2 · Zod · stdio transport · simulated data (no external deps)
```

---

### A.17 Seed data cheat sheet (for demo prep)

| Deliberate scenario hooks | Details |
|--------------------------|---------|
| **Delayed supplier** | SUP-001 Tanaka Industries (Japan) — titanium sheet, 2-week delay |
| **At-risk supplier** | SUP-009 Alenia Landing Gear (Italy) — quality hold, LG struts |
| **Below reorder: titanium sheet** | INV-001 PART-TI-SHEET — 18 on hand vs 40 reorder point |
| **Below reorder: LG struts** | INV-013 PART-LG-STRUT — 4 on hand vs 6 reorder point |
| **Near reorder: LG wheels** | INV-020 PART-LG-WHEEL — 7 on hand vs 6 reorder point (tight) |
| **Quality crisis: Line 3** | BATCH-302 (65-71% pass rate), multiple material flaw defects |
| **Line 3 builds PROD-B2** | Boreas B2 requires titanium from Tanaka — the delayed supplier |
| **Line 5 in maintenance** | Flight Test Prep line down, throughput 0 |

This creates a natural demo chain: delayed titanium supplier → low titanium inventory → Line 3 quality issues with material flaws → cross-domain triage connecting all three.
