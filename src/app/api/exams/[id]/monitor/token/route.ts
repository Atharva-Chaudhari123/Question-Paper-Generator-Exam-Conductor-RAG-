import { NextRequest, NextResponse } from "next/server";
import { apiErrorResponse, getCurrentTeacher } from "@/lib/auth-context";
import { getExaminationById } from "@/lib/exam-repositories";
import {
  issueTeacherMonitorToken,
  LiveKitNotConfiguredError,
} from "@/lib/livekit";

export async function POST(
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

    const issued = await issueTeacherMonitorToken({
      examId: exam.id,
      teacherId: teacher.id,
      teacherName: teacher.name,
    });

    return NextResponse.json(issued);
  } catch (error) {
    if (error instanceof LiveKitNotConfiguredError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: 503 }
      );
    }
    return apiErrorResponse(
      error,
      "Failed to issue LiveKit monitor token.",
      "[POST /api/exams/[id]/monitor/token]"
    );
  }
}
