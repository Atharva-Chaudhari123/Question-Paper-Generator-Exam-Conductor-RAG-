import { NextRequest, NextResponse } from "next/server";
import { getCurrentTeacher } from "@/lib/auth-context";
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
    console.error("[POST /api/profile/api-key]", error);
    return NextResponse.json(
      { error: "Failed to save Gemini API key." },
      { status: 500 }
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
    console.error("[DELETE /api/profile/api-key]", error);
    return NextResponse.json(
      { error: "Failed to remove Gemini API key." },
      { status: 500 }
    );
  }
}
