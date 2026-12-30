import { NextRequest, NextResponse } from "next/server";
import { examApiErrorResponse, getOptionalStudentAttempt } from "@/lib/exam-auth";
import {
  enforceTimerOrAutoSubmit,
  getExamSnapshot,
  listAttemptResponses,
  toStudentSanitizedPaper,
} from "@/lib/exam-repositories";

function computeEntryWindowState(params: {
  status: string;
  scheduledStartAt: string;
  loginDeadlineAt: string;
  nowMs: number;
}): {
  state: "draft" | "cancelled" | "concluded" | "not_started" | "open" | "expired";
  message: string | null;
} {
  if (params.status === "Draft") {
    return {
      state: "draft",
      message: "This examination has not been published yet.",
    };
  }
  if (params.status === "Cancelled") {
    return {
      state: "cancelled",
      message: "This examination has been cancelled by the instructor.",
    };
  }
  if (
    ["Completed", "Evaluation Pending", "Evaluated", "Results Published"].includes(
      params.status
    )
  ) {
    return {
      state: "concluded",
      message: "This examination has already concluded.",
    };
  }

  const startMs = Date.parse(params.scheduledStartAt);
  const deadlineMs = Date.parse(params.loginDeadlineAt);

  if (params.nowMs < startMs) {
    return {
      state: "not_started",
      message: `Examination entry opens at ${new Date(startMs).toLocaleString()}.`,
    };
  }
  if (params.nowMs > deadlineMs) {
    return {
      state: "expired",
      message:
        "Login Window Expired. Entry was permitted only until the configured cutoff time.",
    };
  }
  return { state: "open", message: null };
}

export async function GET(
  _req: NextRequest,
  ctx: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await ctx.params;
    const { exam, attempt: rawAttempt } = await getOptionalStudentAttempt(token);

    if (!exam) {
      return NextResponse.json(
        { error: "Invalid or unknown examination link.", code: "EXAM_NOT_FOUND" },
        { status: 404 }
      );
    }

    const nowMs = Date.now();
    const serverNow = new Date(nowMs).toISOString();
    const snapshot = await getExamSnapshot(exam.id);
    const windowInfo = computeEntryWindowState({
      status: exam.status,
      scheduledStartAt: exam.scheduledStartAt,
      loginDeadlineAt: exam.loginDeadlineAt,
      nowMs,
    });

    const publicExamInfo = {
      title: exam.title,
      subject: exam.subject,
      institutionName: snapshot?.institutionName || "",
      examName: snapshot?.examName || exam.title,
      setLabel: snapshot?.setLabel || "Set A",
      className: exam.className,
      semester: exam.semester,
      batch: exam.batch,
      maxMarks: exam.maxMarks,
      durationMinutes: exam.durationMinutes,
      loginWindowMinutes: exam.loginWindowMinutes,
      scheduledStartAt: exam.scheduledStartAt,
      loginDeadlineAt: exam.loginDeadlineAt,
      cameraRequired: exam.cameraRequired,
      allowCopyPaste: exam.allowCopyPaste,
      maxViolations: exam.maxViolations,
      negativeMarkingRatio: exam.negativeMarkingRatio,
      instructions: exam.instructions,
      status: exam.status,
      effectiveStatus: exam.effectiveStatus,
    };

    if (!rawAttempt) {
      return NextResponse.json({
        exam: publicExamInfo,
        window: windowInfo,
        attempt: null,
        paper: null,
        responses: [],
        serverNow,
      });
    }

    const attempt = await enforceTimerOrAutoSubmit(rawAttempt);
    const studentAttemptView = {
      id: attempt.id,
      studentName: attempt.studentName,
      rollNumber: attempt.rollNumber,
      status: attempt.status,
      startedAt: attempt.startedAt,
      expiresAt: attempt.expiresAt,
      submittedAt: attempt.submittedAt,
      cameraStatus: attempt.cameraStatus,
      violationCount: attempt.violationCount,
      terminationReason: attempt.terminationReason,
    };

    const isActive = attempt.status === "Active" || attempt.status === "Disconnected";
    const responses = isActive
      ? (await listAttemptResponses(attempt.id)).map((r) => ({
          questionId: r.questionId,
          selectedOption: r.selectedOption,
          writtenAnswer: r.writtenAnswer,
          updatedAt: r.updatedAt,
        }))
      : [];

    return NextResponse.json({
      exam: publicExamInfo,
      window: windowInfo,
      attempt: studentAttemptView,
      paper: isActive && snapshot ? toStudentSanitizedPaper(snapshot) : null,
      responses,
      serverNow,
    });
  } catch (error) {
    return examApiErrorResponse(
      error,
      "Failed to load examination details.",
      "[GET /api/exam/[token]]"
    );
  }
}
