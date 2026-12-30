import { NextRequest, NextResponse } from "next/server";
import { examApiErrorResponse, requireStudentAttempt } from "@/lib/exam-auth";
import {
  finalizeExamAttempt,
  listAttemptResponses,
  upsertStudentResponses,
} from "@/lib/exam-repositories";

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await ctx.params;
    const { exam, attempt } = await requireStudentAttempt(token);
    const body = await req.json().catch(() => ({}));

    // Flush any final client answers before finalizing if attempt is still active
    if (
      Array.isArray(body?.answers) &&
      body.answers.length > 0 &&
      (attempt.status === "Active" || attempt.status === "Disconnected")
    ) {
      await upsertStudentResponses({
        exam,
        attempt,
        answers: body.answers,
      });
    }

    const mode =
      body?.mode === "auto" ||
      (attempt.expiresAt && Date.now() >= Date.parse(attempt.expiresAt))
        ? "Auto-Submitted"
        : "Submitted";

    const finalized = await finalizeExamAttempt({
      attemptId: attempt.id,
      mode,
    });

    const savedResponses = await listAttemptResponses(finalized.id);
    const answeredCount = savedResponses.filter(
      (r) =>
        (r.selectedOption && r.selectedOption.trim().length > 0) ||
        (r.writtenAnswer && r.writtenAnswer.trim().length > 0)
    ).length;

    return NextResponse.json({
      serverNow: new Date().toISOString(),
      confirmation: {
        id: finalized.id,
        studentName: finalized.studentName,
        rollNumber: finalized.rollNumber,
        status: finalized.status,
        startedAt: finalized.startedAt,
        submittedAt: finalized.submittedAt,
        answeredCount,
      },
    });
  } catch (error) {
    return examApiErrorResponse(
      error,
      "Failed to submit examination.",
      "[POST /api/exam/[token]/submit]"
    );
  }
}
