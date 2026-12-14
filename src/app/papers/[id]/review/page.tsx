"use client";

import React, { use, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Download,
  Edit3,
  FileDown,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { DifficultyBadge, PaperStatusBadge } from "@/components/StatusBadges";
import { QuestionItem, QuestionPaperContent, QuestionPaperRecord } from "@/lib/types";

function renumberSections(sections: QuestionPaperContent["sections"]) {
  let num = 1;
  return sections.map((sec) => ({
    ...sec,
    questions: sec.questions.map((q) => ({ ...q, questionNumber: num++ })),
  }));
}

export default function PaperReviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const [record, setRecord] = useState<QuestionPaperRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [approvingPaper, setApprovingPaper] = useState(false);
  const [editingQ, setEditingQ] = useState<QuestionItem | null>(null);

  // Export options
  const [includeAnswerKey, setIncludeAnswerKey] = useState(false);
  const [includeBloom, setIncludeBloom] = useState(true);
  const [includeTags, setIncludeTags] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/papers/${id}`)
      .then((res) => res.json())
      .then((data) => {
        if (data.paper) {
          setRecord(data.paper);
          setIncludeBloom(Boolean(data.paper.config?.bloomEnabled));
        }
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [id]);

  const updatePaperState = async (
    nextPaper: QuestionPaperContent,
    extra?: { status?: QuestionPaperRecord["status"]; approveAllQuestions?: boolean }
  ) => {
    setActionError(null);
    const res = await fetch(`/api/papers/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paper: nextPaper, ...extra }),
    });
    const data = await res.json();
    if (!res.ok) {
      setActionError(data.error || "Update failed.");
      return false;
    }
    if (data.paper) setRecord(data.paper);
    return true;
  };

  const handleRegenerate = async (questionId: string) => {
    setBusyId(questionId);
    setActionError(null);
    try {
      const res = await fetch(`/api/papers/${id}/regenerate-question`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          questionId,
          instruction: "Replace with a distinct syllabus-grounded question.",
        }),
      });
      const data = await res.json();
      if (data.paper) setRecord(data.paper);
    } finally {
      setBusyId(null);
    }
  };

  const handleRemove = async (questionId: string) => {
    if (!record) return;
    const nextPaper: QuestionPaperContent = {
      ...record.paper,
      sections: renumberSections(
        record.paper.sections.map((sec) => ({
          ...sec,
          questions: sec.questions.filter((q) => q.id !== questionId),
        }))
      ),
    };
    await updatePaperState(nextPaper);
  };

  const handleToggleQuestionApprove = async (questionId: string) => {
    if (!record) return;
    const nextPaper: QuestionPaperContent = {
      ...record.paper,
      sections: record.paper.sections.map((sec) => ({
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

  const handleSaveInlineEdit = async () => {
    if (!record || !editingQ) return;
    const nextPaper: QuestionPaperContent = {
      ...record.paper,
      sections: record.paper.sections.map((sec) => ({
        ...sec,
        questions: sec.questions.map((q) =>
          q.id === editingQ.id
            ? { ...editingQ, needsReview: false, approved: true }
            : q
        ),
      })),
    };
    await updatePaperState(nextPaper);
    setEditingQ(null);
  };

  const handleApprovePaper = async () => {
    if (!record) return;
    setApprovingPaper(true);
    try {
      await updatePaperState(record.paper, {
        status: "Approved",
        approveAllQuestions: true,
      });
    } finally {
      setApprovingPaper(false);
    }
  };

  const handleMoveToReview = async () => {
    if (!record) return;
    await updatePaperState(record.paper, { status: "Under Review" });
  };

  const triggerDownload = (format: "pdf" | "docx") => {
    const url = `/api/papers/${id}/export?format=${format}&answerKey=${includeAnswerKey}&bloom=${includeBloom}&tags=${includeTags}`;
    window.open(url, "_blank");
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-6 py-12 text-sm text-slate-500">
        Running validation checks...
      </div>
    );
  }

  if (!record) {
    return (
      <div className="mx-auto max-w-2xl px-6 py-16 text-center">
        <p className="text-base font-semibold text-slate-800">
          Question paper not found.
        </p>
        <Link
          href="/papers"
          className="mt-4 inline-block rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white"
        >
          Back to My Question Papers
        </Link>
      </div>
    );
  }

  const { validation, paper } = record;
  const canApprove = validation.blockingErrors.length === 0;

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-center">
        <div>
          <Link
            href={`/papers/${id}/workspace`}
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to AI Workspace
          </Link>
          <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Review &amp; Validation: {record.title}
            </h1>
            <PaperStatusBadge status={record.status} />
          </div>
          <p className="mt-1 text-sm text-slate-600">
            {record.subject} · {record.examName} · {record.setLabel}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {record.status === "Draft" && (
            <button
              type="button"
              onClick={handleMoveToReview}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Mark Under Review
            </button>
          )}
          {record.status !== "Approved" ? (
            <button
              type="button"
              onClick={handleApprovePaper}
              disabled={!canApprove || approvingPaper}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              <ShieldCheck className="h-4 w-4" />
              {approvingPaper ? "Approving..." : "Approve Question Paper"}
            </button>
          ) : (
            <div className="inline-flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
              <CheckCircle2 className="h-4 w-4" />
              Teacher Approved &amp; Export Ready
            </div>
          )}
        </div>
      </div>

      {actionError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
          {actionError}
        </div>
      )}

      {/* KPI Strip */}
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold text-slate-500">Total Marks</p>
          <p
            className={`mt-1 text-2xl font-bold ${
              validation.computedTotalMarks === validation.configuredTotalMarks
                ? "text-emerald-600"
                : "text-rose-600"
            }`}
          >
            {validation.computedTotalMarks} / {validation.configuredTotalMarks}
          </p>
          <p className="text-[11px] text-slate-500">Deterministic marks sum</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold text-slate-500">Question Count</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {validation.computedQuestionCount} / {validation.configuredQuestionCount}
          </p>
          <p className="text-[11px] text-slate-500">
            Across {validation.sectionBreakdown.length} sections
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold text-slate-500">
            Teacher Sign-Off
          </p>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {validation.approvedQuestionCount} / {validation.computedQuestionCount}
          </p>
          <p className="text-[11px] text-slate-500">
            {validation.unapprovedQuestionCount} awaiting verification
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold text-slate-500">
            Validation Health
          </p>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {validation.blockingErrors.length} Errors · {validation.warnings.length}{" "}
            Warn
          </p>
          <p className="text-[11px] text-slate-500">
            {validation.duplicatePairs.length} similarity alert(s)
          </p>
        </div>
      </section>

      {/* Blocking Errors vs Warnings */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Blocking Errors */}
        <section className="rounded-2xl border border-rose-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-5 w-5 text-rose-600" />
            <h2 className="text-sm font-bold text-slate-900">
              Blocking Errors ({validation.blockingErrors.length})
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Must be resolved before the paper can be approved.
          </p>

          {validation.blockingErrors.length === 0 ? (
            <div className="mt-4 flex items-center gap-2 rounded-xl bg-emerald-50 p-3.5 text-xs font-medium text-emerald-700">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              Zero blocking errors! Marks, sections, and MCQ integrity checks pass.
            </div>
          ) : (
            <div className="mt-3 space-y-2.5">
              {validation.blockingErrors.map((err) => (
                <div
                  key={err.id}
                  className="rounded-xl border border-rose-200 bg-rose-50/70 p-3"
                >
                  <p className="text-xs font-bold text-rose-800">{err.title}</p>
                  <p className="mt-0.5 text-xs text-rose-700">{err.description}</p>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Warnings */}
        <section className="rounded-2xl border border-amber-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-amber-600" />
            <h2 className="text-sm font-bold text-slate-900">
              Review Warnings ({validation.warnings.length})
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Advisory checks for syllabus coverage, difficulty balance, and teacher review.
          </p>

          {validation.warnings.length === 0 ? (
            <div className="mt-4 flex items-center gap-2 rounded-xl bg-emerald-50 p-3.5 text-xs font-medium text-emerald-700">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              No warnings — syllabus, difficulty, and review status are aligned.
            </div>
          ) : (
            <div className="mt-3 max-h-60 space-y-2 overflow-y-auto pr-1">
              {validation.warnings.map((warn) => (
                <div
                  key={warn.id}
                  className="rounded-xl border border-amber-200 bg-amber-50/70 p-3"
                >
                  <p className="text-xs font-bold text-amber-900">{warn.title}</p>
                  <p className="mt-0.5 text-xs text-amber-800">{warn.description}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Distribution Analytics: Section Marks, Difficulty, Unit Coverage */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Section Breakdown */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="text-sm font-bold text-slate-900">
            Section-Wise Marks
          </h3>
          <div className="mt-3 space-y-2.5">
            {validation.sectionBreakdown.map((sec) => (
              <div
                key={sec.sectionId}
                className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs"
              >
                <div className="min-w-0 pr-2">
                  <p className="truncate font-semibold text-slate-800">
                    {sec.title}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {sec.questionCount} question(s)
                  </p>
                </div>
                <span className="shrink-0 font-bold text-slate-900">
                  {sec.totalMarks}m
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* Difficulty Breakdown */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="text-sm font-bold text-slate-900">
            Difficulty Distribution
          </h3>
          <div className="mt-3 space-y-3">
            {validation.difficultyBreakdown.map((d) => (
              <div key={d.level}>
                <div className="flex justify-between text-xs">
                  <span className="font-semibold text-slate-700">
                    {d.level} ({d.count})
                  </span>
                  <span className="text-slate-500">
                    Actual {d.percentage}% · Target {d.targetPercentage}%
                  </span>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full ${
                      d.level === "Easy"
                        ? "bg-emerald-500"
                        : d.level === "Medium"
                          ? "bg-amber-500"
                          : "bg-rose-500"
                    }`}
                    style={{ width: `${Math.min(100, d.percentage)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Unit Coverage */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="text-sm font-bold text-slate-900">
            Unit / Topic Coverage
          </h3>
          <div className="mt-3 space-y-2">
            {validation.unitCoverage.map((u) => (
              <div
                key={u.unit}
                className={`flex items-center justify-between rounded-lg px-3 py-2 text-xs ${
                  u.covered
                    ? "bg-emerald-50/70 text-emerald-900"
                    : "bg-amber-50/70 text-amber-900"
                }`}
              >
                <span className="truncate pr-2 font-medium">{u.unit}</span>
                <span className="shrink-0 font-bold">
                  {u.covered ? `${u.questionCount} Q (${u.totalMarks}m)` : "Missing"}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Duplicate Detection Inspector */}
      {validation.duplicatePairs.length > 0 && (
        <section className="rounded-2xl border border-amber-300 bg-white p-5 shadow-xs">
          <h3 className="text-sm font-bold text-slate-900">
            Duplicate / Similarity Alerts ({validation.duplicatePairs.length})
          </h3>
          <div className="mt-3 space-y-3">
            {validation.duplicatePairs.map((pair, idx) => (
              <div
                key={idx}
                className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 md:grid-cols-12 md:items-center"
              >
                <div className="md:col-span-5">
                  <span className="text-[11px] font-bold text-slate-700">
                    {pair.questionANumber}
                  </span>
                  <p className="mt-0.5 text-xs text-slate-700">{pair.excerptA}</p>
                </div>
                <div className="text-center md:col-span-2">
                  <span
                    className={`inline-block rounded-full px-2.5 py-1 text-xs font-bold ${
                      pair.severity === "error"
                        ? "bg-rose-100 text-rose-700"
                        : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {Math.round(pair.similarity * 100)}% Match
                  </span>
                </div>
                <div className="md:col-span-5 flex items-center justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-bold text-slate-700">
                      {pair.questionBNumber}
                    </span>
                    <p className="mt-0.5 text-xs text-slate-700">{pair.excerptB}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRegenerate(pair.questionBId)}
                    className="shrink-0 rounded-lg bg-white px-2.5 py-1.5 text-xs font-semibold text-blue-700 ring-1 ring-blue-200 hover:bg-blue-50"
                  >
                    Regenerate {pair.questionBNumber}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Question-by-Question Review Table */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="border-b border-slate-100 px-6 py-4">
          <h2 className="text-base font-bold text-slate-900">
            Question-by-Question Verification
          </h2>
          <p className="text-xs text-slate-500">
            Edit, replace, regenerate, remove, or approve individual questions before
            finalizing the paper.
          </p>
        </div>

        <div className="divide-y divide-slate-100">
          {paper.sections.map((sec) =>
            sec.questions.map((q) => (
              <div key={q.id} className="p-5">
                {editingQ?.id === q.id ? (
                  <div className="space-y-3 rounded-xl bg-slate-50 p-4">
                    <textarea
                      rows={2}
                      value={editingQ.text}
                      onChange={(e) =>
                        setEditingQ({ ...editingQ, text: e.target.value })
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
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
                              marks: Math.max(1, Number(e.target.value)),
                            })
                          }
                          className="w-20 rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                        />
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingQ(null)}
                          className="rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-medium"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={handleSaveInlineEdit}
                          className="rounded-lg bg-blue-600 px-3 py-1 text-xs font-semibold text-white"
                        >
                          Save &amp; Approve
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-slate-900">
                          Q{q.questionNumber}
                        </span>
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                          {sec.title.split("—")[0].trim()}
                        </span>
                        <span className="rounded bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-700">
                          {q.marks} Marks
                        </span>
                        <DifficultyBadge level={q.difficulty} />
                        <span className="rounded bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
                          {q.bloomLevel}
                        </span>
                        <span className="text-xs text-slate-500">
                          {q.unitOrTopic}
                        </span>
                      </div>
                      <p className="text-sm text-slate-800">{q.text}</p>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleToggleQuestionApprove(q.id)}
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
                          q.approved
                            ? "bg-emerald-600 text-white"
                            : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        <Check className="h-3.5 w-3.5" />
                        {q.approved ? "Approved" : "Approve"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingQ(q)}
                        className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                        title="Edit question"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRegenerate(q.id)}
                        disabled={busyId === q.id}
                        className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                        title="Regenerate question"
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${
                            busyId === q.id ? "animate-spin text-blue-600" : ""
                          }`}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemove(q.id)}
                        className="rounded-lg border border-slate-200 p-1.5 text-rose-600 hover:bg-rose-50"
                        title="Remove question"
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
      </section>

      {/* Export Panel */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <FileDown className="h-5 w-5 text-blue-600" />
              Export Question Paper (PDF &amp; Word DOCX)
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              {record.status === "Approved"
                ? "This paper is approved and ready for official academic distribution."
                : "Approve the question paper above before official export (draft preview downloads are also enabled)."}
            </p>
            <div className="mt-3 flex flex-wrap gap-4">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={includeBloom}
                  onChange={(e) => setIncludeBloom(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                Include Bloom&apos;s Taxonomy Level Column
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={includeAnswerKey}
                  onChange={(e) => setIncludeAnswerKey(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                Include Teacher Answer Key &amp; Marking Scheme
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={includeTags}
                  onChange={(e) => setIncludeTags(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                Show Difficulty &amp; Unit Tags
              </label>
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => triggerDownload("pdf")}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-slate-800"
            >
              <Download className="h-4 w-4" />
              Export PDF
            </button>
            <button
              type="button"
              onClick={() => triggerDownload("docx")}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 shadow-xs hover:bg-slate-50"
            >
              <Download className="h-4 w-4 text-blue-600" />
              Export Word (.docx)
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
