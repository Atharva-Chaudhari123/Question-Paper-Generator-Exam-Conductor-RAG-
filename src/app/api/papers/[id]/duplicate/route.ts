import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

export const maxDuration = 60;
import { withTeacherAiContext } from "@/lib/auth-context";
import { execute } from "@/lib/db";
import { generateQuestionPaperWithRAG } from "@/lib/generator";
import { ensureMissingEmbeddings } from "@/lib/rag";
import {
  addChatMessage,
  getChunksForDocuments,
  getQuestionPaperById,
  logActivity,
} from "@/lib/repositories";
import { validateQuestionPaperSemantic } from "@/lib/validator";

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  try {
    return await withTeacherAiContext(async (teacher) => {
      const { id } = await ctx.params;
      const source = await getQuestionPaperById(teacher.id, id);
      if (!source) {
        return NextResponse.json({ error: "Question paper not found." }, { status: 404 });
      }

      const body = (await req.json().catch(() => ({}))) as {
        setLabel?: string;
        title?: string;
        mode?: "clone" | "ai-variant";
      };

      const nextSet =
        body.setLabel ||
        (source.setLabel === "Set A"
          ? "Set B"
          : source.setLabel === "Set B"
            ? "Set C"
            : `${source.setLabel} (Alt)`);

      const newId = `paper-${crypto.randomUUID().slice(0, 8)}`;
      const now = new Date().toISOString();
      const clonedTitle =
        body.title || `${source.title.replace(/\s*\(Set [A-Z]\)/i, "")} (${nextSet})`;

      const clonedConfig = {
        ...source.config,
        title: clonedTitle,
        setLabel: nextSet,
      };

      let nextPaper = JSON.parse(JSON.stringify(source.paper));

      if (body.mode === "ai-variant") {
        const avoidQuestions = source.paper.sections.flatMap((s) =>
          s.questions.map((q) => q.text)
        );
        await ensureMissingEmbeddings(
          teacher.id,
          clonedConfig.documentIds?.length ? clonedConfig.documentIds : undefined
        );
        const chunks = await getChunksForDocuments(
          teacher.id,
          clonedConfig.documentIds?.length ? clonedConfig.documentIds : undefined
        );
        nextPaper = await generateQuestionPaperWithRAG({
          config: clonedConfig,
          chunks,
          defaultInstructions: teacher.defaultInstructions,
          avoidQuestions,
        });
      } else {
        nextPaper.header.setLabel = nextSet;
        nextPaper.sections = nextPaper.sections.map(
          (sec: (typeof nextPaper.sections)[number]) => ({
            ...sec,
            questions: sec.questions.map((q: (typeof sec.questions)[number]) => ({
              ...q,
              id: `q-${crypto.randomUUID().slice(0, 8)}`,
              approved: false,
              needsReview: true,
              reviewNote: `Duplicated from ${source.setLabel} — review or regenerate variants`,
            })),
          })
        );
      }

      const validation = await validateQuestionPaperSemantic(nextPaper, clonedConfig);

      await execute(
        `INSERT INTO question_papers (
          id, teacher_id, title, subject, exam_name, institution_name,
          total_marks, duration_minutes, status, set_label,
          config_json, paper_json, validation_json, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
        [
          newId,
          teacher.id,
          clonedTitle,
          source.subject,
          source.examName,
          source.institutionName,
          source.totalMarks,
          source.durationMinutes,
          "Draft",
          nextSet,
          JSON.stringify(clonedConfig),
          JSON.stringify(nextPaper),
          JSON.stringify(validation),
          now,
          now,
        ]
      );

      await addChatMessage({
        paperId: newId,
        teacherId: teacher.id,
        role: "assistant",
        content:
          body.mode === "ai-variant"
            ? `Generated a fresh **AI Variant (${nextSet})** of **${source.title}** using RAG passages while avoiding duplicate questions from ${source.setLabel}.`
            : `Duplicated **${source.title}** as **${nextSet}**. All questions are marked for review so you can regenerate variations before approving.`,
        appliedSummary:
          body.mode === "ai-variant"
            ? `Generated fresh ${nextSet} via RAG`
            : `Created ${nextSet} duplicate`,
      });

      await logActivity({
        teacherId: teacher.id,
        action: body.mode === "ai-variant" ? "variant-generated" : "duplicated",
        entityType: "paper",
        entityId: newId,
        summary:
          body.mode === "ai-variant"
            ? `Generated AI Variant "${clonedTitle}" from ${source.setLabel}`
            : `Duplicated "${source.title}" into "${clonedTitle}"`,
      });

      const created = await getQuestionPaperById(teacher.id, newId);
      return NextResponse.json({ paper: created }, { status: 201 });
    });
  } catch (error) {
    console.error("[POST /api/papers/[id]/duplicate]", error);
    return NextResponse.json(
      { error: "Failed to duplicate question paper." },
      { status: 500 }
    );
  }
}
