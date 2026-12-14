import crypto from "node:crypto";
import { getDb } from "./db";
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
import { validateQuestionPaper } from "./validator";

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

export function logActivity(params: {
  teacherId: string;
  action: string;
  entityType: "document" | "paper" | "profile";
  entityId: string;
  summary: string;
}) {
  const db = getDb();
  db.prepare(`
    INSERT INTO activity_logs (id, teacher_id, action, entity_type, entity_id, summary, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    `act-${crypto.randomUUID().slice(0, 8)}`,
    params.teacherId,
    params.action,
    params.entityType,
    params.entityId,
    params.summary,
    new Date().toISOString()
  );
}

export function listDocuments(teacherId: string): StudyDocument[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT d.*,
              (SELECT COUNT(*) FROM document_chunks dc WHERE dc.document_id = d.id AND dc.embedding_json IS NOT NULL) as embedded_chunk_count
       FROM documents d
       WHERE d.teacher_id = ?
       ORDER BY d.created_at DESC`
    )
    .all(teacherId) as Record<string, unknown>[];
  return rows.map((r) => ({
    ...mapDocumentRow(r),
    embeddedChunkCount: Number(r.embedded_chunk_count || 0),
  }));
}

export function getDocumentById(
  teacherId: string,
  documentId: string
): StudyDocument | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT d.*,
              (SELECT COUNT(*) FROM document_chunks dc WHERE dc.document_id = d.id AND dc.embedding_json IS NOT NULL) as embedded_chunk_count
       FROM documents d
       WHERE d.id = ? AND d.teacher_id = ?`
    )
    .get(documentId, teacherId) as Record<string, unknown> | undefined;
  return row
    ? {
        ...mapDocumentRow(row),
        embeddedChunkCount: Number(row.embedded_chunk_count || 0),
      }
    : null;
}

export function getChunksForDocuments(
  teacherId: string,
  documentIds?: string[]
): Array<DocumentChunk & { documentTitle: string }> {
  const db = getDb();
  let rows: Record<string, unknown>[];

  if (documentIds && documentIds.length > 0) {
    const placeholders = documentIds.map(() => "?").join(", ");
    rows = db
      .prepare(
        `SELECT dc.*, d.title as document_title
         FROM document_chunks dc
         JOIN documents d ON d.id = dc.document_id
         WHERE dc.teacher_id = ? AND dc.document_id IN (${placeholders}) AND d.status = 'Processed'
         ORDER BY dc.document_id, dc.chunk_index`
      )
      .all(teacherId, ...documentIds) as Record<string, unknown>[];
  } else {
    rows = db
      .prepare(
        `SELECT dc.*, d.title as document_title
         FROM document_chunks dc
         JOIN documents d ON d.id = dc.document_id
         WHERE dc.teacher_id = ? AND d.status = 'Processed'
         ORDER BY dc.document_id, dc.chunk_index`
      )
      .all(teacherId) as Record<string, unknown>[];
  }

  return rows.map((r) => ({
    id: String(r.id),
    documentId: String(r.document_id),
    teacherId: String(r.teacher_id),
    chunkIndex: Number(r.chunk_index),
    content: String(r.content),
    unitHint: r.unit_hint ? String(r.unit_hint) : null,
    tokenCount: Number(r.token_count),
    embedding: r.embedding_json ? JSON.parse(String(r.embedding_json)) : null,
    keywords: JSON.parse(String(r.keywords_json || "[]")),
    documentTitle: String(r.document_title),
  }));
}

export function listQuestionPapers(teacherId: string): QuestionPaperRecord[] {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM question_papers WHERE teacher_id = ? ORDER BY updated_at DESC")
    .all(teacherId) as Record<string, unknown>[];
  return rows.map(mapPaperRow);
}

export function getQuestionPaperById(
  teacherId: string,
  paperId: string
): QuestionPaperRecord | null {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM question_papers WHERE id = ? AND teacher_id = ?")
    .get(paperId, teacherId) as Record<string, unknown> | undefined;
  return row ? mapPaperRow(row) : null;
}

export function saveQuestionPaperUpdate(params: {
  teacherId: string;
  paperId: string;
  paper: QuestionPaperContent;
  config?: QuestionPaperConfig;
  status?: PaperStatus;
  title?: string;
  setLabel?: string;
}): QuestionPaperRecord | null {
  const existing = getQuestionPaperById(params.teacherId, params.paperId);
  if (!existing) return null;

  const nextConfig = params.config || existing.config;
  const nextPaper = params.paper;
  const nextValidation = validateQuestionPaper(nextPaper, nextConfig);
  const nextStatus: PaperStatus = params.status || existing.status;
  const nextTitle = params.title || nextPaper.header.subject + " — " + nextPaper.header.examName;
  const nextSet = params.setLabel || nextPaper.header.setLabel || existing.setLabel;
  const now = new Date().toISOString();

  const db = getDb();
  db.prepare(`
    UPDATE question_papers
    SET title = ?, subject = ?, exam_name = ?, institution_name = ?,
        total_marks = ?, duration_minutes = ?, status = ?, set_label = ?,
        config_json = ?, paper_json = ?, validation_json = ?, updated_at = ?
    WHERE id = ? AND teacher_id = ?
  `).run(
    params.title ?? existing.title ?? nextTitle,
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
    params.teacherId
  );

  return getQuestionPaperById(params.teacherId, params.paperId);
}

export function listChatMessages(
  teacherId: string,
  paperId: string
): ChatMessageRecord[] {
  const db = getDb();
  const rows = db
    .prepare(
      "SELECT * FROM chat_messages WHERE paper_id = ? AND teacher_id = ? ORDER BY created_at ASC"
    )
    .all(paperId, teacherId) as Record<string, unknown>[];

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

export function addChatMessage(params: {
  paperId: string;
  teacherId: string;
  role: "user" | "assistant" | "system";
  content: string;
  appliedSummary?: string | null;
}): ChatMessageRecord {
  const db = getDb();
  const id = `msg-${crypto.randomUUID().slice(0, 8)}`;
  const createdAt = new Date().toISOString();

  db.prepare(`
    INSERT INTO chat_messages (id, paper_id, teacher_id, role, content, applied_summary, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    params.paperId,
    params.teacherId,
    params.role,
    params.content,
    params.appliedSummary ?? null,
    createdAt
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

export function listActivityLogs(
  teacherId: string,
  limit = 10
): ActivityLogRecord[] {
  const db = getDb();
  const rows = db
    .prepare(
      "SELECT * FROM activity_logs WHERE teacher_id = ? ORDER BY created_at DESC LIMIT ?"
    )
    .all(teacherId, limit) as Record<string, unknown>[];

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

export function getTeacherGeminiKey(teacherId: string): string | null {
  const db = getDb();
  const row = db
    .prepare("SELECT gemini_api_key FROM teachers WHERE id = ?")
    .get(teacherId) as { gemini_api_key?: string | null } | undefined;
  return row?.gemini_api_key?.trim() || null;
}

export function setTeacherGeminiKey(
  teacherId: string,
  apiKey: string | null
): void {
  const db = getDb();
  db.prepare(
    "UPDATE teachers SET gemini_api_key = ?, updated_at = ? WHERE id = ?"
  ).run(apiKey ? apiKey.trim() : null, new Date().toISOString(), teacherId);
}

export function updateTeacherProfile(
  teacherId: string,
  updates: Partial<TeacherProfile>
): TeacherProfile {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM teachers WHERE id = ?")
    .get(teacherId) as Record<string, unknown>;

  const existingPrefs = JSON.parse(String(row.preferences_json));
  const nextPrefs = {
    ...existingPrefs,
    ...(updates.preferences || {}),
  };
  const now = new Date().toISOString();

  db.prepare(`
    UPDATE teachers
    SET name = ?, email = ?, institution = ?, department = ?, designation = ?,
        default_instructions = ?, preferences_json = ?, updated_at = ?
    WHERE id = ?
  `).run(
    updates.name ?? String(row.name),
    updates.email ?? String(row.email),
    updates.institution ?? String(row.institution),
    updates.department ?? String(row.department),
    updates.designation ?? String(row.designation),
    updates.defaultInstructions ?? String(row.default_instructions),
    JSON.stringify(nextPrefs),
    now,
    teacherId
  );

  const updated = db
    .prepare("SELECT * FROM teachers WHERE id = ?")
    .get(teacherId) as Record<string, unknown>;

  return {
    id: String(updated.id),
    name: String(updated.name),
    email: String(updated.email),
    institution: String(updated.institution),
    department: String(updated.department),
    designation: String(updated.designation),
    defaultInstructions: String(updated.default_instructions),
    preferences: JSON.parse(String(updated.preferences_json)),
    createdAt: String(updated.created_at),
    updatedAt: String(updated.updated_at),
  };
}
