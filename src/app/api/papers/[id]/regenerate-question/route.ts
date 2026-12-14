import { NextRequest, NextResponse } from "next/server";
import { withTeacherAiContext } from "@/lib/auth-context";

export const maxDuration = 60;
import { regenerateSingleQuestion } from "@/lib/generator";
import { ensureMissingEmbeddings } from "@/lib/rag";
import {
  addChatMessage,
  getChunksForDocuments,
  getQuestionPaperById,
  saveQuestionPaperUpdate,
} from "@/lib/repositories";

export async function POST(
  req: NextRequest,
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

      const { questionId, instruction } = (await req.json()) as {
        questionId: string;
        instruction?: string;
      };

      if (!questionId) {
        return NextResponse.json(
          { error: "questionId is required." },
          { status: 400 }
        );
      }

      await ensureMissingEmbeddings(
        teacherId,
        record.config.documentIds?.length ? record.config.documentIds : undefined
      );

      let chunks = await getChunksForDocuments(
        teacherId,
        record.config.documentIds?.length ? record.config.documentIds : undefined
      );
      if (chunks.length === 0) {
        chunks = await getChunksForDocuments(teacherId);
      }

      const { updatedPaper, regeneratedQuestion } = await regenerateSingleQuestion({
        paper: record.paper,
        config: record.config,
        questionId,
        instruction,
        chunks,
      });

      const saved = await saveQuestionPaperUpdate({
        teacherId,
        paperId: id,
        paper: updatedPaper,
        status: record.status === "Approved" ? "Under Review" : record.status,
      });

      await addChatMessage({
        paperId: id,
        teacherId,
        role: "assistant",
        content: instruction?.trim()
          ? `Regenerated **Q${regeneratedQuestion.questionNumber}** following your instruction ("${instruction.trim()}") — topic: ${regeneratedQuestion.unitOrTopic}, ${regeneratedQuestion.difficulty}, Bloom: ${regeneratedQuestion.bloomLevel}.`
          : `Regenerated **Q${regeneratedQuestion.questionNumber}** (${regeneratedQuestion.unitOrTopic}, ${regeneratedQuestion.difficulty}). Marked for teacher review on the canvas.`,
        appliedSummary: `Regenerated Q${regeneratedQuestion.questionNumber}`,
      });

      return NextResponse.json({
        paper: saved,
        regeneratedQuestion,
      });
    });
  } catch (error) {
    console.error("[POST /api/papers/[id]/regenerate-question]", error);
    return NextResponse.json(
      { error: "Failed to regenerate question." },
      { status: 500 }
    );
  }
}
