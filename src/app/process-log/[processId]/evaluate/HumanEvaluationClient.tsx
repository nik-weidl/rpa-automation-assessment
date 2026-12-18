"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import type { Activity, HumanEvaluation } from "@/types/models";
import ProcessGraph from "@/features/visualization/ProcessGraph";
import {
  EVALUATION_DIMENSIONS,
  RISK_TAGS,
  MISSING_INFO_TAGS,
  RPA_ARCHETYPES,
  IMPLEMENTATION_EFFORTS,
  PRIMARY_DRIVERS,
  LABEL_CLARITY_ANCHORS,
  getLabelFromScore,
  type DimensionKey,
  type RiskTagId,
  type MissingInfoTagId,
} from "@/types/taxonomy";

export interface ActivityExtraStats {
  reworkRatePct: number;
  reworkCases: number;
  maxRepeats: number;
  variantCount: number;
  totalVariants: number;
  isOnHappyPath: boolean;
}

interface HumanEvaluationClientProps {
  processLog: {
    id: string;
    name: string;
    fileName: string;
    activities: Activity[];
    humanEvaluations: HumanEvaluation[];
  };
  activityExtras: Record<string, ActivityExtraStats>;
}

type NullableDimensionScores = Record<DimensionKey, number | null>;
type OverallChoice = "HIGH" | "MEDIUM" | "LOW" | "NOT_ASSESSABLE" | null;

const SINGLE_RATER_KEY = "default";

const EMPTY_DIMS: NullableDimensionScores = {
  standardization: null,
  routing: null,
  predictability: null,
  cognitive: null,
  technicalHandoffs: null,
};

function formatDuration(ms: number): string {
  if (!ms || ms <= 0) return "0 ms";
  const secs = ms / 1000;
  if (secs < 60) return `${secs.toFixed(1)} s`;
  const mins = secs / 60;
  if (mins < 60) return `${mins.toFixed(1)} min`;
  const hours = mins / 60;
  if (hours < 24) return `${hours.toFixed(1)} h`;
  return `${(hours / 24).toFixed(1)} d`;
}

// Prevent materialize-css global `button:focus { background-color: #2ab7a9 }` from sticking after click
const preventStickyFocus = (e: React.MouseEvent<HTMLButtonElement>) => {
  e.preventDefault();
};

export default function HumanEvaluationClient({ processLog, activityExtras }: HumanEvaluationClientProps) {
  const [evaluations, setEvaluations] = useState<HumanEvaluation[]>(processLog.humanEvaluations);
  const [selectedActivityName, setSelectedActivityName] = useState<string | null>(
    processLog.activities[0]?.name ?? null
  );
  const [focusedNodeId, setFocusedNodeId] = useState<string | null>(null);
  const [nodeLimit, setNodeLimit] = useState<number>(Math.max(1, processLog.activities.length));

  // Form state (all unset by default to prevent central-tendency bias)
  const [overallChoice, setOverallChoice] = useState<OverallChoice>(null);
  const [score, setScore] = useState<number | null>(null);
  const [dimensionScores, setDimensionScores] = useState<NullableDimensionScores>({ ...EMPTY_DIMS });
  const [rpaArchetype, setRpaArchetype] = useState<string>("");
  const [implementationEffort, setImplementationEffort] = useState<string>("");
  const [labelClarity, setLabelClarity] = useState<number | null>(null);
  const [primaryDriver, setPrimaryDriver] = useState<string>("");
  const [activityInterpretation, setActivityInterpretation] = useState<string>("");
  const [riskTags, setRiskTags] = useState<RiskTagId[]>([]);
  const [missingInfoTags, setMissingInfoTags] = useState<MissingInfoTagId[]>([]);
  const [otherTagsText, setOtherTagsText] = useState<string>("");
  const [confidence, setConfidence] = useState<number | null>(null);
  const [rationale, setRationale] = useState<string>("");
  const [missingForJudgement, setMissingForJudgement] = useState<string>("");

  const [savingAction, setSavingAction] = useState<"save" | "saveNext" | "delete" | null>(null);
  const saving = savingAction !== null;
  const [statusMessage, setStatusMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const startedAtRef = useRef<number>(Date.now());

  const evalByActivityId = useMemo(() => {
    const map = new Map<string, HumanEvaluation>();
    for (const ev of evaluations) {
      if (!map.has(ev.activityId) || ev.raterName === SINGLE_RATER_KEY) {
        map.set(ev.activityId, ev);
      }
    }
    return map;
  }, [evaluations]);

  const evaluatedActivityNames = useMemo(() => {
    const names: string[] = [];
    for (const act of processLog.activities) {
      if (evalByActivityId.has(act.id)) {
        names.push(act.name);
      }
    }
    return names;
  }, [processLog.activities, evalByActivityId]);

  const selectedActivity = useMemo(
    () => processLog.activities.find((a) => a.name === selectedActivityName) ?? null,
    [processLog.activities, selectedActivityName]
  );

  // Populate form when selectedActivity changes (blank for unevaluated activities!)
  useEffect(() => {
    startedAtRef.current = Date.now();
    setStatusMessage(null);
    if (!selectedActivity) return;

    const existing = evalByActivityId.get(selectedActivity.id);
    if (existing) {
      setOverallChoice(existing.label ?? "NOT_ASSESSABLE");
      setScore(existing.score ?? null);
      const dims = (existing.dimensionScores || {}) as Partial<Record<DimensionKey, number>>;
      setDimensionScores({
        standardization: typeof dims.standardization === "number" ? dims.standardization : null,
        routing: typeof dims.routing === "number" ? dims.routing : null,
        predictability: typeof dims.predictability === "number" ? dims.predictability : null,
        cognitive: typeof dims.cognitive === "number" ? dims.cognitive : null,
        technicalHandoffs: typeof dims.technicalHandoffs === "number" ? dims.technicalHandoffs : null,
      });
      setRpaArchetype(existing.rpaArchetype ?? "");
      setImplementationEffort(existing.implementationEffort ?? "");
      setLabelClarity(existing.labelClarity ?? null);
      setPrimaryDriver(existing.primaryDriver ?? "");
      setActivityInterpretation(existing.activityInterpretation ?? "");
      setRiskTags((existing.riskTags || []) as RiskTagId[]);
      setMissingInfoTags((existing.missingInfoTags || []) as MissingInfoTagId[]);
      setOtherTagsText(existing.otherTagsText ?? "");
      setConfidence(existing.confidence ?? null);
      setRationale(existing.rationale ?? "");
      setMissingForJudgement(existing.missingForJudgement ?? "");
    } else {
      setOverallChoice(null);
      setScore(null);
      setDimensionScores({ ...EMPTY_DIMS });
      setRpaArchetype("");
      setImplementationEffort("");
      setLabelClarity(null);
      setPrimaryDriver("");
      setActivityInterpretation("");
      setRiskTags([]);
      setMissingInfoTags([]);
      setOtherTagsText("");
      setConfidence(null);
      setRationale("");
      setMissingForJudgement("");
    }
  }, [selectedActivity, evalByActivityId]);

  const isNotAssessable = overallChoice === "NOT_ASSESSABLE";
  const isStandardRating = overallChoice === "HIGH" || overallChoice === "MEDIUM" || overallChoice === "LOW";

  const handleOverallChoice = (next: Exclude<OverallChoice, null>) => {
    setOverallChoice(next);
    if (next === "NOT_ASSESSABLE") {
      setScore(null);
    } else if (score !== null && getLabelFromScore(score) !== next) {
      setScore(null);
    }
  };

  const handleScoreChange = (val: number) => {
    if (score === val) {
      setScore(null);
      return;
    }
    setScore(val);
    setOverallChoice(getLabelFromScore(val));
  };

  const toggleRiskTag = (id: RiskTagId) => {
    setRiskTags((prev) => (prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id]));
  };

  const toggleMissingInfoTag = (id: MissingInfoTagId) => {
    setMissingInfoTags((prev) => (prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id]));
  };

  const selectNextUnevaluated = (updatedMap?: Map<string, HumanEvaluation>) => {
    const map = updatedMap ?? evalByActivityId;
    const next = processLog.activities.find((a) => !map.has(a.id) && a.name !== selectedActivityName);
    if (next) {
      setSelectedActivityName(next.name);
      setFocusedNodeId(next.name);
    }
  };

  const missingRequiredFields = useMemo(() => {
    const missing: string[] = [];
    if (labelClarity === null) missing.push("Name Clarity");
    if (overallChoice === null) missing.push("Overall Potential");
    if (isStandardRating) {
      const allDimsFilled = EVALUATION_DIMENSIONS.every((d) => dimensionScores[d.key] !== null);
      if (!allDimsFilled) missing.push("all 5 Dimensions");
      if (!primaryDriver) missing.push("Main Reason");
    }
    if (confidence === null) missing.push("Confidence");
    if (!rationale.trim()) missing.push("Rationale");
    return missing;
  }, [labelClarity, overallChoice, isStandardRating, dimensionScores, primaryDriver, confidence, rationale]);

  const handleSave = async (advanceToNext: boolean) => {
    if (!selectedActivity) return;
    if (missingRequiredFields.length > 0) {
      setStatusMessage({
        type: "error",
        text: `Please complete before saving: ${missingRequiredFields.join(", ")}.`,
      });
      return;
    }

    setSavingAction(advanceToNext ? "saveNext" : "save");
    setStatusMessage(null);
    const elapsedSec = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));

    try {
      const res = await fetch(`/api/process-logs/${processLog.id}/human-evaluations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          activityId: selectedActivity.id,
          raterName: SINGLE_RATER_KEY,
          alreadyAutomated: false,
          label: isStandardRating ? overallChoice : null,
          score: isStandardRating ? score : null,
          dimensionScores: isStandardRating ? dimensionScores : null,
          rpaArchetype: rpaArchetype || null,
          implementationEffort: implementationEffort || null,
          labelClarity,
          primaryDriver: isStandardRating ? primaryDriver : primaryDriver || null,
          activityInterpretation: activityInterpretation.trim() || null,
          riskTags,
          missingInfoTags,
          otherTagsText,
          confidence,
          rationale: rationale.trim(),
          missingForJudgement: missingForJudgement.trim() || null,
          durationSec: elapsedSec,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to save evaluation");
      }

      const savedEval: HumanEvaluation = json.data;
      const nextList = [savedEval, ...evaluations.filter((e) => e.activityId !== savedEval.activityId)];
      setEvaluations(nextList);

      const nextMap = new Map(evalByActivityId);
      nextMap.set(savedEval.activityId, savedEval);

      setStatusMessage({ type: "success", text: `Saved evaluation for "${selectedActivity.name}".` });
      if (advanceToNext) {
        selectNextUnevaluated(nextMap);
      }
    } catch (err: any) {
      setStatusMessage({ type: "error", text: err?.message || "Failed to save evaluation." });
    } finally {
      setSavingAction(null);
    }
  };

  const handleDelete = async () => {
    if (!selectedActivity) return;
    const existing = evalByActivityId.get(selectedActivity.id);
    if (!existing) return;
    setSavingAction("delete");
    try {
      const res = await fetch(
        `/api/process-logs/${processLog.id}/human-evaluations?activityId=${encodeURIComponent(
          selectedActivity.id
        )}&raterName=${encodeURIComponent(existing.raterName)}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        setEvaluations((prev) => prev.filter((e) => e.activityId !== selectedActivity.id));
        setStatusMessage({ type: "success", text: "Evaluation cleared." });
      }
    } finally {
      setSavingAction(null);
    }
  };

  const totalActivities = processLog.activities.length;
  const completedCount = evaluatedActivityNames.length;
  const progressPct = totalActivities > 0 ? Math.round((completedCount / totalActivities) * 100) : 0;

  const selectedCv = useMemo(() => {
    if (!selectedActivity || selectedActivity.averageDuration <= 0) return 0;
    return Math.sqrt(selectedActivity.durationVariance) / selectedActivity.averageDuration;
  }, [selectedActivity]);

  const selectedExtra = selectedActivity ? activityExtras[selectedActivity.id] : undefined;

  return (
    <div className="flex flex-col w-full bg-slate-50 font-sans" style={{ height: "calc(100vh - 64px)" }}>
      {/* Top Evaluation Bar */}
      <div className="bg-white border-b border-slate-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href="/"
            className="text-xs font-semibold text-teal-700 hover:text-teal-900 flex items-center gap-1 shrink-0"
          >
            <span>← Back to Dashboard</span>
          </Link>
          <span className="text-slate-300">|</span>
          <div
            className="font-bold text-slate-900 truncate"
            style={{ fontSize: "15px", lineHeight: "1.3" }}
            title={processLog.name}
          >
            {processLog.name}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Progress */}
          <div className="flex items-center gap-2 bg-teal-50 border border-teal-200 rounded px-2.5 py-1">
            <span className="text-xs font-bold text-teal-900">
              {completedCount} / {totalActivities} ({progressPct}%)
            </span>
            <div className="w-20 h-2 bg-teal-200 rounded-full overflow-hidden">
              <div className="h-full bg-teal-600 transition-all" style={{ width: `${progressPct}%` }} />
            </div>
          </div>

          {/* Graph Node Limit */}
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-600">Nodes:</span>
            <input
              type="number"
              min={1}
              max={Math.max(1, totalActivities)}
              value={nodeLimit}
              onChange={(e) => setNodeLimit(Math.max(1, Math.min(totalActivities, Number(e.target.value) || 1)))}
              className="browser-default text-xs border border-slate-300 rounded px-1.5 py-0.5 w-14 text-center"
              style={{ height: "28px", margin: 0 }}
            />
          </div>

          {/* Single CSV Export */}
          <a
            href={`/api/process-logs/${processLog.id}/human-evaluations/export?format=csv&mode=human`}
            className="text-xs font-bold text-white bg-teal-600 border border-teal-700 px-3 py-1.5 rounded hover:bg-teal-700 transition-colors"
            title="Download CSV of all human evaluations"
          >
            Export CSV
          </a>
        </div>
      </div>

      {/* Main Split View: Blind Graph (Left) + Evaluation Form (Right) */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Left: Blind Process Graph */}
        <div className="flex-1 relative min-w-0 border-r border-slate-200">
          <ProcessGraph
            processLogId={processLog.id}
            blindMode={true}
            evaluatedActivityNames={evaluatedActivityNames}
            nodeLimit={nodeLimit}
            onNodeLimitChange={setNodeLimit}
            focusedNodeId={focusedNodeId}
            onNodeSelect={(name) => {
              if (name) {
                setSelectedActivityName(name);
              }
            }}
          />
        </div>

        {/* Right: Activity Selector + Blind Metrics + Reusable Evaluation Form */}
        <div className="w-[540px] shrink-0 bg-white flex flex-col min-h-0 overflow-hidden">
          {/* Quick Activity Picker */}
          <div className="p-3 border-b border-slate-200 bg-slate-50 flex items-center gap-2 shrink-0">
            <select
              value={selectedActivityName ?? ""}
              onChange={(e) => {
                setSelectedActivityName(e.target.value || null);
                setFocusedNodeId(e.target.value || null);
              }}
              className="browser-default flex-1 text-xs font-semibold bg-white border border-slate-300 rounded px-2 py-1.5 text-slate-800"
              style={{ display: "block", height: "34px" }}
            >
              {processLog.activities.map((a) => (
                <option key={a.id} value={a.name}>
                  {evalByActivityId.has(a.id) ? "✓ " : "○ "}
                  {a.name} ({a.frequency}x)
                </option>
              ))}
            </select>
            <button
              type="button"
              onMouseDown={preventStickyFocus}
              onClick={() => selectNextUnevaluated()}
              className="text-xs font-bold px-2.5 py-1.5 rounded cursor-pointer border-0 shrink-0"
              style={{ backgroundColor: "#1e293b", color: "#ffffff" }}
              title="Jump to next unevaluated activity"
            >
              Next Open →
            </button>
          </div>

          {selectedActivity ? (
            <div className="flex-1 overflow-y-auto p-4 space-y-5">
              {/* Blind Factual Activity Profile (same evidence as LLM + Agentic tools) */}
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div
                    className="font-bold text-slate-900 break-words min-w-0"
                    style={{ fontSize: "15px", lineHeight: "1.3" }}
                  >
                    {selectedActivity.name}
                  </div>
                  {evalByActivityId.has(selectedActivity.id) && (
                    <span className="text-[10px] font-bold bg-teal-100 text-teal-800 border border-teal-300 px-2 py-0.5 rounded shrink-0">
                      Evaluated
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-4 gap-1.5 text-xs">
                  <div className="bg-white rounded border border-slate-200 p-2">
                    <div className="text-[10px] text-slate-500 uppercase">Frequency</div>
                    <div className="font-bold text-slate-900">{selectedActivity.frequency.toLocaleString()}x</div>
                  </div>
                  <div className="bg-white rounded border border-slate-200 p-2">
                    <div className="text-[10px] text-slate-500 uppercase">Coverage</div>
                    <div className="font-bold text-slate-900">{(selectedActivity.caseCoverage * 100).toFixed(1)}%</div>
                  </div>
                  <div className="bg-white rounded border border-slate-200 p-2">
                    <div className="text-[10px] text-slate-500 uppercase">Avg / Med</div>
                    <div className="font-bold text-slate-900">
                      {formatDuration(selectedActivity.averageDuration)} / {formatDuration(selectedActivity.medianDuration)}
                    </div>
                  </div>
                  <div className="bg-white rounded border border-slate-200 p-2">
                    <div className="text-[10px] text-slate-500 uppercase">Timing CV</div>
                    <div className="font-bold text-slate-900">{selectedCv.toFixed(2)}</div>
                  </div>
                  <div className="bg-white rounded border border-slate-200 p-2">
                    <div className="text-[10px] text-slate-500 uppercase">Entropy In/Out</div>
                    <div className="font-bold text-slate-900">
                      {selectedActivity.predecessorEntropy.toFixed(2)} / {selectedActivity.successorEntropy.toFixed(2)}
                    </div>
                  </div>
                  <div className="bg-white rounded border border-slate-200 p-2">
                    <div className="text-[10px] text-slate-500 uppercase">Resources</div>
                    <div className="font-bold text-slate-900">
                      {selectedActivity.resourceCount} (H={selectedActivity.resourceEntropy.toFixed(2)})
                    </div>
                  </div>
                  <div className="bg-white rounded border border-slate-200 p-2">
                    <div className="text-[10px] text-slate-500 uppercase">Rework Rate</div>
                    <div className="font-bold text-slate-900">
                      {selectedExtra ? `${selectedExtra.reworkRatePct.toFixed(1)}%` : "0.0%"}
                      {selectedExtra && selectedExtra.maxRepeats > 1 ? ` (max ${selectedExtra.maxRepeats}x)` : ""}
                    </div>
                  </div>
                  <div className="bg-white rounded border border-slate-200 p-2">
                    <div className="text-[10px] text-slate-500 uppercase">Variants</div>
                    <div className="font-bold text-slate-900">
                      {selectedExtra
                        ? `${selectedExtra.variantCount}/${selectedExtra.totalVariants}${selectedExtra.isOnHappyPath ? " ★" : ""}`
                        : "n/a"}
                    </div>
                  </div>
                </div>

                <div className="text-[11px] text-slate-600 space-y-0.5 pt-1">
                  <div>
                    <span className="font-semibold text-slate-700">Predecessors:</span>{" "}
                    {selectedActivity.predecessors.length > 0 ? selectedActivity.predecessors.join(", ") : "None (Start)"}
                  </div>
                  <div>
                    <span className="font-semibold text-slate-700">Successors:</span>{" "}
                    {selectedActivity.successors.length > 0 ? selectedActivity.successors.join(", ") : "None (End)"}
                  </div>
                </div>
              </div>

              {/* 1. Activity Name Clarity & Interpretation */}
              <div className="space-y-2.5 rounded border border-slate-200 bg-slate-50/60 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    1. How clear is the activity name? *
                  </span>
                  <div className="flex items-center gap-1">
                    {([1, 2, 3, 4, 5] as const).map((n) => {
                      const isActive = labelClarity === n;
                      return (
                        <button
                          key={n}
                          type="button"
                          title={LABEL_CLARITY_ANCHORS[n]}
                          onMouseDown={preventStickyFocus}
                          onClick={() => setLabelClarity(n)}
                          className="w-7 h-7 rounded text-xs font-bold border cursor-pointer transition-colors"
                          style={{
                            backgroundColor: isActive ? "#0d9488" : "#ffffff",
                            borderColor: isActive ? "#0f766e" : "#cbd5e1",
                            color: isActive ? "#ffffff" : "#334155",
                          }}
                        >
                          {n}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <p className="text-[11px] text-slate-600 m-0">
                  {labelClarity
                    ? `Level ${labelClarity}: ${LABEL_CLARITY_ANCHORS[labelClarity as 1 | 2 | 3 | 4 | 5]}`
                    : "Select 1 (cryptic code) to 5 (self-explanatory)."}
                </p>
                <div>
                  <div className="text-[11px] font-semibold text-slate-700 mb-1">
                    What does this activity do, in your understanding? (1 sentence)
                  </div>
                  <input
                    type="text"
                    value={activityInterpretation}
                    onChange={(e) => setActivityInterpretation(e.target.value)}
                    placeholder="e.g., Clerk creates a traffic fine record in the ERP after police notice..."
                    className="browser-default w-full text-xs border border-slate-300 rounded px-2.5 py-1.5 bg-white"
                    style={{ height: "32px", margin: 0, boxSizing: "border-box" }}
                  />
                </div>
              </div>

              {/* 2. Overall Assessment */}
              <div className="space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  2. Overall Automation Potential *
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {(
                    [
                      { id: "HIGH", title: "HIGH", sub: "≥ 70%", bg: "#059669", border: "#047857" },
                      { id: "MEDIUM", title: "MEDIUM", sub: "40–69%", bg: "#d97706", border: "#b45309" },
                      { id: "LOW", title: "LOW", sub: "< 40%", bg: "#e11d48", border: "#be123c" },
                      { id: "NOT_ASSESSABLE", title: "N/A", sub: "Unclear", bg: "#334155", border: "#1e293b" },
                    ] as const
                  ).map((opt) => {
                    const isActive = overallChoice === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onMouseDown={preventStickyFocus}
                        onClick={() => handleOverallChoice(opt.id)}
                        className="py-2 px-1.5 rounded border text-center cursor-pointer transition-colors"
                        style={{
                          backgroundColor: isActive ? opt.bg : "#ffffff",
                          borderColor: isActive ? opt.border : "#cbd5e1",
                          color: isActive ? "#ffffff" : "#334155",
                        }}
                      >
                        <div className="text-xs font-bold">{opt.title}</div>
                        <div className="text-[10px] opacity-85">{opt.sub}</div>
                      </button>
                    );
                  })}
                </div>

                {/* Optional 0-100 Score (10-pt buttons, all blank by default, auto-syncs label) */}
                {!isNotAssessable && (
                  <div className="space-y-1 pt-1">
                    <div className="flex items-center justify-between text-xs text-slate-600">
                      <span>
                        Optional Score (auto-syncs label):{" "}
                        <strong className="text-slate-900">{score !== null ? `${score}%` : "Unset"}</strong>
                      </span>
                      {score !== null && (
                        <button
                          type="button"
                          onMouseDown={preventStickyFocus}
                          onClick={() => setScore(null)}
                          className="text-[10px] text-slate-500 underline border-0 cursor-pointer"
                          style={{ backgroundColor: "transparent" }}
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-11 gap-1">
                      {[0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map((val) => {
                        const active = score === val;
                        return (
                          <button
                            key={val}
                            type="button"
                            onMouseDown={preventStickyFocus}
                            onClick={() => handleScoreChange(val)}
                            className="py-1 rounded border text-[10px] font-bold cursor-pointer transition-colors"
                            style={{
                              backgroundColor: active ? "#0f766e" : "#ffffff",
                              borderColor: active ? "#115e59" : "#cbd5e1",
                              color: active ? "#ffffff" : "#475569",
                            }}
                          >
                            {val}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* 3. Five Qualitative 1-5 Dimension Scales */}
              <div className="space-y-2.5">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  3. Evaluation Dimensions (1 = Low RPA Fit, 5 = High RPA Fit) {isStandardRating ? "*" : "(Optional)"}
                </div>
                {EVALUATION_DIMENSIONS.map((dim) => {
                  const val = dimensionScores[dim.key] as 1 | 2 | 3 | 4 | 5 | null;
                  return (
                    <div key={dim.key} className="rounded border border-slate-200 p-2.5 bg-slate-50/60 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-800">{dim.label}</span>
                        <div className="flex items-center gap-1">
                          {([1, 2, 3, 4, 5] as const).map((n) => {
                            const isActive = val === n;
                            return (
                              <button
                                key={n}
                                type="button"
                                title={dim.anchors[n]}
                                onMouseDown={preventStickyFocus}
                                onClick={() =>
                                  setDimensionScores((prev) => ({
                                    ...prev,
                                    [dim.key]: n,
                                  }))
                                }
                                className="w-7 h-7 rounded text-xs font-bold border cursor-pointer transition-colors"
                                style={{
                                  backgroundColor: isActive ? "#0d9488" : "#ffffff",
                                  borderColor: isActive ? "#0f766e" : "#cbd5e1",
                                  color: isActive ? "#ffffff" : "#334155",
                                }}
                              >
                                {n}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      <p className="text-[11px] text-slate-600 m-0">
                        {val !== null ? (
                          <>
                            <span className="font-semibold text-teal-800">Level {val}:</span> {dim.anchors[val]}
                          </>
                        ) : (
                          <span className="italic text-slate-400">Select 1 to 5 (hover numbers for anchor text).</span>
                        )}
                      </p>
                    </div>
                  );
                })}
              </div>

              {/* 4. Main Reason for Decision */}
              <div className="space-y-1.5">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  4. Main Reason for Your Scoring Decision {isStandardRating ? "*" : "(Optional)"}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {PRIMARY_DRIVERS.map((drv) => {
                    const active = primaryDriver === drv.id;
                    return (
                      <button
                        key={drv.id}
                        type="button"
                        onMouseDown={preventStickyFocus}
                        onClick={() => setPrimaryDriver(active ? "" : drv.id)}
                        className="text-[11px] font-semibold px-2.5 py-1 rounded border cursor-pointer transition-colors"
                        style={{
                          backgroundColor: active ? "#0f766e" : "#ffffff",
                          borderColor: active ? "#115e59" : "#cbd5e1",
                          color: active ? "#ffffff" : "#334155",
                        }}
                      >
                        {drv.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 5. Archetype & Implementation Effort */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                    5. RPA Archetype
                  </div>
                  <select
                    value={rpaArchetype}
                    onChange={(e) => setRpaArchetype(e.target.value)}
                    className="browser-default w-full text-xs border border-slate-300 rounded px-2 py-1.5 bg-white text-slate-800"
                    style={{ display: "block", height: "34px" }}
                  >
                    <option value="">Select archetype...</option>
                    {RPA_ARCHETYPES.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                    Implementation Effort
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {IMPLEMENTATION_EFFORTS.map((eff) => {
                      const isActive = implementationEffort === eff;
                      return (
                        <button
                          key={eff}
                          type="button"
                          onMouseDown={preventStickyFocus}
                          onClick={() => setImplementationEffort(isActive ? "" : eff)}
                          className="py-1.5 rounded border text-xs font-bold cursor-pointer transition-colors"
                          style={{
                            backgroundColor: isActive ? "#4f46e5" : "#ffffff",
                            borderColor: isActive ? "#4338ca" : "#cbd5e1",
                            color: isActive ? "#ffffff" : "#334155",
                          }}
                        >
                          {eff}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* 6. Risk Tags */}
              <div className="space-y-1.5">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  6. Risk Tags
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {RISK_TAGS.map((tag) => {
                    const active = riskTags.includes(tag.id);
                    return (
                      <button
                        key={tag.id}
                        type="button"
                        title={tag.description}
                        onMouseDown={preventStickyFocus}
                        onClick={() => toggleRiskTag(tag.id)}
                        className="text-[11px] font-semibold px-2 py-1 rounded border cursor-pointer transition-colors"
                        style={{
                          backgroundColor: active ? "#e11d48" : "#ffffff",
                          borderColor: active ? "#be123c" : "#cbd5e1",
                          color: active ? "#ffffff" : "#334155",
                        }}
                      >
                        {active ? "✓ " : ""}
                        {tag.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 7. Missing Information Tags */}
              <div className="space-y-1.5">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  7. Missing Information Tags
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {MISSING_INFO_TAGS.map((tag) => {
                    const active = missingInfoTags.includes(tag.id);
                    return (
                      <button
                        key={tag.id}
                        type="button"
                        title={tag.description}
                        onMouseDown={preventStickyFocus}
                        onClick={() => toggleMissingInfoTag(tag.id)}
                        className="text-[11px] font-semibold px-2 py-1 rounded border cursor-pointer transition-colors"
                        style={{
                          backgroundColor: active ? "#d97706" : "#ffffff",
                          borderColor: active ? "#b45309" : "#cbd5e1",
                          color: active ? "#ffffff" : "#334155",
                        }}
                      >
                        {active ? "✓ " : ""}
                        {tag.label}
                      </button>
                    );
                  })}
                </div>
                <input
                  type="text"
                  placeholder="Other tags (optional, comma-separated)"
                  value={otherTagsText}
                  onChange={(e) => setOtherTagsText(e.target.value)}
                  className="browser-default w-full text-xs border border-slate-300 rounded px-2.5 py-1.5 mt-1 bg-white"
                  style={{ height: "32px", margin: "4px 0 0 0", boxSizing: "border-box" }}
                />
              </div>

              {/* 8. Confidence */}
              <div className="flex items-center justify-between gap-3 rounded border border-slate-200 bg-slate-50 px-3 py-2">
                <span className="text-xs font-bold text-slate-700">8. Confidence (1–5) *</span>
                <div className="flex items-center gap-1.5">
                  {([1, 2, 3, 4, 5] as const).map((n) => {
                    const isActive = confidence === n;
                    return (
                      <button
                        key={n}
                        type="button"
                        onMouseDown={preventStickyFocus}
                        onClick={() => setConfidence(n)}
                        className="w-7 h-7 rounded text-xs font-bold border cursor-pointer transition-colors"
                        style={{
                          backgroundColor: isActive ? "#1e293b" : "#ffffff",
                          borderColor: isActive ? "#0f172a" : "#cbd5e1",
                          color: isActive ? "#ffffff" : "#334155",
                        }}
                      >
                        {n}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 9. Free-text & Missing Context */}
              <div className="space-y-2">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                    9. Rationale *
                  </div>
                  <textarea
                    rows={3}
                    value={rationale}
                    onChange={(e) => setRationale(e.target.value)}
                    placeholder="Why did you assign this rating?"
                    className="w-full text-xs border border-slate-300 rounded p-2 bg-white text-slate-800 resize-y"
                  />
                </div>
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                    What information was missing for a confident judgement? (Optional)
                  </div>
                  <textarea
                    rows={2}
                    value={missingForJudgement}
                    onChange={(e) => setMissingForJudgement(e.target.value)}
                    placeholder="e.g., Unclear whether input arrives as PDF scan or structured XML..."
                    className="w-full text-xs border border-slate-300 rounded p-2 bg-white text-slate-800 resize-y"
                  />
                </div>
              </div>

              {statusMessage && (
                <div
                  className={`text-xs font-semibold px-3 py-2 rounded border ${
                    statusMessage.type === "success"
                      ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                      : "bg-rose-50 text-rose-800 border-rose-200"
                  }`}
                >
                  {statusMessage.text}
                </div>
              )}
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center p-6 text-center text-sm text-slate-500">
              Click any activity node in the process graph to start evaluating.
            </div>
          )}

          {/* Footer Action Buttons */}
          {selectedActivity && (
            <div className="p-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2 shrink-0">
              {evalByActivityId.has(selectedActivity.id) ? (
                <button
                  type="button"
                  disabled={saving}
                  onMouseDown={preventStickyFocus}
                  onClick={handleDelete}
                  className="text-xs font-semibold text-rose-700 hover:text-rose-900 border-0 cursor-pointer"
                  style={{ backgroundColor: "transparent" }}
                >
                  {savingAction === "delete" ? "Resetting..." : "Reset"}
                </button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onMouseDown={preventStickyFocus}
                  onClick={() => handleSave(false)}
                  className="text-xs font-bold px-3 py-2 rounded border cursor-pointer"
                  style={{ backgroundColor: "#ffffff", borderColor: "#cbd5e1", color: "#1e293b" }}
                >
                  {savingAction === "save" ? "Saving..." : "Save"}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onMouseDown={preventStickyFocus}
                  onClick={() => handleSave(true)}
                  className="text-xs font-bold px-3.5 py-2 rounded border-0 cursor-pointer"
                  style={{ backgroundColor: "#0d9488", color: "#ffffff" }}
                >
                  {savingAction === "saveNext" ? "Saving..." : "Save & Next →"}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
