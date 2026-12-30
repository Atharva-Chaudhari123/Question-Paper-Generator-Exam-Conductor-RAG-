"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  CalendarClock,
  Check,
  ClipboardCheck,
  Copy,
  ExternalLink,
  Plus,
  Radio,
  Search,
  Users,
  Video,
} from "lucide-react";
import { ExamStatusBadge } from "@/components/ExamStatusBadge";
import { ExaminationRecord, ExamStatus } from "@/lib/types";

interface ExamsSummary {
  totalExams: number;
  scheduledCount: number;
  liveCount: number;
  completedCount: number;
  totalAttempts: number;
}

const FILTER_TABS: Array<"All" | ExamStatus> = [
  "All",
  "Live",
  "Scheduled",
  "Draft",
  "Completed",
  "Cancelled",
];

export default function ExaminationsPage() {
  const [exams, setExams] = useState<ExaminationRecord[]>([]);
  const [summary, setSummary] = useState<ExamsSummary>({
    totalExams: 0,
    scheduledCount: 0,
    liveCount: 0,
    completedCount: 0,
    totalAttempts: 0,
  });
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"All" | ExamStatus>("All");
  const [search, setSearch] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/exams")
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        setExams(data.exams || []);
        if (data.summary) setSummary(data.summary);
      })
      .catch(console.error)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const copyExamLink = async (exam: ExaminationRecord) => {
    const url = `${window.location.origin}/exam/${exam.accessToken}`;
    await navigator.clipboard.writeText(url);
    setCopiedId(exam.id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const filtered = exams.filter((exam) => {
    const matchesStatus =
      filter === "All" || exam.effectiveStatus === filter || exam.status === filter;
    const q = search.trim().toLowerCase();
    const matchesQuery =
      !q ||
      exam.title.toLowerCase().includes(q) ||
      exam.subject.toLowerCase().includes(q) ||
      exam.className.toLowerCase().includes(q);
    return matchesStatus && matchesQuery;
  });

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#09245E]">
            Direct Exam Conductor
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Schedule online examinations from generated papers and share secure test links
          </p>
        </div>

        <Link
          href="/exams/new"
          className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-2xl bg-[#1769F5] px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-[#1769F5]/20 transition-all duration-200 hover:-translate-y-0.5 hover:bg-blue-700"
        >
          <Plus className="h-4 w-4 shrink-0" />
          Conduct New Exam
        </Link>
      </div>

      {/* Overview Stats */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
            Total Exams
          </p>
          <p className="mt-1 text-2xl font-bold text-[#09245E]">
            {summary.totalExams}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
            Scheduled
          </p>
          <p className="mt-1 text-2xl font-bold text-[#1769F5]">
            {summary.scheduledCount}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
            Live Now
          </p>
          <p className="mt-1 text-2xl font-bold text-emerald-600">
            {summary.liveCount}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
            Completed
          </p>
          <p className="mt-1 text-2xl font-bold text-amber-600">
            {summary.completedCount}
          </p>
        </div>
        <div className="col-span-2 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs sm:col-span-1">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
            Student Attempts
          </p>
          <p className="mt-1 text-2xl font-bold text-[#09245E]">
            {summary.totalAttempts}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col justify-between gap-3 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-[0_8px_30px_rgb(9,36,94,0.04)] sm:flex-row sm:items-center">
        <div className="flex flex-wrap gap-1.5">
          {FILTER_TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                filter === tab
                  ? "bg-[#09245E] text-white shadow-xs"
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
            placeholder="Search title, subject, class..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50/50 py-2 pl-9 pr-3 text-xs text-slate-900 focus:border-[#1769F5] focus:bg-white focus:outline-hidden"
          />
        </div>
      </div>

      {/* Exam List */}
      {loading ? (
        <div className="rounded-3xl border border-slate-200/80 bg-white p-10 text-center text-sm text-slate-500">
          Loading examinations...
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-3xl border border-slate-200/80 bg-white p-12 text-center shadow-[0_8px_30px_rgb(9,36,94,0.04)]">
          <ClipboardCheck className="mx-auto h-10 w-10 text-slate-300" />
          <p className="mt-3 text-sm font-semibold text-[#09245E]">
            No examinations found
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Convert any generated question paper into a scheduled online test.
          </p>
          <Link
            href="/exams/new"
            className="mt-4 inline-flex items-center gap-1.5 rounded-2xl bg-[#1769F5] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <Plus className="h-3.5 w-3.5" /> Conduct New Exam
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {filtered.map((exam) => (
            <div
              key={exam.id}
              className="flex flex-col gap-3 rounded-3xl border border-slate-200/80 bg-white p-5 shadow-[0_8px_30px_rgb(9,36,94,0.04)] transition hover:border-blue-200"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                  <Link
                    href={`/exams/${exam.id}`}
                    className="text-base font-bold text-[#09245E] hover:text-[#1769F5]"
                  >
                    {exam.title}
                  </Link>
                  <ExamStatusBadge status={exam.effectiveStatus} />
                  {exam.cameraRequired && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
                      <Video className="h-3 w-3" /> Camera On
                    </span>
                  )}
                </div>

                <span className="text-xs font-medium text-slate-500">
                  {exam.maxMarks} Marks · {exam.durationMinutes} mins
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-slate-600">
                <span>
                  <strong className="text-slate-800">Subject:</strong> {exam.subject}
                  {exam.className ? ` · ${exam.className}` : ""}
                  {exam.semester ? ` · Sem ${exam.semester}` : ""}
                </span>
                <span className="inline-flex items-center gap-1">
                  <CalendarClock className="h-3.5 w-3.5 text-slate-400" />
                  Start: {new Date(exam.scheduledStartAt).toLocaleString()} (
                  {exam.loginWindowMinutes}m window)
                </span>
                <span className="inline-flex items-center gap-1">
                  <Users className="h-3.5 w-3.5 text-slate-400" />
                  {exam.attemptCount || 0} entered · {exam.submittedCount || 0} submitted
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/exams/${exam.id}`}
                    className="rounded-xl bg-[#09245E] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#1769F5]"
                  >
                    Manage Exam
                  </Link>
                  <Link
                    href={`/exams/${exam.id}/monitor`}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#1769F5]/30 bg-[#1769F5]/10 px-3 py-1.5 text-xs font-semibold text-[#09245E] transition hover:bg-[#1769F5]/20"
                  >
                    <Radio className="h-3.5 w-3.5 text-[#1769F5]" />
                    Monitor Live
                  </Link>
                  <Link
                    href={`/exams/${exam.id}/submissions`}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                  >
                    Submissions ({exam.submittedCount || 0})
                  </Link>
                  <Link
                    href={`/exams/${exam.id}/results`}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100"
                  >
                    Results
                  </Link>

                  {exam.status !== "Draft" && exam.status !== "Cancelled" && (
                    <button
                      type="button"
                      onClick={() => copyExamLink(exam)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      {copiedId === exam.id ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                          Copied Link
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copy Test Link
                        </>
                      )}
                    </button>
                  )}
                </div>

                {exam.status !== "Draft" && exam.status !== "Cancelled" && (
                  <Link
                    href={`/exam/${exam.accessToken}`}
                    target="_blank"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#1769F5] hover:underline"
                  >
                    Open Student Link <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
