import { NextResponse } from "next/server";
import { withTeacherAiContext } from "@/lib/auth-context";
import { getGeminiEmbeddingModel, getGeminiModel, hasGeminiKey } from "@/lib/gemini";
import {
  listActivityLogs,
  listDocuments,
  listQuestionPapers,
} from "@/lib/repositories";

export async function GET() {
  try {
    return await withTeacherAiContext(async (teacher) => {
      const [documents, papers, activities] = await Promise.all([
        listDocuments(teacher.id),
        listQuestionPapers(teacher.id),
        listActivityLogs(teacher.id, 8),
      ]);

      const approvedCount = papers.filter((p) => p.status === "Approved").length;
      const processedDocs = documents.filter((d) => d.status === "Processed").length;
      const totalChunks = documents.reduce((s, d) => s + (d.chunkCount || 0), 0);

      return NextResponse.json({
        teacher,
        aiMode: hasGeminiKey() ? "gemini" : "local-rag-fallback",
        geminiModel: getGeminiModel(),
        embeddingModel: getGeminiEmbeddingModel(),
        stats: {
          totalPapers: papers.length,
          approvedPapers: approvedCount,
          underReviewPapers: papers.filter((p) => p.status === "Under Review").length,
          totalDocuments: documents.length,
          processedDocuments: processedDocs,
          totalChunks,
        },
        recentPapers: papers.slice(0, 4),
        recentDocuments: documents.slice(0, 4),
        activities,
      });
    });
  } catch (error) {
    console.error("[GET /api/dashboard]", error);
    return NextResponse.json(
      { error: "Failed to load dashboard data." },
      { status: 500 }
    );
  }
}
