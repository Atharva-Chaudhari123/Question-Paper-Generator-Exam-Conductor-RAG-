import { NextRequest, NextResponse } from "next/server";
import { withTeacherAiContext } from "@/lib/auth-context";
import { getDb } from "@/lib/db";
import { getGeminiEmbeddingModel, hasGeminiKey } from "@/lib/gemini";
import { ensureMissingEmbeddings } from "@/lib/rag";
import { listDocuments } from "@/lib/repositories";

export async function POST(req: NextRequest) {
  try {
    return await withTeacherAiContext(async (teacher) => {
      const teacherId = teacher.id;
      if (!hasGeminiKey()) {
        return NextResponse.json(
          {
            error:
              "No Gemini API key is configured. Add your Gemini API key in Profile & Settings first.",
          },
          { status: 400 }
        );
      }

      const body = (await req.json().catch(() => ({}))) as {
        documentIds?: string[];
        force?: boolean;
      };

      if (body.force) {
        const db = getDb();
        if (body.documentIds && body.documentIds.length > 0) {
          const placeholders = body.documentIds.map(() => "?").join(", ");
          db.prepare(
            `UPDATE document_chunks SET embedding_json = NULL WHERE teacher_id = ? AND document_id IN (${placeholders})`
          ).run(teacherId, ...body.documentIds);
        } else {
          db.prepare(
            `UPDATE document_chunks SET embedding_json = NULL WHERE teacher_id = ?`
          ).run(teacherId);
        }
      }

      const result = await ensureMissingEmbeddings(teacherId, body.documentIds);
      const documents = listDocuments(teacherId);

      return NextResponse.json({
        ...result,
        embeddingModel: getGeminiEmbeddingModel(),
        documents,
      });
    });
  } catch (error) {
    console.error("[POST /api/documents/reindex]", error);
    return NextResponse.json(
      { error: "Failed to re-index document embeddings." },
      { status: 500 }
    );
  }
}
