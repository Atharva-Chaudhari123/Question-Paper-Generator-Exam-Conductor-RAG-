import { NextRequest, NextResponse } from "next/server";
import { apiErrorResponse, getCurrentTeacher } from "@/lib/auth-context";
import { listExamSubmissions } from "@/lib/exam-repositories";

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  try {
    const teacher = await getCurrentTeacher();
    const { id } = await ctx.params;

    const data = await listExamSubmissions(teacher.id, id);
    if (!data) {
      return NextResponse.json(
        { error: "Examination not found." },
        { status: 404 }
      );
    }

    const evalFilter = req.nextUrl.searchParams.get("evaluationStatus")?.trim();
    const search = req.nextUrl.searchParams.get("q")?.trim().toLowerCase();

    let attempts = data.attempts;
    if (evalFilter && evalFilter !== "All") {
      attempts = attempts.filter((a) => a.evaluationStatus === evalFilter);
    }
    if (search) {
      attempts = attempts.filter(
        (a) =>
          a.studentName.toLowerCase().includes(search) ||
          a.rollNumber.toLowerCase().includes(search)
      );
    }

    return NextResponse.json({
      exam: data.exam,
      snapshot: data.snapshot,
      attempts,
      summary: data.summary,
    });
  } catch (error) {
    return apiErrorResponse(
      error,
      "Failed to load student submissions.",
      "[GET /api/exams/[id]/submissions]"
    );
  }
}
