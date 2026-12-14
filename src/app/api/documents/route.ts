import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { getCurrentTeacherId, withTeacherAiContext } from "@/lib/auth-context";
import { getDb, getUploadsDir } from "@/lib/db";
import { detectFileType, extractTextFromBuffer } from "@/lib/parser";
import { chunkAndEmbedText } from "@/lib/rag";
import { listDocuments, logActivity } from "@/lib/repositories";

export async function GET() {
  try {
    const teacherId = await getCurrentTeacherId();
    const documents = listDocuments(teacherId);
    return NextResponse.json({ documents });
  } catch (error) {
    console.error("[GET /api/documents]", error);
    return NextResponse.json(
      { error: "Failed to load study materials." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  return withTeacherAiContext(async (teacher) => {
    const teacherId = teacher.id;
    const db = getDb();

  try {
    const formData = await req.formData();
    const file = formData.get("file");
    const rawText = String(formData.get("rawText") || "").trim();
    const titleInput = String(formData.get("title") || "").trim();
    const subject = String(formData.get("subject") || "General Subject").trim();
    const academicLevel = String(
      formData.get("academicLevel") || "Undergraduate"
    ).trim();
    const unitTagsRaw = String(formData.get("unitTags") || "").trim();

    let fileType: "PDF" | "DOCX" | "TXT" | null = null;
    let fileName = "";
    let fileSize = 0;
    let buffer: Buffer | null = null;

    if (file instanceof File) {
      fileType = detectFileType(file.name, file.type);
      if (!fileType) {
        return NextResponse.json(
          { error: "Unsupported file format. Please upload PDF, DOCX, or TXT files." },
          { status: 400 }
        );
      }
      fileName = file.name;
      fileSize = file.size;
      buffer = Buffer.from(await file.arrayBuffer());
    } else if (rawText.length >= 20) {
      fileType = "TXT";
      fileName = `${(titleInput || subject || "Syllabus_Notes").replace(/[^a-zA-Z0-9_-]+/g, "_")}.txt`;
      buffer = Buffer.from(rawText, "utf-8");
      fileSize = buffer.byteLength;
    } else {
      return NextResponse.json(
        { error: "Please attach a PDF, DOCX, or TXT file, or paste at least 20 characters of syllabus/notes text." },
        { status: 400 }
      );
    }

    const docId = `doc-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    const title =
      titleInput || fileName.replace(/\.(pdf|docx|txt|md)$/i, "");
    const unitTags = unitTagsRaw
      ? unitTagsRaw
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean)
      : [];

    const safeName = `${docId}_${fileName.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
    const storedPath = path.join(getUploadsDir(), safeName);
    fs.writeFileSync(storedPath, buffer);

    // Insert initial Uploaded -> Processing record
    db.prepare(`
      INSERT INTO documents (
        id, teacher_id, title, file_name, file_type, subject, academic_level,
        unit_tags_json, file_size, file_path, extracted_text, chunk_count,
        status, error_message, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      docId,
      teacherId,
      title,
      fileName,
      fileType,
      subject,
      academicLevel,
      JSON.stringify(unitTags),
      fileSize,
      storedPath,
      "",
      0,
      "Processing",
      null,
      now,
      now
    );

    try {
      const extractedText = await extractTextFromBuffer(buffer, fileType);
      const chunks = await chunkAndEmbedText(extractedText);

      // Auto-infer unit tags if teacher didn't enter any
      const detectedUnits = Array.from(
        new Set(chunks.map((c) => c.unitHint).filter(Boolean) as string[])
      ).slice(0, 8);
      const finalUnitTags = unitTags.length > 0 ? unitTags : detectedUnits;

      const insertChunk = db.prepare(`
        INSERT INTO document_chunks (
          id, document_id, teacher_id, chunk_index, content, unit_hint,
          token_count, embedding_json, keywords_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      const tx = db.transaction(() => {
        for (const chunk of chunks) {
          insertChunk.run(
            `${docId}-chunk-${chunk.chunkIndex}`,
            docId,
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
          SET extracted_text = ?, chunk_count = ?, unit_tags_json = ?,
              status = 'Processed', updated_at = ?
          WHERE id = ?
        `).run(
          extractedText,
          chunks.length,
          JSON.stringify(finalUnitTags),
          new Date().toISOString(),
          docId
        );
      });
      tx();

      logActivity({
        teacherId,
        action: "uploaded",
        entityType: "document",
        entityId: docId,
        summary: `Uploaded and indexed "${title}" (${chunks.length} RAG chunks)`,
      });

      const created = listDocuments(teacherId).find((d) => d.id === docId);
      return NextResponse.json({ document: created }, { status: 201 });
    } catch (parseError) {
      const msg =
        parseError instanceof Error
          ? parseError.message
          : "Failed to parse document text.";
      db.prepare(`
        UPDATE documents
        SET status = 'Failed', error_message = ?, updated_at = ?
        WHERE id = ?
      `).run(msg, new Date().toISOString(), docId);

      const failedDoc = listDocuments(teacherId).find((d) => d.id === docId);
      return NextResponse.json(
        { error: msg, document: failedDoc },
        { status: 422 }
      );
    }
  } catch (error) {
    console.error("[POST /api/documents]", error);
    return NextResponse.json(
      { error: "Failed to upload study material." },
      { status: 500 }
    );
  }
  });
}
