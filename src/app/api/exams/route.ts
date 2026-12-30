import { NextRequest, NextResponse } from "next/server";
import { apiErrorResponse, getCurrentTeacher } from "@/lib/auth-context";
import {
  createExamination,
  listExaminations,
} from "@/lib/exam-repositories";

export async function GET() {
  try {
    const teacher = await getCurrentTeacher();
    const exams = await listExaminations(teacher.id);

    const summary = {
      totalExams: exams.length,
      scheduledCount: exams.filter((e) => e.effectiveStatus === "Scheduled").length,
      liveCount: exams.filter((e) => e.effectiveStatus === "Live").length,
      completedCount: exams.filter((e) =>
        ["Completed", "Evaluation Pending", "Evaluated", "Results Published"].includes(
          e.effectiveStatus
        )
      ).length,
      totalAttempts: exams.reduce((sum, e) => sum + (e.attemptCount || 0), 0),
    };

    return NextResponse.json({ exams, summary });
  } catch (error) {
    return apiErrorResponse(
      error,
      "Failed to load examinations.",
      "[GET /api/exams]"
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const teacher = await getCurrentTeacher();
    const body = await req.json();

    if (!body?.paperId || !body?.scheduledStartAt) {
      return NextResponse.json(
        { error: "Question paper and scheduled start time are required." },
        { status: 400 }
      );
    }

    const created = await createExamination({
      teacherId: teacher.id,
      paperId: String(body.paperId),
      title: String(body.title || ""),
      subject: body.subject ? String(body.subject) : undefined,
      className: body.className ? String(body.className) : undefined,
      semester: body.semester ? String(body.semester) : undefined,
      batch: body.batch ? String(body.batch) : undefined,
      scheduledStartAt: String(body.scheduledStartAt),
      durationMinutes: Number(body.durationMinutes || 60),
      loginWindowMinutes: Number(body.loginWindowMinutes || 15),
      cameraRequired: Boolean(body.cameraRequired),
      allowCopyPaste: Boolean(body.allowCopyPaste),
      maxViolations:
        body.maxViolations !== undefined ? Number(body.maxViolations) : 3,
      violationPolicy:
        body.violationPolicy === "terminate" ? "terminate" : "auto_submit",
      negativeMarkingRatio:
        body.negativeMarkingRatio !== undefined
          ? Number(body.negativeMarkingRatio)
          : 0,
      instructions: Array.isArray(body.instructions)
        ? body.instructions.map(String)
        : undefined,
      publishImmediately: Boolean(body.publishImmediately),
    });

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    if (error instanceof Error && /required|not found/i.test(error.message)) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return apiErrorResponse(
      error,
      "Failed to create examination.",
      "[POST /api/exams]"
    );
  }
}
