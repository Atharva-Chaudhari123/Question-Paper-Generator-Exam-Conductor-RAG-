import { NextRequest, NextResponse } from "next/server";
import { examApiErrorResponse, requireStudentAttempt } from "@/lib/exam-auth";
import {
  issueStudentCameraToken,
  LiveKitNotConfiguredError,
} from "@/lib/livekit";

export async function POST(
  _req: NextRequest,
  ctx: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await ctx.params;
    const { exam, attempt } = await requireStudentAttempt(token);

    if (!exam.cameraRequired) {
      return NextResponse.json(
        {
          error: "Camera monitoring is not enabled for this examination.",
          code: "CAMERA_NOT_REQUIRED",
        },
        { status: 400 }
      );
    }

    if (
      attempt.status === "Submitted" ||
      attempt.status === "Auto-Submitted" ||
      attempt.status === "Terminated"
    ) {
      return NextResponse.json(
        {
          error: "Examination attempt is already closed.",
          code: "ATTEMPT_ALREADY_FINALIZED",
        },
        { status: 409 }
      );
    }

    const remainingSeconds = attempt.expiresAt
      ? Math.max(600, Math.ceil((Date.parse(attempt.expiresAt) - Date.now()) / 1000))
      : exam.durationMinutes * 60 + 900;

    const issued = await issueStudentCameraToken({
      examId: exam.id,
      attemptId: attempt.id,
      studentName: attempt.studentName,
      rollNumber: attempt.rollNumber,
      ttlSeconds: remainingSeconds + 600,
    });

    return NextResponse.json(issued);
  } catch (error) {
    if (error instanceof LiveKitNotConfiguredError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: 503 }
      );
    }
    return examApiErrorResponse(
      error,
      "Failed to issue LiveKit camera monitoring token.",
      "[POST /api/exam/[token]/camera-token]"
    );
  }
}
