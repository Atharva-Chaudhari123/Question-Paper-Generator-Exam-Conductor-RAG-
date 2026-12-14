import { NextRequest, NextResponse } from "next/server";
import { getCurrentTeacherId, withTeacherAiContext } from "@/lib/auth-context";
import { execute, runInTransaction } from "@/lib/db";
import { detectFileType, extractTextFromBuffer } from "@/lib/parser";
import { chunkAndEmbedText } from "@/lib/rag";
import {
  getChunksForDocuments,
  getDocumentById,
  logActivity,
} from "@/lib/repositories";

export async function GET(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  try {
    const teacherId = await getCurrentTeacherId();
    const { id } = await ctx.params;
    const document = await getDocumentById(teacherId, id);
    if (!document) {
      return NextResponse.json({ error: "Document not found." }, { status: 404 });
    }
    const chunks = (await getChunksForDocuments(teacherId, [id])).map((c) => ({
      id: c.id,
      chunkIndex: c.chunkIndex,
      unitHint: c.unitHint,
      tokenCount: c.tokenCount,
      keywords: c.keywords,
      content: c.content,
      hasEmbedding: Boolean(c.embedding && c.embedding.length > 0),
    }));
    return NextResponse.json({ document, chunks });
  } catch (error) {
    console.error("[GET /api/documents/[id]]", error);
    return NextResponse.json(
      { error: "Failed to load document details." },
      { status: 500 }
    );
  }
}

export async function PUT(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  try {
    return await withTeacherAiContext(async (teacher) => {
      const teacherId = teacher.id;
      const { id } = await ctx.params;
      const existing = await getDocumentById(teacherId, id);
      if (!existing) {
        return NextResponse.json({ error: "Document not found." }, { status: 404 });
      }

      const formData = await req.formData();
      const file = formData.get("file");
      const title = String(formData.get("title") || existing.title).trim();
      const subject = String(formData.get("subject") || existing.subject).trim();
      const academicLevel = String(
        formData.get("academicLevel") || existing.academicLevel
      ).trim();

      if (file instanceof File) {
        const fileType = detectFileType(file.name, file.type);
        if (!fileType) {
          return NextResponse.json(
            { error: "Unsupported file format. Use PDF, DOCX, or TXT." },
            { status: 400 }
          );
        }

        const buffer = Buffer.from(await file.arrayBuffer());
        const extractedText = await extractTextFromBuffer(buffer, fileType);
        const chunks = await chunkAndEmbedText(extractedText);

        const statements: Array<{ text: string; params?: unknown[] }> = [
          {
            text: "DELETE FROM document_chunks WHERE document_id = $1",
            params: [id],
          },
          ...chunks.map((chunk) => ({
            text: `INSERT INTO document_chunks (
              id, document_id, teacher_id, chunk_index, content, unit_hint,
              token_count, embedding_json, keywords_json
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
            params: [
              `${id}-chunk-${chunk.chunkIndex}`,
              id,
              teacherId,
              chunk.chunkIndex,
              chunk.content,
              chunk.unitHint,
              chunk.tokenCount,
              chunk.embedding ? JSON.stringify(chunk.embedding) : null,
              JSON.stringify(chunk.keywords),
            ],
          })),
          {
            text: `UPDATE documents
                   SET title = $1, file_name = $2, file_type = $3, subject = $4, academic_level = $5,
                       file_size = $6, file_path = NULL, extracted_text = $7, chunk_count = $8,
                       status = 'Processed', error_message = NULL, updated_at = $9
                   WHERE id = $10 AND teacher_id = $11`,
            params: [
              title,
              file.name,
              fileType,
              subject,
              academicLevel,
              file.size,
              extractedText,
              chunks.length,
              new Date().toISOString(),
              id,
              teacherId,
            ],
          },
        ];

        await runInTransaction(statements);

        await logActivity({
          teacherId,
          action: "replaced",
          entityType: "document",
          entityId: id,
          summary: `Replaced "${title}" with ${file.name} (${chunks.length} chunks)`,
        });
      } else {
        await execute(
          `UPDATE documents
           SET title = $1, subject = $2, academic_level = $3, updated_at = $4
           WHERE id = $5 AND teacher_id = $6`,
          [title, subject, academicLevel, new Date().toISOString(), id, teacherId]
        );
      }

      const updated = await getDocumentById(teacherId, id);
      return NextResponse.json({ document: updated });
    });
  } catch (error) {
    console.error("[PUT /api/documents/[id]]", error);
    return NextResponse.json(
      { error: "Failed to replace or update document." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  try {
    const teacherId = await getCurrentTeacherId();
    const { id } = await ctx.params;
    const existing = await getDocumentById(teacherId, id);
    if (!existing) {
      return NextResponse.json({ error: "Document not found." }, { status: 404 });
    }

    await execute("DELETE FROM documents WHERE id = $1 AND teacher_id = $2", [
      id,
      teacherId,
    ]);

    await logActivity({
      teacherId,
      action: "deleted",
      entityType: "document",
      entityId: id,
      summary: `Deleted study material "${existing.title}"`,
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[DELETE /api/documents/[id]]", error);
    return NextResponse.json(
      { error: "Failed to delete document." },
      { status: 500 }
    );
  }
}
