import { NextRequest, NextResponse } from "next/server";
import { withTeacherAiContext } from "@/lib/auth-context";
import { applyWorkspaceChatInstruction } from "@/lib/generator";
import { ensureMissingEmbeddings } from "@/lib/rag";
import {
  addChatMessage,
  getChunksForDocuments,
  getQuestionPaperById,
  listChatMessages,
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
    const record = getQuestionPaperById(teacherId, id);
    if (!record) {
      return NextResponse.json({ error: "Question paper not found." }, { status: 404 });
    }

    const { message } = (await req.json()) as { message: string };
    if (!message || !message.trim()) {
      return NextResponse.json(
        { error: "Instruction message cannot be empty." },
        { status: 400 }
      );
    }

    // Load prior conversation history BEFORE appending current turn
    const history = listChatMessages(teacherId, id);

    const userMsg = addChatMessage({
      paperId: id,
      teacherId,
      role: "user",
      content: message.trim(),
    });

    await ensureMissingEmbeddings(
      teacherId,
      record.config.documentIds?.length ? record.config.documentIds : undefined
    );

    let chunks = getChunksForDocuments(
      teacherId,
      record.config.documentIds?.length ? record.config.documentIds : undefined
    );
    if (chunks.length === 0) {
      chunks = getChunksForDocuments(teacherId);
    }

    const result = await applyWorkspaceChatInstruction({
      paper: record.paper,
      config: record.config,
      instruction: message.trim(),
      history,
      chunks,
    });

    const updatedPaper = result.updatedPaper
      ? saveQuestionPaperUpdate({
          teacherId,
          paperId: id,
          paper: result.updatedPaper,
          status: record.status === "Approved" ? "Under Review" : record.status,
        })
      : record;

    const assistantMsg = addChatMessage({
      paperId: id,
      teacherId,
      role: "assistant",
      content: result.assistantReply,
      appliedSummary: result.appliedSummary,
    });

      return NextResponse.json({
        paper: updatedPaper,
        userMessage: userMsg,
        assistantMessage: assistantMsg,
      });
    });
  } catch (error) {
    console.error("[POST /api/papers/[id]/chat]", error);
    return NextResponse.json(
      { error: "Failed to process AI workspace instruction." },
      { status: 500 }
    );
  }
}
