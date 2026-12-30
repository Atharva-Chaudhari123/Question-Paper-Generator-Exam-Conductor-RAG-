import crypto from "node:crypto";
import { normalizeEmail } from "./auth";
import { execute, query, queryOne } from "./db";
import {
  ActivityLogRecord,
  ChatMessageRecord,
  DocumentChunk,
  PaperStatus,
  QuestionPaperConfig,
  QuestionPaperContent,
  QuestionPaperRecord,
  StudyDocument,
  TeacherProfile,
  ValidationReport,
} from "./types";
import { validateQuestionPaperSemantic } from "./validator";

function mapDocumentRow(row: Record<string, unknown>): StudyDocument {
  return {
    id: String(row.id),
    teacherId: String(row.teacher_id),
    title: String(row.title),
    fileName: String(row.file_name),
    fileType: row.file_type as StudyDocument["fileType"],
    subject: String(row.subject),
    academicLevel: String(row.academic_level),
    unitTags: JSON.parse(String(row.unit_tags_json || "[]")),
    fileSize: Number(row.file_size),
    filePath: row.file_path ? String(row.file_path) : null,
    extractedText: String(row.extracted_text || ""),
    chunkCount: Number(row.chunk_count || 0),
    embeddedChunkCount: Number(row.embedded_chunk_count || 0),
    status: row.status as StudyDocument["status"],
    errorMessage: row.error_message ? String(row.error_message) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapPaperRow(row: Record<string, unknown>): QuestionPaperRecord {
  const config = JSON.parse(String(row.config_json)) as QuestionPaperConfig;
  const paper = JSON.parse(String(row.paper_json)) as QuestionPaperContent;
  const validation = JSON.parse(String(row.validation_json)) as ValidationReport;
  return {
    id: String(row.id),
    teacherId: String(row.teacher_id),
    title: String(row.title),
    subject: String(row.subject),
    examName: String(row.exam_name),
    institutionName: String(row.institution_name),
    totalMarks: Number(row.total_marks),
    durationMinutes: Number(row.duration_minutes),
    status: row.status as PaperStatus,
    setLabel: String(row.set_label || "Set A"),
    config,
    paper,
    validation,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export async function logActivity(params: {
  teacherId: string;
  action: string;
  entityType: "document" | "paper" | "profile";
  entityId: string;
  summary: string;
}): Promise<void> {
  await execute(
    `INSERT INTO activity_logs (id, teacher_id, action, entity_type, entity_id, summary, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      `act-${crypto.randomUUID().slice(0, 8)}`,
      params.teacherId,
      params.action,
      params.entityType,
      params.entityId,
      params.summary,
      new Date().toISOString(),
    ]
  );
}

export async function listDocuments(teacherId: string): Promise<StudyDocument[]> {
  const rows = await query<Record<string, unknown>>(
    `SELECT d.*,
            (SELECT COUNT(*)::int FROM document_chunks dc WHERE dc.document_id = d.id AND dc.embedding_json IS NOT NULL) as embedded_chunk_count
     FROM documents d
     WHERE d.teacher_id = $1
     ORDER BY d.created_at DESC`,
    [teacherId]
  );
  return rows.map(mapDocumentRow);
}

export async function getDocumentById(
  teacherId: string,
  documentId: string
): Promise<StudyDocument | null> {
  const row = await queryOne<Record<string, unknown>>(
    `SELECT d.*,
            (SELECT COUNT(*)::int FROM document_chunks dc WHERE dc.document_id = d.id AND dc.embedding_json IS NOT NULL) as embedded_chunk_count
     FROM documents d
     WHERE d.id = $1 AND d.teacher_id = $2`,
    [documentId, teacherId]
  );
  return row ? mapDocumentRow(row) : null;
}

export async function getChunksForDocuments(
  teacherId: string,
  documentIds?: string[],
  options?: { includeEmbeddings?: boolean }
): Promise<Array<DocumentChunk & { documentTitle: string }>> {
  const includeEmbeddings = options?.includeEmbeddings !== false;
  const hasDocFilter = Boolean(documentIds && documentIds.length > 0);
  const baseWhere = hasDocFilter
    ? "dc.teacher_id = $1 AND dc.document_id = ANY($2::text[]) AND d.status = 'Processed'"
    : "dc.teacher_id = $1 AND d.status = 'Processed'";
  const baseParams: unknown[] = hasDocFilter ? [teacherId, documentIds] : [teacherId];

  const selectColumns = includeEmbeddings
    ? "dc.id, dc.document_id, dc.teacher_id, dc.chunk_index, dc.content, dc.unit_hint, dc.token_count, dc.keywords_json, dc.embedding_json, d.title as document_title"
    : "dc.id, dc.document_id, dc.teacher_id, dc.chunk_index, dc.content, dc.unit_hint, dc.token_count, dc.keywords_json, (dc.embedding_json IS NOT NULL) as has_embedding, d.title as document_title";

  let rows: Record<string, unknown>[] = [];

  if (!includeEmbeddings) {
    rows = await query<Record<string, unknown>>(
      `SELECT ${selectColumns}
       FROM document_chunks dc
       JOIN documents d ON d.id = dc.document_id
       WHERE ${baseWhere}
       ORDER BY dc.document_id, dc.chunk_index, dc.id`,
      baseParams
    );
  } else {
    // Paginate vector payloads so a single Neon HTTP response never exceeds socket/timeout limits.
    const countRows = await query<{ total: number | string }>(
      `SELECT COUNT(*)::int as total
       FROM document_chunks dc
       JOIN documents d ON d.id = dc.document_id
       WHERE ${baseWhere}`,
      baseParams
    );
    const total = Number(countRows[0]?.total ?? 0);
    if (total === 0) {
      return [];
    }

    const PAGE_SIZE = 40;
    const offsets: number[] = [];
    for (let offset = 0; offset < total; offset += PAGE_SIZE) {
      offsets.push(offset);
    }

    const CONCURRENCY = 2;
    for (let i = 0; i < offsets.length; i += CONCURRENCY) {
      const slice = offsets.slice(i, i + CONCURRENCY);
      const batch = await Promise.all(
        slice.map((offset) => {
          const limitIdx = baseParams.length + 1;
          const offsetIdx = baseParams.length + 2;
          return query<Record<string, unknown>>(
            `SELECT ${selectColumns}
             FROM document_chunks dc
             JOIN documents d ON d.id = dc.document_id
             WHERE ${baseWhere}
             ORDER BY dc.document_id, dc.chunk_index, dc.id
             LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
            [...baseParams, PAGE_SIZE, offset]
          );
        })
      );
      for (const pageRows of batch) {
        rows.push(...pageRows);
      }
    }
  }

  return rows.map((r) => ({
    id: String(r.id),
    documentId: String(r.document_id),
    teacherId: String(r.teacher_id),
    chunkIndex: Number(r.chunk_index),
    content: String(r.content),
    unitHint: r.unit_hint ? String(r.unit_hint) : null,
    tokenCount: Number(r.token_count),
    embedding: includeEmbeddings
      ? r.embedding_json
        ? JSON.parse(String(r.embedding_json))
        : null
      : r.has_embedding
        ? [1]
        : null,
    keywords: JSON.parse(String(r.keywords_json || "[]")),
    documentTitle: String(r.document_title),
  }));
}

export async function listQuestionPapers(
  teacherId: string
): Promise<QuestionPaperRecord[]> {
  const rows = await query<Record<string, unknown>>(
    `SELECT * FROM question_papers WHERE teacher_id = $1 ORDER BY updated_at DESC`,
    [teacherId]
  );
  return rows.map(mapPaperRow);
}

export async function getQuestionPaperById(
  teacherId: string,
  paperId: string
): Promise<QuestionPaperRecord | null> {
  const row = await queryOne<Record<string, unknown>>(
    `SELECT * FROM question_papers WHERE id = $1 AND teacher_id = $2`,
    [paperId, teacherId]
  );
  return row ? mapPaperRow(row) : null;
}

export async function saveQuestionPaperUpdate(params: {
  teacherId: string;
  paperId: string;
  paper: QuestionPaperContent;
  config?: QuestionPaperConfig;
  status?: PaperStatus;
  title?: string;
  setLabel?: string;
  precomputedValidation?: ValidationReport;
}): Promise<QuestionPaperRecord | null> {
  const existing = await getQuestionPaperById(params.teacherId, params.paperId);
  if (!existing) return null;

  const nextConfig = params.config || existing.config;
  const nextPaper = params.paper;
  const nextValidation =
    params.precomputedValidation ||
    (await validateQuestionPaperSemantic(nextPaper, nextConfig));
  const nextStatus: PaperStatus = params.status || existing.status;
  const nextTitle =
    params.title ?? existing.title ?? `${nextPaper.header.subject} — ${nextPaper.header.examName}`;
  const nextSet = params.setLabel || nextPaper.header.setLabel || existing.setLabel;
  const now = new Date().toISOString();

  await execute(
    `UPDATE question_papers
     SET title = $1, subject = $2, exam_name = $3, institution_name = $4,
         total_marks = $5, duration_minutes = $6, status = $7, set_label = $8,
         config_json = $9, paper_json = $10, validation_json = $11, updated_at = $12
     WHERE id = $13 AND teacher_id = $14`,
    [
      nextTitle,
      nextPaper.header.subject,
      nextPaper.header.examName,
      nextPaper.header.institutionName,
      nextConfig.totalMarks,
      nextPaper.header.durationMinutes,
      nextStatus,
      nextSet,
      JSON.stringify(nextConfig),
      JSON.stringify(nextPaper),
      JSON.stringify(nextValidation),
      now,
      params.paperId,
      params.teacherId,
    ]
  );

  return getQuestionPaperById(params.teacherId, params.paperId);
}

export async function listChatMessages(
  teacherId: string,
  paperId: string
): Promise<ChatMessageRecord[]> {
  const rows = await query<Record<string, unknown>>(
    `SELECT * FROM chat_messages WHERE paper_id = $1 AND teacher_id = $2 ORDER BY created_at ASC`,
    [paperId, teacherId]
  );

  return rows.map((r) => ({
    id: String(r.id),
    paperId: String(r.paper_id),
    teacherId: String(r.teacher_id),
    role: r.role as ChatMessageRecord["role"],
    content: String(r.content),
    appliedSummary: r.applied_summary ? String(r.applied_summary) : null,
    createdAt: String(r.created_at),
  }));
}

export async function addChatMessage(params: {
  paperId: string;
  teacherId: string;
  role: "user" | "assistant" | "system";
  content: string;
  appliedSummary?: string | null;
}): Promise<ChatMessageRecord> {
  const id = `msg-${crypto.randomUUID().slice(0, 8)}`;
  const createdAt = new Date().toISOString();

  await execute(
    `INSERT INTO chat_messages (id, paper_id, teacher_id, role, content, applied_summary, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      id,
      params.paperId,
      params.teacherId,
      params.role,
      params.content,
      params.appliedSummary ?? null,
      createdAt,
    ]
  );

  return {
    id,
    paperId: params.paperId,
    teacherId: params.teacherId,
    role: params.role,
    content: params.content,
    appliedSummary: params.appliedSummary ?? null,
    createdAt,
  };
}

export async function listActivityLogs(
  teacherId: string,
  limit = 10
): Promise<ActivityLogRecord[]> {
  const rows = await query<Record<string, unknown>>(
    `SELECT * FROM activity_logs WHERE teacher_id = $1 ORDER BY created_at DESC LIMIT $2`,
    [teacherId, limit]
  );

  return rows.map((r) => ({
    id: String(r.id),
    teacherId: String(r.teacher_id),
    action: String(r.action),
    entityType: r.entity_type as ActivityLogRecord["entityType"],
    entityId: String(r.entity_id),
    summary: String(r.summary),
    createdAt: String(r.created_at),
  }));
}

export function maskApiKey(key: string | null | undefined): string | null {
  const trimmed = key?.trim();
  if (!trimmed) return null;
  if (trimmed.length <= 10) return "••••••••";
  return `${trimmed.slice(0, 6)}••••••••${trimmed.slice(-4)}`;
}

export async function getTeacherGeminiKey(
  teacherId: string
): Promise<string | null> {
  const row = await queryOne<{ gemini_api_key?: string | null }>(
    "SELECT gemini_api_key FROM teachers WHERE id = $1",
    [teacherId]
  );
  return row?.gemini_api_key?.trim() || null;
}

export async function setTeacherGeminiKey(
  teacherId: string,
  apiKey: string | null
): Promise<void> {
  await execute(
    "UPDATE teachers SET gemini_api_key = $1, updated_at = $2 WHERE id = $3",
    [apiKey ? apiKey.trim() : null, new Date().toISOString(), teacherId]
  );
}

export async function updateTeacherProfile(
  teacherId: string,
  updates: Partial<TeacherProfile>
): Promise<TeacherProfile> {
  const row = await queryOne<Record<string, unknown>>(
    "SELECT * FROM teachers WHERE id = $1",
    [teacherId]
  );
  if (!row) {
    throw new Error("Teacher profile not found.");
  }

  const existingPrefs = JSON.parse(String(row.preferences_json));
  const nextPrefs = {
    ...existingPrefs,
    ...(updates.preferences || {}),
  };

  let nextEmail = String(row.email);
  if (typeof updates.email === "string" && updates.email.trim()) {
    const normalized = normalizeEmail(updates.email);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      throw new Error("Please enter a valid email address.");
    }
    const collision = await queryOne<{ id: string }>(
      "SELECT id FROM teachers WHERE LOWER(email) = LOWER($1) AND id <> $2",
      [normalized, teacherId]
    );
    if (collision) {
      throw new Error("Another account already uses this email address.");
    }
    nextEmail = normalized;
  }

  const now = new Date().toISOString();

  await execute(
    `UPDATE teachers
     SET name = $1, email = $2, institution = $3, department = $4, designation = $5,
         default_instructions = $6, preferences_json = $7, updated_at = $8
     WHERE id = $9`,
    [
      updates.name ?? String(row.name),
      nextEmail,
      updates.institution ?? String(row.institution),
      updates.department ?? String(row.department),
      updates.designation ?? String(row.designation),
      updates.defaultInstructions ?? String(row.default_instructions),
      JSON.stringify(nextPrefs),
      now,
      teacherId,
    ]
  );

  const updated = (await queryOne<Record<string, unknown>>(
    "SELECT * FROM teachers WHERE id = $1",
    [teacherId]
  ))!;

  const rawUserKey = updated.gemini_api_key
    ? String(updated.gemini_api_key).trim()
    : null;

  return {
    id: String(updated.id),
    name: String(updated.name),
    email: String(updated.email),
    institution: String(updated.institution),
    department: String(updated.department),
    designation: String(updated.designation),
    defaultInstructions: String(updated.default_instructions),
    preferences: JSON.parse(String(updated.preferences_json)),
    hasCustomGeminiKey: Boolean(rawUserKey),
    maskedGeminiKey: maskApiKey(rawUserKey),
    createdAt: String(updated.created_at),
    updatedAt: String(updated.updated_at),
  };
}
