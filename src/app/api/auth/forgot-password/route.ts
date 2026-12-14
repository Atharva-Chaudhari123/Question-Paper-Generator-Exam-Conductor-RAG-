import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { hashResetToken, normalizeEmail } from "@/lib/auth";
import { execute, queryOne } from "@/lib/db";
import { logActivity } from "@/lib/repositories";
import { seedDatabaseIfEmpty } from "@/lib/seed";

export async function POST(req: NextRequest) {
  try {
    await seedDatabaseIfEmpty();

    const body = (await req.json().catch(() => ({}))) as { email?: string };
    const email = normalizeEmail(String(body.email || ""));

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        { error: "Please enter a valid email address." },
        { status: 400 }
      );
    }

    const teacher = await queryOne<{ id: string; email: string }>(
      "SELECT id, email FROM teachers WHERE LOWER(email) = LOWER($1)",
      [email]
    );

    if (!teacher) {
      return NextResponse.json({
        ok: true,
        accountFound: false,
        message:
          "If an account exists for that email, a password reset link has been generated.",
      });
    }

    const rawToken = crypto.randomBytes(16).toString("hex");
    const tokenHash = hashResetToken(rawToken);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 30 * 60 * 1000).toISOString();

    await execute(
      "UPDATE password_reset_tokens SET used_at = $1 WHERE teacher_id = $2 AND used_at IS NULL",
      [now.toISOString(), teacher.id]
    );

    await execute(
      `INSERT INTO password_reset_tokens (id, teacher_id, token_hash, expires_at, used_at, created_at)
       VALUES ($1, $2, $3, $4, NULL, $5)`,
      [
        `rst-${crypto.randomUUID().slice(0, 12)}`,
        teacher.id,
        tokenHash,
        expiresAt,
        now.toISOString(),
      ]
    );

    await logActivity({
      teacherId: teacher.id,
      action: "requested-reset",
      entityType: "profile",
      entityId: teacher.id,
      summary: "Generated password reset token",
    });

    // Since no outbound SMTP server is configured, return preview reset token directly
    // so the user can complete the reset flow in the UI right away.
    return NextResponse.json({
      ok: true,
      accountFound: true,
      message:
        "Password reset token generated (valid for 30 minutes). Email preview mode is active because SMTP is not configured.",
      resetToken: rawToken,
      resetUrl: `/forgot-password?token=${rawToken}`,
    });
  } catch (error) {
    console.error("[POST /api/auth/forgot-password]", error);
    return NextResponse.json(
      { error: "Failed to process password reset request." },
      { status: 500 }
    );
  }
}
