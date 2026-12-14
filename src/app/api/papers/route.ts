import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getCurrentTeacher, withTeacherAiContext } from "@/lib/auth-context";
import { execute } from "@/lib/db";
import { generateQuestionPaperWithRAG } from "@/lib/generator";
import { ensureMissingEmbeddings } from "@/lib/rag";
import {
  addChatMessage,
  getChunksForDocuments,
  getQuestionPaperById,
  listQuestionPapers,
  logActivity,
} from "@/lib/repositories";
import { QuestionPaperConfig } from "@/lib/types";
import { validateQuestionPaper } from "@/lib/validator";

export async function GET(req: NextRequest) {
  try {
    const teacher = await getCurrentTeacher();
    const { searchParams } = req.nextUrl;
    const status = searchParams.get("status")?.trim();
    const queryText = searchParams.get("q")?.trim().toLowerCase();

    let papers = await listQuestionPapers(teacher.id);

    if (status && status !== "All") {
      papers = papers.filter((p) => p.status === status);
    }
    if (queryText) {
      papers = papers.filter(
        (p) =>
          p.title.toLowerCase().includes(queryText) ||
          p.subject.toLowerCase().includes(queryText) ||
          p.examName.toLowerCase().includes(queryText)
      );
    }

    return NextResponse.json({ papers });
  } catch (error) {
    console.error("[GET /api/papers]", error);
    return NextResponse.json(
      { error: "Failed to load question papers." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    return await withTeacherAiContext(async (teacher) => {
      const config = (await req.json()) as QuestionPaperConfig;

      if (!config.subject || !config.examName || !config.sectionBlueprints?.length) {
        return NextResponse.json(
          { error: "Subject, exam name, and at least one section are required." },
          { status: 400 }
        );
      }

      await ensureMissingEmbeddings(
        teacher.id,
        config.documentIds?.length ? config.documentIds : undefined
      );

      const chunks = await getChunksForDocuments(
        teacher.id,
        config.documentIds?.length ? config.documentIds : undefined
      );

      const enrichedConfig: QuestionPaperConfig = {
        ...config,
        institutionName: config.institutionName || teacher.institution,
        department: config.department || teacher.department,
      };

      const paper = await generateQuestionPaperWithRAG({
        config: enrichedConfig,
        chunks,
        defaultInstructions: teacher.defaultInstructions,
      });

      const validation = validateQuestionPaper(paper, enrichedConfig);
      const paperId = `paper-${crypto.randomUUID().slice(0, 8)}`;
      const now = new Date().toISOString();

      await execute(
        `INSERT INTO question_papers (
          id, teacher_id, title, subject, exam_name, institution_name,
          total_marks, duration_minutes, status, set_label,
          config_json, paper_json, validation_json, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
        [
          paperId,
          teacher.id,
          config.title || `${config.subject} — ${config.examName}`,
          config.subject,
          config.examName,
          enrichedConfig.institutionName,
          config.totalMarks,
          config.durationMinutes,
          "Draft",
          config.setLabel || "Set A",
          JSON.stringify(enrichedConfig),
          JSON.stringify(paper),
          JSON.stringify(validation),
          now,
          now,
        ]
      );

      const modeNote =
        paper.generationMeta?.mode === "gemini"
          ? `using Gemini (${paper.generationMeta.model})`
          : "using Local RAG Synthesizer (configure your Gemini API key in Profile & Settings for live Gemini generation)";

      await addChatMessage({
        paperId,
        teacherId: teacher.id,
        role: "assistant",
        content: `Generated **${config.title || config.examName}** (${config.totalMarks} marks, ${validation.computedQuestionCount} questions) grounded in **${paper.generationMeta?.retrievedChunkCount ?? 0} retrieved study passages** ${modeNote}. You can edit questions directly on the canvas or ask me here to modify difficulty, swap topics, or regenerate questions.`,
        appliedSummary: `Generated ${validation.computedQuestionCount} questions (${config.totalMarks} marks)`,
      });

      await logActivity({
        teacherId: teacher.id,
        action: "generated",
        entityType: "paper",
        entityId: paperId,
        summary: `Generated "${config.title || config.examName}" (${config.totalMarks} marks)`,
      });

      const created = await getQuestionPaperById(teacher.id, paperId);
      return NextResponse.json({ paper: created }, { status: 201 });
    });
  } catch (error) {
    console.error("[POST /api/papers]", error);
    return NextResponse.json(
      { error: "Failed to generate question paper." },
      { status: 500 }
    );
  }
}
