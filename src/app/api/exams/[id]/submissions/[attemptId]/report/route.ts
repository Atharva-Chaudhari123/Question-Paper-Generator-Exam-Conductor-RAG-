import { NextRequest, NextResponse } from "next/server";
import { apiErrorResponse, getCurrentTeacher } from "@/lib/auth-context";
import { exportStudentAnswerSheetPdfBuffer } from "@/lib/exam-exporter";
import { getAttemptAnswerSheetForTeacher } from "@/lib/exam-repositories";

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

    const pdf = await exportStudentAnswerSheetPdfBuffer({
      exam: data.exam,
      snapshot: data.snapshot,
      attempt: data.attempt,
      responses: data.responses,
    });

    const slug = `${data.attempt.rollNumber}-${data.attempt.studentName}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");

    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${slug || "answer-sheet"}-report.pdf"`,
      },
    });
  } catch (error) {
    return apiErrorResponse(
      error,
      "Failed to generate student evaluation PDF report.",
      "[GET /api/exams/[id]/submissions/[attemptId]/report]"
    );
  }
}
