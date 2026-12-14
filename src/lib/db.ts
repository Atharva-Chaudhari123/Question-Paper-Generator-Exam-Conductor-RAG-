import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

const DATA_DIR = path.join(process.cwd(), "data");
const UPLOADS_DIR = path.join(DATA_DIR, "uploads");
const DB_PATH = path.join(DATA_DIR, "app.db");

declare global {
  var __qpgDb: Database.Database | undefined;
  var __qpgSeeded: boolean | undefined;
}

export function getUploadsDir(): string {
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
  return UPLOADS_DIR;
}

function initSchema(db: Database.Database) {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS teachers (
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
    );

    CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY,
      teacher_id TEXT NOT NULL,
      title TEXT NOT NULL,
      file_name TEXT NOT NULL,
      file_type TEXT NOT NULL,
      subject TEXT NOT NULL,
      academic_level TEXT NOT NULL,
      unit_tags_json TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      file_path TEXT,
      extracted_text TEXT NOT NULL,
      chunk_count INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL,
      error_message TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (teacher_id) REFERENCES teachers(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS document_chunks (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL,
      teacher_id TEXT NOT NULL,
      chunk_index INTEGER NOT NULL,
      content TEXT NOT NULL,
      unit_hint TEXT,
      token_count INTEGER NOT NULL,
      embedding_json TEXT,
      keywords_json TEXT NOT NULL,
      FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS question_papers (
      id TEXT PRIMARY KEY,
      teacher_id TEXT NOT NULL,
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
      updated_at TEXT NOT NULL,
      FOREIGN KEY (teacher_id) REFERENCES teachers(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS chat_messages (
      id TEXT PRIMARY KEY,
      paper_id TEXT NOT NULL,
      teacher_id TEXT NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      applied_summary TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (paper_id) REFERENCES question_papers(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS activity_logs (
      id TEXT PRIMARY KEY,
      teacher_id TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      summary TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_docs_teacher ON documents(teacher_id);
    CREATE INDEX IF NOT EXISTS idx_chunks_doc ON document_chunks(document_id);
    CREATE INDEX IF NOT EXISTS idx_papers_teacher ON question_papers(teacher_id);
    CREATE INDEX IF NOT EXISTS idx_chat_paper ON chat_messages(paper_id);
    CREATE INDEX IF NOT EXISTS idx_activity_teacher ON activity_logs(teacher_id);
  `);

  // Safe incremental column migrations for existing local SQLite databases
  const cols = db.prepare("PRAGMA table_info(teachers)").all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === "gemini_api_key")) {
    db.exec("ALTER TABLE teachers ADD COLUMN gemini_api_key TEXT");
  }
}

export function getDb(): Database.Database {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  getUploadsDir();

  if (!globalThis.__qpgDb) {
    const db = new Database(DB_PATH);
    initSchema(db);
    globalThis.__qpgDb = db;
  }

  return globalThis.__qpgDb;
}
