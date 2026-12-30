import { NextRequest, NextResponse } from "next/server";
import { apiErrorResponse, getCurrentTeacher } from "@/lib/auth-context";
import {
  applyTeacherAttemptIntervention,
  listAttemptEventsForTeacher,
} from "@/lib/exam-repositories";

export async function GET(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string; attemptId: string }> }
) {
  try {
    const teacher = await getCurrentTeacher();
    const { id, attemptId } = await ctx.params;

    const data = await listAttemptEventsForTeacher(teacher.id, id, attemptId);
    if (!data) {
      return NextResponse.json(
        { error: "Student attempt not found." },
        { status: 404 }
      );
    }
    return NextResponse.json(data);
  } catch (error) {
    return apiErrorResponse(
      error,
      "Failed to load student activity log.",
      "[GET /api/exams/[id]/attempts/[attemptId]/intervene]"
    );
  }
}

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ id: string; attemptId: string }> }
) {
  try {
    const teacher = await getCurrentTeacher();
    const { id, attemptId } = await ctx.params;
    const body = await req.json();

    const action = body?.action;
    if (
      action !== "terminate" &&
      action !== "reset_violations" &&
      action !== "decrement_violation"
    ) {
      return NextResponse.json(
        { error: "Invalid intervention action." },
        { status: 400 }
      );
    }

    const updated = await applyTeacherAttemptIntervention({
      teacherId: teacher.id,
      examId: id,
      attemptId,
      action,
      reason: typeof body?.reason === "string" ? body.reason : undefined,
    });

    if (!updated) {
      return NextResponse.json(
        { error: "Student attempt not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({ attempt: updated });
  } catch (error) {
    return apiErrorResponse(
      error,
      "Failed to apply teacher intervention.",
      "[POST /api/exams/[id]/attempts/[attemptId]/intervene]"
    );
  }
}
