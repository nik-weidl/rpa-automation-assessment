import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { Button } from "@/components/ui/button";
import HumanEvaluationClient, { type ActivityExtraStats } from "./HumanEvaluationClient";

interface PageProps {
  params: Promise<{
    processId: string;
  }>;
}

export default async function HumanEvaluationPage({ params }: PageProps) {
  const { processId } = await params;

  // Deliberately exclude `assessments` so no rule/LLM scores leak to the blind evaluation UI
  const processLog = await prisma.processLog.findUnique({
    where: { id: processId },
    include: {
      activities: {
        orderBy: { frequency: "desc" },
      },
      humanEvaluations: {
        orderBy: { updatedAt: "desc" },
      },
    },
  });

  if (!processLog) {
    return (
      <div className="p-8 max-w-6xl mx-auto">
        <h1 className="text-3xl font-bold">Process log not found</h1>
        <p className="mt-4 text-muted-foreground">The requested process log does not exist.</p>
        <Link href="/">
          <Button className="mt-6">Back to dashboard</Button>
        </Link>
      </div>
    );
  }

  // Compute rework rate and trace variant stats (same evidence available to the Agentic LLM tools)
  const events = await prisma.event.findMany({
    where: { trace: { processLogId: processId } },
    select: { traceId: true, activity: true },
    orderBy: { timestamp: "asc" },
  });

  const traceSequences = new Map<string, string[]>();
  const actTraceCounts = new Map<string, Map<string, number>>();

  for (const e of events) {
    let seq = traceSequences.get(e.traceId);
    if (!seq) {
      seq = [];
      traceSequences.set(e.traceId, seq);
    }
    seq.push(e.activity);

    let tMap = actTraceCounts.get(e.activity);
    if (!tMap) {
      tMap = new Map<string, number>();
      actTraceCounts.set(e.activity, tMap);
    }
    tMap.set(e.traceId, (tMap.get(e.traceId) || 0) + 1);
  }

  const variantCounts = new Map<string, number>();
  for (const seq of traceSequences.values()) {
    const key = seq.join(" -> ");
    variantCounts.set(key, (variantCounts.get(key) || 0) + 1);
  }

  const sortedVariants = Array.from(variantCounts.entries()).sort((a, b) => b[1] - a[1]);
  const totalVariants = sortedVariants.length;
  const happyPathActivities = new Set(sortedVariants[0] ? sortedVariants[0][0].split(" -> ") : []);

  const activityExtras: Record<string, ActivityExtraStats> = {};
  for (const act of processLog.activities) {
    const tMap = actTraceCounts.get(act.name);
    const totalCases = tMap ? tMap.size : 0;
    let reworkCases = 0;
    let maxRepeats = 0;
    if (tMap) {
      for (const cnt of tMap.values()) {
        if (cnt > 1) reworkCases++;
        if (cnt > maxRepeats) maxRepeats = cnt;
      }
    }
    const reworkRatePct = totalCases > 0 ? (reworkCases / totalCases) * 100 : 0;

    let variantCount = 0;
    for (const [vKey] of sortedVariants) {
      if (vKey.split(" -> ").includes(act.name)) {
        variantCount++;
      }
    }

    activityExtras[act.id] = {
      reworkRatePct,
      reworkCases,
      maxRepeats,
      variantCount,
      totalVariants,
      isOnHappyPath: happyPathActivities.has(act.name),
    };
  }

  return (
    <HumanEvaluationClient
      processLog={{
        id: processLog.id,
        name: processLog.name,
        fileName: processLog.fileName,
        activities: processLog.activities,
        humanEvaluations: processLog.humanEvaluations,
      }}
      activityExtras={activityExtras}
    />
  );
}
