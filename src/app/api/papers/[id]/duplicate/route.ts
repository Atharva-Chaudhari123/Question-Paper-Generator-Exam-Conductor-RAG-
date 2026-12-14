import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getCurrentTeacherId } from "@/lib/auth-context";
import { getDb } from "@/lib/db";
import {
  addChatMessage,
  getQuestionPaperById,
  logActivity,
} from "@/lib/repositories";
import { validateQuestionPaper } from "@/lib/validator";

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  try {
    const teacherId = await getCurrentTeacherId();
    const { id } = await ctx.params;
    const source = getQuestionPaperById(teacherId, id);
    if (!source) {
      return NextResponse.json({ error: "Question paper not found." }, { status: 404 });
    }

    const body = (await req.json().catch(() => ({}))) as {
      setLabel?: string;
      title?: string;
    };

    const nextSet =
      body.setLabel ||
      (source.setLabel === "Set A"
        ? "Set B"
        : source.setLabel === "Set B"
          ? "Set C"
          : `${source.setLabel} (Copy)`);

    const newId = `paper-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    const clonedTitle = body.title || `${source.title.replace(/\s*\(Set [A-Z]\)/i, "")} (${nextSet})`;

    const clonedPaper = JSON.parse(JSON.stringify(source.paper));
    clonedPaper.header.setLabel = nextSet;
    clonedPaper.sections = clonedPaper.sections.map(
      (sec: (typeof clonedPaper.sections)[number]) => ({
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

    const clonedConfig = {
      ...source.config,
      title: clonedTitle,
      setLabel: nextSet,
    };

    const validation = validateQuestionPaper(clonedPaper, clonedConfig);

    const db = getDb();
    db.prepare(`
      INSERT INTO question_papers (
        id, teacher_id, title, subject, exam_name, institution_name,
        total_marks, duration_minutes, status, set_label,
        config_json, paper_json, validation_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      newId,
      teacherId,
      clonedTitle,
      source.subject,
      source.examName,
      source.institutionName,
      source.totalMarks,
      source.durationMinutes,
      "Draft",
      nextSet,
      JSON.stringify(clonedConfig),
      JSON.stringify(clonedPaper),
      JSON.stringify(validation),
      now,
      now
    );

    addChatMessage({
      paperId: newId,
      teacherId,
      role: "assistant",
      content: `Duplicated **${source.title}** as **${nextSet}**. All questions are marked for review so you can regenerate variations or swap topics before approving this set.`,
      appliedSummary: `Created ${nextSet} duplicate`,
    });

    logActivity({
      teacherId,
      action: "duplicated",
      entityType: "paper",
      entityId: newId,
      summary: `Duplicated "${source.title}" into "${clonedTitle}"`,
    });

    const created = getQuestionPaperById(teacherId, newId);
    return NextResponse.json({ paper: created }, { status: 201 });
  } catch (error) {
    console.error("[POST /api/papers/[id]/duplicate]", error);
    return NextResponse.json(
      { error: "Failed to duplicate question paper." },
      { status: 500 }
    );
  }
}
