import { NextRequest, NextResponse } from "next/server";
import { apiErrorResponse, getCurrentTeacher } from "@/lib/auth-context";
import { listExamMonitoringState } from "@/lib/exam-repositories";
import { isLiveKitConfigured } from "@/lib/livekit";

export async function GET(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  try {
    const teacher = await getCurrentTeacher();
    const { id } = await ctx.params;

    const state = await listExamMonitoringState(teacher.id, id);
    if (!state) {
      return NextResponse.json(
        { error: "Examination not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({
      ...state,
      livekitConfigured: isLiveKitConfigured(),
    });
  } catch (error) {
    return apiErrorResponse(
      error,
      "Failed to load live examination monitoring state.",
      "[GET /api/exams/[id]/monitor]"
    );
  }
}
