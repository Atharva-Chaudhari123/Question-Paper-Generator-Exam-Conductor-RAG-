"use client";

import React, { use, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Award,
  BarChart3,
  CheckCircle2,
  Download,
  FileDown,
  FileSpreadsheet,
  FileText,
  Loader2,
  Search,
  Send,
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

interface ResultRow extends ExamAttemptRecord {
  percentage: number;
}

interface ResultsAnalytics {
  totalSubmitted: number;
  evaluatedCount: number;
  pendingCount: number;
  highestScore: number | null;
  lowestScore: number | null;
  averageScore: number | null;
  averagePercentage: number | null;
}

export default function ExamResultsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);

  const [exam, setExam] = useState<ExaminationRecord | null>(null);
  const [results, setResults] = useState<ResultRow[]>([]);
  const [analytics, setAnalytics] = useState<ResultsAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [evalFilter, setEvalFilter] = useState<"All" | ExamEvaluationStatus>("All");
  const [sortBy, setSortBy] = useState<"score_desc" | "score_asc" | "roll" | "name">(
    "score_desc"
  );
  const [publishing, setPublishing] = useState(false);
  const [publishNotice, setPublishNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const qs = new URLSearchParams();
    if (evalFilter !== "All") qs.set("evaluationStatus", evalFilter);
    if (search.trim()) qs.set("q", search.trim());
    qs.set("sort", sortBy);

    fetch(`/api/exams/${id}/results?${qs.toString()}`, { cache: "no-store" })
      .then(async (res) => ({ ok: res.ok, data: await res.json() }))
      .then(({ ok, data }) => {
        if (!active) return;
        if (!ok) {
          setError(data.error || "Failed to load examination results.");
          return;
        }
        setExam(data.exam);
        setResults(data.results || []);
        setAnalytics(data.analytics || null);
      })
      .catch(() => {
        if (active) setError("Network error while loading results.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [id, evalFilter, search, sortBy]);

  const handlePublishResults = async (allowPartial = false) => {
    setPublishing(true);
    setError(null);
    setPublishNotice(null);
    try {
      const res = await fetch(`/api/exams/${id}/results`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ allowPartial }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (
          !allowPartial &&
          data.error?.includes("pending final evaluation") &&
          confirm(
            `${data.error}\n\nDo you want to publish results anyway for currently evaluated sheets?`
          )
        ) {
          await handlePublishResults(true);
          return;
        }
        setError(data.error || "Failed to publish results.");
        return;
      }
      setExam(data.exam);
      setPublishNotice(
        "Results published cleanly. Reports are restricted to authorized teacher exports."
      );
    } finally {
      setPublishing(false);
    }
  };

  const triggerExport = (format: "xlsx" | "csv" | "pdf") => {
    window.open(`/api/exams/${id}/results/export?format=${format}`, "_blank");
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-6 py-12 text-sm text-slate-500">
        Loading examination results &amp; analytics...
      </div>
    );
  }

  if (!exam) {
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
              Results &amp; Reports — {exam.title}
            </h1>
            <ExamStatusBadge status={exam.effectiveStatus} />
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            {exam.subject} · {exam.maxMarks} Maximum Marks ·{" "}
            {new Date(exam.scheduledStartAt).toLocaleDateString()}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => triggerExport("xlsx")}
            className="inline-flex items-center gap-1.5 rounded-2xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" /> Excel (.xlsx)
          </button>
          <button
            type="button"
            onClick={() => triggerExport("csv")}
            className="inline-flex items-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" /> CSV
          </button>
          <button
            type="button"
            onClick={() => triggerExport("pdf")}
            className="inline-flex items-center gap-1.5 rounded-2xl bg-[#09245E] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1769F5]"
          >
            <FileDown className="h-3.5 w-3.5" /> PDF Report
          </button>

          {exam.status !== "Results Published" && (
            <button
              type="button"
              disabled={publishing}
              onClick={() => handlePublishResults(false)}
              className="inline-flex items-center gap-1.5 rounded-2xl bg-[#1769F5] px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-blue-700 disabled:opacity-50"
            >
              {publishing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              Publish Results
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
          {error}
        </div>
      )}

      {publishNotice && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {publishNotice}
        </div>
      )}

      {/* Analytics Cards */}
      {analytics && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
            <p className="text-[11px] font-semibold uppercase text-slate-400">
              Submitted
            </p>
            <p className="mt-1 text-2xl font-bold text-[#09245E]">
              {analytics.totalSubmitted}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
            <p className="text-[11px] font-semibold uppercase text-slate-400">
              Evaluated
            </p>
            <p className="mt-1 text-2xl font-bold text-emerald-600">
              {analytics.evaluatedCount}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
            <p className="text-[11px] font-semibold uppercase text-slate-400">
              Highest Score
            </p>
            <p className="mt-1 flex items-center gap-1.5 text-2xl font-bold text-[#09245E]">
              <Award className="h-5 w-5 text-amber-500" />
              {analytics.highestScore !== null
                ? `${analytics.highestScore}/${exam.maxMarks}`
                : "—"}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
            <p className="text-[11px] font-semibold uppercase text-slate-400">
              Average Score
            </p>
            <p className="mt-1 flex items-center gap-1.5 text-2xl font-bold text-[#1769F5]">
              <BarChart3 className="h-5 w-5" />
              {analytics.averageScore !== null ? analytics.averageScore : "—"}
            </p>
          </div>
          <div className="col-span-2 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs sm:col-span-1">
            <p className="text-[11px] font-semibold uppercase text-slate-400">
              Avg Percentage
            </p>
            <p className="mt-1 text-2xl font-bold text-[#09245E]">
              {analytics.averagePercentage !== null
                ? `${analytics.averagePercentage}%`
                : "—"}
            </p>
          </div>
        </div>
      )}

      {/* Search, Sort & Filter */}
      <div className="flex flex-col justify-between gap-3 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-[0_8px_30px_rgb(9,36,94,0.04)] sm:flex-row sm:items-center">
        <div className="flex flex-wrap gap-1.5">
          {(["All", "Evaluated", "In Progress", "Pending"] as const).map(
            (tab) => (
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
            )
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3.5 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name or roll number..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/50 py-2 pl-9 pr-3 text-xs text-slate-900 focus:border-[#1769F5] focus:bg-white focus:outline-hidden"
            />
          </div>

          <select
            value={sortBy}
            onChange={(e) =>
              setSortBy(
                e.target.value as "score_desc" | "score_asc" | "roll" | "name"
              )
            }
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
          >
            <option value="score_desc">Marks: High to Low</option>
            <option value="score_asc">Marks: Low to High</option>
            <option value="roll">Roll Number</option>
            <option value="name">Student Name</option>
          </select>
        </div>
      </div>

      {/* Results Table */}
      <section className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-[0_8px_30px_rgb(9,36,94,0.04)]">
        {results.length === 0 ? (
          <div className="p-12 text-center">
            <FileText className="mx-auto h-10 w-10 text-slate-300" />
            <p className="mt-3 text-sm font-semibold text-[#09245E]">
              No results match your current filter
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3">Student</th>
                  <th className="px-4 py-3">MCQ Marks</th>
                  <th className="px-4 py-3">Descriptive</th>
                  <th className="px-4 py-3">Marks Obtained</th>
                  <th className="px-4 py-3">Percentage</th>
                  <th className="px-4 py-3">Evaluation</th>
                  <th className="px-4 py-3">Submission</th>
                  <th className="px-5 py-3 text-right">Reports &amp; Sheet</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {results.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5">
                      <p className="font-bold text-[#09245E]">{r.studentName}</p>
                      <p className="font-mono text-[11px] text-slate-500">
                        {r.rollNumber}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 font-semibold text-slate-800">
                      {r.mcqScore}
                    </td>
                    <td className="px-4 py-3.5 font-semibold text-slate-800">
                      {r.descriptiveScore}
                    </td>
                    <td className="px-4 py-3.5 font-bold text-[#09245E]">
                      {r.totalScore} / {exam.maxMarks}
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="rounded-full bg-blue-50 px-2.5 py-0.5 font-bold text-[#1769F5]">
                        {r.percentage.toFixed(1)}%
                      </span>
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          r.evaluationStatus === "Evaluated"
                            ? "bg-emerald-50 text-emerald-700"
                            : r.evaluationStatus === "In Progress"
                              ? "bg-blue-50 text-[#1769F5]"
                              : "bg-amber-50 text-amber-700"
                        }`}
                      >
                        {r.evaluationStatus}
                      </span>
                    </td>
                    <td className="px-4 py-3.5">
                      <AttemptStatusBadge status={r.status} />
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Link
                          href={`/exams/${id}/submissions/${r.id}`}
                          className="rounded-xl border border-slate-200 px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          Answer Sheet
                        </Link>
                        <a
                          href={`/api/exams/${id}/submissions/${r.id}/report`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-xl bg-[#09245E] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#1769F5]"
                        >
                          <FileDown className="h-3 w-3" /> PDF
                        </a>
                      </div>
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
