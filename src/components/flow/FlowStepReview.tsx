"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Edit3,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { DifficultyBadge } from "@/components/StatusBadges";
import {
  QuestionItem,
  QuestionPaperContent,
  QuestionPaperRecord,
} from "@/lib/types";

interface FlowStepReviewProps {
  paperRecord: QuestionPaperRecord;
  onPaperUpdated: (updated: QuestionPaperRecord) => void;
  onBackToWorkspace: () => void;
  onApprovedContinue: () => void;
}

function renumberSections(sections: QuestionPaperContent["sections"]) {
  let num = 1;
  return sections.map((sec) => ({
    ...sec,
    questions: sec.questions.map((q) => ({ ...q, questionNumber: num++ })),
  }));
}

export function FlowStepReview({
  paperRecord,
  onPaperUpdated,
  onBackToWorkspace,
  onApprovedContinue,
}: FlowStepReviewProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [approvingAll, setApprovingAll] = useState(false);
  const [editingQ, setEditingQ] = useState<QuestionItem | null>(null);
  const [error, setError] = useState<string | null>(null);

  const updatePaperState = async (
    nextPaper: QuestionPaperContent,
    extra?: { status?: QuestionPaperRecord["status"]; approveAllQuestions?: boolean }
  ) => {
    setError(null);
    const res = await fetch(`/api/papers/${paperRecord.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paper: nextPaper, ...extra }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error || "Failed to update paper.");
      return false;
    }
    if (data.paper) onPaperUpdated(data.paper);
    return true;
  };

  const handleToggleApprove = async (questionId: string) => {
    const nextPaper: QuestionPaperContent = {
      ...paperRecord.paper,
      sections: paperRecord.paper.sections.map((sec) => ({
        ...sec,
        questions: sec.questions.map((q) =>
          q.id === questionId
            ? { ...q, approved: !q.approved, needsReview: false }
            : q
        ),
      })),
    };
    await updatePaperState(nextPaper);
  };

  const handleRegenerate = async (questionId: string) => {
    setBusyId(questionId);
    setError(null);
    try {
      const res = await fetch(
        `/api/papers/${paperRecord.id}/regenerate-question`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            questionId,
            instruction: "Replace with a distinct syllabus-grounded question.",
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Regeneration failed.");
        return;
      }
      if (data.paper) onPaperUpdated(data.paper);
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (questionId: string) => {
    const nextPaper: QuestionPaperContent = {
      ...paperRecord.paper,
      sections: renumberSections(
        paperRecord.paper.sections.map((sec) => ({
          ...sec,
          questions: sec.questions.filter((q) => q.id !== questionId),
        }))
      ),
    };
    await updatePaperState(nextPaper);
  };

  const handleSaveEdit = async () => {
    if (!editingQ) return;
    const nextPaper: QuestionPaperContent = {
      ...paperRecord.paper,
      sections: paperRecord.paper.sections.map((sec) => ({
        ...sec,
        questions: sec.questions.map((q) =>
          q.id === editingQ.id
            ? { ...editingQ, approved: true, needsReview: false }
            : q
        ),
      })),
    };
    await updatePaperState(nextPaper);
    setEditingQ(null);
  };

  const handleApproveAllAndContinue = async () => {
    setApprovingAll(true);
    try {
      const ok = await updatePaperState(paperRecord.paper, {
        status: "Approved",
        approveAllQuestions: true,
      });
      if (ok) {
        onApprovedContinue();
      }
    } finally {
      setApprovingAll(false);
    }
  };

  const { paper, validation } = paperRecord;
  const canApprove = validation.blockingErrors.length === 0;

  return (
    <div className="mx-auto flex max-h-[80vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-white/20 bg-white text-slate-900 shadow-2xl animate-in fade-in zoom-in-95 duration-300">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/90 px-6 py-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackToWorkspace}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> AI Studio
          </button>
          <div>
            <h2 className="text-base font-bold text-[#09245E]">
              Step 4 · Review, Validate &amp; Approve Questions
            </h2>
            <p className="text-xs text-slate-500">
              {validation.approvedQuestionCount}/{validation.computedQuestionCount}{" "}
              approved · {validation.computedTotalMarks}/{paperRecord.totalMarks} Marks
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {validation.difficultyBreakdown.map((d) => (
            <span
              key={d.level}
              className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700"
            >
              {d.level}: {d.percentage}%
            </span>
          ))}
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 space-y-5 overflow-y-auto p-6">
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800">
            {error}
          </div>
        )}

        {/* Blocking errors if any (e.g. marks mismatch after manual deletion) */}
        {validation.blockingErrors.length > 0 && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4">
            <p className="flex items-center gap-2 text-xs font-bold text-rose-800">
              <AlertTriangle className="h-4 w-4" />
              Resolve before final approval:
            </p>
            <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs text-rose-700">
              {validation.blockingErrors.map((err) => (
                <li key={err.id}>{err.title}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Similarity / Duplicate Alerts */}
        {validation.duplicatePairs.length > 0 && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
            <h3 className="text-xs font-bold text-amber-900">
              Similarity Alerts ({validation.duplicatePairs.length})
            </h3>
            <div className="mt-2.5 space-y-2">
              {validation.duplicatePairs.map((pair, idx) => (
                <div
                  key={idx}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-white px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <span className="font-bold text-[#09245E]">
                      {pair.questionANumber} &amp; {pair.questionBNumber}
                    </span>
                    <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                      {Math.round(pair.similarity * 100)}%{" "}
                      {pair.method === "semantic" ? "Semantic" : "Text"} Match
                    </span>
                    <p className="mt-0.5 truncate text-[11px] text-slate-600">
                      {pair.excerptB}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busyId === pair.questionBId}
                    onClick={() => handleRegenerate(pair.questionBId)}
                    className="shrink-0 rounded-lg bg-blue-50 px-2.5 py-1.5 text-[11px] font-semibold text-[#1769F5] hover:bg-blue-100"
                  >
                    Regenerate {pair.questionBNumber}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Question-by-Question Verification Box */}
        <div className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
          {paper.sections.map((sec) =>
            sec.questions.map((q) => (
              <div key={q.id} className="p-4">
                {editingQ?.id === q.id ? (
                  <div className="space-y-3 rounded-xl bg-slate-50 p-3.5">
                    <textarea
                      rows={2}
                      value={editingQ.text}
                      onChange={(e) =>
                        setEditingQ({ ...editingQ, text: e.target.value })
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-xs"
                    />
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <label className="text-xs font-semibold text-slate-600">
                          Marks:
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={editingQ.marks}
                          onChange={(e) =>
                            setEditingQ({
                              ...editingQ,
                              marks: Number(e.target.value) || 1,
                            })
                          }
                          className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                        />
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingQ(null)}
                          className="rounded-lg px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-200"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={handleSaveEdit}
                          className="rounded-lg bg-[#1769F5] px-3 py-1.5 text-xs font-semibold text-white"
                        >
                          Save &amp; Approve
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-bold text-[#09245E]">
                          Q{q.questionNumber}
                        </span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                          {sec.title.split("—")[0].trim()}
                        </span>
                        <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-[#1769F5]">
                          {q.marks} Marks
                        </span>
                        <DifficultyBadge level={q.difficulty} />
                        <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                          {q.bloomLevel}
                        </span>
                      </div>
                      <p className="text-xs leading-relaxed text-slate-800">
                        {q.text}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleToggleApprove(q.id)}
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                          q.approved
                            ? "bg-emerald-600 text-white"
                            : "border border-slate-200 bg-white text-slate-700 hover:border-emerald-300 hover:bg-emerald-50"
                        }`}
                      >
                        <Check className="h-3.5 w-3.5" />
                        {q.approved ? "Approved" : "Approve"}
                      </button>

                      <button
                        type="button"
                        onClick={() => setEditingQ(JSON.parse(JSON.stringify(q)))}
                        className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                        title="Edit Question"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        disabled={busyId === q.id}
                        onClick={() => handleRegenerate(q.id)}
                        className="rounded-lg border border-slate-200 p-1.5 text-[#1769F5] hover:bg-blue-50 disabled:opacity-40"
                        title="Regenerate Question"
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${
                            busyId === q.id ? "animate-spin" : ""
                          }`}
                        />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDelete(q.id)}
                        className="rounded-lg border border-slate-200 p-1.5 text-rose-600 hover:bg-rose-50"
                        title="Delete Question"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        {/* Below question box: Approve All Action */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
          <div className="flex items-center gap-2.5">
            <CheckCircle2
              className={`h-5 w-5 ${
                validation.unapprovedQuestionCount === 0
                  ? "text-emerald-600"
                  : "text-slate-400"
              }`}
            />
            <div className="text-xs">
              <p className="font-bold text-[#09245E]">
                {validation.unapprovedQuestionCount === 0
                  ? "All questions approved!"
                  : `${validation.unapprovedQuestionCount} question(s) still pending individual approval`}
              </p>
              <p className="text-slate-500">
                Approving finalizes the exam paper and unlocks PDF &amp; Word export.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={!canApprove || approvingAll}
            onClick={handleApproveAllAndContinue}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-40"
          >
            <ShieldCheck className="h-4 w-4" />
            {approvingAll
              ? "Approving..."
              : "Approve All & Continue to Export"}
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
