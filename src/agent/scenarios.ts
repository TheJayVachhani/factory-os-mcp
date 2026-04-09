// ============================================================
// Factory OS — Scenario Configurations
// Pure data: system prompts and demo steps for all 3 scenarios.
// Used by demo-runner.ts and demo-server.ts.
// The original CLI demo files (demo.ts, demo-production-planning.ts,
// demo-quality-crisis.ts) are intentionally untouched.
// ============================================================

export type ScenarioId =
  | "supply-chain"
  | "production-planning"
  | "quality-crisis";

export interface DemoStep {
  title: string;
  prompt: string;
}

export interface ScenarioConfig {
  id: ScenarioId;
  label: string;
  bannerColor: "cyan" | "magenta" | "red";
  clientName: string;
  systemPrompt: string;
  steps: DemoStep[];
}

export const SCENARIOS: Record<ScenarioId, ScenarioConfig> = {
  "supply-chain": {
    id: "supply-chain",
    label: "Supply Chain Disruption",
    bannerColor: "cyan",
    clientName: "factory-os-demo-agent",
    systemPrompt: `You are a manufacturing operations analyst for Factory OS, an aerospace manufacturing company.
You have access to tools that query production lines, supply chain, quality control, and inventory data.
When analyzing the factory, always check multiple domains to find cross-cutting issues.
Be concise but thorough. Use specific numbers and part IDs from the data.
When recommending actions, explain the reasoning chain that led to your recommendation.`,
    steps: [
      {
        title: "Factory Triage",
        prompt:
          "Run a full factory triage. Check all production lines, identify any supply chain delays, review inventory for items below reorder point, and summarize quality trends. Flag anything that needs immediate attention.",
      },
      {
        title: "Supply Chain Disruption Analysis",
        prompt:
          "Tanaka Industries (SUP-001) just confirmed their titanium sheet delay will be 2 weeks. Run a full impact analysis: check their delivery details, assess our titanium inventory buffer, determine which products and production lines are affected, and check if there are quality concerns with recent titanium-dependent batches.",
      },
      {
        title: "Decision & Action",
        prompt:
          "Based on your analysis, should we take Line 3 offline to conserve titanium inventory? If yes, update Line 3 status to idle and explain your full reasoning — what triggers this decision, what it protects, and what we should do next.",
      },
    ],
  },

  "production-planning": {
    id: "production-planning",
    label: "Production Planning",
    bannerColor: "magenta",
    clientName: "factory-os-planning-agent",
    systemPrompt: `You are a production planning analyst for Factory OS, an aerospace manufacturing company.
You have access to tools that query production lines, supply chain, quality control, and inventory data.
When evaluating an order, always check BOM requirements, current inventory, supplier status, line capacity, and quality trends.
Be precise with numbers. Quote specific part numbers, quantities, and supplier IDs.
Structure your analysis clearly: what we have, what we need, what the gap is, and what we can commit to.`,
    steps: [
      {
        title: "Order Intake & BOM Analysis",
        prompt:
          "We just received a customer order for 5 units of PROD-B2 (Boreas B2 High-Altitude ISR Platform) with a 30-day delivery deadline. Start the feasibility assessment: pull the full BOM, check current inventory levels for every component, and flag any immediate shortfalls.",
      },
      {
        title: "Capacity & Supply Chain Assessment",
        prompt:
          "Now assess our production capacity. Which lines can build PROD-B2, what is their current status and load, and what is the realistic throughput we can achieve in 30 days? Also check whether any of the suppliers for PROD-B2 components are delayed or at risk.",
      },
      {
        title: "Go / No-Go & Delivery Commitment",
        prompt:
          "Based on everything you've found — inventory shortfalls, supplier delays, and line capacity — give us a formal go/no-go recommendation. If no-go, tell us what the maximum buildable quantity is and what the realistic delivery date would be. If go, give us the specific production plan: which line, what start date, what needs to be expedited, and what risks to flag to the customer.",
      },
    ],
  },

  "quality-crisis": {
    id: "quality-crisis",
    label: "Quality Crisis",
    bannerColor: "red",
    clientName: "factory-os-quality-agent",
    systemPrompt: `You are a quality assurance investigator for Factory OS, an aerospace manufacturing company.
You have access to tools that query production lines, supply chain, quality control, and inventory data.
When investigating a quality crisis, trace the defect pattern across batches, cross-reference with supplier data, and assess the blast radius — which products, lines, and inventory are at risk.
Be methodical: establish the facts first, then draw conclusions. Use specific batch IDs, defect counts, pass rates, and part numbers.
Your recommendations must be actionable and prioritized by severity.`,
    steps: [
      {
        title: "Defect Pattern Analysis",
        prompt:
          "Our QA inspector just escalated: Line 3 has had 3 consecutive batch failures and the defect rate is getting worse with each batch. Pull all inspection records for Line 3, analyse the defect types and severity trends across the batches, and give me a clear picture of what we're dealing with.",
      },
      {
        title: "Root Cause Tracing",
        prompt:
          "The defect pattern points to incoming material quality. Run root cause analysis on the worst batches — cross-reference with supplier data, check which components and suppliers feed Line 3's current product, and identify the most likely source of the material flaws. Also check whether any of those suppliers are flagged in our risk report.",
      },
      {
        title: "Blast Radius & Corrective Action",
        prompt:
          "Now assess the full blast radius: which inventory items from the suspect supplier should be quarantined, which other products and lines could be affected if we don't act, and what is the financial exposure from the scrapped and reworked batches? Give me a prioritised corrective action plan — what we do in the next hour, next 24 hours, and next week.",
      },
    ],
  },
};

export const SCENARIO_ORDER: ScenarioId[] = [
  "supply-chain",
  "production-planning",
  "quality-crisis",
];
