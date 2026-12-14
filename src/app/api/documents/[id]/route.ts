import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { getCurrentTeacherId, withTeacherAiContext } from "@/lib/auth-context";
import { getDb, getUploadsDir } from "@/lib/db";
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
    const document = getDocumentById(teacherId, id);
    if (!document) {
      return NextResponse.json({ error: "Document not found." }, { status: 404 });
    }
    const chunks = getChunksForDocuments(teacherId, [id]).map((c) => ({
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
    const existing = getDocumentById(teacherId, id);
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

    const db = getDb();

    if (file instanceof File) {
      const fileType = detectFileType(file.name, file.type);
      if (!fileType) {
        return NextResponse.json(
          { error: "Unsupported file format. Use PDF, DOCX, or TXT." },
          { status: 400 }
        );
      }

      const buffer = Buffer.from(await file.arrayBuffer());
      const safeName = `${id}_${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
      const storedPath = path.join(getUploadsDir(), safeName);
      fs.writeFileSync(storedPath, buffer);

      const extractedText = await extractTextFromBuffer(buffer, fileType);
      const chunks = await chunkAndEmbedText(extractedText);

      const tx = db.transaction(() => {
        db.prepare("DELETE FROM document_chunks WHERE document_id = ?").run(id);
        const insertChunk = db.prepare(`
          INSERT INTO document_chunks (
            id, document_id, teacher_id, chunk_index, content, unit_hint,
            token_count, embedding_json, keywords_json
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        for (const chunk of chunks) {
          insertChunk.run(
            `${id}-chunk-${chunk.chunkIndex}`,
            id,
            teacherId,
            chunk.chunkIndex,
            chunk.content,
            chunk.unitHint,
            chunk.tokenCount,
            chunk.embedding ? JSON.stringify(chunk.embedding) : null,
            JSON.stringify(chunk.keywords)
          );
        }

        db.prepare(`
          UPDATE documents
          SET title = ?, file_name = ?, file_type = ?, subject = ?, academic_level = ?,
              file_size = ?, file_path = ?, extracted_text = ?, chunk_count = ?,
              status = 'Processed', error_message = NULL, updated_at = ?
          WHERE id = ? AND teacher_id = ?
        `).run(
          title,
          file.name,
          fileType,
          subject,
          academicLevel,
          file.size,
          storedPath,
          extractedText,
          chunks.length,
          new Date().toISOString(),
          id,
          teacherId
        );
      });
      tx();

      logActivity({
        teacherId,
        action: "replaced",
        entityType: "document",
        entityId: id,
        summary: `Replaced "${title}" with ${file.name} (${chunks.length} chunks)`,
      });
    } else {
      db.prepare(`
        UPDATE documents
        SET title = ?, subject = ?, academic_level = ?, updated_at = ?
        WHERE id = ? AND teacher_id = ?
      `).run(title, subject, academicLevel, new Date().toISOString(), id, teacherId);
    }

      const updated = getDocumentById(teacherId, id);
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
    const existing = getDocumentById(teacherId, id);
    if (!existing) {
      return NextResponse.json({ error: "Document not found." }, { status: 404 });
    }

    if (existing.filePath && fs.existsSync(existing.filePath)) {
      fs.unlinkSync(existing.filePath);
    }

    const db = getDb();
    db.prepare("DELETE FROM documents WHERE id = ? AND teacher_id = ?").run(
      id,
      teacherId
    );

    logActivity({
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
