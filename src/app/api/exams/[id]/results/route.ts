import { NextRequest, NextResponse } from "next/server";
import { apiErrorResponse, getCurrentTeacher } from "@/lib/auth-context";
import {
  getExamResultsAnalytics,
  publishExamResults,
} from "@/lib/exam-repositories";

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  try {
    const teacher = await getCurrentTeacher();
    const { id } = await ctx.params;

    const data = await getExamResultsAnalytics(teacher.id, id);
    if (!data) {
      return NextResponse.json(
        { error: "Examination not found." },
        { status: 404 }
      );
    }

    const evalFilter = req.nextUrl.searchParams.get("evaluationStatus")?.trim();
    const queryText = req.nextUrl.searchParams.get("q")?.trim().toLowerCase();
    const sortBy = req.nextUrl.searchParams.get("sort")?.trim() || "score_desc";

    let results = data.results;
    if (evalFilter && evalFilter !== "All") {
      results = results.filter((r) => r.evaluationStatus === evalFilter);
    }
    if (queryText) {
      results = results.filter(
        (r) =>
          r.studentName.toLowerCase().includes(queryText) ||
          r.rollNumber.toLowerCase().includes(queryText)
      );
    }

    results = [...results].sort((a, b) => {
      switch (sortBy) {
        case "score_asc":
          return a.totalScore - b.totalScore;
        case "roll":
          return a.rollNumber.localeCompare(b.rollNumber);
        case "name":
          return a.studentName.localeCompare(b.studentName);
        case "score_desc":
        default:
          return b.totalScore - a.totalScore;
      }
    });

    return NextResponse.json({
      exam: data.exam,
      snapshot: data.snapshot,
      results,
      analytics: data.analytics,
    });
  } catch (error) {
    return apiErrorResponse(
      error,
      "Failed to load examination results.",
      "[GET /api/exams/[id]/results]"
    );
  }
}

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  try {
    const teacher = await getCurrentTeacher();
    const { id } = await ctx.params;
    const body = await req.json().catch(() => ({}));

    const updated = await publishExamResults({
      teacherId: teacher.id,
      examId: id,
      allowPartial: Boolean(body?.allowPartial),
    });

    if (!updated) {
      return NextResponse.json(
        { error: "Examination not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({ exam: updated });
  } catch (error) {
    if (
      error instanceof Error &&
      /cannot publish|pending final evaluation|before at least/i.test(error.message)
    ) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return apiErrorResponse(
      error,
      "Failed to publish examination results.",
      "[POST /api/exams/[id]/results]"
    );
  }
}
