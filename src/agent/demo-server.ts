// ============================================================
// Factory OS — Demo Web GUI Server
// Express server that streams agent demo events to the browser
// via Server-Sent Events (SSE).
//
// Usage: npm run demo:gui
// Then open http://localhost:3000
// ============================================================

import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { DemoRunner } from "./demo-runner.js";
import { SCENARIOS, SCENARIO_ORDER } from "./scenarios.js";
import type { ScenarioId } from "./scenarios.js";
import type { DemoEvent } from "./demo-runner.js";

const PORT = process.env.PORT ?? 3000;
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app = express();
app.use(express.json());

// Serve the single-page frontend
app.use(express.static(path.join(__dirname, "public")));

// One active runner at a time
let activeRunner: DemoRunner | null = null;

// ── GET /api/scenarios ───────────────────────────────────────────────
// Returns scenario metadata (no system prompts) for the frontend to use.
app.get("/api/scenarios", (_req, res) => {
  const scenarios = SCENARIO_ORDER.map((id) => {
    const s = SCENARIOS[id];
    return { id: s.id, label: s.label, bannerColor: s.bannerColor, stepCount: s.steps.length };
  });
  res.json(scenarios);
});

// ── SSE helper ───────────────────────────────────────────────────────
function setupSSE(res: express.Response): (event: DemoEvent) => void {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no"); // disable nginx buffering if behind proxy
  res.flushHeaders();

  return (event: DemoEvent) => {
    res.write(`data: ${JSON.stringify(event)}\n\n`);
  };
}

function guardBusy(res: express.Response): boolean {
  if (activeRunner?.running) {
    res.status(409).json({ error: "A scenario is already running. Stop it first." });
    return true;
  }
  return false;
}

// ── GET /api/run/:scenarioId ─────────────────────────────────────────
app.get("/api/run/:scenarioId", (req, res) => {
  if (guardBusy(res)) return;

  const id = req.params.scenarioId as ScenarioId;
  const scenario = SCENARIOS[id];
  if (!scenario) {
    res.status(404).json({ error: `Unknown scenario: ${id}` });
    return;
  }

  const emit = setupSSE(res);
  const runner = new DemoRunner();
  activeRunner = runner;

  req.on("close", () => runner.stop());

  runner.run(scenario, emit).finally(() => {
    res.end();
    if (activeRunner === runner) activeRunner = null;
  });
});

// ── GET /api/run-all ─────────────────────────────────────────────────
app.get("/api/run-all", (req, res) => {
  if (guardBusy(res)) return;

  const emit = setupSSE(res);
  const runner = new DemoRunner();
  activeRunner = runner;

  req.on("close", () => runner.stop());

  runner.runAll(emit).finally(() => {
    res.end();
    if (activeRunner === runner) activeRunner = null;
  });
});

// ── POST /api/stop ───────────────────────────────────────────────────
app.post("/api/stop", (_req, res) => {
  activeRunner?.stop();
  res.json({ ok: true });
});

// ── Start ────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.error(`Factory OS Demo GUI running at http://localhost:${PORT}`);
});
