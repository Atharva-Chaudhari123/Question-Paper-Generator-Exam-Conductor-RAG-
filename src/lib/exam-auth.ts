import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  STUDENT_SESSION_COOKIE_NAME,
  verifyStudentSessionToken,
} from "./auth";
import { isTransientDbError } from "./db";
import {
  ExamAccessError,
  getExamAttemptById,
  getExaminationByToken,
} from "./exam-repositories";
import { ExamAttemptRecord, ExaminationRecord } from "./types";

export async function getOptionalStudentAttempt(accessToken: string): Promise<{
  exam: ExaminationRecord | null;
  attempt: ExamAttemptRecord | null;
}> {
  const exam = await getExaminationByToken(accessToken);
  if (!exam) {
    return { exam: null, attempt: null };
  }

  const cookieStore = await cookies();
  const rawToken = cookieStore.get(STUDENT_SESSION_COOKIE_NAME)?.value;
  const session = verifyStudentSessionToken(rawToken, accessToken);
  if (!session || session.examId !== exam.id) {
    return { exam, attempt: null };
  }

  const attempt = await getExamAttemptById(session.attemptId);
  if (!attempt || attempt.examId !== exam.id) {
    return { exam, attempt: null };
  }

  return { exam, attempt };
}

export async function requireStudentAttempt(accessToken: string): Promise<{
  exam: ExaminationRecord;
  attempt: ExamAttemptRecord;
}> {
  const exam = await getExaminationByToken(accessToken);
  if (!exam) {
    throw new ExamAccessError("Invalid or unknown examination link.", "EXAM_NOT_FOUND", 404);
  }

  const cookieStore = await cookies();
  const rawToken = cookieStore.get(STUDENT_SESSION_COOKIE_NAME)?.value;
  const session = verifyStudentSessionToken(rawToken, accessToken);
  if (!session || session.examId !== exam.id) {
    throw new ExamAccessError(
      "Student session expired or missing. Please enter your exam details to continue.",
      "STUDENT_SESSION_REQUIRED",
      401
    );
  }

  const attempt = await getExamAttemptById(session.attemptId);
  if (!attempt || attempt.examId !== exam.id) {
    throw new ExamAccessError(
      "Student examination attempt could not be located.",
      "ATTEMPT_NOT_FOUND",
      404
    );
  }

  return { exam, attempt };
}

export function examApiErrorResponse(
  error: unknown,
  fallbackMessage: string,
  logTag: string
): NextResponse {
  if (error instanceof ExamAccessError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: error.status }
    );
  }
  console.error(logTag, error);
  if (isTransientDbError(error)) {
    return NextResponse.json(
      {
        error: "Database connection was interrupted. Please try again in a moment.",
        code: "DB_TRANSIENT",
      },
      { status: 503 }
    );
  }
  if (error instanceof Error && /required|invalid|cannot|not found|only/i.test(error.message)) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  return NextResponse.json({ error: fallbackMessage }, { status: 500 });
}
