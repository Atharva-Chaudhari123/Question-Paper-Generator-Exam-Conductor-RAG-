import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  buildSessionCookieOptions,
  createSessionToken,
  hashPassword,
  normalizeEmail,
} from "@/lib/auth";
import { mapTeacherRow } from "@/lib/auth-context";
import {
  execute,
  isMissingDbConfigError,
  isTransientDbError,
  queryOne,
} from "@/lib/db";
import { logActivity } from "@/lib/repositories";
import { seedDatabaseIfEmpty } from "@/lib/seed";

export async function POST(req: NextRequest) {
  try {
    await seedDatabaseIfEmpty();

    const body = (await req.json().catch(() => ({}))) as {
      name?: string;
      email?: string;
      password?: string;
      institution?: string;
      department?: string;
      designation?: string;
    };

    const name = String(body.name || "").trim();
    const email = normalizeEmail(String(body.email || ""));
    const password = String(body.password || "");
    const institution =
      String(body.institution || "").trim() || "Academic Institution";
    const department =
      String(body.department || "").trim() || "Department";
    const designation =
      String(body.designation || "").trim() || "Faculty Member";

    if (!name || name.length < 2) {
      return NextResponse.json(
        { error: "Please enter your full name." },
        { status: 400 }
      );
    }

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        { error: "Please enter a valid email address." },
        { status: 400 }
      );
    }

    if (password.length < 8) {
      return NextResponse.json(
        { error: "Password must be at least 8 characters long." },
        { status: 400 }
      );
    }

    const existing = await queryOne<{ id: string }>(
      "SELECT id FROM teachers WHERE LOWER(email) = LOWER($1)",
      [email]
    );
    if (existing) {
      return NextResponse.json(
        { error: "An account with this email address already exists." },
        { status: 409 }
      );
    }

    const teacherId = `teacher-${crypto.randomUUID().slice(0, 12)}`;
    const now = new Date().toISOString();
    const defaultInstructions =
      "1. All questions are compulsory unless stated otherwise.\n" +
      "2. Figures to the right indicate full marks.\n" +
      "3. Draw neat labeled diagrams wherever necessary.";
    const defaultPrefs = JSON.stringify({
      defaultDurationMinutes: 180,
      defaultTotalMarks: 50,
      includeBloomByDefault: true,
      includeMarkingSchemeByDefault: true,
      compactPaperLayout: false,
    });

    await execute(
      `INSERT INTO teachers (
        id, name, email, institution, department, designation,
        default_instructions, preferences_json, password_hash, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        teacherId,
        name,
        email,
        institution,
        department,
        designation,
        defaultInstructions,
        defaultPrefs,
        hashPassword(password),
        now,
        now,
      ]
    );

    await logActivity({
      teacherId,
      action: "registered",
      entityType: "profile",
      entityId: teacherId,
      summary: `Created isolated faculty workspace for ${name}`,
    });

    const createdRow = await queryOne<Record<string, unknown>>(
      "SELECT * FROM teachers WHERE id = $1",
      [teacherId]
    );

    const token = createSessionToken(teacherId);
    const res = NextResponse.json(
      { teacher: createdRow ? mapTeacherRow(createdRow) : null },
      { status: 201 }
    );
    res.cookies.set({
      ...buildSessionCookieOptions(req),
      value: token,
    });
    return res;
  } catch (error) {
    console.error("[POST /api/auth/register]", error);
    const pgCode = (error as { code?: string })?.code;
    if (pgCode === "23505") {
      return NextResponse.json(
        { error: "An account with this email address already exists." },
        { status: 409 }
      );
    }
    if (isMissingDbConfigError(error)) {
      return NextResponse.json(
        {
          error:
            "Server database is not configured (DATABASE_URL missing in environment variables).",
        },
        { status: 500 }
      );
    }
    if (isTransientDbError(error)) {
      return NextResponse.json(
        {
          error:
            "Database connection timed out or is waking up. Please wait a moment and try again.",
        },
        { status: 503 }
      );
    }
    return NextResponse.json(
      { error: "Failed to register account. Please try again." },
      { status: 500 }
    );
  }
}
