import { NextRequest, NextResponse } from "next/server";
import { examApiErrorResponse, requireStudentAttempt } from "@/lib/exam-auth";
import { recordStudentViolation } from "@/lib/exam-repositories";

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await ctx.params;
    const { exam, attempt } = await requireStudentAttempt(token);
    const body = await req.json();

    const eventType = String(body?.eventType || "");
    const metadata =
      body?.metadata && typeof body.metadata === "object"
        ? (body.metadata as Record<string, unknown>)
        : {};

    const result = await recordStudentViolation({
      exam,
      attempt,
      eventType,
      metadata,
    });

    return NextResponse.json({
      serverNow: new Date().toISOString(),
      violationCount: result.attempt.violationCount,
      maxViolations: exam.maxViolations,
      violationPolicy: exam.violationPolicy,
      countedAsStrike: result.countedAsStrike,
      deduplicated: result.deduplicated,
      thresholdReached: result.thresholdReached,
      attemptStatus: result.attempt.status,
      submittedAt: result.attempt.submittedAt,
      terminationReason: result.attempt.terminationReason,
    });
  } catch (error) {
    return examApiErrorResponse(
      error,
      "Failed to log examination event.",
      "[POST /api/exam/[token]/violation]"
    );
  }
}
