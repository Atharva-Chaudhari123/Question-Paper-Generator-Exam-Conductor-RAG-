import { neon, type NeonQueryFunction } from "@neondatabase/serverless";

declare global {
  var __qpgNeonClient: NeonQueryFunction<false, false> | undefined;
  var __qpgSchemaPromise: Promise<void> | undefined;
  var __qpgSeedPromise: Promise<void> | undefined;
}

function getConnectionString(): string {
  const url =
    process.env.DATABASE_URL?.trim() ||
    process.env.POSTGRES_URL?.trim() ||
    process.env.NEON_DATABASE_URL?.trim();

  if (!url) {
    throw new Error(
      "DATABASE_URL is not configured. Add your Neon PostgreSQL connection string in .env.local or Vercel Environment Variables."
    );
  }
  return url;
}

function getClient(): NeonQueryFunction<false, false> {
  if (!globalThis.__qpgNeonClient) {
    globalThis.__qpgNeonClient = neon(getConnectionString());
  }
  return globalThis.__qpgNeonClient;
}

export function isMissingDbConfigError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return /DATABASE_URL is not configured/i.test(msg);
}

export function isTransientDbError(error: unknown): boolean {
  const err = error as {
    message?: string;
    code?: string;
    cause?: { code?: string; message?: string };
    sourceError?: { message?: string; cause?: { code?: string; message?: string } };
  };
  const combined = [
    err?.message,
    err?.code,
    err?.cause?.code,
    err?.cause?.message,
    err?.sourceError?.message,
    err?.sourceError?.cause?.code,
    err?.sourceError?.cause?.message,
  ]
    .filter(Boolean)
    .join(" ");

  return /ENOTFOUND|EAI_AGAIN|ECONNRESET|ETIMEDOUT|ECONNREFUSED|UND_ERR_CONNECT_TIMEOUT|UND_ERR_SOCKET|SocketError|other side closed|terminated|fetch failed|502|503|504|temporarily unavailable|socket hang up/i.test(
    combined
  );
}

async function withDbRetry<T>(fn: () => Promise<T>, maxAttempts = 4): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (!isTransientDbError(error) || attempt === maxAttempts) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, attempt * 400));
    }
  }
  throw lastError;
}

async function initSchema(): Promise<void> {
  const sql = getClient();

  // Fast path when schema is already initialized (1 HTTP call instead of 25 DDL calls)
  const check = (await sql.query(
    `SELECT to_regclass('public.teachers') AS t,
            to_regclass('public.password_reset_tokens') AS prt,
            to_regclass('public.examinations') AS ex,
            to_regclass('public.exam_question_snapshots') AS eqs,
            to_regclass('public.exam_attempts') AS ea,
            to_regclass('public.exam_responses') AS er,
            to_regclass('public.exam_events') AS ee`
  )) as Array<{
    t?: string | null;
    prt?: string | null;
    ex?: string | null;
    eqs?: string | null;
    ea?: string | null;
    er?: string | null;
    ee?: string | null;
  }>;
  if (
    check[0]?.t &&
    check[0]?.prt &&
    check[0]?.ex &&
    check[0]?.eqs &&
    check[0]?.ea &&
    check[0]?.er &&
    check[0]?.ee
  ) {
    return;
  }

  const ddl = [
    `CREATE TABLE IF NOT EXISTS teachers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      institution TEXT NOT NULL,
      department TEXT NOT NULL,
      designation TEXT NOT NULL,
      default_instructions TEXT NOT NULL,
      preferences_json TEXT NOT NULL,
      gemini_api_key TEXT,
      password_hash TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `ALTER TABLE teachers ADD COLUMN IF NOT EXISTS gemini_api_key TEXT`,
    `CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY,
      teacher_id TEXT NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      file_name TEXT NOT NULL,
      file_type TEXT NOT NULL,
      subject TEXT NOT NULL,
      academic_level TEXT NOT NULL,
      unit_tags_json TEXT NOT NULL,
      file_size BIGINT NOT NULL,
      file_path TEXT,
      extracted_text TEXT NOT NULL,
      chunk_count INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL,
      error_message TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS document_chunks (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      teacher_id TEXT NOT NULL,
      chunk_index INTEGER NOT NULL,
      content TEXT NOT NULL,
      unit_hint TEXT,
      token_count INTEGER NOT NULL,
      embedding_json TEXT,
      keywords_json TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS question_papers (
      id TEXT PRIMARY KEY,
      teacher_id TEXT NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      subject TEXT NOT NULL,
      exam_name TEXT NOT NULL,
      institution_name TEXT NOT NULL,
      total_marks INTEGER NOT NULL,
      duration_minutes INTEGER NOT NULL,
      status TEXT NOT NULL,
      set_label TEXT NOT NULL DEFAULT 'Set A',
      config_json TEXT NOT NULL,
      paper_json TEXT NOT NULL,
      validation_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS chat_messages (
      id TEXT PRIMARY KEY,
      paper_id TEXT NOT NULL REFERENCES question_papers(id) ON DELETE CASCADE,
      teacher_id TEXT NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      applied_summary TEXT,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS activity_logs (
      id TEXT PRIMARY KEY,
      teacher_id TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      summary TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id TEXT PRIMARY KEY,
      teacher_id TEXT NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS examinations (
      id TEXT PRIMARY KEY,
      teacher_id TEXT NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
      paper_id TEXT REFERENCES question_papers(id) ON DELETE SET NULL,
      access_token TEXT NOT NULL,
      title TEXT NOT NULL,
      subject TEXT NOT NULL,
      class_name TEXT NOT NULL DEFAULT '',
      semester TEXT NOT NULL DEFAULT '',
      batch TEXT NOT NULL DEFAULT '',
      scheduled_start_at TEXT NOT NULL,
      duration_minutes INTEGER NOT NULL,
      login_window_minutes INTEGER NOT NULL,
      login_deadline_at TEXT NOT NULL,
      max_marks INTEGER NOT NULL,
      camera_required BOOLEAN NOT NULL DEFAULT FALSE,
      allow_copy_paste BOOLEAN NOT NULL DEFAULT FALSE,
      max_violations INTEGER NOT NULL DEFAULT 3,
      violation_policy TEXT NOT NULL DEFAULT 'auto_submit',
      negative_marking_ratio DOUBLE PRECISION NOT NULL DEFAULT 0,
      instructions_json TEXT NOT NULL,
      status TEXT NOT NULL,
      published_at TEXT,
      results_published_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS exam_question_snapshots (
      id TEXT PRIMARY KEY,
      exam_id TEXT NOT NULL REFERENCES examinations(id) ON DELETE CASCADE,
      source_paper_id TEXT,
      institution_name TEXT NOT NULL,
      exam_name TEXT NOT NULL,
      subject TEXT NOT NULL,
      set_label TEXT NOT NULL DEFAULT 'Set A',
      header_json TEXT NOT NULL,
      general_instructions_json TEXT NOT NULL,
      sections_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS exam_attempts (
      id TEXT PRIMARY KEY,
      exam_id TEXT NOT NULL REFERENCES examinations(id) ON DELETE CASCADE,
      student_name TEXT NOT NULL,
      roll_number TEXT NOT NULL,
      phone_number TEXT NOT NULL,
      status TEXT NOT NULL,
      started_at TEXT,
      expires_at TEXT,
      submitted_at TEXT,
      last_heartbeat_at TEXT,
      camera_status TEXT NOT NULL DEFAULT 'Not Required',
      violation_count INTEGER NOT NULL DEFAULT 0,
      mcq_score DOUBLE PRECISION NOT NULL DEFAULT 0,
      descriptive_score DOUBLE PRECISION NOT NULL DEFAULT 0,
      total_score DOUBLE PRECISION NOT NULL DEFAULT 0,
      evaluation_status TEXT NOT NULL DEFAULT 'Pending',
      termination_reason TEXT,
      ip_hint TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS exam_responses (
      id TEXT PRIMARY KEY,
      attempt_id TEXT NOT NULL REFERENCES exam_attempts(id) ON DELETE CASCADE,
      exam_id TEXT NOT NULL REFERENCES examinations(id) ON DELETE CASCADE,
      question_id TEXT NOT NULL,
      question_type TEXT NOT NULL,
      selected_option TEXT,
      written_answer TEXT,
      max_marks DOUBLE PRECISION NOT NULL DEFAULT 0,
      auto_mcq_marks DOUBLE PRECISION,
      awarded_marks DOUBLE PRECISION,
      teacher_feedback TEXT,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS exam_events (
      id TEXT PRIMARY KEY,
      exam_id TEXT NOT NULL REFERENCES examinations(id) ON DELETE CASCADE,
      attempt_id TEXT REFERENCES exam_attempts(id) ON DELETE CASCADE,
      actor_type TEXT NOT NULL,
      event_type TEXT NOT NULL,
      violation_number INTEGER NOT NULL DEFAULT 0,
      metadata_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_teachers_email_lower ON teachers (LOWER(email))`,
    `CREATE INDEX IF NOT EXISTS idx_reset_tokens_hash ON password_reset_tokens(token_hash)`,
    `CREATE INDEX IF NOT EXISTS idx_docs_teacher ON documents(teacher_id)`,
    `CREATE INDEX IF NOT EXISTS idx_chunks_doc ON document_chunks(document_id)`,
    `CREATE INDEX IF NOT EXISTS idx_papers_teacher ON question_papers(teacher_id)`,
    `CREATE INDEX IF NOT EXISTS idx_chat_paper ON chat_messages(paper_id)`,
    `CREATE INDEX IF NOT EXISTS idx_activity_teacher ON activity_logs(teacher_id)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_exams_token ON examinations(access_token)`,
    `CREATE INDEX IF NOT EXISTS idx_exams_teacher ON examinations(teacher_id)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_exam_snapshots_exam ON exam_question_snapshots(exam_id)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_exam_attempts_roll ON exam_attempts(exam_id, LOWER(roll_number))`,
    `CREATE INDEX IF NOT EXISTS idx_exam_attempts_exam ON exam_attempts(exam_id)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_exam_responses_unique ON exam_responses(attempt_id, question_id)`,
    `CREATE INDEX IF NOT EXISTS idx_exam_events_attempt ON exam_events(attempt_id)`,
  ];

  await sql.transaction((txn) => ddl.map((stmt) => txn.query(stmt)));
}

export async function ensureDbReady(): Promise<void> {
  if (!globalThis.__qpgSchemaPromise) {
    globalThis.__qpgSchemaPromise = withDbRetry(() => initSchema()).catch((err) => {
      globalThis.__qpgSchemaPromise = undefined;
      throw err;
    });
  }
  await globalThis.__qpgSchemaPromise;
}

export async function query<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = []
): Promise<T[]> {
  await ensureDbReady();
  const sql = getClient();
  const rows = await withDbRetry(() => sql.query(text, params));
  return rows as T[];
}

export async function queryOne<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = []
): Promise<T | null> {
  const rows = await query<T>(text, params);
  return rows[0] ?? null;
}

export async function execute(
  text: string,
  params: unknown[] = []
): Promise<void> {
  await ensureDbReady();
  const sql = getClient();
  await withDbRetry(() => sql.query(text, params));
}

export async function runInTransaction(
  statements: Array<{ text: string; params?: unknown[] }>
): Promise<void> {
  if (statements.length === 0) return;
  await ensureDbReady();
  const sql = getClient();
  await withDbRetry(() =>
    sql.transaction((txn) =>
      statements.map((stmt) => txn.query(stmt.text, stmt.params ?? []))
    )
  );
}
