"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Plus,
  RefreshCw,
  Sparkles,
  Upload,
  Wand2,
} from "lucide-react";
import {
  DocumentStatusBadge,
  PaperStatusBadge,
} from "@/components/StatusBadges";
import {
  QuestionPaperRecord,
  StudyDocument,
  TeacherProfile,
} from "@/lib/types";

interface DashboardData {
  teacher: TeacherProfile;
  recentPapers: QuestionPaperRecord[];
  recentDocuments: StudyDocument[];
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
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let active = true;
    fetch("/api/dashboard")
      .then(async (res) => {
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.teacher) {
          throw new Error(
            json?.error || "Unable to connect to the database. Please try again."
          );
        }
        return json as DashboardData;
      })
      .then((json) => {
        if (active) {
          setData(json);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) {
          setData(null);
          setError(
            err instanceof Error ? err.message : "Failed to load dashboard data."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [reloadTick]);

  const handleRetry = () => {
    setLoading(true);
    setError(null);
    setReloadTick((t) => t + 1);
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-6 py-8">
        <div className="animate-pulse space-y-6">
          <div className="h-28 rounded-2xl bg-slate-200/70" />
          <div className="h-52 rounded-xl bg-slate-200/70" />
          <div className="h-44 rounded-xl bg-slate-200/70" />
        </div>
      </div>
    );
  }

  if (error || !data?.teacher) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-12">
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-950 shadow-xs">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div className="space-y-3">
              <div>
                <h2 className="text-base font-bold">
                  Could not load dashboard
                </h2>
                <p className="mt-1 text-sm text-amber-900">
                  {error ||
                    "Database connection failed. Check your internet connection or Neon DATABASE_URL and retry."}
                </p>
              </div>
              <button
                type="button"
                onClick={handleRetry}
                className="inline-flex items-center gap-2 rounded-lg bg-amber-900 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-amber-800"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry Connection
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const { teacher, recentPapers = [], recentDocuments = [] } = data;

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

          <div className="flex shrink-0 flex-wrap items-center gap-2.5 lg:flex-nowrap">
            <Link
              href="/materials"
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50"
            >
              <Upload className="h-4 w-4 shrink-0 text-slate-500" />
              Upload Study Material
            </Link>
            <Link
              href="/generator"
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
            >
              <Wand2 className="h-4 w-4 shrink-0" />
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

      {/* Recent Question Papers (shrink-to-fit row height) */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-xs">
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
                className="flex flex-col justify-between gap-3 px-5 py-3.5 sm:flex-row sm:items-center"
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

        {recentDocuments.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm text-slate-500">
              No study materials uploaded yet.
            </p>
            <Link
              href="/materials"
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <Upload className="h-3.5 w-3.5" /> Upload Syllabus or Notes
            </Link>
          </div>
        ) : (
          <div
            className={`grid grid-cols-1 gap-4 p-5 ${
              recentDocuments.length === 1
                ? "md:grid-cols-1"
                : recentDocuments.length === 2
                  ? "md:grid-cols-2"
                  : "md:grid-cols-3"
            }`}
          >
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
        )}
      </section>
    </div>
  );
}
