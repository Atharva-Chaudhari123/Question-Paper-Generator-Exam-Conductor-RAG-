import { NextRequest, NextResponse } from "next/server";
import { getCurrentTeacherId } from "@/lib/auth-context";
import { applyWorkspaceChatInstruction } from "@/lib/generator";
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
    const teacherId = await getCurrentTeacherId();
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

    const userMsg = addChatMessage({
      paperId: id,
      teacherId,
      role: "user",
      content: message.trim(),
    });

    const chunks = getChunksForDocuments(
      teacherId,
      record.config.documentIds?.length ? record.config.documentIds : undefined
    );

    const result = await applyWorkspaceChatInstruction({
      paper: record.paper,
      config: record.config,
      instruction: message.trim(),
      chunks,
    });

    const updatedPaper = saveQuestionPaperUpdate({
      teacherId,
      paperId: id,
      paper: result.updatedPaper,
      status: record.status === "Approved" ? "Under Review" : record.status,
    });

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
  } catch (error) {
    console.error("[POST /api/papers/[id]/chat]", error);
    return NextResponse.json(
      { error: "Failed to process AI workspace instruction." },
      { status: 500 }
    );
  }
}
