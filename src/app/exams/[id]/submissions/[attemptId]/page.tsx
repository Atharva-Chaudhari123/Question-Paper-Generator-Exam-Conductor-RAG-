"use client";

import React, { use, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  FileDown,
  Loader2,
  Save,
  ShieldCheck,
} from "lucide-react";
import { AttemptStatusBadge } from "@/components/ExamStatusBadge";
import {
  ExamAttemptRecord,
  ExamEventRecord,
  ExaminationRecord,
  ExamQuestionSnapshot,
  ExamResponseRecord,
} from "@/lib/types";

interface LocalGradeInput {
  awardedMarks: string;
  teacherFeedback: string;
}

export default function AnswerSheetEvaluationPage({
  params,
}: {
  params: Promise<{ id: string; attemptId: string }>;
}) {
  const { id, attemptId } = use(params);

  const [exam, setExam] = useState<ExaminationRecord | null>(null);
  const [snapshot, setSnapshot] = useState<ExamQuestionSnapshot | null>(null);
  const [attempt, setAttempt] = useState<ExamAttemptRecord | null>(null);
  const [responses, setResponses] = useState<ExamResponseRecord[]>([]);
  const [events, setEvents] = useState<ExamEventRecord[]>([]);
  const [grades, setGrades] = useState<Record<string, LocalGradeInput>>({});

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [savingMode, setSavingMode] = useState<"draft" | "finalize" | string | null>(
    null
  );

  useEffect(() => {
    let active = true;
    fetch(`/api/exams/${id}/submissions/${attemptId}`, { cache: "no-store" })
      .then(async (res) => ({ ok: res.ok, data: await res.json() }))
      .then(({ ok, data }) => {
        if (!active) return;
        if (!ok) {
          setError(data.error || "Failed to load answer sheet.");
          return;
        }
        setExam(data.exam);
        setSnapshot(data.snapshot);
        setAttempt(data.attempt);
        setResponses(data.responses || []);
        setEvents(data.events || []);

        const map: Record<string, LocalGradeInput> = {};
        for (const r of (data.responses || []) as ExamResponseRecord[]) {
          map[r.questionId] = {
            awardedMarks:
              r.awardedMarks !== null && r.awardedMarks !== undefined
                ? String(r.awardedMarks)
                : "",
            teacherFeedback: r.teacherFeedback || "",
          };
        }
        setGrades(map);
      })
      .catch(() => {
        if (active) setError("Network error loading student answer sheet.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, attemptId]);

  const responseByQ = useMemo(
    () => new Map(responses.map((r) => [r.questionId, r])),
    [responses]
  );

  const liveSummary = useMemo(() => {
    if (!snapshot || !attempt) {
      return { mcq: 0, desc: 0, total: 0, pendingDesc: 0 };
    }
    let mcq = attempt.mcqScore;
    let desc = 0;
    let pendingDesc = 0;

    let computedMcq = 0;
    let hasMcqResp = false;
    for (const sec of snapshot.sections) {
      for (const q of sec.questions) {
        const resp = responseByQ.get(q.id);
        if (q.type === "MCQ") {
          if (resp?.autoMcqMarks !== null && resp?.autoMcqMarks !== undefined) {
            hasMcqResp = true;
            computedMcq += resp.autoMcqMarks;
          }
        } else {
          const val = grades[q.id]?.awardedMarks?.trim();
          if (val !== undefined && val !== "" && !Number.isNaN(Number(val))) {
            desc += Number(val);
          } else {
            pendingDesc += 1;
          }
        }
      }
    }
    if (hasMcqResp) mcq = Number(computedMcq.toFixed(2));
    desc = Number(desc.toFixed(2));
    return {
      mcq,
      desc,
      total: Number((mcq + desc).toFixed(2)),
      pendingDesc,
    };
  }, [snapshot, attempt, responseByQ, grades]);

  const submitGrades = async (
    targetQuestionIds: string[] | "all",
    finalizeEvaluation: boolean
  ) => {
    if (!snapshot) return;
    setError(null);
    setSaveNotice(null);
    setSavingMode(
      finalizeEvaluation
        ? "finalize"
        : targetQuestionIds === "all"
          ? "draft"
          : targetQuestionIds[0]
    );

    try {
      const qIds =
        targetQuestionIds === "all"
          ? snapshot.sections.flatMap((s) => s.questions.map((q) => q.id))
          : targetQuestionIds;

      const payloadGrades = qIds.map((qId) => {
        const entry = grades[qId] || { awardedMarks: "", teacherFeedback: "" };
        const trimmed = entry.awardedMarks.trim();
        return {
          questionId: qId,
          awardedMarks: trimmed === "" ? null : Number(trimmed),
          teacherFeedback: entry.teacherFeedback,
        };
      });

      const res = await fetch(`/api/exams/${id}/submissions/${attemptId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          grades: payloadGrades,
          finalizeEvaluation,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to save evaluation.");
        return;
      }

      setAttempt(data.attempt);
      setResponses(data.responses || []);
      setSaveNotice(
        finalizeEvaluation
          ? "Evaluation approved and finalized!"
          : "Marks saved successfully."
      );
    } catch {
      setError("Network error while saving marks.");
    } finally {
      setSavingMode(null);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-6 py-12 text-sm text-slate-500">
        Loading student answer sheet...
      </div>
    );
  }

  if (!exam || !snapshot || !attempt) {
    return (
      <div className="mx-auto max-w-2xl px-6 py-16 text-center">
        <p className="text-base font-semibold text-slate-800">
          {error || "Answer sheet not found."}
        </p>
        <Link
          href={`/exams/${id}/submissions`}
          className="mt-4 inline-block rounded-xl bg-[#1769F5] px-4 py-2 text-xs font-semibold text-white"
        >
          Back to Submissions
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-center">
        <div>
          <Link
            href={`/exams/${id}/submissions`}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#1769F5] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Submissions
          </Link>
          <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-[#09245E]">
              {attempt.studentName} ({attempt.rollNumber})
            </h1>
            <AttemptStatusBadge status={attempt.status} />
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                attempt.evaluationStatus === "Evaluated"
                  ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                  : attempt.evaluationStatus === "In Progress"
                    ? "bg-blue-50 text-[#1769F5] ring-1 ring-[#1769F5]/25"
                    : "bg-amber-50 text-amber-700 ring-1 ring-amber-200"
              }`}
            >
              {attempt.evaluationStatus}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            {exam.title} · {exam.subject} · Phone: {attempt.phoneNumber}
            {attempt.submittedAt
              ? ` · Submitted ${new Date(attempt.submittedAt).toLocaleString()}`
              : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <a
            href={`/api/exams/${id}/submissions/${attemptId}/report`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-[#09245E] hover:bg-slate-50"
          >
            <FileDown className="h-3.5 w-3.5" />
            PDF Report
          </a>

          <button
            type="button"
            disabled={Boolean(savingMode)}
            onClick={() => submitGrades("all", false)}
            className="inline-flex items-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {savingMode === "draft" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            Save Draft Marks
          </button>

          <button
            type="button"
            disabled={Boolean(savingMode)}
            onClick={() => submitGrades("all", true)}
            className="inline-flex items-center gap-1.5 rounded-2xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50"
          >
            {savingMode === "finalize" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ShieldCheck className="h-4 w-4" />
            )}
            Approve &amp; Finalize Evaluation
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
          {error}
        </div>
      )}

      {saveNotice && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {saveNotice}
        </div>
      )}

      {/* Score & Integrity Summary */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <p className="text-[11px] font-semibold uppercase text-slate-400">
            MCQ Auto Score
          </p>
          <p className="mt-1 text-xl font-bold text-[#09245E]">
            {liveSummary.mcq}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <p className="text-[11px] font-semibold uppercase text-slate-400">
            Descriptive Score
          </p>
          <p className="mt-1 text-xl font-bold text-[#1769F5]">
            {liveSummary.desc}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <p className="text-[11px] font-semibold uppercase text-slate-400">
            Total Marks
          </p>
          <p className="mt-1 text-xl font-bold text-emerald-700">
            {liveSummary.total} / {exam.maxMarks}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <p className="text-[11px] font-semibold uppercase text-slate-400">
            Pending Descriptive
          </p>
          <p className="mt-1 text-xl font-bold text-amber-600">
            {liveSummary.pendingDesc}
          </p>
        </div>
        <div className="col-span-2 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs sm:col-span-1">
          <p className="text-[11px] font-semibold uppercase text-slate-400">
            Violations Logged
          </p>
          <p className="mt-1 flex items-center gap-1.5 text-xl font-bold text-rose-600">
            {attempt.violationCount > 0 && <AlertTriangle className="h-4 w-4" />}
            {attempt.violationCount} ({events.length} events)
          </p>
        </div>
      </div>

      {/* Sections & Question-by-Question Evaluation */}
      <div className="space-y-6">
        {snapshot.sections.map((sec) => (
          <section
            key={sec.id}
            className="space-y-4 rounded-3xl border border-slate-200/80 bg-white p-6 shadow-[0_8px_30px_rgb(9,36,94,0.04)]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-[#09245E]">{sec.title}</h2>
                <p className="text-xs text-slate-500">
                  {sec.questionType} · {sec.questions.length} questions
                </p>
              </div>
            </div>

            <div className="space-y-5">
              {sec.questions.map((q) => {
                const resp = responseByQ.get(q.id);
                const local = grades[q.id] || {
                  awardedMarks: "",
                  teacherFeedback: "",
                };

                return (
                  <div
                    key={q.id}
                    className="rounded-2xl border border-slate-200 bg-slate-50/50 p-5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-lg bg-[#09245E] px-2.5 py-0.5 text-xs font-bold text-white">
                            Q{q.questionNumber}
                          </span>
                          <span className="rounded-lg bg-white px-2.5 py-0.5 text-xs font-semibold text-slate-700 ring-1 ring-slate-200">
                            {q.type}
                          </span>
                          <span className="text-xs font-bold text-[#1769F5]">
                            Max {q.marks} Marks
                          </span>
                        </div>
                        <p className="pt-1 whitespace-pre-wrap text-sm font-medium text-slate-900">
                          {q.text}
                        </p>
                      </div>

                      {q.type === "MCQ" && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-[#09245E] ring-1 ring-blue-200">
                          <ClipboardCheck className="h-3.5 w-3.5 text-[#1769F5]" />
                          Auto MCQ: {resp?.autoMcqMarks ?? 0} / {q.marks}
                        </span>
                      )}
                    </div>

                    {q.type === "MCQ" ? (
                      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs">
                          <p className="font-bold text-slate-500">
                            Student&apos;s Selected Answer
                          </p>
                          <p className="mt-1 font-semibold text-slate-900">
                            {resp?.selectedOption || "Not Answered"}
                          </p>
                        </div>
                        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs">
                          <p className="font-bold text-emerald-700">
                            Official Answer Key
                          </p>
                          <p className="mt-1 font-semibold text-emerald-950">
                            {q.correctAnswer || "Not configured"}
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="mt-4 space-y-4">
                        <div className="rounded-xl border border-slate-200 bg-white p-4">
                          <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                            Student&apos;s Written Response
                          </p>
                          <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-900">
                            {resp?.writtenAnswer?.trim()
                              ? resp.writtenAnswer
                              : "No response submitted."}
                          </p>
                        </div>

                        {q.markingGuidance && (
                          <div className="rounded-xl border border-blue-100 bg-blue-50/60 p-3.5 text-xs text-[#09245E]">
                            <p className="font-bold">Marking Guidance:</p>
                            <p className="mt-1 whitespace-pre-wrap text-slate-700">
                              {q.markingGuidance}
                            </p>
                          </div>
                        )}

                        <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-3">
                          <div>
                            <label className="mb-1 block text-xs font-bold text-[#09245E]">
                              Award Marks (0 – {q.marks})
                            </label>
                            <div className="flex items-center gap-2">
                              <input
                                type="number"
                                min={0}
                                max={q.marks}
                                step="0.5"
                                value={local.awardedMarks}
                                onChange={(e) =>
                                  setGrades((prev) => ({
                                    ...prev,
                                    [q.id]: {
                                      ...local,
                                      awardedMarks: e.target.value,
                                    },
                                  }))
                                }
                                placeholder="Marks"
                                className="w-24 rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold text-[#09245E] focus:border-[#1769F5] focus:outline-hidden"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  setGrades((prev) => ({
                                    ...prev,
                                    [q.id]: { ...local, awardedMarks: "0" },
                                  }))
                                }
                                className="rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-200"
                              >
                                0
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setGrades((prev) => ({
                                    ...prev,
                                    [q.id]: {
                                      ...local,
                                      awardedMarks: String(q.marks),
                                    },
                                  }))
                                }
                                className="rounded-lg bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                              >
                                Full ({q.marks})
                              </button>
                            </div>
                          </div>

                          <div className="sm:col-span-2">
                            <div className="flex items-center justify-between">
                              <label className="mb-1 block text-xs font-bold text-slate-700">
                                Teacher Feedback (Optional)
                              </label>
                              <button
                                type="button"
                                disabled={Boolean(savingMode)}
                                onClick={() => submitGrades([q.id], false)}
                                className="text-[11px] font-bold text-[#1769F5] hover:underline"
                              >
                                {savingMode === q.id ? "Saving..." : "Save Question"}
                              </button>
                            </div>
                            <input
                              type="text"
                              value={local.teacherFeedback}
                              onChange={(e) =>
                                setGrades((prev) => ({
                                  ...prev,
                                  [q.id]: {
                                    ...local,
                                    teacherFeedback: e.target.value,
                                  },
                                }))
                              }
                              placeholder="Optional evaluation remark..."
                              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-[#1769F5] focus:outline-hidden"
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
