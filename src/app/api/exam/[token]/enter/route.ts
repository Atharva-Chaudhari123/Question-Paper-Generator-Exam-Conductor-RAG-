import { NextRequest, NextResponse } from "next/server";
import {
  buildStudentSessionCookieOptions,
  createStudentSessionToken,
} from "@/lib/auth";
import { examApiErrorResponse } from "@/lib/exam-auth";
import {
  enterOrResumeExamAttempt,
  ExamAccessError,
  getExaminationByToken,
} from "@/lib/exam-repositories";

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await ctx.params;
    const exam = await getExaminationByToken(token);
    if (!exam) {
      throw new ExamAccessError(
        "Invalid or unknown examination link.",
        "EXAM_NOT_FOUND",
        404
      );
    }

    const body = await req.json();
    const ipHint =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null;

    const { attempt, resumed } = await enterOrResumeExamAttempt({
      exam,
      studentName: String(body?.studentName || ""),
      rollNumber: String(body?.rollNumber || ""),
      phoneNumber: String(body?.phoneNumber || ""),
      ipHint,
    });

    const sessionToken = createStudentSessionToken({
      attemptId: attempt.id,
      examId: exam.id,
      accessToken: token,
    });

    const res = NextResponse.json({
      resumed,
      serverNow: new Date().toISOString(),
      attempt: {
        id: attempt.id,
        studentName: attempt.studentName,
        rollNumber: attempt.rollNumber,
        status: attempt.status,
        startedAt: attempt.startedAt,
        expiresAt: attempt.expiresAt,
        submittedAt: attempt.submittedAt,
        cameraStatus: attempt.cameraStatus,
        violationCount: attempt.violationCount,
      },
    });

    const cookieOpts = buildStudentSessionCookieOptions(req);
    res.cookies.set(cookieOpts.name, sessionToken, {
      httpOnly: cookieOpts.httpOnly,
      sameSite: cookieOpts.sameSite,
      path: cookieOpts.path,
      secure: cookieOpts.secure,
      maxAge: cookieOpts.maxAge,
    });

    return res;
  } catch (error) {
    return examApiErrorResponse(
      error,
      "Unable to verify student examination entry.",
      "[POST /api/exam/[token]/enter]"
    );
  }
}
