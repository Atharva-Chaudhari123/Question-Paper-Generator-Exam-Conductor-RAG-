import { NextRequest, NextResponse } from "next/server";
import {
  apiErrorResponse,
  getCurrentTeacherId,
  withTeacherAiContext,
} from "@/lib/auth-context";
import { execute } from "@/lib/db";
import { hasGeminiKey } from "@/lib/gemini";
import {
  getQuestionPaperById,
  listChatMessages,
  logActivity,
  saveQuestionPaperUpdate,
} from "@/lib/repositories";
import { PaperStatus, QuestionPaperConfig, QuestionPaperContent } from "@/lib/types";
import { validateQuestionPaperSemantic } from "@/lib/validator";

export async function GET(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  try {
    return await withTeacherAiContext(async (teacher) => {
      const teacherId = teacher.id;
      const { id } = await ctx.params;
      const record = await getQuestionPaperById(teacherId, id);
      if (!record) {
        return NextResponse.json({ error: "Question paper not found." }, { status: 404 });
      }
      const messages = await listChatMessages(teacherId, id);
      return NextResponse.json({
        paper: record,
        messages,
        aiMode: hasGeminiKey() ? "gemini" : "local-rag-fallback",
      });
    });
  } catch (error) {
    return apiErrorResponse(
      error,
      "Failed to load question paper.",
      "[GET /api/papers/[id]]"
    );
  }
}

export async function PATCH(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  try {
    return await withTeacherAiContext(async (teacher) => {
      const teacherId = teacher.id;
      const { id } = await ctx.params;
      const existing = await getQuestionPaperById(teacherId, id);
      if (!existing) {
        return NextResponse.json({ error: "Question paper not found." }, { status: 404 });
      }

      const body = (await req.json()) as {
        paper?: QuestionPaperContent;
        config?: QuestionPaperConfig;
        status?: PaperStatus;
        title?: string;
        approveAllQuestions?: boolean;
      };

      const nextPaper = body.paper || existing.paper;
      const nextConfig = body.config || existing.config;

      if (body.approveAllQuestions) {
        nextPaper.sections = nextPaper.sections.map((sec) => ({
          ...sec,
          questions: sec.questions.map((q) => ({
            ...q,
            approved: true,
            needsReview: false,
          })),
        }));
      }

      const validation = await validateQuestionPaperSemantic(nextPaper, nextConfig);

      if (body.status === "Approved" && validation.blockingErrors.length > 0) {
        return NextResponse.json(
          {
            error:
              "Cannot approve question paper while blocking validation errors exist.",
            validation,
          },
          { status: 400 }
        );
      }

      const updated = await saveQuestionPaperUpdate({
        teacherId,
        paperId: id,
        paper: nextPaper,
        config: nextConfig,
        status: body.status,
        title: body.title,
        precomputedValidation: validation,
      });

      if (body.status && body.status !== existing.status) {
        await logActivity({
          teacherId,
          action: body.status.toLowerCase(),
          entityType: "paper",
          entityId: id,
          summary: `Marked "${updated?.title}" as ${body.status}`,
        });
      }

      return NextResponse.json({ paper: updated });
    });
  } catch (error) {
    return apiErrorResponse(
      error,
      "Failed to update question paper.",
      "[PATCH /api/papers/[id]]"
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  try {
    const teacherId = await getCurrentTeacherId();
    const { id } = await ctx.params;
    const existing = await getQuestionPaperById(teacherId, id);
    if (!existing) {
      return NextResponse.json({ error: "Question paper not found." }, { status: 404 });
    }

    await execute(
      "DELETE FROM question_papers WHERE id = $1 AND teacher_id = $2",
      [id, teacherId]
    );

    await logActivity({
      teacherId,
      action: "deleted",
      entityType: "paper",
      entityId: id,
      summary: `Deleted question paper "${existing.title}"`,
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    return apiErrorResponse(
      error,
      "Failed to delete question paper.",
      "[DELETE /api/papers/[id]]"
    );
  }
}
