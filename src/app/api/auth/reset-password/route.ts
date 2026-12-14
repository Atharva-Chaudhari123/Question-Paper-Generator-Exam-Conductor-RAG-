import { NextRequest, NextResponse } from "next/server";
import {
  buildSessionCookieOptions,
  createSessionToken,
  hashPassword,
  hashResetToken,
} from "@/lib/auth";
import { mapTeacherRow } from "@/lib/auth-context";
import { execute, queryOne } from "@/lib/db";
import { logActivity } from "@/lib/repositories";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      token?: string;
      newPassword?: string;
    };

    const rawToken = String(body.token || "").trim();
    const newPassword = String(body.newPassword || "");

    if (!rawToken) {
      return NextResponse.json(
        { error: "Reset token is required." },
        { status: 400 }
      );
    }

    if (newPassword.length < 8) {
      return NextResponse.json(
        { error: "New password must be at least 8 characters long." },
        { status: 400 }
      );
    }

    const tokenHash = hashResetToken(rawToken);
    const record = await queryOne<{
      id: string;
      teacher_id: string;
      expires_at: string;
      used_at: string | null;
    }>(
      `SELECT id, teacher_id, expires_at, used_at
       FROM password_reset_tokens
       WHERE token_hash = $1`,
      [tokenHash]
    );

    if (!record || record.used_at) {
      return NextResponse.json(
        { error: "Invalid or already used password reset token." },
        { status: 400 }
      );
    }

    if (new Date(record.expires_at).getTime() <= Date.now()) {
      return NextResponse.json(
        { error: "This password reset token has expired. Request a new one." },
        { status: 400 }
      );
    }

    const now = new Date().toISOString();
    await execute(
      "UPDATE teachers SET password_hash = $1, updated_at = $2 WHERE id = $3",
      [hashPassword(newPassword), now, record.teacher_id]
    );

    await execute(
      "UPDATE password_reset_tokens SET used_at = $1 WHERE id = $2",
      [now, record.id]
    );

    await logActivity({
      teacherId: record.teacher_id,
      action: "reset-password",
      entityType: "profile",
      entityId: record.teacher_id,
      summary: "Reset account password",
    });

    const teacherRow = await queryOne<Record<string, unknown>>(
      "SELECT * FROM teachers WHERE id = $1",
      [record.teacher_id]
    );

    const sessionToken = createSessionToken(record.teacher_id);
    const res = NextResponse.json({
      success: true,
      teacher: teacherRow ? mapTeacherRow(teacherRow) : null,
    });
    res.cookies.set({
      ...buildSessionCookieOptions(req),
      value: sessionToken,
    });
    return res;
  } catch (error) {
    console.error("[POST /api/auth/reset-password]", error);
    return NextResponse.json(
      { error: "Failed to reset password." },
      { status: 500 }
    );
  }
}
