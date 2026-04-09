# Factory OS MCP Server

## What this is
An MCP server exposing manufacturing operations (production, supply chain, QC, inventory)
as typed tools and URI resources. Built with the official MCP TypeScript SDK.

## Tech stack
- TypeScript, Node.js, ES modules
- @modelcontextprotocol/sdk (McpServer, StdioServerTransport)
- Zod for tool input schema validation
- stdio transport for local dev

## Key patterns
- API: use registerTool(), registerResource(), registerPrompt() — NOT .tool()/.resource()/.prompt()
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
- Seed data includes a deliberately delayed supplier (SUP-001 Tanaka Industries)
  and titanium sheet below reorder point — these seed the demo scenario
