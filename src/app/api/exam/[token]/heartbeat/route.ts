import { NextRequest, NextResponse } from "next/server";
import { examApiErrorResponse, requireStudentAttempt } from "@/lib/exam-auth";
import { recordStudentHeartbeat } from "@/lib/exam-repositories";

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await ctx.params;
    const { exam, attempt } = await requireStudentAttempt(token);
    const body = await req.json().catch(() => ({}));

    const updated = await recordStudentHeartbeat({
      exam,
      attempt,
      cameraStatus:
        typeof body?.cameraStatus === "string" ? body.cameraStatus : undefined,
    });

    return NextResponse.json({
      serverNow: new Date().toISOString(),
      attemptStatus: updated.status,
      expiresAt: updated.expiresAt,
      submittedAt: updated.submittedAt,
      violationCount: updated.violationCount,
      cameraStatus: updated.cameraStatus,
      terminationReason: updated.terminationReason,
    });
  } catch (error) {
    return examApiErrorResponse(
      error,
      "Failed to process examination heartbeat.",
      "[POST /api/exam/[token]/heartbeat]"
    );
  }
}
