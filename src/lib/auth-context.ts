import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "./auth";
import { isTransientDbError, queryOne } from "./db";
import { runWithGeminiKey } from "./gemini";
import { getTeacherGeminiKey, maskApiKey } from "./repositories";
import { seedDatabaseIfEmpty } from "./seed";
import { TeacherProfile } from "./types";

export class UnauthorizedError extends Error {
  status = 401;
  constructor(message = "Authentication required. Please sign in.") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

export function isUnauthorizedError(error: unknown): error is UnauthorizedError {
  return (
    error instanceof UnauthorizedError ||
    (typeof error === "object" &&
      error !== null &&
      "status" in error &&
      (error as { status?: number }).status === 401)
  );
}

export function mapTeacherRow(row: Record<string, unknown>): TeacherProfile {
  const rawUserKey = row.gemini_api_key ? String(row.gemini_api_key).trim() : null;
  const hasServerEnv = Boolean(
    process.env.GEMINI_API_KEY?.trim() &&
      process.env.GEMINI_API_KEY.trim().length > 10
  );

  const activeAiSource: TeacherProfile["activeAiSource"] = rawUserKey
    ? "user-key"
    : hasServerEnv
      ? "server-env"
      : "local-fallback";

  return {
    id: String(row.id),
    name: String(row.name),
    email: String(row.email),
    institution: String(row.institution),
    department: String(row.department),
    designation: String(row.designation),
    defaultInstructions: String(row.default_instructions),
    preferences: JSON.parse(String(row.preferences_json)),
    hasCustomGeminiKey: Boolean(rawUserKey),
    maskedGeminiKey: maskApiKey(rawUserKey),
    activeAiSource,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

async function resolveAuthenticatedTeacherRow(): Promise<Record<string, unknown> | null> {
  await seedDatabaseIfEmpty();

  const cookieStore = await cookies();
  const sessionToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const session = verifySessionToken(sessionToken);
  if (!session) {
    return null;
  }

  const row = await queryOne<Record<string, unknown>>(
    "SELECT * FROM teachers WHERE id = $1",
    [session.teacherId]
  );

  return row;
}

export async function getOptionalTeacher(): Promise<TeacherProfile | null> {
  const row = await resolveAuthenticatedTeacherRow();
  return row ? mapTeacherRow(row) : null;
}

export async function getCurrentTeacherId(): Promise<string> {
  const row = await resolveAuthenticatedTeacherRow();
  if (!row) {
    throw new UnauthorizedError();
  }
  return String(row.id);
}

export async function getCurrentTeacher(): Promise<TeacherProfile> {
  const row = await resolveAuthenticatedTeacherRow();
  if (!row) {
    throw new UnauthorizedError();
  }
  return mapTeacherRow(row);
}

export async function withTeacherAiContext(
  fn: (teacher: TeacherProfile) => Promise<Response>
): Promise<Response> {
  try {
    const teacher = await getCurrentTeacher();
    const userKey = await getTeacherGeminiKey(teacher.id);
    return await runWithGeminiKey(userKey, () => fn(teacher));
  } catch (error) {
    if (isUnauthorizedError(error)) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    throw error;
  }
}

export function apiErrorResponse(
  error: unknown,
  fallbackMessage: string,
  logTag: string
): NextResponse {
  if (isUnauthorizedError(error)) {
    return NextResponse.json({ error: error.message }, { status: 401 });
  }
  console.error(logTag, error);
  if (isTransientDbError(error)) {
    return NextResponse.json(
      {
        error:
          "Database connection was interrupted while fetching study materials. Please try again.",
      },
      { status: 503 }
    );
  }
  return NextResponse.json({ error: fallbackMessage }, { status: 500 });
}
