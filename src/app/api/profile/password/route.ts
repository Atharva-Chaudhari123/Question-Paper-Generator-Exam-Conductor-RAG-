import { NextRequest, NextResponse } from "next/server";
import { hashPassword, verifyPassword } from "@/lib/auth";
import { apiErrorResponse, getCurrentTeacherId } from "@/lib/auth-context";
import { execute, queryOne } from "@/lib/db";
import { logActivity } from "@/lib/repositories";

export async function POST(req: NextRequest) {
  try {
    const teacherId = await getCurrentTeacherId();
    const body = (await req.json().catch(() => ({}))) as {
      currentPassword?: string;
      newPassword?: string;
    };

    const currentPassword = String(body.currentPassword || "");
    const newPassword = String(body.newPassword || "");

    if (!currentPassword || !newPassword) {
      return NextResponse.json(
        { error: "Current password and new password are required." },
        { status: 400 }
      );
    }

    if (newPassword.length < 8) {
      return NextResponse.json(
        { error: "New password must be at least 8 characters long." },
        { status: 400 }
      );
    }

    const row = await queryOne<{ password_hash?: string | null }>(
      "SELECT password_hash FROM teachers WHERE id = $1",
      [teacherId]
    );

    if (!row || !verifyPassword(currentPassword, row.password_hash)) {
      return NextResponse.json(
        { error: "Current password is incorrect." },
        { status: 400 }
      );
    }

    await execute(
      "UPDATE teachers SET password_hash = $1, updated_at = $2 WHERE id = $3",
      [hashPassword(newPassword), new Date().toISOString(), teacherId]
    );

    await logActivity({
      teacherId,
      action: "changed-password",
      entityType: "profile",
      entityId: teacherId,
      summary: "Updated account password",
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    return apiErrorResponse(
      error,
      "Failed to update password.",
      "[POST /api/profile/password]"
    );
  }
}
