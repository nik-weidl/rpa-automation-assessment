// Shared evaluation vocabulary used across Human Evaluation UI, LLM prompts,
// JSON schemas, and CSV exports to guarantee exact comparability.

export const PROMPT_VERSION = "v2-taxonomy";

export const DEFAULT_RATERS = ["Nik", "Maurice Cordts"] as const;

export const RISK_TAGS = [
  {
    id: "UNSTRUCTURED_INPUT",
    label: "Unstructured Input",
    description: "Inputs are unstructured (scans, PDFs, free-text emails, images).",
  },
  {
    id: "HUMAN_JUDGEMENT",
    label: "Human Judgement",
    description: "Requires discretion, subjective evaluation, or domain expertise.",
  },
  {
    id: "COMPLEX_RULES",
    label: "Complex Rules",
    description: "Many conditional branches or hard-to-formalise decision logic.",
  },
  {
    id: "HIGH_EXCEPTION_RATE",
    label: "High Exception / Rework",
    description: "Frequent exceptions, deviations, or rework self-loops.",
  },
  {
    id: "PROCESS_VARIABILITY",
    label: "Process Variability",
    description: "Non-standardised flow with many variants or irregular routing.",
  },
  {
    id: "MULTI_SYSTEM",
    label: "Multi-System Handoffs",
    description: "Spans multiple applications or media breaks.",
  },
  {
    id: "UI_INSTABILITY",
    label: "UI / Legacy Instability",
    description: "Fragile user interfaces, legacy apps, or frequent UI changes.",
  },
  {
    id: "REGULATORY_APPROVAL",
    label: "Regulatory / Sign-off",
    description: "Legal or policy mandate for human approval (four-eyes principle).",
  },
  {
    id: "DATA_PRIVACY",
    label: "Data Privacy / Security",
    description: "Processes sensitive, confidential, or personal data.",
  },
  {
    id: "LOW_VOLUME",
    label: "Low Volume / ROI",
    description: "Too infrequent or low case coverage to justify bot build cost.",
  },
  {
    id: "LOG_ARTEFACT",
    label: "Log Artefact / Wait Time",
    description: "Metrics likely skewed by waiting queues or incomplete logging.",
  },
] as const;

export type RiskTagId = (typeof RISK_TAGS)[number]["id"];
export const RISK_TAG_IDS: readonly RiskTagId[] = RISK_TAGS.map((t) => t.id);

export const MISSING_INFO_TAGS = [
  {
    id: "DATA_FORMAT",
    label: "Data Format & Structure",
    description: "Whether inputs are digital and structured vs. scanned/unstructured.",
  },
  {
    id: "SYSTEM_INTEGRATION",
    label: "System & API Context",
    description: "Which systems are involved and whether stable APIs exist.",
  },
  {
    id: "EXCEPTION_RULES",
    label: "Exception Rules & Rates",
    description: "Frequency of business exceptions and how they are resolved.",
  },
  {
    id: "COMPLIANCE",
    label: "Compliance & Governance",
    description: "Regulatory, audit, or four-eyes sign-off requirements.",
  },
  {
    id: "OPERATIONAL_CONTEXT",
    label: "Operational / SLA Context",
    description: "Triggers, batch schedules, or SLA timing constraints.",
  },
  {
    id: "PROCESS_DOCUMENTATION",
    label: "SOP / Business Rules",
    description: "Explicit standard operating procedures or decision tables.",
  },
  {
    id: "BUSINESS_VALUE",
    label: "Cost & Business Value",
    description: "Wage rates, error costs, or expected financial savings.",
  },
] as const;

export type MissingInfoTagId = (typeof MISSING_INFO_TAGS)[number]["id"];
export const MISSING_INFO_TAG_IDS: readonly MissingInfoTagId[] = MISSING_INFO_TAGS.map((t) => t.id);

export const RPA_ARCHETYPES = [
  { id: "API_INTEGRATION", label: "API / Backend Integration" },
  { id: "UI_AUTOMATION", label: "UI Automation (RPA Bot)" },
  { id: "IDP_OCR", label: "IDP / OCR + RPA" },
  { id: "HUMAN_IN_THE_LOOP", label: "Human-in-the-Loop" },
] as const;

export type RpaArchetypeId = (typeof RPA_ARCHETYPES)[number]["id"];
export const RPA_ARCHETYPE_IDS: readonly RpaArchetypeId[] = RPA_ARCHETYPES.map((a) => a.id);

export const PRIMARY_DRIVERS = [
  { id: "standardization", label: "Standardization & Volume" },
  { id: "routing", label: "Routing Predictability" },
  { id: "predictability", label: "Timing Predictability (CV)" },
  { id: "cognitive", label: "Rule-Basedness / Cognition" },
  { id: "technicalHandoffs", label: "Technical / System Complexity" },
  { id: "semantics", label: "Activity Semantics / Domain Context" },
] as const;

export type PrimaryDriverId = (typeof PRIMARY_DRIVERS)[number]["id"];
export const PRIMARY_DRIVER_IDS: readonly PrimaryDriverId[] = PRIMARY_DRIVERS.map((d) => d.id);

export const LABEL_CLARITY_ANCHORS: Record<1 | 2 | 3 | 4 | 5, string> = {
  1: "Cryptic code or abbreviation; task meaning is guesswork",
  2: "Vague or ambiguous; could mean several different tasks",
  3: "Partially clear only together with predecessors/successors",
  4: "Clear operational meaning with minor ambiguity",
  5: "Completely self-explanatory activity name",
};

export const IMPLEMENTATION_EFFORTS = ["LOW", "MEDIUM", "HIGH"] as const;
export type ImplementationEffort = (typeof IMPLEMENTATION_EFFORTS)[number];

export interface DimensionScores {
  standardization: number; // 1..5
  routing: number; // 1..5
  predictability: number; // 1..5
  cognitive: number; // 1..5
  technicalHandoffs: number; // 1..5
}

export type DimensionKey = keyof DimensionScores;

export interface EvaluationDimensionDef {
  key: DimensionKey;
  label: string;
  shortLabel: string;
  description: string;
  anchors: Record<1 | 2 | 3 | 4 | 5, string>;
}

export const EVALUATION_DIMENSIONS: readonly EvaluationDimensionDef[] = [
  {
    key: "standardization",
    label: "Standardization & Volume",
    shortLabel: "Standardization",
    description: "How standard and repetitive this step appears in the overall process (higher = more standard & repetitive).",
    anchors: {
      1: "Rare exception or ad-hoc outlier step",
      2: "Optional branch with limited volume",
      3: "Recurring step in a notable share of cases",
      4: "Standard step executed across most cases",
      5: "Core happy-path step with strong repetitive volume",
    },
  },
  {
    key: "routing",
    label: "Routing Predictability",
    shortLabel: "Routing",
    description: "How predictable the incoming and outgoing process flow looks (higher = simpler, more deterministic flow).",
    anchors: {
      1: "Highly irregular branching with many unpredictable paths",
      2: "Complex routing with frequent alternative branches",
      3: "Moderate branching with a mix of regular and variable paths",
      4: "Mostly predictable sequence with minor exceptions",
      5: "Straight-through, deterministic control flow",
    },
  },
  {
    key: "predictability",
    label: "Timing Predictability",
    shortLabel: "Timing Stability",
    description: "How consistent and stable execution timing appears in context (higher = more stable).",
    anchors: {
      1: "Highly erratic duration, likely dominated by exceptions or long queues",
      2: "Substantial timing fluctuations across cases",
      3: "Moderate timing variation; mixed routine and manual delays",
      4: "Mostly consistent execution timing with minor spread",
      5: "Highly uniform, repeatable execution timing",
    },
  },
  {
    key: "cognitive",
    label: "Rule-Basedness (Low Cognitive Load)",
    shortLabel: "Rule-Based",
    description: "Degree to which the task follows explicit rules rather than human judgement (higher = more rule-based).",
    anchors: {
      1: "Pure human discretion, negotiation, or expert judgement",
      2: "Mostly judgement-heavy with some guidelines",
      3: "Mixed: structured checks plus occasional human decisions",
      4: "Mostly deterministic rules with rare edge-case review",
      5: "Purely deterministic data copy, validation, or rule lookup",
    },
  },
  {
    key: "technicalHandoffs",
    label: "Technical & System Simplicity",
    shortLabel: "Tech Simplicity",
    description: "Expected technical ease of automation regarding systems, interfaces, and data format (higher = simpler).",
    anchors: {
      1: "Unstructured/physical media or complex legacy UIs across many systems",
      2: "Multiple systems or likely OCR / fragile UI automation",
      3: "Standard UI automation across 1-2 enterprise apps",
      4: "Clean digital inputs, straightforward UI or partial API",
      5: "Single system or direct structured API integration",
    },
  },
] as const;

export function getLabelFromScore(score: number): "LOW" | "MEDIUM" | "HIGH" {
  if (score >= 70) return "HIGH";
  if (score >= 40) return "MEDIUM";
  return "LOW";
}

export function clampScale1To5(val: unknown): number | null {
  if (typeof val !== "number" || Number.isNaN(val)) return null;
  return Math.max(1, Math.min(5, Math.round(val)));
}

export function filterValidRiskTags(tags: unknown): RiskTagId[] {
  if (!Array.isArray(tags)) return [];
  const valid = new Set<string>(RISK_TAG_IDS);
  return Array.from(new Set(tags.map(String).filter((t) => valid.has(t)))) as RiskTagId[];
}

export function filterValidMissingInfoTags(tags: unknown): MissingInfoTagId[] {
  if (!Array.isArray(tags)) return [];
  const valid = new Set<string>(MISSING_INFO_TAG_IDS);
  return Array.from(new Set(tags.map(String).filter((t) => valid.has(t)))) as MissingInfoTagId[];
}

export function mapSubScoreTo1To5(subScore: number): number {
  const clamped = Math.max(0, Math.min(1, subScore));
  return Math.min(5, Math.max(1, Math.floor(clamped * 5) + 1));
}
