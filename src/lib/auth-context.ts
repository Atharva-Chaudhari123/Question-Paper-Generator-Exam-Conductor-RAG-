import { getDb } from "./db";
import { seedDatabaseIfEmpty } from "./seed";
import { TeacherProfile } from "./types";

/**
 * Future Auth Integration Hook:
 * Currently authentication is intentionally disabled per project milestone.
 * Every entity in SQLite is already scoped by `teacher_id`.
 * When adding authentication later (NextAuth / JWT / Session Cookies),
 * resolve the authenticated user's teacher ID here and enforce unauthorized responses.
 */
export const DEFAULT_TEACHER_ID = "teacher-default";

export async function getCurrentTeacherId(): Promise<string> {
  const db = getDb();
  await seedDatabaseIfEmpty(db);
  return DEFAULT_TEACHER_ID;
}

export async function getCurrentTeacher(): Promise<TeacherProfile> {
  const db = getDb();
  await seedDatabaseIfEmpty(db);
  const row = db
    .prepare("SELECT * FROM teachers WHERE id = ?")
    .get(DEFAULT_TEACHER_ID) as Record<string, unknown> | undefined;

  if (!row) {
    throw new Error("Default teacher profile not found.");
  }

  return {
    id: String(row.id),
    name: String(row.name),
    email: String(row.email),
    institution: String(row.institution),
    department: String(row.department),
    designation: String(row.designation),
    defaultInstructions: String(row.default_instructions),
    preferences: JSON.parse(String(row.preferences_json)),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}
