import { NextRequest, NextResponse } from "next/server";
import { apiErrorResponse, getCurrentTeacher } from "@/lib/auth-context";
import { updateTeacherProfile } from "@/lib/repositories";

export async function GET() {
  try {
    const teacher = await getCurrentTeacher();
    return NextResponse.json({ teacher });
  } catch (error) {
    return apiErrorResponse(
      error,
      "Failed to load teacher profile.",
      "[GET /api/profile]"
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const teacher = await getCurrentTeacher();
    const body = await req.json();
    const updated = await updateTeacherProfile(teacher.id, body);
    return NextResponse.json({
      teacher: {
        ...updated,
        activeAiSource: teacher.activeAiSource,
      },
    });
  } catch (error) {
    if (
      error instanceof Error &&
      /valid email|already uses this email/i.test(error.message)
    ) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return apiErrorResponse(
      error,
      "Failed to update profile.",
      "[PATCH /api/profile]"
    );
  }
}
