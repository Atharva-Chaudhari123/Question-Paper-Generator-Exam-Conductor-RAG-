"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  FileText,
  Layers,
  Plus,
  Sparkles,
  Upload,
  Wand2,
} from "lucide-react";
import {
  DocumentStatusBadge,
  PaperStatusBadge,
} from "@/components/StatusBadges";
import {
  ActivityLogRecord,
  QuestionPaperRecord,
  StudyDocument,
  TeacherProfile,
} from "@/lib/types";

interface DashboardData {
  teacher: TeacherProfile;
  aiMode: string;
  geminiModel?: string;
  embeddingModel?: string;
  stats: {
    totalPapers: number;
    approvedPapers: number;
    underReviewPapers: number;
    totalDocuments: number;
    processedDocuments: number;
    totalChunks: number;
  };
  recentPapers: QuestionPaperRecord[];
  recentDocuments: StudyDocument[];
  activities: ActivityLogRecord[];
}

function formatRelativeDate(iso: string): string {
  const date = new Date(iso);
  const diffHours = Math.floor((Date.now() - date.getTime()) / (1000 * 60 * 60));
  if (diffHours < 1) return "Just now";
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return "Yesterday";
  return date.toLocaleDateString("en-IN", { month: "short", day: "numeric" });
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/dashboard")
      .then((res) => res.json())
      .then((json) => setData(json))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  if (loading || !data) {
    return (
      <div className="mx-auto max-w-7xl px-6 py-8">
        <div className="animate-pulse space-y-6">
          <div className="h-24 rounded-2xl bg-slate-200/70" />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-28 rounded-xl bg-slate-200/70" />
            ))}
          </div>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="h-80 rounded-xl bg-slate-200/70 lg:col-span-2" />
            <div className="h-80 rounded-xl bg-slate-200/70" />
          </div>
        </div>
      </div>
    );
  }

  const { teacher, stats, recentPapers, recentDocuments, activities, aiMode } = data;

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      {/* Welcome Banner */}
      <section className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
              <Sparkles className="h-3.5 w-3.5" />
              <span>
                {teacher.designation} · {teacher.department}
              </span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Welcome back, {teacher.name}
            </h1>
            <p className="max-w-2xl text-sm text-slate-600">
              Upload syllabi and lecture notes, configure structured exam blueprints,
              co-author papers with RAG-grounded AI, and export validated PDF &amp;
              Word papers.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/materials"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50"
            >
              <Upload className="h-4 w-4 text-slate-500" />
              Upload Study Material
            </Link>
            <Link
              href="/generator"
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
            >
              <Wand2 className="h-4 w-4" />
              Generate Question Paper
            </Link>
          </div>
        </div>

        {/* Workflow Pipeline Indicator */}
        <div className="mt-6 grid grid-cols-2 gap-2 border-t border-slate-100 pt-4 sm:grid-cols-5">
          {[
            { step: "1", label: "Upload Materials", href: "/materials" },
            { step: "2", label: "Configure Blueprint", href: "/generator" },
            { step: "3", label: "AI Workspace", href: "/papers" },
            { step: "4", label: "Review & Validate", href: "/papers" },
            { step: "5", label: "Approve & Export", href: "/papers" },
          ].map((item) => (
            <Link
              key={item.step}
              href={item.href}
              className="group flex items-center gap-2 rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs font-medium text-slate-600 transition hover:border-blue-200 hover:bg-blue-50/60 hover:text-blue-700"
            >
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white text-[11px] font-bold text-slate-700 ring-1 ring-slate-200 group-hover:bg-blue-600 group-hover:text-white group-hover:ring-blue-600">
                {item.step}
              </span>
              <span className="truncate">{item.label}</span>
            </Link>
          ))}
        </div>
      </section>

      {/* KPI Metrics */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Question Papers
            </span>
            <FileText className="h-4 w-4 text-blue-600" />
          </div>
          <p className="mt-2 text-3xl font-bold text-slate-900">
            {stats.totalPapers}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {stats.approvedPapers} approved · {stats.underReviewPapers} under review
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Study Materials
            </span>
            <BookOpen className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-3xl font-bold text-slate-900">
            {stats.totalDocuments}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {stats.processedDocuments} processed &amp; ready for RAG
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Indexed Knowledge
            </span>
            <Layers className="h-4 w-4 text-indigo-600" />
          </div>
          <p className="mt-2 text-3xl font-bold text-slate-900">
            {stats.totalChunks}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Semantic syllabus chunks searchable
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              AI RAG Engine
            </span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-lg font-bold text-slate-900">
            {aiMode === "gemini"
              ? data.geminiModel || "Gemini RAG Active"
              : "Local RAG Mode"}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {aiMode === "gemini"
              ? `Vector RAG (${data.embeddingModel || "gemini-embedding-001"})`
              : "Set GEMINI_API_KEY in .env.local for LLM"}
          </p>
        </div>
      </section>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Recent Question Papers */}
        <section className="rounded-xl border border-slate-200 bg-white shadow-xs lg:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Recent Question Papers
              </h2>
              <p className="text-xs text-slate-500">
                Continue editing in AI Workspace, validate, or export approved sets
              </p>
            </div>
            <Link
              href="/papers"
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700"
            >
              View all <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {recentPapers.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm text-slate-500">No question papers yet.</p>
              <Link
                href="/generator"
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white"
              >
                <Plus className="h-3.5 w-3.5" /> Create your first paper
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentPapers.map((paper) => (
                <div
                  key={paper.id}
                  className="flex flex-col justify-between gap-3 px-5 py-4 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/papers/${paper.id}/workspace`}
                        className="truncate text-sm font-semibold text-slate-900 hover:text-blue-600"
                      >
                        {paper.title}
                      </Link>
                      <PaperStatusBadge status={paper.status} />
                    </div>
                    <p className="text-xs text-slate-500">
                      {paper.subject} · {paper.totalMarks} Marks ·{" "}
                      {paper.durationMinutes} mins · Updated{" "}
                      {formatRelativeDate(paper.updatedAt)}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <Link
                      href={`/papers/${paper.id}/workspace`}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Workspace
                    </Link>
                    <Link
                      href={`/papers/${paper.id}/review`}
                      className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                    >
                      {paper.status === "Approved" ? "Review / Export" : "Validate"}
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Right Column: Recent Activity */}
        <section className="rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-blue-600" />
              <h2 className="text-base font-bold text-slate-900">
                Recent Activity
              </h2>
            </div>
          </div>

          <div className="divide-y divide-slate-100 px-5">
            {activities.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                No recent activity recorded.
              </p>
            ) : (
              activities.map((act) => (
                <div key={act.id} className="py-3.5">
                  <p className="text-xs font-medium text-slate-800">
                    {act.summary}
                  </p>
                  <p className="mt-1 flex items-center gap-1 text-[11px] text-slate-400">
                    <Clock className="h-3 w-3" />
                    {formatRelativeDate(act.createdAt)}
                  </p>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Recently Uploaded Study Materials */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Recently Uploaded Study Materials
            </h2>
            <p className="text-xs text-slate-500">
              Syllabi, textbooks, and lecture notes indexed for RAG retrieval
            </p>
          </div>
          <Link
            href="/materials"
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700"
          >
            Manage library <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-4 p-5 md:grid-cols-3">
          {recentDocuments.map((doc) => (
            <div
              key={doc.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/50 p-4"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <span className="inline-flex rounded-md bg-blue-100 px-2 py-0.5 text-[11px] font-bold text-blue-800">
                    {doc.fileType}
                  </span>
                  <DocumentStatusBadge status={doc.status} />
                </div>
                <h3 className="mt-3 line-clamp-2 text-sm font-semibold text-slate-900">
                  {doc.title}
                </h3>
                <p className="mt-1 text-xs text-slate-500">{doc.subject}</p>
              </div>
              <div className="mt-4 flex items-center justify-between border-t border-slate-200/70 pt-3 text-[11px] text-slate-500">
                <span>{doc.chunkCount} RAG chunks</span>
                <span>{formatRelativeDate(doc.createdAt)}</span>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
