"use client";

import React, { use, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileText,
  Search,
} from "lucide-react";
import {
  AttemptStatusBadge,
  ExamStatusBadge,
} from "@/components/ExamStatusBadge";
import {
  ExamAttemptRecord,
  ExamEvaluationStatus,
  ExaminationRecord,
} from "@/lib/types";

interface SubmissionsSummary {
  totalAttempts: number;
  submittedCount: number;
  pendingEvaluation: number;
  inProgressEvaluation: number;
  evaluatedCount: number;
  averageScore: number | null;
}

const EVAL_TABS: Array<"All" | ExamEvaluationStatus> = [
  "All",
  "Pending",
  "In Progress",
  "Evaluated",
];

function formatDurationTaken(
  startedAt: string | null,
  submittedAt: string | null
): string {
  if (!startedAt || !submittedAt) return "—";
  const diffSec = Math.max(
    0,
    Math.round((Date.parse(submittedAt) - Date.parse(startedAt)) / 1000)
  );
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return `${mins}m ${secs}s`;
}

function EvaluationStatusPill({ status }: { status: ExamEvaluationStatus }) {
  if (status === "Evaluated") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
        <CheckCircle2 className="h-3 w-3" /> Evaluated
      </span>
    );
  }
  if (status === "In Progress") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#1769F5] ring-1 ring-[#1769F5]/20">
        <Clock className="h-3 w-3" /> In Progress
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 ring-1 ring-amber-200">
      <Clock className="h-3 w-3" /> Pending
    </span>
  );
}

export default function ExamSubmissionsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);

  const [exam, setExam] = useState<ExaminationRecord | null>(null);
  const [attempts, setAttempts] = useState<ExamAttemptRecord[]>([]);
  const [summary, setSummary] = useState<SubmissionsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [evalFilter, setEvalFilter] = useState<"All" | ExamEvaluationStatus>("All");
  const [search, setSearch] = useState("");

  useEffect(() => {
    let active = true;
    fetch(`/api/exams/${id}/submissions`, { cache: "no-store" })
      .then(async (res) => ({ ok: res.ok, data: await res.json() }))
      .then(({ ok, data }) => {
        if (!active) return;
        if (!ok) {
          setError(data.error || "Failed to load submissions.");
          return;
        }
        setExam(data.exam);
        setAttempts(data.attempts || []);
        setSummary(data.summary);
      })
      .catch(() => {
        if (active) setError("Network error loading submissions.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id]);

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-6 py-12 text-sm text-slate-500">
        Loading student submissions...
      </div>
    );
  }

  if (error || !exam) {
    return (
      <div className="mx-auto max-w-2xl px-6 py-16 text-center">
        <p className="text-base font-semibold text-slate-800">
          {error || "Examination not found."}
        </p>
        <Link
          href="/exams"
          className="mt-4 inline-block rounded-xl bg-[#1769F5] px-4 py-2 text-xs font-semibold text-white"
        >
          Back to Examinations
        </Link>
      </div>
    );
  }

  const submittedAttempts = attempts.filter((a) =>
    ["Submitted", "Auto-Submitted", "Terminated"].includes(a.status)
  );

  const filtered = submittedAttempts.filter((a) => {
    const matchesEval =
      evalFilter === "All" || a.evaluationStatus === evalFilter;
    const q = search.trim().toLowerCase();
    const matchesQuery =
      !q ||
      a.studentName.toLowerCase().includes(q) ||
      a.rollNumber.toLowerCase().includes(q);
    return matchesEval && matchesQuery;
  });

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-center">
        <div>
          <Link
            href={`/exams/${id}`}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#1769F5] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Exam Details
          </Link>
          <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-[#09245E]">
              Answer Sheets &amp; Evaluation — {exam.title}
            </h1>
            <ExamStatusBadge status={exam.effectiveStatus} />
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            {exam.subject} · Maximum Marks: {exam.maxMarks} · MCQs are auto-evaluated; grade descriptive responses manually.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/exams/${id}/monitor`}
            className="inline-flex items-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-[#09245E] hover:bg-slate-50"
          >
            Live Monitor
          </Link>
          <Link
            href={`/exams/${id}/results`}
            className="inline-flex items-center gap-1.5 rounded-2xl bg-[#1769F5] px-4 py-2 text-xs font-bold text-white hover:bg-blue-700"
          >
            Results &amp; Export
          </Link>
        </div>
      </div>

      {/* KPI Summary */}
      {summary && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
            <p className="text-[11px] font-semibold uppercase text-slate-400">
              Submitted Sheets
            </p>
            <p className="mt-1 text-2xl font-bold text-[#09245E]">
              {summary.submittedCount}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
            <p className="text-[11px] font-semibold uppercase text-slate-400">
              Pending Evaluation
            </p>
            <p className="mt-1 text-2xl font-bold text-amber-600">
              {summary.pendingEvaluation}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
            <p className="text-[11px] font-semibold uppercase text-slate-400">
              In Progress
            </p>
            <p className="mt-1 text-2xl font-bold text-[#1769F5]">
              {summary.inProgressEvaluation}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
            <p className="text-[11px] font-semibold uppercase text-slate-400">
              Evaluated
            </p>
            <p className="mt-1 text-2xl font-bold text-emerald-600">
              {summary.evaluatedCount}
            </p>
          </div>
          <div className="col-span-2 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs sm:col-span-1">
            <p className="text-[11px] font-semibold uppercase text-slate-400">
              Evaluated Avg
            </p>
            <p className="mt-1 text-2xl font-bold text-[#09245E]">
              {summary.averageScore !== null
                ? `${summary.averageScore}/${exam.maxMarks}`
                : "—"}
            </p>
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-col justify-between gap-3 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-[0_8px_30px_rgb(9,36,94,0.04)] sm:flex-row sm:items-center">
        <div className="flex flex-wrap gap-1.5">
          {EVAL_TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setEvalFilter(tab)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                evalFilter === tab
                  ? "bg-[#09245E] text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3.5 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search student or roll number..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50/50 py-2 pl-9 pr-3 text-xs text-slate-900 focus:border-[#1769F5] focus:bg-white focus:outline-hidden"
          />
        </div>
      </div>

      {/* Submissions Table */}
      <section className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-[0_8px_30px_rgb(9,36,94,0.04)]">
        {filtered.length === 0 ? (
          <div className="p-12 text-center">
            <FileText className="mx-auto h-10 w-10 text-slate-300" />
            <p className="mt-3 text-sm font-semibold text-[#09245E]">
              No submitted answer sheets match your filter
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Submitted, auto-submitted, and terminated student attempts appear here for evaluation.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3">Student</th>
                  <th className="px-4 py-3">Submission</th>
                  <th className="px-4 py-3">Time Taken</th>
                  <th className="px-4 py-3">Violations</th>
                  <th className="px-4 py-3">MCQ Auto</th>
                  <th className="px-4 py-3">Descriptive</th>
                  <th className="px-4 py-3">Total</th>
                  <th className="px-4 py-3">Evaluation</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5">
                      <p className="font-bold text-[#09245E]">{a.studentName}</p>
                      <p className="font-mono text-[11px] text-slate-500">
                        {a.rollNumber}
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <AttemptStatusBadge status={a.status} />
                      <p className="mt-1 text-[10px] text-slate-400">
                        {a.submittedAt
                          ? new Date(a.submittedAt).toLocaleString()
                          : ""}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 text-slate-600">
                      {formatDurationTaken(a.startedAt, a.submittedAt)}
                    </td>
                    <td className="px-4 py-3.5">
                      {a.violationCount > 0 ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-rose-600">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          {a.violationCount}
                        </span>
                      ) : (
                        <span className="text-slate-500">0</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 font-semibold text-slate-800">
                      {a.mcqScore}
                    </td>
                    <td className="px-4 py-3.5 font-semibold text-slate-800">
                      {a.descriptiveScore}
                    </td>
                    <td className="px-4 py-3.5 font-bold text-[#09245E]">
                      {a.totalScore} / {exam.maxMarks}
                    </td>
                    <td className="px-4 py-3.5">
                      <EvaluationStatusPill status={a.evaluationStatus} />
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <Link
                        href={`/exams/${id}/submissions/${a.id}`}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#09245E] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#1769F5]"
                      >
                        <ClipboardCheck className="h-3.5 w-3.5" />
                        {a.evaluationStatus === "Evaluated"
                          ? "Review Sheet"
                          : "Evaluate"}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
