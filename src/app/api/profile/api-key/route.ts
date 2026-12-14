import { NextRequest, NextResponse } from "next/server";
import { apiErrorResponse, getCurrentTeacher } from "@/lib/auth-context";
import { verifyGeminiApiKey } from "@/lib/gemini";
import { logActivity, setTeacherGeminiKey } from "@/lib/repositories";

export async function POST(req: NextRequest) {
  try {
    const teacher = await getCurrentTeacher();
    const { apiKey } = (await req.json()) as { apiKey?: string };

    if (!apiKey || !apiKey.trim()) {
      return NextResponse.json(
        { error: "Please enter a Gemini API key." },
        { status: 400 }
      );
    }

    const check = await verifyGeminiApiKey(apiKey);
    if (!check.valid) {
      return NextResponse.json(
        { error: check.error || "Invalid Gemini API key." },
        { status: 400 }
      );
    }

    await setTeacherGeminiKey(teacher.id, apiKey.trim());
    await logActivity({
      teacherId: teacher.id,
      action: "updated",
      entityType: "profile",
      entityId: teacher.id,
      summary: "Saved and verified personal Gemini API key",
    });

    const updated = await getCurrentTeacher();
    return NextResponse.json({ teacher: updated });
  } catch (error) {
    return apiErrorResponse(
      error,
      "Failed to save Gemini API key.",
      "[POST /api/profile/api-key]"
    );
  }
}

export async function DELETE() {
  try {
    const teacher = await getCurrentTeacher();
    await setTeacherGeminiKey(teacher.id, null);
    await logActivity({
      teacherId: teacher.id,
      action: "deleted",
      entityType: "profile",
      entityId: teacher.id,
      summary: "Removed personal Gemini API key",
    });
    const updated = await getCurrentTeacher();
    return NextResponse.json({ teacher: updated });
  } catch (error) {
    return apiErrorResponse(
      error,
      "Failed to remove Gemini API key.",
      "[DELETE /api/profile/api-key]"
    );
  }
}
