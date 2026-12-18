import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { RISK_TAG_IDS, MISSING_INFO_TAG_IDS } from "@/types/taxonomy";

function csvEscape(val: unknown): string {
  if (val === null || val === undefined) return "";
  const str = String(val);
  if (str.includes(",") || str.includes('"') || str.includes("\n") || str.includes("\r")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const { searchParams } = new URL(request.url);
    const format = (searchParams.get("format") || "csv").toLowerCase();
    const mode = (searchParams.get("mode") || "human").toLowerCase(); // "human" | "combined"
    const raterFilter = searchParams.get("raterName")?.trim();

    const processLog = await prisma.processLog.findUnique({
      where: { id },
      include: {
        activities: { orderBy: { frequency: "desc" } },
        assessments: { orderBy: { createdAt: "desc" } },
        humanEvaluations: {
          where: raterFilter ? { raterName: raterFilter } : undefined,
          orderBy: [{ raterName: "asc" }, { createdAt: "asc" }],
        },
      },
    });

    if (!processLog) {
      return NextResponse.json({ success: false, error: "Process log not found" }, { status: 404 });
    }

    const activityMap = new Map(processLog.activities.map((a) => [a.id, a]));
    const sanitizedName = processLog.name.replace(/[^a-zA-Z0-9_-]/g, "_").toLowerCase();

    // Compute per-activity rework rate (% of cases containing activity with >1 execution)
    const events = await prisma.event.findMany({
      where: { trace: { processLogId: id } },
      select: { traceId: true, activity: true },
    });
    const countsByActTrace = new Map<string, Map<string, number>>();
    for (const e of events) {
      let traceMap = countsByActTrace.get(e.activity);
      if (!traceMap) {
        traceMap = new Map<string, number>();
        countsByActTrace.set(e.activity, traceMap);
      }
      traceMap.set(e.traceId, (traceMap.get(e.traceId) || 0) + 1);
    }
    const reworkRateByActName = new Map<string, number>();
    for (const [actName, traceMap] of countsByActTrace.entries()) {
      const totalCases = traceMap.size;
      let reworkCases = 0;
      for (const cnt of traceMap.values()) {
        if (cnt > 1) reworkCases++;
      }
      reworkRateByActName.set(actName, totalCases > 0 ? (reworkCases / totalCases) * 100 : 0);
    }

    if (format === "json") {
      return new NextResponse(
        JSON.stringify(
          {
            processLogId: processLog.id,
            processLogName: processLog.name,
            exportedAt: new Date().toISOString(),
            humanEvaluationsCount: processLog.humanEvaluations.length,
            humanEvaluations: processLog.humanEvaluations.map((ev) => ({
              ...ev,
              activityName: activityMap.get(ev.activityId)?.name || "",
            })),
          },
          null,
          2
        ),
        {
          status: 200,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Content-Disposition": `attachment; filename="${sanitizedName}_human_evaluations.json"`,
          },
        }
      );
    }

    if (mode === "combined") {
      const headers = [
        "ProcessLogName",
        "ActivityId",
        "ActivityName",
        "Frequency",
        "CaseCoverage",
        "AverageDurationMs",
        "DurationCV",
        "PredecessorEntropy",
        "SuccessorEntropy",
        "ResourceCount",
        "ResourceEntropy",
        // Human fields
        "RaterName",
        "IsCalibration",
        "HumanLabel",
        "HumanScore",
        "HumanDimStandardization",
        "HumanDimRouting",
        "HumanDimPredictability",
        "HumanDimCognitive",
        "HumanDimTechnicalHandoffs",
        "HumanArchetype",
        "HumanEffort",
        "HumanConfidence",
        "HumanDurationSec",
        "HumanRiskTags",
        "HumanMissingInfoTags",
        "HumanOtherTags",
        "HumanRationale",
        "HumanMissingForJudgement",
        // System assessment fields
        "AssessmentType",
        "AssessmentModel",
        "EvaluationContext",
        "PromptVersion",
        "SystemScore",
        "SystemHybridScore7030",
        "SystemLabel",
        "SystemDimStandardization",
        "SystemDimRouting",
        "SystemDimPredictability",
        "SystemDimCognitive",
        "SystemDimTechnicalHandoffs",
        "SystemArchetype",
        "SystemEffort",
        "SystemRiskTags",
        "SystemMissingInfoTags",
        "SystemLatencyMs",
        "SystemCostUsd",
        ...RISK_TAG_IDS.map((t) => `Risk_${t}_Human`),
        ...RISK_TAG_IDS.map((t) => `Risk_${t}_System`),
        ...MISSING_INFO_TAG_IDS.map((t) => `Missing_${t}_Human`),
        ...MISSING_INFO_TAG_IDS.map((t) => `Missing_${t}_System`),
      ];

      const rows: string[] = [headers.join(",")];

      for (const ev of processLog.humanEvaluations) {
        const act = activityMap.get(ev.activityId);
        if (!act) continue;
        const stdDev = Math.sqrt(act.durationVariance);
        const cv = act.averageDuration > 0 ? stdDev / act.averageDuration : 0;
        const hDims = (ev.dimensionScores || {}) as Record<string, any>;
        const actAssessments = processLog.assessments.filter((a) => a.activityId === act.id);
        const ruleAsm = actAssessments.find((a) => a.type === "RULE_BASED");

        const targets = actAssessments.length > 0 ? actAssessments : [null];
        for (const asm of targets) {
          const rawObj = asm && typeof asm.rawResponse === "object" ? (asm.rawResponse as any) : {};
          const includeRuleBaseline = !asm
            ? false
            : asm.type === "RULE_BASED"
            ? false
            : rawObj?.includeRuleBaseline !== false;
          const evalContext = !asm
            ? ""
            : asm.type === "RULE_BASED"
            ? "RULE_BASED"
            : includeRuleBaseline
            ? "RULE_CONTEXT"
            : "INDEPENDENT";
          const calcHybrid =
            asm && asm.type !== "RULE_BASED" && !includeRuleBaseline && ruleAsm
              ? Math.round(0.7 * ruleAsm.score + 0.3 * asm.score)
              : asm?.hybridScore ?? "";
          const sDims = (asm?.dimensionScores || {}) as Record<string, any>;
          const sRiskSet = new Set(asm?.riskTags || []);
          const sMissingSet = new Set(asm?.missingInfoTags || []);
          const hRiskSet = new Set(ev.riskTags || []);
          const hMissingSet = new Set(ev.missingInfoTags || []);

          const line = [
            processLog.name,
            act.id,
            act.name,
            act.frequency,
            act.caseCoverage.toFixed(4),
            Math.round(act.averageDuration),
            cv.toFixed(4),
            act.predecessorEntropy.toFixed(4),
            act.successorEntropy.toFixed(4),
            act.resourceCount,
            act.resourceEntropy.toFixed(4),
            ev.raterName,
            ev.isCalibration ? "1" : "0",
            ev.label ?? "NOT_ASSESSABLE",
            ev.score ?? "",
            hDims.standardization ?? "",
            hDims.routing ?? "",
            hDims.predictability ?? "",
            hDims.cognitive ?? "",
            hDims.technicalHandoffs ?? "",
            ev.rpaArchetype ?? "",
            ev.implementationEffort ?? "",
            ev.confidence,
            ev.durationSec ?? "",
            (ev.riskTags || []).join("|"),
            (ev.missingInfoTags || []).join("|"),
            ev.otherTagsText ?? "",
            ev.rationale,
            ev.missingForJudgement ?? "",
            asm?.type ?? "",
            asm?.model ?? "",
            evalContext,
            asm?.promptVersion ?? "",
            asm?.score ?? "",
            calcHybrid,
            asm?.label ?? "",
            sDims.standardization ?? "",
            sDims.routing ?? "",
            sDims.predictability ?? "",
            sDims.cognitive ?? "",
            sDims.technicalHandoffs ?? "",
            asm?.rpaArchetype ?? rawObj?.rpaArchetype ?? "",
            asm?.implementationEffort ?? rawObj?.implementationEffort ?? "",
            (asm?.riskTags || []).join("|"),
            (asm?.missingInfoTags || []).join("|"),
            asm?.latencyMs ?? "",
            asm?.costUsd ?? "",
            ...RISK_TAG_IDS.map((t) => (hRiskSet.has(t) ? "1" : "0")),
            ...RISK_TAG_IDS.map((t) => (sRiskSet.has(t) ? "1" : "0")),
            ...MISSING_INFO_TAG_IDS.map((t) => (hMissingSet.has(t) ? "1" : "0")),
            ...MISSING_INFO_TAG_IDS.map((t) => (sMissingSet.has(t) ? "1" : "0")),
          ];

          rows.push(line.map(csvEscape).join(","));
        }
      }

      return new NextResponse(rows.join("\n"), {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${sanitizedName}_human_vs_system.csv"`,
        },
      });
    }

    // Default mode: "human" (one row per HumanEvaluation with 0/1 indicator columns for tags)
    const headers = [
      "ProcessLogName",
      "ActivityId",
      "ActivityName",
      "Frequency",
      "CaseCoverage",
      "AverageDurationMs",
      "MedianDurationMs",
      "DurationCV",
      "PredecessorEntropy",
      "SuccessorEntropy",
      "ResourceCount",
      "ResourceEntropy",
      "ReworkRatePct",
      "Label",
      "Score",
      "LabelClarity",
      "PrimaryDriver",
      "ActivityInterpretation",
      "DimStandardization",
      "DimRouting",
      "DimPredictability",
      "DimCognitive",
      "DimTechnicalHandoffs",
      "RpaArchetype",
      "ImplementationEffort",
      "Confidence",
      "DurationSec",
      "RiskTags",
      "MissingInfoTags",
      "OtherTagsText",
      "Rationale",
      "MissingForJudgement",
      "UpdatedAt",
      ...RISK_TAG_IDS.map((t) => `Risk_${t}`),
      ...MISSING_INFO_TAG_IDS.map((t) => `Missing_${t}`),
    ];

    const rows: string[] = [headers.join(",")];

    for (const ev of processLog.humanEvaluations) {
      const act = activityMap.get(ev.activityId);
      if (!act) continue;
      const stdDev = Math.sqrt(act.durationVariance);
      const cv = act.averageDuration > 0 ? stdDev / act.averageDuration : 0;
      const dims = (ev.dimensionScores || {}) as Record<string, any>;
      const riskSet = new Set(ev.riskTags || []);
      const missingSet = new Set(ev.missingInfoTags || []);

      const line = [
        processLog.name,
        act.id,
        act.name,
        act.frequency,
        act.caseCoverage.toFixed(4),
        Math.round(act.averageDuration),
        Math.round(act.medianDuration),
        cv.toFixed(4),
        act.predecessorEntropy.toFixed(4),
        act.successorEntropy.toFixed(4),
        act.resourceCount,
        act.resourceEntropy.toFixed(4),
        (reworkRateByActName.get(act.name) ?? 0).toFixed(2),
        ev.label ?? "NOT_ASSESSABLE",
        ev.score ?? "",
        ev.labelClarity ?? "",
        ev.primaryDriver ?? "",
        ev.activityInterpretation ?? "",
        dims.standardization ?? "",
        dims.routing ?? "",
        dims.predictability ?? "",
        dims.cognitive ?? "",
        dims.technicalHandoffs ?? "",
        ev.rpaArchetype ?? "",
        ev.implementationEffort ?? "",
        ev.confidence,
        ev.durationSec ?? "",
        (ev.riskTags || []).join("|"),
        (ev.missingInfoTags || []).join("|"),
        ev.otherTagsText ?? "",
        ev.rationale,
        ev.missingForJudgement ?? "",
        ev.updatedAt.toISOString(),
        ...RISK_TAG_IDS.map((t) => (riskSet.has(t) ? "1" : "0")),
        ...MISSING_INFO_TAG_IDS.map((t) => (missingSet.has(t) ? "1" : "0")),
      ];

      rows.push(line.map(csvEscape).join(","));
    }

    return new NextResponse(rows.join("\n"), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${sanitizedName}_human_evaluations.csv"`,
      },
    });
  } catch (error: any) {
    console.error("Failed to export human evaluations:", error);
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to export human evaluations" },
      { status: 500 }
    );
  }
}
