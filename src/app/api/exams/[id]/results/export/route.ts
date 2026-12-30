import { NextRequest, NextResponse } from "next/server";
import { apiErrorResponse, getCurrentTeacher } from "@/lib/auth-context";
import {
  exportExamResultsToCsv,
  exportExamResultsToPdfBuffer,
  exportExamResultsToXlsxBuffer,
} from "@/lib/exam-exporter";
import { getExamResultsAnalytics } from "@/lib/exam-repositories";

function safeFilename(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60) || "exam-results"
  );
}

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

    const format = (req.nextUrl.searchParams.get("format") || "csv").toLowerCase();
    const baseName = `${safeFilename(data.exam.title)}-results`;

    if (format === "xlsx") {
      const buf = await exportExamResultsToXlsxBuffer(data.exam, data.results);
      return new NextResponse(new Uint8Array(buf), {
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="${baseName}.xlsx"`,
        },
      });
    }

    if (format === "pdf") {
      const buf = await exportExamResultsToPdfBuffer(
        data.exam,
        data.results,
        data.snapshot?.institutionName
      );
      return new NextResponse(new Uint8Array(buf), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${baseName}.pdf"`,
        },
      });
    }

    const csv = exportExamResultsToCsv(data.exam, data.results);
    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${baseName}.csv"`,
      },
    });
  } catch (error) {
    return apiErrorResponse(
      error,
      "Failed to export examination results.",
      "[GET /api/exams/[id]/results/export]"
    );
  }
}
