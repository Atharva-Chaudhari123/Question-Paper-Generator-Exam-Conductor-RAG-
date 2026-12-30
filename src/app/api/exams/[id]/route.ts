import { NextRequest, NextResponse } from "next/server";
import { apiErrorResponse, getCurrentTeacher } from "@/lib/auth-context";
import {
  deleteExamination,
  getExaminationById,
  getExamSnapshot,
  updateExaminationAction,
} from "@/lib/exam-repositories";

export async function GET(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  try {
    const teacher = await getCurrentTeacher();
    const { id } = await ctx.params;

    const exam = await getExaminationById(teacher.id, id);
    if (!exam) {
      return NextResponse.json(
        { error: "Examination not found." },
        { status: 404 }
      );
    }

    const snapshot = await getExamSnapshot(exam.id);
    return NextResponse.json({ exam, snapshot });
  } catch (error) {
    return apiErrorResponse(
      error,
      "Failed to load examination details.",
      "[GET /api/exams/[id]]"
    );
  }
}

export async function PATCH(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  try {
    const teacher = await getCurrentTeacher();
    const { id } = await ctx.params;
    const body = await req.json();

    const updated = await updateExaminationAction({
      teacherId: teacher.id,
      examId: id,
      action: body.action,
      title: body.title,
      className: body.className,
      semester: body.semester,
      batch: body.batch,
      scheduledStartAt: body.scheduledStartAt,
      durationMinutes: body.durationMinutes,
      loginWindowMinutes: body.loginWindowMinutes,
      cameraRequired: body.cameraRequired,
      allowCopyPaste: body.allowCopyPaste,
      maxViolations: body.maxViolations,
      violationPolicy: body.violationPolicy,
      negativeMarkingRatio: body.negativeMarkingRatio,
      instructions: body.instructions,
    });

    if (!updated) {
      return NextResponse.json(
        { error: "Examination not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({ exam: updated });
  } catch (error) {
    if (error instanceof Error && /cannot|required|not found/i.test(error.message)) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return apiErrorResponse(
      error,
      "Failed to update examination.",
      "[PATCH /api/exams/[id]]"
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  try {
    const teacher = await getCurrentTeacher();
    const { id } = await ctx.params;

    const deleted = await deleteExamination(teacher.id, id);
    if (!deleted) {
      return NextResponse.json(
        { error: "Examination not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({ deleted: true });
  } catch (error) {
    if (error instanceof Error && /only/i.test(error.message)) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return apiErrorResponse(
      error,
      "Failed to delete examination.",
      "[DELETE /api/exams/[id]]"
    );
  }
}
