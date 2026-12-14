import { NextRequest, NextResponse } from "next/server";
import {
  buildSessionCookieOptions,
  createSessionToken,
  normalizeEmail,
  verifyPassword,
} from "@/lib/auth";
import { mapTeacherRow } from "@/lib/auth-context";
import { queryOne } from "@/lib/db";
import { seedDatabaseIfEmpty } from "@/lib/seed";

export async function POST(req: NextRequest) {
  try {
    await seedDatabaseIfEmpty();

    const body = (await req.json().catch(() => ({}))) as {
      email?: string;
      password?: string;
    };

    const email = normalizeEmail(String(body.email || ""));
    const password = String(body.password || "");

    if (!email || !password) {
      return NextResponse.json(
        { error: "Email and password are required." },
        { status: 400 }
      );
    }

    const row = await queryOne<Record<string, unknown>>(
      "SELECT * FROM teachers WHERE LOWER(email) = LOWER($1)",
      [email]
    );

    if (
      !row ||
      !verifyPassword(
        password,
        row.password_hash ? String(row.password_hash) : null
      )
    ) {
      return NextResponse.json(
        { error: "Invalid email address or password." },
        { status: 401 }
      );
    }

    const teacher = mapTeacherRow(row);
    const token = createSessionToken(teacher.id);

    const res = NextResponse.json({ teacher });
    res.cookies.set({
      ...buildSessionCookieOptions(req),
      value: token,
    });
    return res;
  } catch (error) {
    console.error("[POST /api/auth/login]", error);
    return NextResponse.json(
      { error: "Failed to sign in. Please try again." },
      { status: 500 }
    );
  }
}
