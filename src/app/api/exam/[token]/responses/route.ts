import { NextRequest, NextResponse } from "next/server";
import { examApiErrorResponse, requireStudentAttempt } from "@/lib/exam-auth";
import { upsertStudentResponses } from "@/lib/exam-repositories";

export async function PUT(
  req: NextRequest,
  ctx: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await ctx.params;
    const { exam, attempt } = await requireStudentAttempt(token);
    const body = await req.json();

    const answers = Array.isArray(body?.answers) ? body.answers : [];
    const result = await upsertStudentResponses({
      exam,
      attempt,
      answers,
    });

    return NextResponse.json({
      serverNow: new Date().toISOString(),
      savedCount: result.savedCount,
      autoSubmitted: result.autoSubmitted,
      attempt: {
        id: result.attempt.id,
        status: result.attempt.status,
        startedAt: result.attempt.startedAt,
        expiresAt: result.attempt.expiresAt,
        submittedAt: result.attempt.submittedAt,
      },
    });
  } catch (error) {
    return examApiErrorResponse(
      error,
      "Failed to save responses.",
      "[PUT /api/exam/[token]/responses]"
    );
  }
}
