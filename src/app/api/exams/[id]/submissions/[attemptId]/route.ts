import { NextRequest, NextResponse } from "next/server";
import { apiErrorResponse, getCurrentTeacher } from "@/lib/auth-context";
import {
  getAttemptAnswerSheetForTeacher,
  saveAttemptEvaluation,
} from "@/lib/exam-repositories";

export async function GET(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string; attemptId: string }> }
) {
  try {
    const teacher = await getCurrentTeacher();
    const { id, attemptId } = await ctx.params;

    const data = await getAttemptAnswerSheetForTeacher(teacher.id, id, attemptId);
    if (!data) {
      return NextResponse.json(
        { error: "Student answer sheet not found." },
        { status: 404 }
      );
    }

    return NextResponse.json(data);
  } catch (error) {
    return apiErrorResponse(
      error,
      "Failed to load student answer sheet.",
      "[GET /api/exams/[id]/submissions/[attemptId]]"
    );
  }
}

export async function PATCH(
  req: NextRequest,
  ctx: { params: Promise<{ id: string; attemptId: string }> }
) {
  try {
    const teacher = await getCurrentTeacher();
    const { id, attemptId } = await ctx.params;
    const body = await req.json();

    const grades = Array.isArray(body?.grades) ? body.grades : [];
    const finalizeEvaluation = Boolean(body?.finalizeEvaluation);

    const saved = await saveAttemptEvaluation({
      teacherId: teacher.id,
      examId: id,
      attemptId,
      grades,
      finalizeEvaluation,
    });

    if (!saved) {
      return NextResponse.json(
        { error: "Student answer sheet not found." },
        { status: 404 }
      );
    }

    return NextResponse.json(saved);
  } catch (error) {
    if (
      error instanceof Error &&
      /must be between|please grade|cannot evaluate/i.test(error.message)
    ) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return apiErrorResponse(
      error,
      "Failed to save answer evaluation.",
      "[PATCH /api/exams/[id]/submissions/[attemptId]]"
    );
  }
}
