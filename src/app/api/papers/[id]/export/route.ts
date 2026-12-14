import { NextRequest, NextResponse } from "next/server";
import { getCurrentTeacherId } from "@/lib/auth-context";
import { exportPaperToDocxBuffer, exportPaperToPdfBuffer } from "@/lib/exporter";
import { getQuestionPaperById, logActivity } from "@/lib/repositories";

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  try {
    const teacherId = await getCurrentTeacherId();
    const { id } = await ctx.params;
    const record = await getQuestionPaperById(teacherId, id);
    if (!record) {
      return NextResponse.json({ error: "Question paper not found." }, { status: 404 });
    }

    const format = (req.nextUrl.searchParams.get("format") || "pdf").toLowerCase();
    const includeAnswerKey = req.nextUrl.searchParams.get("answerKey") === "true";
    const includeMetadataTags = req.nextUrl.searchParams.get("tags") === "true";
    const bloomParam = req.nextUrl.searchParams.get("bloom");
    const includeBloom =
      bloomParam !== null
        ? bloomParam === "true"
        : Boolean(record.config?.bloomEnabled);

    const safeSlug = record.title
      .replace(/[^a-zA-Z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 60);

    if (format === "docx") {
      const buffer = await exportPaperToDocxBuffer(record.paper, {
        includeAnswerKey,
        includeBloom,
        includeMetadataTags,
      });
      await logActivity({
        teacherId,
        action: "exported",
        entityType: "paper",
        entityId: id,
        summary: `Exported "${record.title}" as DOCX`,
      });
      return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          "Content-Disposition": `attachment; filename="${safeSlug || "Question_Paper"}.docx"`,
        },
      });
    }

    const pdfBuffer = await exportPaperToPdfBuffer(record.paper, {
      includeAnswerKey,
      includeBloom,
      includeMetadataTags,
    });
    await logActivity({
      teacherId,
      action: "exported",
      entityType: "paper",
      entityId: id,
      summary: `Exported "${record.title}" as PDF`,
    });
    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${safeSlug || "Question_Paper"}.pdf"`,
      },
    });
  } catch (error) {
    console.error("[GET /api/papers/[id]/export]", error);
    return NextResponse.json(
      { error: "Failed to export question paper." },
      { status: 500 }
    );
  }
}
