"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Copy,
  Download,
  FileCheck2,
  PlayCircle,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import { PaperStatusBadge } from "@/components/StatusBadges";
import { PaperStatus, QuestionPaperRecord } from "@/lib/types";

const STATUS_TABS: Array<"All" | PaperStatus> = [
  "All",
  "Draft",
  "Under Review",
  "Approved",
];

export default function MyQuestionPapersPage() {
  const router = useRouter();
  const [papers, setPapers] = useState<QuestionPaperRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<"All" | PaperStatus>("All");
  const [search, setSearch] = useState("");
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);

  const loadPapers = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== "All") params.set("status", statusFilter);
      if (search.trim()) params.set("q", search.trim());
      const res = await fetch(`/api/papers?${params.toString()}`);
      const data = await res.json();
      setPapers(data.papers || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams();
    if (statusFilter !== "All") params.set("status", statusFilter);
    if (search.trim()) params.set("q", search.trim());
    fetch(`/api/papers?${params.toString()}`)
      .then((res) => res.json())
      .then((data) => {
        if (active) setPapers(data.papers || []);
      })
      .catch(console.error)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [statusFilter, search]);

  const handleDuplicate = async (
    paper: QuestionPaperRecord,
    mode: "clone" | "ai-variant" = "clone"
  ) => {
    setDuplicatingId(`${paper.id}-${mode}`);
    try {
      const res = await fetch(`/api/papers/${paper.id}/duplicate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode }),
      });
      const data = await res.json();
      if (data.paper) {
        router.push(`/papers/${data.paper.id}/workspace`);
      }
    } finally {
      setDuplicatingId(null);
    }
  };

  const handleDelete = async (paper: QuestionPaperRecord) => {
    if (!confirm(`Delete "${paper.title}" permanently?`)) return;
    await fetch(`/api/papers/${paper.id}`, { method: "DELETE" });
    await loadPapers();
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#09245E]">
            My Question Papers
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Open workspace, validate sets, or export papers
          </p>
        </div>

        <Link
          href="/generator"
          className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-2xl bg-[#1769F5] px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-[#1769F5]/20 transition-all duration-200 hover:-translate-y-0.5 hover:bg-blue-700"
        >
          <Plus className="h-4 w-4 shrink-0" />
          New Question Paper
        </Link>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col justify-between gap-3 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-[0_8px_30px_rgb(9,36,94,0.04)] sm:flex-row sm:items-center">
        <div className="flex flex-wrap gap-1.5">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all duration-200 ${
                statusFilter === tab
                  ? "bg-[#09245E] text-white shadow-xs"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadPapers();
          }}
          className="relative w-full sm:w-72"
        >
          <Search className="absolute left-3.5 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search title or subject..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50/50 py-2 pl-9 pr-3 text-xs text-slate-900 transition focus:border-[#1769F5] focus:bg-white focus:outline-hidden"
          />
        </form>
      </div>

      {/* Papers List */}
      {loading ? (
        <div className="rounded-3xl border border-slate-200/80 bg-white p-10 text-center text-sm text-slate-500 shadow-[0_8px_30px_rgb(9,36,94,0.04)]">
          Loading question papers...
        </div>
      ) : papers.length === 0 ? (
        <div className="rounded-3xl border border-slate-200/80 bg-white p-12 text-center shadow-[0_8px_30px_rgb(9,36,94,0.04)]">
          <FileCheck2 className="mx-auto h-10 w-10 text-slate-300" />
          <p className="mt-3 text-sm font-semibold text-[#09245E]">
            No question papers found
          </p>
          <Link
            href="/generator"
            className="mt-4 inline-flex items-center gap-1.5 rounded-2xl bg-[#1769F5] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-blue-700"
          >
            <Plus className="h-3.5 w-3.5" /> Create Question Paper
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {papers.map((paper) => (
            <div
              key={paper.id}
              className="flex flex-col gap-3 rounded-3xl border border-slate-200/80 bg-white p-5 shadow-[0_8px_30px_rgb(9,36,94,0.04)] transition-all duration-200 hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-[0_12px_32px_rgb(23,105,245,0.07)]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                  <Link
                    href={`/papers/${paper.id}/workspace`}
                    className="text-base font-bold text-[#09245E] transition hover:text-[#1769F5]"
                  >
                    {paper.title}
                  </Link>
                  <PaperStatusBadge status={paper.status} />
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                    {paper.setLabel}
                  </span>
                </div>
                <span className="text-xs text-slate-400">
                  {new Date(paper.createdAt).toLocaleDateString()}
                </span>
              </div>

              <div className="flex flex-col gap-3 border-t border-slate-100 pt-3">
                <p className="text-xs text-slate-600">
                  {paper.subject} · {paper.examName} ·{" "}
                  <strong className="text-[#09245E]">{paper.totalMarks} Marks</strong> ·{" "}
                  {paper.durationMinutes} mins ·{" "}
                  {paper.validation.computedQuestionCount} questions
                </p>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/papers/${paper.id}/workspace`}
                      className="whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-blue-200 hover:bg-slate-50"
                    >
                      Workspace
                    </Link>
                    <Link
                      href={`/papers/${paper.id}/review`}
                      className="whitespace-nowrap rounded-xl bg-[#09245E] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#1769F5]"
                    >
                      Review &amp; Validate
                    </Link>
                    <Link
                      href={`/exams/new?paperId=${paper.id}`}
                      className="inline-flex items-center gap-1 whitespace-nowrap rounded-xl bg-[#1769F5] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-700"
                    >
                      <PlayCircle className="h-3.5 w-3.5" /> Conduct Exam
                    </Link>

                    <button
                      type="button"
                      onClick={() => handleDuplicate(paper, "clone")}
                      disabled={Boolean(duplicatingId)}
                      className="inline-flex items-center gap-1 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      {duplicatingId === `${paper.id}-clone` ? "Cloning..." : "Clone Set"}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDuplicate(paper, "ai-variant")}
                      disabled={Boolean(duplicatingId)}
                      className="inline-flex items-center gap-1 whitespace-nowrap rounded-xl border border-[#1769F5]/25 bg-[#1769F5]/8 px-3 py-1.5 text-xs font-semibold text-[#1769F5] transition hover:bg-[#1769F5]/15 disabled:opacity-50"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      {duplicatingId === `${paper.id}-ai-variant`
                        ? "Generating..."
                        : "AI Variant"}
                    </button>

                    {paper.status === "Approved" && (
                      <>
                        <a
                          href={`/api/papers/${paper.id}/export?format=pdf&bloom=${Boolean(paper.config?.bloomEnabled)}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 whitespace-nowrap rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700"
                        >
                          <Download className="h-3.5 w-3.5" /> PDF
                        </a>
                        <a
                          href={`/api/papers/${paper.id}/export?format=docx&bloom=${Boolean(paper.config?.bloomEnabled)}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 whitespace-nowrap rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100"
                        >
                          <Download className="h-3.5 w-3.5" /> DOCX
                        </a>
                      </>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleDelete(paper)}
                    className="rounded-xl border border-slate-200 p-2 text-rose-600 transition hover:bg-rose-50"
                    title="Delete paper"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
