import { NextRequest, NextResponse } from "next/server";
import { getCurrentTeacher } from "@/lib/auth-context";
import { updateTeacherProfile } from "@/lib/repositories";

export async function GET() {
  try {
    const teacher = await getCurrentTeacher();
    return NextResponse.json({ teacher });
  } catch (error) {
    console.error("[GET /api/profile]", error);
    return NextResponse.json(
      { error: "Failed to load teacher profile." },
      { status: 500 }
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
    console.error("[PATCH /api/profile]", error);
    return NextResponse.json(
      { error: "Failed to update profile." },
      { status: 500 }
    );
  }
}
