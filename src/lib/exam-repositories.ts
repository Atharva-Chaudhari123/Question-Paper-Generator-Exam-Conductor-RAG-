import crypto from "node:crypto";
import { execute, query, queryOne, runInTransaction } from "./db";
import { getQuestionPaperById, logActivity } from "./repositories";
import {
  AttemptStatus,
  CameraStatus,
  ExamAttemptRecord,
  ExamEvaluationStatus,
  ExamEventRecord,
  ExaminationRecord,
  ExamQuestionSnapshot,
  ExamResponseRecord,
  ExamStatus,
  PaperSection,
  QuestionItem,
  StudentExamPaperView,
  ViolationPolicy,
} from "./types";

export const MIN_LOGIN_WINDOW_MINUTES = 5;
export const MAX_LOGIN_WINDOW_MINUTES = 12 * 60; // 720 minutes (12 hours)

export function generateSecureExamToken(): string {
  return crypto.randomBytes(24).toString("base64url");
}

export function clampLoginWindowMinutes(minutes: number): number {
  const n = Math.round(Number(minutes) || 15);
  return Math.max(MIN_LOGIN_WINDOW_MINUTES, Math.min(MAX_LOGIN_WINDOW_MINUTES, n));
}

export function computeLoginDeadline(
  scheduledStartAt: string,
  loginWindowMinutes: number
): string {
  const startMs = Date.parse(scheduledStartAt);
  const clamped = clampLoginWindowMinutes(loginWindowMinutes);
  return new Date(startMs + clamped * 60_000).toISOString();
}

export function computeEffectiveExamStatus(
  exam: Pick<
    ExaminationRecord,
    "status" | "scheduledStartAt" | "loginDeadlineAt" | "durationMinutes"
  >,
  nowMs = Date.now()
): ExamStatus {
  if (
    exam.status === "Draft" ||
    exam.status === "Cancelled" ||
    exam.status === "Completed" ||
    exam.status === "Evaluation Pending" ||
    exam.status === "Evaluated" ||
    exam.status === "Results Published"
  ) {
    return exam.status;
  }

  const startMs = Date.parse(exam.scheduledStartAt);
  const maxPossibleEndMs =
    Date.parse(exam.loginDeadlineAt) + exam.durationMinutes * 60_000;

  if (Number.isFinite(startMs) && nowMs < startMs) {
    return "Scheduled";
  }
  if (Number.isFinite(maxPossibleEndMs) && nowMs > maxPossibleEndMs) {
    return "Completed";
  }
  return "Live";
}

function mapExamRow(row: Record<string, unknown>): ExaminationRecord {
  const scheduledStartAt = String(row.scheduled_start_at);
  const loginWindowMinutes = Number(row.login_window_minutes);
  const loginDeadlineAt = String(row.login_deadline_at);
  const durationMinutes = Number(row.duration_minutes);
  const status = row.status as ExamStatus;

  const base: ExaminationRecord = {
    id: String(row.id),
    teacherId: String(row.teacher_id),
    paperId: row.paper_id ? String(row.paper_id) : null,
    accessToken: String(row.access_token),
    title: String(row.title),
    subject: String(row.subject),
    className: String(row.class_name || ""),
    semester: String(row.semester || ""),
    batch: String(row.batch || ""),
    scheduledStartAt,
    durationMinutes,
    loginWindowMinutes,
    loginDeadlineAt,
    maxMarks: Number(row.max_marks),
    cameraRequired: Boolean(row.camera_required),
    allowCopyPaste: Boolean(row.allow_copy_paste),
    maxViolations: Number(row.max_violations ?? 3),
    violationPolicy: (row.violation_policy as ViolationPolicy) || "auto_submit",
    negativeMarkingRatio: Number(row.negative_marking_ratio ?? 0),
    instructions: JSON.parse(String(row.instructions_json || "[]")),
    status,
    effectiveStatus: status,
    publishedAt: row.published_at ? String(row.published_at) : null,
    resultsPublishedAt: row.results_published_at
      ? String(row.results_published_at)
      : null,
    attemptCount:
      row.attempt_count !== undefined ? Number(row.attempt_count) : undefined,
    submittedCount:
      row.submitted_count !== undefined ? Number(row.submitted_count) : undefined,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };

  base.effectiveStatus = computeEffectiveExamStatus(base);
  return base;
}

function mapSnapshotRow(row: Record<string, unknown>): ExamQuestionSnapshot {
  return {
    id: String(row.id),
    examId: String(row.exam_id),
    sourcePaperId: row.source_paper_id ? String(row.source_paper_id) : null,
    institutionName: String(row.institution_name),
    examName: String(row.exam_name),
    subject: String(row.subject),
    setLabel: String(row.set_label || "Set A"),
    header: JSON.parse(String(row.header_json)),
    generalInstructions: JSON.parse(
      String(row.general_instructions_json || "[]")
    ),
    sections: JSON.parse(String(row.sections_json || "[]")),
    createdAt: String(row.created_at),
  };
}

function mapAttemptRow(row: Record<string, unknown>): ExamAttemptRecord {
  return {
    id: String(row.id),
    examId: String(row.exam_id),
    studentName: String(row.student_name),
    rollNumber: String(row.roll_number),
    phoneNumber: String(row.phone_number),
    status: row.status as AttemptStatus,
    startedAt: row.started_at ? String(row.started_at) : null,
    expiresAt: row.expires_at ? String(row.expires_at) : null,
    submittedAt: row.submitted_at ? String(row.submitted_at) : null,
    lastHeartbeatAt: row.last_heartbeat_at
      ? String(row.last_heartbeat_at)
      : null,
    cameraStatus: (row.camera_status as CameraStatus) || "Not Required",
    violationCount: Number(row.violation_count ?? 0),
    mcqScore: Number(row.mcq_score ?? 0),
    descriptiveScore: Number(row.descriptive_score ?? 0),
    totalScore: Number(row.total_score ?? 0),
    evaluationStatus:
      (row.evaluation_status as ExamEvaluationStatus) || "Pending",
    terminationReason: row.termination_reason
      ? String(row.termination_reason)
      : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapResponseRow(row: Record<string, unknown>): ExamResponseRecord {
  return {
    id: String(row.id),
    attemptId: String(row.attempt_id),
    examId: String(row.exam_id),
    questionId: String(row.question_id),
    questionType: row.question_type as ExamResponseRecord["questionType"],
    selectedOption:
      row.selected_option !== null && row.selected_option !== undefined
        ? String(row.selected_option)
        : null,
    writtenAnswer:
      row.written_answer !== null && row.written_answer !== undefined
        ? String(row.written_answer)
        : null,
    maxMarks: Number(row.max_marks ?? 0),
    autoMcqMarks:
      row.auto_mcq_marks !== null && row.auto_mcq_marks !== undefined
        ? Number(row.auto_mcq_marks)
        : null,
    awardedMarks:
      row.awarded_marks !== null && row.awarded_marks !== undefined
        ? Number(row.awarded_marks)
        : null,
    teacherFeedback:
      row.teacher_feedback !== null && row.teacher_feedback !== undefined
        ? String(row.teacher_feedback)
        : null,
    updatedAt: String(row.updated_at),
  };
}

/**
 * Strips all answer keys, marking guidance, source refs, and taxonomy metadata
 * before sending question payloads to student clients.
 */
export function toStudentSanitizedPaper(
  snapshot: ExamQuestionSnapshot
): StudentExamPaperView {
  return {
    institutionName: snapshot.institutionName,
    examName: snapshot.examName,
    subject: snapshot.subject,
    setLabel: snapshot.setLabel,
    generalInstructions: snapshot.generalInstructions,
    sections: snapshot.sections.map((sec) => ({
      id: sec.id,
      title: sec.title,
      description: sec.description,
      questionType: sec.questionType,
      marksPerQuestion: sec.marksPerQuestion,
      questions: sec.questions.map((q) => ({
        id: q.id,
        questionNumber: q.questionNumber,
        text: q.text,
        type: q.type,
        marks: q.marks,
        unitOrTopic: q.unitOrTopic,
        orWithPrevious: q.orWithPrevious,
        options: q.type === "MCQ" ? q.options || [] : undefined,
      })),
    })),
  };
}

function flattenSnapshotQuestions(sections: PaperSection[]): QuestionItem[] {
  const items: QuestionItem[] = [];
  for (const sec of sections) {
    for (const q of sec.questions) {
      items.push(q);
    }
  }
  return items;
}

function normalizeText(value: string | null | undefined): string {
  return (value || "")
    .trim()
    .replace(/^\([a-dA-D]\)\s*/, "")
    .replace(/^[a-dA-D][).:\-]\s*/, "")
    .trim()
    .toLowerCase();
}

function resolveOptionIndex(
  raw: string | null | undefined,
  options: string[] = []
): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const letterMatch = trimmed.match(/^\(?([a-dA-D])\)?(?:[).:\s]|$)/);
  if (letterMatch) {
    const idx = letterMatch[1].toLowerCase().charCodeAt(0) - 97;
    if (idx >= 0 && idx < options.length) return idx;
  }
  const normalizedRaw = normalizeText(trimmed);
  const idx = options.findIndex((opt) => normalizeText(opt) === normalizedRaw);
  return idx >= 0 ? idx : null;
}

export function isMcqChoiceCorrect(
  selectedOption: string | null | undefined,
  question: QuestionItem
): boolean {
  if (!selectedOption || !selectedOption.trim()) return false;
  if (!question.correctAnswer || !question.correctAnswer.trim()) return false;

  const opts = question.options || [];
  const selectedIdx = resolveOptionIndex(selectedOption, opts);
  const correctIdx = resolveOptionIndex(question.correctAnswer, opts);
  if (selectedIdx !== null && correctIdx !== null) {
    return selectedIdx === correctIdx;
  }
  return normalizeText(selectedOption) === normalizeText(question.correctAnswer);
}

export async function createExamination(params: {
  teacherId: string;
  paperId: string;
  title: string;
  subject?: string;
  className?: string;
  semester?: string;
  batch?: string;
  scheduledStartAt: string;
  durationMinutes: number;
  loginWindowMinutes: number;
  cameraRequired: boolean;
  allowCopyPaste?: boolean;
  maxViolations?: number;
  violationPolicy?: ViolationPolicy;
  negativeMarkingRatio?: number;
  instructions?: string[];
  publishImmediately?: boolean;
}): Promise<{ exam: ExaminationRecord; snapshot: ExamQuestionSnapshot }> {
  const sourcePaper = await getQuestionPaperById(params.teacherId, params.paperId);
  if (!sourcePaper) {
    throw new Error("Selected question paper was not found.");
  }

  const startMs = Date.parse(params.scheduledStartAt);
  if (!Number.isFinite(startMs)) {
    throw new Error("Valid scheduled start date and time is required.");
  }

  const durationMinutes = Math.max(
    5,
    Math.min(360, Math.round(Number(params.durationMinutes) || sourcePaper.durationMinutes || 60))
  );
  const loginWindowMinutes = clampLoginWindowMinutes(params.loginWindowMinutes);
  const scheduledStartIso = new Date(startMs).toISOString();
  const loginDeadlineAt = computeLoginDeadline(scheduledStartIso, loginWindowMinutes);

  const snapshotQuestions = flattenSnapshotQuestions(sourcePaper.paper.sections);
  const computedMaxMarks =
    snapshotQuestions.reduce((sum, q) => sum + (Number(q.marks) || 0), 0) ||
    sourcePaper.totalMarks;

  const examId = `exam-${crypto.randomUUID().slice(0, 8)}`;
  const snapshotId = `snap-${crypto.randomUUID().slice(0, 8)}`;
  const accessToken = generateSecureExamToken();
  const now = new Date().toISOString();
  const status: ExamStatus = params.publishImmediately ? "Scheduled" : "Draft";
  const publishedAt = params.publishImmediately ? now : null;

  const instructions =
    params.instructions && params.instructions.length > 0
      ? params.instructions.map((s) => s.trim()).filter(Boolean)
      : sourcePaper.paper.generalInstructions || [];

  const maxViolations = Math.max(
    1,
    Math.min(10, Math.round(Number(params.maxViolations) || 3))
  );
  const negativeMarkingRatio = Math.max(
    0,
    Math.min(1, Number(params.negativeMarkingRatio) || 0)
  );
  const violationPolicy: ViolationPolicy =
    params.violationPolicy === "terminate" ? "terminate" : "auto_submit";

  const clonedSections: PaperSection[] = JSON.parse(
    JSON.stringify(sourcePaper.paper.sections)
  );
  const clonedHeader = JSON.parse(JSON.stringify(sourcePaper.paper.header));

  await runInTransaction([
    {
      text: `INSERT INTO examinations (
        id, teacher_id, paper_id, access_token, title, subject,
        class_name, semester, batch, scheduled_start_at, duration_minutes,
        login_window_minutes, login_deadline_at, max_marks,
        camera_required, allow_copy_paste, max_violations, violation_policy,
        negative_marking_ratio, instructions_json, status, published_at,
        results_published_at, created_at, updated_at
      ) VALUES (
        $1, $2, $3, $4, $5, $6,
        $7, $8, $9, $10, $11,
        $12, $13, $14,
        $15, $16, $17, $18,
        $19, $20, $21, $22,
        $23, $24, $25
      )`,
      params: [
        examId,
        params.teacherId,
        sourcePaper.id,
        accessToken,
        params.title.trim() || `${sourcePaper.title} — Online Exam`,
        params.subject?.trim() || sourcePaper.subject,
        params.className?.trim() || sourcePaper.config.className || "",
        params.semester?.trim() || sourcePaper.config.semester || "",
        params.batch?.trim() || "",
        scheduledStartIso,
        durationMinutes,
        loginWindowMinutes,
        loginDeadlineAt,
        computedMaxMarks,
        Boolean(params.cameraRequired),
        Boolean(params.allowCopyPaste),
        maxViolations,
        violationPolicy,
        negativeMarkingRatio,
        JSON.stringify(instructions),
        status,
        publishedAt,
        null,
        now,
        now,
      ],
    },
    {
      text: `INSERT INTO exam_question_snapshots (
        id, exam_id, source_paper_id, institution_name, exam_name,
        subject, set_label, header_json, general_instructions_json,
        sections_json, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      params: [
        snapshotId,
        examId,
        sourcePaper.id,
        sourcePaper.institutionName || sourcePaper.paper.header.institutionName,
        sourcePaper.examName || sourcePaper.paper.header.examName,
        params.subject?.trim() || sourcePaper.subject,
        sourcePaper.setLabel || "Set A",
        JSON.stringify(clonedHeader),
        JSON.stringify(instructions),
        JSON.stringify(clonedSections),
        now,
      ],
    },
  ]);

  await logActivity({
    teacherId: params.teacherId,
    action: params.publishImmediately ? "exam_published" : "exam_created",
    entityType: "exam",
    entityId: examId,
    summary: `${params.publishImmediately ? "Published" : "Created draft"} exam "${params.title.trim() || sourcePaper.title}"`,
  });

  const exam = (await getExaminationById(params.teacherId, examId))!;
  const snapshot = (await getExamSnapshot(examId))!;
  return { exam, snapshot };
}

export async function listExaminations(
  teacherId: string
): Promise<ExaminationRecord[]> {
  const rows = await query<Record<string, unknown>>(
    `SELECT e.*,
            COALESCE(stats.attempt_count, 0) AS attempt_count,
            COALESCE(stats.submitted_count, 0) AS submitted_count
     FROM examinations e
     LEFT JOIN (
       SELECT exam_id,
              COUNT(*)::int AS attempt_count,
              COUNT(*) FILTER (WHERE status IN ('Submitted', 'Auto-Submitted', 'Terminated'))::int AS submitted_count
       FROM exam_attempts
       GROUP BY exam_id
     ) stats ON stats.exam_id = e.id
     WHERE e.teacher_id = $1
     ORDER BY e.created_at DESC`,
    [teacherId]
  );

  return rows.map(mapExamRow);
}

export async function getExaminationById(
  teacherId: string,
  examId: string
): Promise<ExaminationRecord | null> {
  const row = await queryOne<Record<string, unknown>>(
    `SELECT e.*,
            (SELECT COUNT(*)::int FROM exam_attempts ea WHERE ea.exam_id = e.id) AS attempt_count,
            (SELECT COUNT(*)::int FROM exam_attempts ea WHERE ea.exam_id = e.id AND ea.status IN ('Submitted', 'Auto-Submitted', 'Terminated')) AS submitted_count
     FROM examinations e
     WHERE e.id = $1 AND e.teacher_id = $2`,
    [examId, teacherId]
  );
  return row ? mapExamRow(row) : null;
}

export async function getExaminationByToken(
  accessToken: string
): Promise<ExaminationRecord | null> {
  const row = await queryOne<Record<string, unknown>>(
    `SELECT * FROM examinations WHERE access_token = $1`,
    [accessToken.trim()]
  );
  return row ? mapExamRow(row) : null;
}

export async function getExamSnapshot(
  examId: string
): Promise<ExamQuestionSnapshot | null> {
  const row = await queryOne<Record<string, unknown>>(
    `SELECT * FROM exam_question_snapshots WHERE exam_id = $1`,
    [examId]
  );
  return row ? mapSnapshotRow(row) : null;
}

export async function updateExaminationAction(params: {
  teacherId: string;
  examId: string;
  action?: "publish" | "cancel" | "update";
  title?: string;
  className?: string;
  semester?: string;
  batch?: string;
  scheduledStartAt?: string;
  durationMinutes?: number;
  loginWindowMinutes?: number;
  cameraRequired?: boolean;
  allowCopyPaste?: boolean;
  maxViolations?: number;
  violationPolicy?: ViolationPolicy;
  negativeMarkingRatio?: number;
  instructions?: string[];
}): Promise<ExaminationRecord | null> {
  const existing = await getExaminationById(params.teacherId, params.examId);
  if (!existing) return null;

  const now = new Date().toISOString();

  if (params.action === "cancel") {
    if (existing.status === "Results Published") {
      throw new Error("Cannot cancel an examination whose results are already published.");
    }
    await execute(
      `UPDATE examinations SET status = 'Cancelled', updated_at = $1 WHERE id = $2 AND teacher_id = $3`,
      [now, params.examId, params.teacherId]
    );
    await logActivity({
      teacherId: params.teacherId,
      action: "exam_cancelled",
      entityType: "exam",
      entityId: params.examId,
      summary: `Cancelled examination "${existing.title}"`,
    });
    return getExaminationById(params.teacherId, params.examId);
  }

  if (params.action === "publish") {
    if (existing.status === "Cancelled") {
      throw new Error("Cancelled examinations cannot be published.");
    }
    const nextStatus: ExamStatus =
      existing.status === "Draft" ? "Scheduled" : existing.status;
    await execute(
      `UPDATE examinations
       SET status = $1, published_at = COALESCE(published_at, $2), updated_at = $2
       WHERE id = $3 AND teacher_id = $4`,
      [nextStatus, now, params.examId, params.teacherId]
    );
    await logActivity({
      teacherId: params.teacherId,
      action: "exam_published",
      entityType: "exam",
      entityId: params.examId,
      summary: `Published examination "${existing.title}"`,
    });
    return getExaminationById(params.teacherId, params.examId);
  }

  // Configuration updates allowed on Draft or Scheduled (before attempts exist)
  if ((existing.attemptCount || 0) > 0 && params.durationMinutes !== undefined) {
    throw new Error("Cannot modify exam duration after students have already entered.");
  }

  const nextStartIso = params.scheduledStartAt
    ? new Date(Date.parse(params.scheduledStartAt)).toISOString()
    : existing.scheduledStartAt;
  const nextWindow =
    params.loginWindowMinutes !== undefined
      ? clampLoginWindowMinutes(params.loginWindowMinutes)
      : existing.loginWindowMinutes;
  const nextDeadline = computeLoginDeadline(nextStartIso, nextWindow);
  const nextDuration =
    params.durationMinutes !== undefined
      ? Math.max(5, Math.min(360, Math.round(Number(params.durationMinutes))))
      : existing.durationMinutes;

  await execute(
    `UPDATE examinations
     SET title = $1, class_name = $2, semester = $3, batch = $4,
         scheduled_start_at = $5, duration_minutes = $6,
         login_window_minutes = $7, login_deadline_at = $8,
         camera_required = $9, allow_copy_paste = $10,
         max_violations = $11, violation_policy = $12,
         negative_marking_ratio = $13, instructions_json = $14,
         updated_at = $15
     WHERE id = $16 AND teacher_id = $17`,
    [
      params.title?.trim() || existing.title,
      params.className ?? existing.className,
      params.semester ?? existing.semester,
      params.batch ?? existing.batch,
      nextStartIso,
      nextDuration,
      nextWindow,
      nextDeadline,
      params.cameraRequired ?? existing.cameraRequired,
      params.allowCopyPaste ?? existing.allowCopyPaste,
      params.maxViolations ?? existing.maxViolations,
      params.violationPolicy ?? existing.violationPolicy,
      params.negativeMarkingRatio ?? existing.negativeMarkingRatio,
      JSON.stringify(params.instructions ?? existing.instructions),
      now,
      params.examId,
      params.teacherId,
    ]
  );

  return getExaminationById(params.teacherId, params.examId);
}

export async function deleteExamination(
  teacherId: string,
  examId: string
): Promise<boolean> {
  const existing = await getExaminationById(teacherId, examId);
  if (!existing) return false;
  if (
    existing.status !== "Draft" &&
    existing.status !== "Cancelled" &&
    (existing.attemptCount || 0) > 0
  ) {
    throw new Error(
      "Only Draft or Cancelled examinations (or exams without attempts) can be deleted."
    );
  }
  await execute(`DELETE FROM examinations WHERE id = $1 AND teacher_id = $2`, [
    examId,
    teacherId,
  ]);
  return true;
}

export async function getExamAttemptById(
  attemptId: string
): Promise<ExamAttemptRecord | null> {
  const row = await queryOne<Record<string, unknown>>(
    `SELECT * FROM exam_attempts WHERE id = $1`,
    [attemptId]
  );
  return row ? mapAttemptRow(row) : null;
}

export async function listAttemptResponses(
  attemptId: string
): Promise<ExamResponseRecord[]> {
  const rows = await query<Record<string, unknown>>(
    `SELECT * FROM exam_responses WHERE attempt_id = $1`,
    [attemptId]
  );
  return rows.map(mapResponseRow);
}

export async function logExamEvent(params: {
  examId: string;
  attemptId?: string | null;
  actorType: "student" | "teacher" | "system";
  eventType: string;
  violationNumber?: number;
  metadata?: Record<string, unknown>;
}): Promise<ExamEventRecord> {
  const id = `evt-${crypto.randomUUID().slice(0, 10)}`;
  const createdAt = new Date().toISOString();
  await execute(
    `INSERT INTO exam_events (
      id, exam_id, attempt_id, actor_type, event_type,
      violation_number, metadata_json, created_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      id,
      params.examId,
      params.attemptId ?? null,
      params.actorType,
      params.eventType,
      params.violationNumber ?? 0,
      JSON.stringify(params.metadata || {}),
      createdAt,
    ]
  );
  return {
    id,
    examId: params.examId,
    attemptId: params.attemptId ?? null,
    actorType: params.actorType,
    eventType: params.eventType,
    violationNumber: params.violationNumber ?? 0,
    metadata: params.metadata || {},
    createdAt,
  };
}

function normalizePhone(phone: string): string {
  return phone.replace(/\D/g, "");
}

export class ExamAccessError extends Error {
  status: number;
  code: string;
  constructor(message: string, code: string, status = 403) {
    super(message);
    this.name = "ExamAccessError";
    this.code = code;
    this.status = status;
  }
}

export function validateStudentEntryWindow(
  exam: ExaminationRecord,
  nowMs = Date.now()
): void {
  if (exam.status === "Draft") {
    throw new ExamAccessError(
      "This examination has not been published yet.",
      "EXAM_NOT_PUBLISHED",
      403
    );
  }
  if (exam.status === "Cancelled") {
    throw new ExamAccessError(
      "This examination has been cancelled by the instructor.",
      "EXAM_CANCELLED",
      403
    );
  }
  if (
    exam.status === "Completed" ||
    exam.status === "Evaluation Pending" ||
    exam.status === "Evaluated" ||
    exam.status === "Results Published"
  ) {
    throw new ExamAccessError(
      "This examination has already concluded.",
      "EXAM_CONCLUDED",
      403
    );
  }

  const startMs = Date.parse(exam.scheduledStartAt);
  const deadlineMs = Date.parse(exam.loginDeadlineAt);

  if (nowMs < startMs) {
    throw new ExamAccessError(
      `Examination has not started yet. Entry opens at ${new Date(startMs).toLocaleString()}.`,
      "EXAM_NOT_STARTED",
      403
    );
  }
  if (nowMs > deadlineMs) {
    throw new ExamAccessError(
      "Login Window Expired. The permitted entry window for this examination has closed.",
      "LOGIN_WINDOW_EXPIRED",
      403
    );
  }
}

export async function enterOrResumeExamAttempt(params: {
  exam: ExaminationRecord;
  studentName: string;
  rollNumber: string;
  phoneNumber: string;
  ipHint?: string | null;
}): Promise<{ attempt: ExamAttemptRecord; resumed: boolean }> {
  const cleanName = params.studentName.trim();
  const cleanRoll = params.rollNumber.trim().toUpperCase();
  const cleanPhone = params.phoneNumber.trim();
  const normalizedPhone = normalizePhone(cleanPhone);

  if (!cleanName || !cleanRoll || normalizedPhone.length < 7) {
    throw new ExamAccessError(
      "Full name, roll number, and a valid phone number are required.",
      "INVALID_STUDENT_DETAILS",
      400
    );
  }

  const existingRow = await queryOne<Record<string, unknown>>(
    `SELECT * FROM exam_attempts WHERE exam_id = $1 AND LOWER(roll_number) = LOWER($2)`,
    [params.exam.id, cleanRoll]
  );

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  if (existingRow) {
    const existing = mapAttemptRow(existingRow);

    if (
      existing.status === "Submitted" ||
      existing.status === "Auto-Submitted" ||
      existing.status === "Terminated"
    ) {
      throw new ExamAccessError(
        `An examination attempt for roll number ${cleanRoll} has already been ${existing.status.toLowerCase()}.`,
        "ATTEMPT_ALREADY_FINALIZED",
        409
      );
    }

    if (normalizePhone(existing.phoneNumber) !== normalizedPhone) {
      throw new ExamAccessError(
        `Roll number ${cleanRoll} is already registered with a different phone number.`,
        "DUPLICATE_ROLL_NUMBER",
        409
      );
    }

    // Active/Disconnected attempts can resume if time hasn't expired; Not Started must still be in login window.
    if (existing.status === "Not Started") {
      validateStudentEntryWindow(params.exam, nowMs);
      return { attempt: existing, resumed: true };
    }

    if (existing.expiresAt && nowMs >= Date.parse(existing.expiresAt)) {
      const finalized = await finalizeExamAttempt({
        attemptId: existing.id,
        mode: "Auto-Submitted",
      });
      throw new ExamAccessError(
        `Your examination time expired at ${new Date(finalized.submittedAt || nowIso).toLocaleTimeString()} and your answers were auto-submitted.`,
        "ATTEMPT_ALREADY_FINALIZED",
        409
      );
    }

    await execute(
      `UPDATE exam_attempts SET status = 'Active', last_heartbeat_at = $1, updated_at = $1 WHERE id = $2`,
      [nowIso, existing.id]
    );
    await logExamEvent({
      examId: params.exam.id,
      attemptId: existing.id,
      actorType: "student",
      eventType: "reconnected",
      metadata: { rollNumber: cleanRoll },
    });

    const refreshed = (await getExamAttemptById(existing.id))!;
    return { attempt: refreshed, resumed: true };
  }

  // Fresh entry requires open login window
  validateStudentEntryWindow(params.exam, nowMs);

  const attemptId = `att-${crypto.randomUUID().slice(0, 10)}`;
  const initialCameraStatus: CameraStatus = params.exam.cameraRequired
    ? "Pending"
    : "Not Required";

  await execute(
    `INSERT INTO exam_attempts (
      id, exam_id, student_name, roll_number, phone_number,
      status, camera_status, violation_count, mcq_score, descriptive_score,
      total_score, evaluation_status, ip_hint, created_at, updated_at
    ) VALUES (
      $1, $2, $3, $4, $5,
      'Not Started', $6, 0, 0, 0,
      0, 'Pending', $7, $8, $9
    )`,
    [
      attemptId,
      params.exam.id,
      cleanName,
      cleanRoll,
      cleanPhone,
      initialCameraStatus,
      params.ipHint || null,
      nowIso,
      nowIso,
    ]
  );

  await logExamEvent({
    examId: params.exam.id,
    attemptId,
    actorType: "student",
    eventType: "entered",
    metadata: { studentName: cleanName, rollNumber: cleanRoll },
  });

  const created = (await getExamAttemptById(attemptId))!;
  return { attempt: created, resumed: false };
}

export async function startExamAttempt(params: {
  exam: ExaminationRecord;
  attemptId: string;
  cameraAcknowledged?: boolean;
}): Promise<ExamAttemptRecord> {
  const attempt = await getExamAttemptById(params.attemptId);
  if (!attempt || attempt.examId !== params.exam.id) {
    throw new ExamAccessError("Examination attempt not found.", "ATTEMPT_NOT_FOUND", 404);
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  if (attempt.status === "Active" || attempt.status === "Disconnected") {
    if (attempt.expiresAt && nowMs >= Date.parse(attempt.expiresAt)) {
      return finalizeExamAttempt({
        attemptId: attempt.id,
        mode: "Auto-Submitted",
      });
    }
    return attempt;
  }

  if (attempt.status !== "Not Started") {
    throw new ExamAccessError(
      `Attempt is already ${attempt.status}.`,
      "ATTEMPT_ALREADY_FINALIZED",
      409
    );
  }

  // Enforce inclusive login window cutoff at actual exam start as well.
  validateStudentEntryWindow(params.exam, nowMs);

  const expiresIso = new Date(
    nowMs + params.exam.durationMinutes * 60_000
  ).toISOString();

  await execute(
    `UPDATE exam_attempts
     SET status = 'Active',
         started_at = COALESCE(started_at, $1),
         expires_at = COALESCE(expires_at, $2),
         last_heartbeat_at = $1,
         updated_at = $1
     WHERE id = $3`,
    [nowIso, expiresIso, attempt.id]
  );

  await logExamEvent({
    examId: params.exam.id,
    attemptId: attempt.id,
    actorType: "student",
    eventType: "started",
    metadata: {
      startedAt: nowIso,
      expiresAt: expiresIso,
      cameraAcknowledged: Boolean(params.cameraAcknowledged),
    },
  });

  return (await getExamAttemptById(attempt.id))!;
}

export async function enforceTimerOrAutoSubmit(
  attempt: ExamAttemptRecord
): Promise<ExamAttemptRecord> {
  if (
    (attempt.status === "Active" || attempt.status === "Disconnected") &&
    attempt.expiresAt &&
    Date.now() >= Date.parse(attempt.expiresAt)
  ) {
    return finalizeExamAttempt({
      attemptId: attempt.id,
      mode: "Auto-Submitted",
    });
  }
  return attempt;
}

export async function upsertStudentResponses(params: {
  exam: ExaminationRecord;
  attempt: ExamAttemptRecord;
  answers: Array<{
    questionId: string;
    selectedOption?: string | null;
    writtenAnswer?: string | null;
  }>;
}): Promise<{ attempt: ExamAttemptRecord; savedCount: number; autoSubmitted: boolean }> {
  const checked = await enforceTimerOrAutoSubmit(params.attempt);
  if (checked.status !== "Active" && checked.status !== "Disconnected") {
    return {
      attempt: checked,
      savedCount: 0,
      autoSubmitted: checked.status === "Auto-Submitted",
    };
  }

  const snapshot = await getExamSnapshot(params.exam.id);
  if (!snapshot) {
    throw new Error("Examination snapshot missing.");
  }

  const questionMap = new Map<string, QuestionItem>();
  for (const q of flattenSnapshotQuestions(snapshot.sections)) {
    questionMap.set(q.id, q);
  }

  const now = new Date().toISOString();
  const statements: Array<{ text: string; params?: unknown[] }> = [];

  for (const item of params.answers) {
    const q = questionMap.get(item.questionId);
    if (!q) continue;

    const selectedOption =
      q.type === "MCQ" ? (item.selectedOption ?? null) : null;
    const writtenAnswer =
      q.type !== "MCQ" ? (item.writtenAnswer ?? null) : null;

    const respId = `resp-${crypto.randomUUID().slice(0, 10)}`;
    statements.push({
      text: `INSERT INTO exam_responses (
        id, attempt_id, exam_id, question_id, question_type,
        selected_option, written_answer, max_marks, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      ON CONFLICT (attempt_id, question_id)
      DO UPDATE SET
        selected_option = EXCLUDED.selected_option,
        written_answer = EXCLUDED.written_answer,
        updated_at = EXCLUDED.updated_at`,
      params: [
        respId,
        checked.id,
        params.exam.id,
        q.id,
        q.type,
        selectedOption,
        writtenAnswer,
        q.marks,
        now,
      ],
    });
  }

  if (statements.length > 0) {
    statements.push({
      text: `UPDATE exam_attempts SET status = 'Active', last_heartbeat_at = $1, updated_at = $1 WHERE id = $2`,
      params: [now, checked.id],
    });
    await runInTransaction(statements);
  }

  const updatedAttempt = (await getExamAttemptById(checked.id))!;
  return {
    attempt: updatedAttempt,
    savedCount: Math.max(0, statements.length - 1),
    autoSubmitted: false,
  };
}

export async function finalizeExamAttempt(params: {
  attemptId: string;
  mode: "Submitted" | "Auto-Submitted" | "Terminated";
  terminationReason?: string | null;
}): Promise<ExamAttemptRecord> {
  const existing = await getExamAttemptById(params.attemptId);
  if (!existing) {
    throw new ExamAccessError("Examination attempt not found.", "ATTEMPT_NOT_FOUND", 404);
  }

  // Idempotent return if already finalized
  if (
    existing.status === "Submitted" ||
    existing.status === "Auto-Submitted" ||
    existing.status === "Terminated"
  ) {
    return existing;
  }

  const examRow = await queryOne<Record<string, unknown>>(
    `SELECT * FROM examinations WHERE id = $1`,
    [existing.examId]
  );
  if (!examRow) {
    throw new Error("Parent examination not found.");
  }
  const exam = mapExamRow(examRow);
  const snapshot = await getExamSnapshot(exam.id);
  const responses = await listAttemptResponses(existing.id);
  const responseByQ = new Map(responses.map((r) => [r.questionId, r]));

  const nowIso = new Date().toISOString();
  const effectiveSubmittedAt =
    params.mode === "Auto-Submitted" &&
    existing.expiresAt &&
    Date.now() >= Date.parse(existing.expiresAt)
      ? existing.expiresAt
      : nowIso;

  let mcqScore = 0;
  let hasDescriptive = false;
  const gradingStatements: Array<{ text: string; params?: unknown[] }> = [];

  if (snapshot) {
    for (const q of flattenSnapshotQuestions(snapshot.sections)) {
      const resp = responseByQ.get(q.id);
      if (q.type === "MCQ") {
        let marks = 0;
        const choice = resp?.selectedOption;
        if (choice && choice.trim()) {
          if (isMcqChoiceCorrect(choice, q)) {
            marks = q.marks;
          } else if (exam.negativeMarkingRatio > 0) {
            marks = -Number((q.marks * exam.negativeMarkingRatio).toFixed(2));
          }
        }
        mcqScore += marks;

        const respId = resp?.id || `resp-${crypto.randomUUID().slice(0, 10)}`;
        gradingStatements.push({
          text: `INSERT INTO exam_responses (
            id, attempt_id, exam_id, question_id, question_type,
            selected_option, written_answer, max_marks, auto_mcq_marks, awarded_marks, updated_at
          ) VALUES ($1, $2, $3, $4, $5, $6, NULL, $7, $8, $8, $9)
          ON CONFLICT (attempt_id, question_id)
          DO UPDATE SET
            auto_mcq_marks = EXCLUDED.auto_mcq_marks,
            awarded_marks = EXCLUDED.awarded_marks,
            updated_at = EXCLUDED.updated_at`,
          params: [
            respId,
            existing.id,
            exam.id,
            q.id,
            q.type,
            choice ?? null,
            q.marks,
            marks,
            nowIso,
          ],
        });
      } else {
        hasDescriptive = true;
      }
    }
  }

  mcqScore = Number(mcqScore.toFixed(2));
  const evaluationStatus: ExamEvaluationStatus = hasDescriptive
    ? "Pending"
    : "Evaluated";
  const totalScore = mcqScore;

  gradingStatements.push({
    text: `UPDATE exam_attempts
           SET status = $1,
               submitted_at = COALESCE(submitted_at, $2),
               camera_status = CASE WHEN camera_status = 'Connected' THEN 'Disconnected' ELSE camera_status END,
               mcq_score = $3,
               total_score = $4,
               evaluation_status = $5,
               termination_reason = COALESCE($6, termination_reason),
               updated_at = $7
           WHERE id = $8 AND status NOT IN ('Submitted', 'Auto-Submitted', 'Terminated')`,
    params: [
      params.mode,
      effectiveSubmittedAt,
      mcqScore,
      totalScore,
      evaluationStatus,
      params.terminationReason ?? null,
      nowIso,
      existing.id,
    ],
  });

  await runInTransaction(gradingStatements);

  await logExamEvent({
    examId: exam.id,
    attemptId: existing.id,
    actorType: params.mode === "Auto-Submitted" ? "system" : "student",
    eventType:
      params.mode === "Auto-Submitted"
        ? "auto_submitted"
        : params.mode === "Terminated"
          ? "terminated"
          : "submitted",
    metadata: {
      mcqScore,
      submittedAt: effectiveSubmittedAt,
      reason: params.terminationReason || null,
    },
  });

  return (await getExamAttemptById(existing.id))!;
}

// ============================================================
// Phase 2: Heartbeat, Violation Tracking & Live Monitoring
// ============================================================

const ALLOWED_CAMERA_STATUSES = new Set<CameraStatus>([
  "Not Required",
  "Pending",
  "Connected",
  "Disconnected",
  "Denied",
]);

function mapEventRow(row: Record<string, unknown>): ExamEventRecord {
  return {
    id: String(row.id),
    examId: String(row.exam_id),
    attemptId: row.attempt_id ? String(row.attempt_id) : null,
    actorType: row.actor_type as ExamEventRecord["actorType"],
    eventType: String(row.event_type),
    violationNumber: Number(row.violation_number ?? 0),
    metadata: JSON.parse(String(row.metadata_json || "{}")),
    createdAt: String(row.created_at),
  };
}

export async function recordStudentHeartbeat(params: {
  exam: ExaminationRecord;
  attempt: ExamAttemptRecord;
  cameraStatus?: string;
}): Promise<ExamAttemptRecord> {
  const checked = await enforceTimerOrAutoSubmit(params.attempt);
  if (
    checked.status === "Submitted" ||
    checked.status === "Auto-Submitted" ||
    checked.status === "Terminated" ||
    checked.status === "Not Started"
  ) {
    return checked;
  }

  const nowIso = new Date().toISOString();
  const rawCam = params.cameraStatus as CameraStatus | undefined;
  const nextCameraStatus: CameraStatus =
    rawCam && ALLOWED_CAMERA_STATUSES.has(rawCam)
      ? rawCam
      : checked.cameraStatus;

  const wasDisconnected = checked.status === "Disconnected";

  await execute(
    `UPDATE exam_attempts
     SET status = 'Active',
         last_heartbeat_at = $1,
         camera_status = $2,
         updated_at = $1
     WHERE id = $3 AND status IN ('Active', 'Disconnected')`,
    [nowIso, nextCameraStatus, checked.id]
  );

  if (wasDisconnected) {
    await logExamEvent({
      examId: params.exam.id,
      attemptId: checked.id,
      actorType: "student",
      eventType: "reconnected",
      metadata: { via: "heartbeat" },
    });
  }

  if (params.exam.cameraRequired && nextCameraStatus !== checked.cameraStatus) {
    if (nextCameraStatus === "Disconnected" || nextCameraStatus === "Denied") {
      await logExamEvent({
        examId: params.exam.id,
        attemptId: checked.id,
        actorType: "student",
        eventType: "camera_lost",
        metadata: { cameraStatus: nextCameraStatus },
      });
    } else if (nextCameraStatus === "Connected") {
      await logExamEvent({
        examId: params.exam.id,
        attemptId: checked.id,
        actorType: "student",
        eventType: "camera_restored",
        metadata: { cameraStatus: nextCameraStatus },
      });
    }
  }

  return (await getExamAttemptById(checked.id))!;
}

const STRIKE_EVENT_TYPES = new Set([
  "tab_switch",
  "window_blur",
  "navigate_attempt",
]);

const DETERRENT_EVENT_TYPES = new Set([
  "copy_attempt",
  "paste_attempt",
  "cut_attempt",
  "drop_attempt",
]);

export async function recordStudentViolation(params: {
  exam: ExaminationRecord;
  attempt: ExamAttemptRecord;
  eventType: string;
  metadata?: Record<string, unknown>;
}): Promise<{
  attempt: ExamAttemptRecord;
  countedAsStrike: boolean;
  deduplicated: boolean;
  thresholdReached: boolean;
}> {
  const checked = await enforceTimerOrAutoSubmit(params.attempt);
  if (checked.status !== "Active" && checked.status !== "Disconnected") {
    return {
      attempt: checked,
      countedAsStrike: false,
      deduplicated: false,
      thresholdReached: false,
    };
  }

  const eventType = params.eventType.trim();

  // Deterrent events (copy/paste/cut/drop) are audited without triggering 3-strike termination
  if (DETERRENT_EVENT_TYPES.has(eventType)) {
    await logExamEvent({
      examId: params.exam.id,
      attemptId: checked.id,
      actorType: "student",
      eventType,
      violationNumber: checked.violationCount,
      metadata: params.metadata,
    });
    return {
      attempt: checked,
      countedAsStrike: false,
      deduplicated: false,
      thresholdReached: false,
    };
  }

  if (!STRIKE_EVENT_TYPES.has(eventType)) {
    throw new ExamAccessError("Unsupported violation event type.", "INVALID_EVENT", 400);
  }

  // Deduplicate rapid burst events (e.g., visibilitychange + blur firing simultaneously)
  const latestStrike = await queryOne<{ created_at: string }>(
    `SELECT created_at FROM exam_events
     WHERE attempt_id = $1 AND event_type IN ('tab_switch', 'window_blur', 'navigate_attempt')
     ORDER BY created_at DESC LIMIT 1`,
    [checked.id]
  );

  if (latestStrike?.created_at) {
    const elapsedMs = Date.now() - Date.parse(latestStrike.created_at);
    if (elapsedMs >= 0 && elapsedMs < 1500) {
      return {
        attempt: checked,
        countedAsStrike: false,
        deduplicated: true,
        thresholdReached: false,
      };
    }
  }

  const nowIso = new Date().toISOString();
  const updatedRows = await query<{ violation_count: number | string }>(
    `UPDATE exam_attempts
     SET violation_count = violation_count + 1,
         last_heartbeat_at = $1,
         updated_at = $1
     WHERE id = $2 AND status IN ('Active', 'Disconnected')
     RETURNING violation_count`,
    [nowIso, checked.id]
  );

  const nextCount = Number(updatedRows[0]?.violation_count ?? checked.violationCount + 1);

  await logExamEvent({
    examId: params.exam.id,
    attemptId: checked.id,
    actorType: "student",
    eventType,
    violationNumber: nextCount,
    metadata: params.metadata,
  });

  if (nextCount >= params.exam.maxViolations) {
    const finalized = await finalizeExamAttempt({
      attemptId: checked.id,
      mode:
        params.exam.violationPolicy === "terminate"
          ? "Terminated"
          : "Auto-Submitted",
      terminationReason: `Exceeded maximum allowed violations (${nextCount}/${params.exam.maxViolations}) due to ${eventType.replace("_", " ")}.`,
    });
    return {
      attempt: finalized,
      countedAsStrike: true,
      deduplicated: false,
      thresholdReached: true,
    };
  }

  return {
    attempt: (await getExamAttemptById(checked.id))!,
    countedAsStrike: true,
    deduplicated: false,
    thresholdReached: false,
  };
}

export async function listExamMonitoringState(
  teacherId: string,
  examId: string
): Promise<{
  exam: ExaminationRecord;
  overview: {
    totalEntered: number;
    notStartedCount: number;
    activeCount: number;
    disconnectedCount: number;
    submittedCount: number;
    violatedStudentsCount: number;
    cameraConnectedCount: number;
    cameraDisconnectedCount: number;
  };
  attempts: ExamAttemptRecord[];
  recentEvents: Array<
    ExamEventRecord & { studentName?: string; rollNumber?: string }
  >;
  serverNow: string;
} | null> {
  const exam = await getExaminationById(teacherId, examId);
  if (!exam) return null;

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const staleHeartbeatIso = new Date(nowMs - 25_000).toISOString();

  // 1. Auto-submit any Active/Disconnected attempts whose server timer expired
  const expiredRows = await query<{ id: string }>(
    `SELECT id FROM exam_attempts
     WHERE exam_id = $1
       AND status IN ('Active', 'Disconnected')
       AND expires_at IS NOT NULL
       AND expires_at <= $2`,
    [exam.id, nowIso]
  );
  for (const row of expiredRows) {
    await finalizeExamAttempt({
      attemptId: String(row.id),
      mode: "Auto-Submitted",
    });
  }

  // 2. Flag stale heartbeats (>25s silent) as Disconnected
  const staleRows = await query<{ id: string }>(
    `UPDATE exam_attempts
     SET status = 'Disconnected',
         camera_status = CASE WHEN camera_status = 'Connected' THEN 'Disconnected' ELSE camera_status END,
         updated_at = $1
     WHERE exam_id = $2
       AND status = 'Active'
       AND last_heartbeat_at IS NOT NULL
       AND last_heartbeat_at < $3
     RETURNING id`,
    [nowIso, exam.id, staleHeartbeatIso]
  );
  for (const row of staleRows) {
    await logExamEvent({
      examId: exam.id,
      attemptId: String(row.id),
      actorType: "system",
      eventType: "disconnected",
      metadata: { reason: "heartbeat_timeout" },
    });
  }

  // Normalize any closed attempts still marked as camera Connected
  await execute(
    `UPDATE exam_attempts
     SET camera_status = 'Disconnected'
     WHERE exam_id = $1
       AND status IN ('Submitted', 'Auto-Submitted', 'Terminated')
       AND camera_status = 'Connected'`,
    [exam.id]
  );

  // 3. Load all attempts & recent events
  const attemptRows = await query<Record<string, unknown>>(
    `SELECT * FROM exam_attempts WHERE exam_id = $1 ORDER BY created_at ASC`,
    [exam.id]
  );
  const attempts = attemptRows.map(mapAttemptRow);

  const eventRows = await query<Record<string, unknown>>(
    `SELECT ev.*, ea.student_name, ea.roll_number
     FROM exam_events ev
     LEFT JOIN exam_attempts ea ON ea.id = ev.attempt_id
     WHERE ev.exam_id = $1
     ORDER BY ev.created_at DESC
     LIMIT 60`,
    [exam.id]
  );
  const recentEvents = eventRows.map((r) => ({
    ...mapEventRow(r),
    studentName: r.student_name ? String(r.student_name) : undefined,
    rollNumber: r.roll_number ? String(r.roll_number) : undefined,
  }));

  const overview = {
    totalEntered: attempts.length,
    notStartedCount: attempts.filter((a) => a.status === "Not Started").length,
    activeCount: attempts.filter((a) => a.status === "Active").length,
    disconnectedCount: attempts.filter((a) => a.status === "Disconnected").length,
    submittedCount: attempts.filter((a) =>
      ["Submitted", "Auto-Submitted", "Terminated"].includes(a.status)
    ).length,
    violatedStudentsCount: attempts.filter((a) => a.violationCount > 0).length,
    cameraConnectedCount: attempts.filter(
      (a) => a.status === "Active" && a.cameraStatus === "Connected"
    ).length,
    cameraDisconnectedCount: attempts.filter(
      (a) =>
        a.status === "Active" &&
        (a.cameraStatus === "Disconnected" || a.cameraStatus === "Denied")
    ).length,
  };

  return {
    exam: (await getExaminationById(teacherId, examId)) || exam,
    overview,
    attempts,
    recentEvents,
    serverNow: nowIso,
  };
}

export async function listAttemptEventsForTeacher(
  teacherId: string,
  examId: string,
  attemptId: string
): Promise<{ attempt: ExamAttemptRecord; events: ExamEventRecord[] } | null> {
  const exam = await getExaminationById(teacherId, examId);
  if (!exam) return null;

  const attempt = await getExamAttemptById(attemptId);
  if (!attempt || attempt.examId !== exam.id) return null;

  const rows = await query<Record<string, unknown>>(
    `SELECT * FROM exam_events WHERE attempt_id = $1 AND exam_id = $2 ORDER BY created_at DESC`,
    [attempt.id, exam.id]
  );

  return {
    attempt,
    events: rows.map(mapEventRow),
  };
}

export async function applyTeacherAttemptIntervention(params: {
  teacherId: string;
  examId: string;
  attemptId: string;
  action: "terminate" | "reset_violations" | "decrement_violation";
  reason?: string;
}): Promise<ExamAttemptRecord | null> {
  const exam = await getExaminationById(params.teacherId, params.examId);
  if (!exam) return null;

  const attempt = await getExamAttemptById(params.attemptId);
  if (!attempt || attempt.examId !== exam.id) return null;

  const cleanReason =
    params.reason?.trim() || "Teacher administrative action";
  const nowIso = new Date().toISOString();

  if (params.action === "terminate") {
    const finalized = await finalizeExamAttempt({
      attemptId: attempt.id,
      mode: "Terminated",
      terminationReason: cleanReason,
    });
    await logExamEvent({
      examId: exam.id,
      attemptId: attempt.id,
      actorType: "teacher",
      eventType: "teacher_terminated",
      metadata: { teacherId: params.teacherId, reason: cleanReason },
    });
    await logActivity({
      teacherId: params.teacherId,
      action: "exam_attempt_terminated",
      entityType: "exam",
      entityId: exam.id,
      summary: `Terminated attempt for ${attempt.studentName} (${attempt.rollNumber}): ${cleanReason}`,
    });
    return finalized;
  }

  const nextViolations =
    params.action === "reset_violations"
      ? 0
      : Math.max(0, attempt.violationCount - 1);

  await execute(
    `UPDATE exam_attempts SET violation_count = $1, updated_at = $2 WHERE id = $3`,
    [nextViolations, nowIso, attempt.id]
  );

  await logExamEvent({
    examId: exam.id,
    attemptId: attempt.id,
    actorType: "teacher",
    eventType: "teacher_override_violation",
    violationNumber: nextViolations,
    metadata: {
      teacherId: params.teacherId,
      action: params.action,
      previousCount: attempt.violationCount,
      newCount: nextViolations,
      reason: cleanReason,
    },
  });

  return getExamAttemptById(attempt.id);
}

// ============================================================
// Phase 3: Answer Sheet Management & Teacher Evaluation
// ============================================================

export async function listExamSubmissions(
  teacherId: string,
  examId: string
): Promise<{
  exam: ExaminationRecord;
  snapshot: ExamQuestionSnapshot | null;
  attempts: ExamAttemptRecord[];
  summary: {
    totalAttempts: number;
    submittedCount: number;
    pendingEvaluation: number;
    inProgressEvaluation: number;
    evaluatedCount: number;
    averageScore: number | null;
  };
} | null> {
  const state = await listExamMonitoringState(teacherId, examId);
  if (!state) return null;

  const snapshot = await getExamSnapshot(state.exam.id);
  const submittedAttempts = state.attempts.filter((a) =>
    ["Submitted", "Auto-Submitted", "Terminated"].includes(a.status)
  );

  const pendingEvaluation = submittedAttempts.filter(
    (a) => a.evaluationStatus === "Pending"
  ).length;
  const inProgressEvaluation = submittedAttempts.filter(
    (a) => a.evaluationStatus === "In Progress"
  ).length;
  const evaluatedAttempts = submittedAttempts.filter(
    (a) => a.evaluationStatus === "Evaluated"
  );

  const averageScore =
    evaluatedAttempts.length > 0
      ? Number(
          (
            evaluatedAttempts.reduce((sum, a) => sum + a.totalScore, 0) /
            evaluatedAttempts.length
          ).toFixed(2)
        )
      : null;

  return {
    exam: state.exam,
    snapshot,
    attempts: state.attempts,
    summary: {
      totalAttempts: state.attempts.length,
      submittedCount: submittedAttempts.length,
      pendingEvaluation,
      inProgressEvaluation,
      evaluatedCount: evaluatedAttempts.length,
      averageScore,
    },
  };
}

export async function getAttemptAnswerSheetForTeacher(
  teacherId: string,
  examId: string,
  attemptId: string
): Promise<{
  exam: ExaminationRecord;
  snapshot: ExamQuestionSnapshot;
  attempt: ExamAttemptRecord;
  responses: ExamResponseRecord[];
  events: ExamEventRecord[];
} | null> {
  const exam = await getExaminationById(teacherId, examId);
  if (!exam) return null;

  const snapshot = await getExamSnapshot(exam.id);
  if (!snapshot) return null;

  const rawAttempt = await getExamAttemptById(attemptId);
  if (!rawAttempt || rawAttempt.examId !== exam.id) return null;

  const attempt = await enforceTimerOrAutoSubmit(rawAttempt);
  const responses = await listAttemptResponses(attempt.id);

  const eventRows = await query<Record<string, unknown>>(
    `SELECT * FROM exam_events WHERE attempt_id = $1 AND exam_id = $2 ORDER BY created_at DESC`,
    [attempt.id, exam.id]
  );

  return {
    exam,
    snapshot,
    attempt,
    responses,
    events: eventRows.map(mapEventRow),
  };
}

export async function saveAttemptEvaluation(params: {
  teacherId: string;
  examId: string;
  attemptId: string;
  grades: Array<{
    questionId: string;
    awardedMarks: number | null;
    teacherFeedback?: string | null;
  }>;
  finalizeEvaluation?: boolean;
}): Promise<{
  attempt: ExamAttemptRecord;
  responses: ExamResponseRecord[];
  examStatus: ExamStatus;
} | null> {
  const exam = await getExaminationById(params.teacherId, params.examId);
  if (!exam) return null;

  const snapshot = await getExamSnapshot(exam.id);
  if (!snapshot) return null;

  const attempt = await getExamAttemptById(params.attemptId);
  if (!attempt || attempt.examId !== exam.id) return null;

  if (
    attempt.status !== "Submitted" &&
    attempt.status !== "Auto-Submitted" &&
    attempt.status !== "Terminated"
  ) {
    throw new Error(
      "Cannot evaluate an attempt before it is submitted or closed."
    );
  }

  const allQuestions = flattenSnapshotQuestions(snapshot.sections);
  const questionMap = new Map(allQuestions.map((q) => [q.id, q]));
  const existingResponses = await listAttemptResponses(attempt.id);
  const existingByQ = new Map(existingResponses.map((r) => [r.questionId, r]));

  const nowIso = new Date().toISOString();
  const statements: Array<{ text: string; params?: unknown[] }> = [];

  // Track merged grades in memory to compute accurate totals & validate finalization
  const mergedGrades = new Map<
    string,
    { awardedMarks: number | null; teacherFeedback: string | null }
  >();

  for (const r of existingResponses) {
    mergedGrades.set(r.questionId, {
      awardedMarks: r.awardedMarks,
      teacherFeedback: r.teacherFeedback,
    });
  }

  for (const item of params.grades) {
    const q = questionMap.get(item.questionId);
    if (!q) continue;

    if (q.type === "MCQ") {
      // Preserve automated MCQ score; allow optional feedback note
      const prev = existingByQ.get(q.id);
      const mcqMarks =
        prev?.autoMcqMarks ??
        prev?.awardedMarks ??
        (prev?.selectedOption && isMcqChoiceCorrect(prev.selectedOption, q)
          ? q.marks
          : prev?.selectedOption && exam.negativeMarkingRatio > 0
            ? -Number((q.marks * exam.negativeMarkingRatio).toFixed(2))
            : 0);

      const feedback =
        item.teacherFeedback !== undefined
          ? item.teacherFeedback?.trim() || null
          : prev?.teacherFeedback ?? null;

      mergedGrades.set(q.id, {
        awardedMarks: mcqMarks,
        teacherFeedback: feedback,
      });

      const respId = prev?.id || `resp-${crypto.randomUUID().slice(0, 10)}`;
      statements.push({
        text: `INSERT INTO exam_responses (
          id, attempt_id, exam_id, question_id, question_type,
          selected_option, written_answer, max_marks, auto_mcq_marks, awarded_marks, teacher_feedback, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, NULL, $7, $8, $8, $9, $10)
        ON CONFLICT (attempt_id, question_id)
        DO UPDATE SET
          teacher_feedback = EXCLUDED.teacher_feedback,
          updated_at = EXCLUDED.updated_at`,
        params: [
          respId,
          attempt.id,
          exam.id,
          q.id,
          q.type,
          prev?.selectedOption ?? null,
          q.marks,
          mcqMarks,
          feedback,
          nowIso,
        ],
      });
      continue;
    }

    let numericMarks: number | null = null;
    if (
      item.awardedMarks !== null &&
      item.awardedMarks !== undefined &&
      !Number.isNaN(Number(item.awardedMarks))
    ) {
      numericMarks = Number(Number(item.awardedMarks).toFixed(2));
      if (numericMarks < 0 || numericMarks > q.marks) {
        throw new Error(
          `Marks for Question ${q.questionNumber} must be between 0 and ${q.marks}.`
        );
      }
    }

    const prev = existingByQ.get(q.id);
    const feedback =
      item.teacherFeedback !== undefined
        ? item.teacherFeedback?.trim() || null
        : prev?.teacherFeedback ?? null;

    mergedGrades.set(q.id, {
      awardedMarks: numericMarks,
      teacherFeedback: feedback,
    });

    const respId = prev?.id || `resp-${crypto.randomUUID().slice(0, 10)}`;
    statements.push({
      text: `INSERT INTO exam_responses (
        id, attempt_id, exam_id, question_id, question_type,
        selected_option, written_answer, max_marks, auto_mcq_marks, awarded_marks, teacher_feedback, updated_at
      ) VALUES ($1, $2, $3, $4, $5, NULL, $6, $7, NULL, $8, $9, $10)
      ON CONFLICT (attempt_id, question_id)
      DO UPDATE SET
        awarded_marks = EXCLUDED.awarded_marks,
        teacher_feedback = EXCLUDED.teacher_feedback,
        updated_at = EXCLUDED.updated_at`,
      params: [
        respId,
        attempt.id,
        exam.id,
        q.id,
        q.type,
        prev?.writtenAnswer ?? null,
        q.marks,
        numericMarks,
        feedback,
        nowIso,
      ],
    });
  }

  let mcqScore = 0;
  let descriptiveScore = 0;
  let descriptiveCount = 0;
  let gradedDescriptiveCount = 0;

  for (const q of allQuestions) {
    const merged = mergedGrades.get(q.id);
    const prev = existingByQ.get(q.id);

    if (q.type === "MCQ") {
      const m = merged?.awardedMarks ?? prev?.autoMcqMarks ?? 0;
      mcqScore += Number(m) || 0;
    } else {
      descriptiveCount += 1;
      const m = merged?.awardedMarks;
      if (m !== null && m !== undefined) {
        gradedDescriptiveCount += 1;
        descriptiveScore += Number(m) || 0;
      }
    }
  }

  if (params.finalizeEvaluation && gradedDescriptiveCount < descriptiveCount) {
    throw new Error(
      `Please grade all ${descriptiveCount} descriptive question(s) before approving final evaluation (${gradedDescriptiveCount}/${descriptiveCount} graded).`
    );
  }

  mcqScore = Number(mcqScore.toFixed(2));
  descriptiveScore = Number(descriptiveScore.toFixed(2));
  const totalScore = Number((mcqScore + descriptiveScore).toFixed(2));

  let nextEvaluationStatus: ExamEvaluationStatus = "Pending";
  if (params.finalizeEvaluation) {
    nextEvaluationStatus = "Evaluated";
  } else if (gradedDescriptiveCount > 0 || descriptiveCount === 0) {
    nextEvaluationStatus =
      attempt.evaluationStatus === "Evaluated" &&
      gradedDescriptiveCount === descriptiveCount
        ? "Evaluated"
        : "In Progress";
  }

  statements.push({
    text: `UPDATE exam_attempts
           SET mcq_score = $1,
               descriptive_score = $2,
               total_score = $3,
               evaluation_status = $4,
               updated_at = $5
           WHERE id = $6`,
    params: [
      mcqScore,
      descriptiveScore,
      totalScore,
      nextEvaluationStatus,
      nowIso,
      attempt.id,
    ],
  });

  await runInTransaction(statements);

  if (params.finalizeEvaluation) {
    await logExamEvent({
      examId: exam.id,
      attemptId: attempt.id,
      actorType: "teacher",
      eventType: "evaluation_approved",
      metadata: {
        teacherId: params.teacherId,
        mcqScore,
        descriptiveScore,
        totalScore,
      },
    });
  }

  // Recompute parent exam lifecycle status when appropriate
  let nextExamStatus = exam.status;
  if (
    exam.status !== "Cancelled" &&
    exam.status !== "Results Published" &&
    exam.status !== "Draft"
  ) {
    const attemptStats = await queryOne<{
      active_count: number | string;
      submitted_count: number | string;
      pending_eval_count: number | string;
    }>(
      `SELECT
         COUNT(*) FILTER (WHERE status IN ('Active', 'Disconnected', 'Not Started'))::int AS active_count,
         COUNT(*) FILTER (WHERE status IN ('Submitted', 'Auto-Submitted', 'Terminated'))::int AS submitted_count,
         COUNT(*) FILTER (WHERE status IN ('Submitted', 'Auto-Submitted', 'Terminated') AND evaluation_status != 'Evaluated')::int AS pending_eval_count
       FROM exam_attempts
       WHERE exam_id = $1`,
      [exam.id]
    );

    const submittedCount = Number(attemptStats?.submitted_count ?? 0);
    const activeCount = Number(attemptStats?.active_count ?? 0);
    const pendingEvalCount = Number(attemptStats?.pending_eval_count ?? 0);

    if (submittedCount > 0 && activeCount === 0 && Date.now() > Date.parse(exam.loginDeadlineAt)) {
      nextExamStatus = pendingEvalCount === 0 ? "Evaluated" : "Evaluation Pending";
    } else if (pendingEvalCount > 0 && exam.status === "Completed") {
      nextExamStatus = "Evaluation Pending";
    }

    if (nextExamStatus !== exam.status) {
      await execute(
        `UPDATE examinations SET status = $1, updated_at = $2 WHERE id = $3`,
        [nextExamStatus, nowIso, exam.id]
      );
    }
  }

  const updatedAttempt = (await getExamAttemptById(attempt.id))!;
  const updatedResponses = await listAttemptResponses(attempt.id);

  return {
    attempt: updatedAttempt,
    responses: updatedResponses,
    examStatus: nextExamStatus,
  };
}

// ============================================================
// Phase 4: Results Analytics & Result Publication
// ============================================================

export async function getExamResultsAnalytics(
  teacherId: string,
  examId: string
): Promise<{
  exam: ExaminationRecord;
  snapshot: ExamQuestionSnapshot | null;
  results: Array<
    ExamAttemptRecord & {
      percentage: number;
    }
  >;
  analytics: {
    totalSubmitted: number;
    evaluatedCount: number;
    pendingCount: number;
    highestScore: number | null;
    lowestScore: number | null;
    averageScore: number | null;
    averagePercentage: number | null;
  };
} | null> {
  const data = await listExamSubmissions(teacherId, examId);
  if (!data) return null;

  const submitted = data.attempts.filter((a) =>
    ["Submitted", "Auto-Submitted", "Terminated"].includes(a.status)
  );

  const maxMarks = Math.max(1, data.exam.maxMarks);
  const results = submitted.map((a) => ({
    ...a,
    percentage: Number(((a.totalScore / maxMarks) * 100).toFixed(2)),
  }));

  const evaluated = results.filter((r) => r.evaluationStatus === "Evaluated");
  const scores = evaluated.map((r) => r.totalScore);

  const highestScore = scores.length > 0 ? Math.max(...scores) : null;
  const lowestScore = scores.length > 0 ? Math.min(...scores) : null;
  const averageScore =
    scores.length > 0
      ? Number((scores.reduce((s, x) => s + x, 0) / scores.length).toFixed(2))
      : null;
  const averagePercentage =
    averageScore !== null
      ? Number(((averageScore / maxMarks) * 100).toFixed(2))
      : null;

  return {
    exam: data.exam,
    snapshot: data.snapshot,
    results,
    analytics: {
      totalSubmitted: results.length,
      evaluatedCount: evaluated.length,
      pendingCount: results.length - evaluated.length,
      highestScore,
      lowestScore,
      averageScore,
      averagePercentage,
    },
  };
}

export async function publishExamResults(params: {
  teacherId: string;
  examId: string;
  allowPartial?: boolean;
}): Promise<ExaminationRecord | null> {
  const data = await getExamResultsAnalytics(params.teacherId, params.examId);
  if (!data) return null;

  if (data.exam.status === "Cancelled" || data.exam.status === "Draft") {
    throw new Error("Cannot publish results for a Draft or Cancelled examination.");
  }

  if (data.analytics.totalSubmitted === 0) {
    throw new Error("Cannot publish results before at least one student submission exists.");
  }

  if (data.analytics.pendingCount > 0 && !params.allowPartial) {
    throw new Error(
      `${data.analytics.pendingCount} answer sheet(s) are still pending final evaluation. Complete evaluation first or confirm partial publication.`
    );
  }

  const nowIso = new Date().toISOString();
  await execute(
    `UPDATE examinations
     SET status = 'Results Published',
         results_published_at = COALESCE(results_published_at, $1),
         updated_at = $1
     WHERE id = $2 AND teacher_id = $3`,
    [nowIso, data.exam.id, params.teacherId]
  );

  await logActivity({
    teacherId: params.teacherId,
    action: "exam_results_published",
    entityType: "exam",
    entityId: data.exam.id,
    summary: `Published results for "${data.exam.title}" (${data.analytics.evaluatedCount}/${data.analytics.totalSubmitted} evaluated)`,
  });

  return getExaminationById(params.teacherId, data.exam.id);
}
