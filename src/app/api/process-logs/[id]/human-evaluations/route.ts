import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma";
import { AutomationLabel } from "@/types/models";
import {
  RPA_ARCHETYPE_IDS,
  IMPLEMENTATION_EFFORTS,
  PRIMARY_DRIVER_IDS,
  clampScale1To5,
  filterValidRiskTags,
  filterValidMissingInfoTags,
  getLabelFromScore,
} from "@/types/taxonomy";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const { searchParams } = new URL(request.url);
    const raterName = searchParams.get("raterName")?.trim();

    const evaluations = await prisma.humanEvaluation.findMany({
      where: {
        processLogId: id,
        ...(raterName ? { raterName } : {}),
      },
      orderBy: { updatedAt: "desc" },
    });

    return NextResponse.json({ success: true, data: evaluations });
  } catch (error: any) {
    console.error("Failed to fetch human evaluations:", error);
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to fetch human evaluations" },
      { status: 500 }
    );
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: processLogId } = await params;
    const body = await request.json();

    const activityId = typeof body.activityId === "string" ? body.activityId.trim() : "";
    const raterName = typeof body.raterName === "string" && body.raterName.trim() ? body.raterName.trim() : "default";
    const rationale = typeof body.rationale === "string" ? body.rationale.trim() : "";
    const activityInterpretation =
      typeof body.activityInterpretation === "string" ? body.activityInterpretation.trim() || null : null;
    const alreadyAutomated = Boolean(body.alreadyAutomated);

    if (!activityId) {
      return NextResponse.json({ success: false, error: "activityId is required" }, { status: 400 });
    }

    if (!rationale) {
      return NextResponse.json(
        { success: false, error: "Please provide a brief rationale for your evaluation" },
        { status: 400 }
      );
    }

    const confidence = clampScale1To5(body.confidence);
    const labelClarity = clampScale1To5(body.labelClarity);
    if (confidence === null) {
      return NextResponse.json({ success: false, error: "Please select your confidence (1-5)" }, { status: 400 });
    }
    if (labelClarity === null) {
      return NextResponse.json({ success: false, error: "Please rate activity name clarity (1-5)" }, { status: 400 });
    }

    // Verify activity belongs to process log
    const activity = await prisma.activity.findFirst({
      where: { id: activityId, processLogId },
      select: { id: true },
    });
    if (!activity) {
      return NextResponse.json(
        { success: false, error: "Activity not found for this process log" },
        { status: 404 }
      );
    }

    // Label may be null ("Not assessable" or "Already automated") or LOW / MEDIUM / HIGH
    let label: AutomationLabel | null = null;
    if (!alreadyAutomated && (body.label === "LOW" || body.label === "MEDIUM" || body.label === "HIGH")) {
      label = body.label as AutomationLabel;
    }

    const score =
      !alreadyAutomated && label !== null && typeof body.score === "number" && !Number.isNaN(body.score)
        ? Math.max(0, Math.min(100, Math.round(body.score)))
        : null;

    // Enforce label <-> score consistency
    if (label !== null && score !== null && getLabelFromScore(score) !== label) {
      return NextResponse.json(
        {
          success: false,
          error: `Score (${score}%) contradicts label (${label}). Expected ${getLabelFromScore(score)} for ${score}%.`,
        },
        { status: 400 }
      );
    }

    const rawDims = body.dimensionScores && typeof body.dimensionScores === "object" ? body.dimensionScores : null;
    const parsedDims = rawDims
      ? {
          standardization: clampScale1To5(rawDims.standardization),
          routing: clampScale1To5(rawDims.routing),
          predictability: clampScale1To5(rawDims.predictability),
          cognitive: clampScale1To5(rawDims.cognitive),
          technicalHandoffs: clampScale1To5(rawDims.technicalHandoffs),
        }
      : null;

    const allDimsSet =
      parsedDims !== null &&
      parsedDims.standardization !== null &&
      parsedDims.routing !== null &&
      parsedDims.predictability !== null &&
      parsedDims.cognitive !== null &&
      parsedDims.technicalHandoffs !== null;

    if (!alreadyAutomated && label !== null && !allDimsSet) {
      return NextResponse.json(
        { success: false, error: "Please rate all five evaluation dimensions (1-5)" },
        { status: 400 }
      );
    }

    const dimensionScores = allDimsSet ? (parsedDims as Record<string, number>) : undefined;

    const primaryDriver =
      typeof body.primaryDriver === "string" && (PRIMARY_DRIVER_IDS as readonly string[]).includes(body.primaryDriver)
        ? body.primaryDriver
        : null;

    if (!alreadyAutomated && label !== null && !primaryDriver) {
      return NextResponse.json(
        { success: false, error: "Please select the main reason for your decision" },
        { status: 400 }
      );
    }

    const rpaArchetype = alreadyAutomated
      ? "ALREADY_AUTOMATED"
      : typeof body.rpaArchetype === "string" && (RPA_ARCHETYPE_IDS as readonly string[]).includes(body.rpaArchetype)
      ? body.rpaArchetype
      : null;

    const implementationEffort = alreadyAutomated
      ? null
      : typeof body.implementationEffort === "string" &&
        (IMPLEMENTATION_EFFORTS as readonly string[]).includes(body.implementationEffort)
      ? body.implementationEffort
      : null;

    const riskTags = filterValidRiskTags(body.riskTags);
    const missingInfoTags = filterValidMissingInfoTags(body.missingInfoTags);
    const otherTagsText = typeof body.otherTagsText === "string" ? body.otherTagsText.trim() || null : null;
    const missingForJudgement =
      typeof body.missingForJudgement === "string" ? body.missingForJudgement.trim() || null : null;
    const durationSec =
      typeof body.durationSec === "number" && Number.isFinite(body.durationSec) && body.durationSec >= 0
        ? Math.round(body.durationSec)
        : null;

    const saved = await prisma.humanEvaluation.upsert({
      where: {
        activityId_raterName: {
          activityId,
          raterName,
        },
      },
      create: {
        processLogId,
        activityId,
        raterName,
        alreadyAutomated,
        label,
        score,
        dimensionScores: dimensionScores ?? undefined,
        rpaArchetype,
        implementationEffort,
        labelClarity,
        primaryDriver,
        activityInterpretation,
        riskTags,
        missingInfoTags,
        otherTagsText,
        confidence,
        rationale,
        missingForJudgement,
        durationSec,
      },
      update: {
        alreadyAutomated,
        label,
        score,
        dimensionScores: dimensionScores ?? Prisma.JsonNull,
        rpaArchetype,
        implementationEffort,
        labelClarity,
        primaryDriver,
        activityInterpretation,
        riskTags,
        missingInfoTags,
        otherTagsText,
        confidence,
        rationale,
        missingForJudgement,
        durationSec,
      },
    });

    return NextResponse.json({ success: true, data: saved });
  } catch (error: any) {
    console.error("Failed to save human evaluation:", error);
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to save human evaluation" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: processLogId } = await params;
    const { searchParams } = new URL(request.url);
    const activityId = searchParams.get("activityId")?.trim();
    const raterName = searchParams.get("raterName")?.trim() || "default";

    if (!activityId) {
      return NextResponse.json({ success: false, error: "activityId is required" }, { status: 400 });
    }

    await prisma.humanEvaluation.deleteMany({
      where: { processLogId, activityId, raterName },
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("Failed to delete human evaluation:", error);
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to delete human evaluation" },
      { status: 500 }
    );
  }
}
