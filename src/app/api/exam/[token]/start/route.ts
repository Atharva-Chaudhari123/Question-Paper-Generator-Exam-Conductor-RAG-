import { NextRequest, NextResponse } from "next/server";
import { examApiErrorResponse, requireStudentAttempt } from "@/lib/exam-auth";
import {
  getExamSnapshot,
  listAttemptResponses,
  startExamAttempt,
  toStudentSanitizedPaper,
} from "@/lib/exam-repositories";

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await ctx.params;
    const { exam, attempt } = await requireStudentAttempt(token);
    const body = await req.json().catch(() => ({}));

    const started = await startExamAttempt({
      exam,
      attemptId: attempt.id,
      cameraAcknowledged: Boolean(body?.cameraAcknowledged),
    });

    const isActive =
      started.status === "Active" || started.status === "Disconnected";
    const snapshot = await getExamSnapshot(exam.id);
    const responses = isActive
      ? (await listAttemptResponses(started.id)).map((r) => ({
          questionId: r.questionId,
          selectedOption: r.selectedOption,
          writtenAnswer: r.writtenAnswer,
          updatedAt: r.updatedAt,
        }))
      : [];

    return NextResponse.json({
      serverNow: new Date().toISOString(),
      attempt: {
        id: started.id,
        studentName: started.studentName,
        rollNumber: started.rollNumber,
        status: started.status,
        startedAt: started.startedAt,
        expiresAt: started.expiresAt,
        submittedAt: started.submittedAt,
        cameraStatus: started.cameraStatus,
        violationCount: started.violationCount,
      },
      paper: isActive && snapshot ? toStudentSanitizedPaper(snapshot) : null,
      responses,
    });
  } catch (error) {
    return examApiErrorResponse(
      error,
      "Failed to start examination.",
      "[POST /api/exam/[token]/start]"
    );
  }
}
