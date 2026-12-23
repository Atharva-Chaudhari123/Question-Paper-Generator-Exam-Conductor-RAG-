import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

export const maxDuration = 60;
import {
  apiErrorResponse,
  getCurrentTeacherId,
  withTeacherAiContext,
} from "@/lib/auth-context";
import { execute, runInTransaction } from "@/lib/db";
import { detectFileType, extractTextFromBuffer } from "@/lib/parser";
import { chunkAndEmbedText } from "@/lib/rag";
import { getDocumentById, listDocuments, logActivity } from "@/lib/repositories";

export async function GET() {
  try {
    const teacherId = await getCurrentTeacherId();
    const documents = await listDocuments(teacherId);
    return NextResponse.json({ documents });
  } catch (error) {
    return apiErrorResponse(
      error,
      "Failed to load study materials.",
      "[GET /api/documents]"
    );
  }
}

export async function POST(req: NextRequest) {
  return withTeacherAiContext(async (teacher) => {
    const teacherId = teacher.id;

    try {
      const formData = await req.formData();
      const file = formData.get("file");
      const rawText = String(formData.get("rawText") || "").trim();
      const originalFileName = String(formData.get("originalFileName") || "").trim();
      const originalFileSize = Number(formData.get("originalFileSize") || 0);
      const originalFileType = String(formData.get("originalFileType") || "").trim() as
        | "PDF"
        | "DOCX"
        | "TXT"
        | "";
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
            {
              error:
                "Unsupported file format. Please upload PDF, DOCX, or TXT files.",
            },
            { status: 400 }
          );
        }
        fileName = file.name;
        fileSize = file.size;
        buffer = Buffer.from(await file.arrayBuffer());
      } else if (rawText.length >= 20) {
        fileType =
          originalFileType === "PDF" ||
          originalFileType === "DOCX" ||
          originalFileType === "TXT"
            ? originalFileType
            : "TXT";
        fileName =
          originalFileName ||
          `${(titleInput || subject || "Syllabus_Notes").replace(/[^a-zA-Z0-9_-]+/g, "_")}.txt`;
        buffer = Buffer.from(rawText, "utf-8");
        fileSize = originalFileSize > 0 ? originalFileSize : buffer.byteLength;
      } else {
        return NextResponse.json(
          {
            error:
              "Please attach a PDF, DOCX, or TXT file, or paste at least 20 characters of syllabus/notes text.",
          },
          { status: 400 }
        );
      }

      const docId = `doc-${crypto.randomUUID().slice(0, 8)}`;
      const now = new Date().toISOString();
      const title = titleInput || fileName.replace(/\.(pdf|docx|txt|md)$/i, "");
      const unitTags = unitTagsRaw
        ? unitTagsRaw
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean)
        : [];

      // Store document metadata directly in Neon Postgres (no local filesystem writes)
      await execute(
        `INSERT INTO documents (
          id, teacher_id, title, file_name, file_type, subject, academic_level,
          unit_tags_json, file_size, file_path, extracted_text, chunk_count,
          status, error_message, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)`,
        [
          docId,
          teacherId,
          title,
          fileName,
          fileType,
          subject,
          academicLevel,
          JSON.stringify(unitTags),
          fileSize,
          null,
          "",
          0,
          "Processing",
          null,
          now,
          now,
        ]
      );

      try {
        const extractedText =
          file instanceof File
            ? await extractTextFromBuffer(buffer, fileType)
            : rawText
                .replace(/\r\n/g, "\n")
                .replace(/\n{3,}/g, "\n\n")
                .trim();
        const chunks = await chunkAndEmbedText(extractedText);

        const detectedUnits = Array.from(
          new Set(chunks.map((c) => c.unitHint).filter(Boolean) as string[])
        ).slice(0, 8);
        const finalUnitTags = unitTags.length > 0 ? unitTags : detectedUnits;

        const txStatements: Array<{ text: string; params?: unknown[] }> = chunks.map(
          (chunk) => ({
            text: `INSERT INTO document_chunks (
              id, document_id, teacher_id, chunk_index, content, unit_hint,
              token_count, embedding_json, keywords_json
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
            params: [
              `${docId}-chunk-${chunk.chunkIndex}`,
              docId,
              teacherId,
              chunk.chunkIndex,
              chunk.content,
              chunk.unitHint,
              chunk.tokenCount,
              chunk.embedding ? JSON.stringify(chunk.embedding) : null,
              JSON.stringify(chunk.keywords),
            ],
          })
        );

        txStatements.push({
          text: `UPDATE documents
                 SET extracted_text = $1, chunk_count = $2, unit_tags_json = $3,
                     status = 'Processed', updated_at = $4
                 WHERE id = $5`,
          params: [
            extractedText,
            chunks.length,
            JSON.stringify(finalUnitTags),
            new Date().toISOString(),
            docId,
          ],
        });

        await runInTransaction(txStatements);

        await logActivity({
          teacherId,
          action: "uploaded",
          entityType: "document",
          entityId: docId,
          summary: `Uploaded and indexed "${title}" (${chunks.length} RAG chunks)`,
        });

        const created = await getDocumentById(teacherId, docId);
        return NextResponse.json({ document: created }, { status: 201 });
      } catch (parseError) {
        const msg =
          parseError instanceof Error
            ? parseError.message
            : "Failed to parse document text.";
        await execute(
          `UPDATE documents
           SET status = 'Failed', error_message = $1, updated_at = $2
           WHERE id = $3`,
          [msg, new Date().toISOString(), docId]
        );

        const failedDoc = await getDocumentById(teacherId, docId);
        return NextResponse.json(
          { error: msg, document: failedDoc },
          { status: 422 }
        );
      }
    } catch (error) {
      return apiErrorResponse(
        error,
        "Failed to upload study material.",
        "[POST /api/documents]"
      );
    }
  });
}
