"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  Eye,
  FileDown,
  LayoutDashboard,
  PlayCircle,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { PaperPreviewModal } from "@/components/PaperPreviewModal";
import { QuestionPaperRecord } from "@/lib/types";

interface FlowStepExportProps {
  paperRecord: QuestionPaperRecord;
  onBackToReview: () => void;
  onStartNewPaper: () => void;
}

export function FlowStepExport({
  paperRecord,
  onBackToReview,
  onStartNewPaper,
}: FlowStepExportProps) {
  const [includeBloom, setIncludeBloom] = useState(
    Boolean(paperRecord.config?.bloomEnabled ?? true)
  );
  const [includeAnswerKey, setIncludeAnswerKey] = useState(false);
  const [includeTags, setIncludeTags] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  const triggerDownload = (format: "pdf" | "docx") => {
    const url = `/api/papers/${paperRecord.id}/export?format=${format}&answerKey=${includeAnswerKey}&bloom=${includeBloom}&tags=${includeTags}`;
    window.open(url, "_blank");
  };

  return (
    <div className="mx-auto w-full max-w-2xl animate-in fade-in zoom-in-95 duration-300">
      <div className="rounded-3xl border border-white/15 bg-white/10 p-7 text-white backdrop-blur-xl shadow-2xl sm:p-8">
        {/* Celebration Header */}
        <div className="text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/40">
            <CheckCircle2 className="h-9 w-9" />
          </div>
          <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-emerald-300">
            Step 5 of 5 · Approved &amp; Ready
          </p>
          <h2 className="mt-1 text-2xl font-bold text-white">
            {paperRecord.title}
          </h2>
          <p className="mt-1 text-xs text-blue-100/80">
            {paperRecord.subject} · {paperRecord.totalMarks} Marks ·{" "}
            {paperRecord.durationMinutes} Minutes ·{" "}
            {paperRecord.validation.computedQuestionCount} Questions
          </p>
        </div>

        {/* Export Configuration Checkboxes */}
        <div className="mt-6 space-y-2.5 rounded-2xl border border-white/15 bg-[#04102b]/70 p-4">
          <p className="flex items-center gap-1.5 text-xs font-bold text-blue-200">
            <Sparkles className="h-3.5 w-3.5 text-[#1769F5]" />
            Formatting &amp; Export Options
          </p>

          <label className="flex cursor-pointer items-center gap-2.5 text-xs text-white">
            <input
              type="checkbox"
              checked={includeBloom}
              onChange={(e) => setIncludeBloom(e.target.checked)}
              className="h-4 w-4 rounded accent-[#1769F5]"
            />
            Include Bloom&apos;s Taxonomy Levels (BL1–BL6) &amp; Summary Matrix
          </label>

          <label className="flex cursor-pointer items-center gap-2.5 text-xs text-white">
            <input
              type="checkbox"
              checked={includeAnswerKey}
              onChange={(e) => setIncludeAnswerKey(e.target.checked)}
              className="h-4 w-4 rounded accent-[#1769F5]"
            />
            Include Answer Key &amp; Marking Guidance (Faculty Copy)
          </label>

          <label className="flex cursor-pointer items-center gap-2.5 text-xs text-white">
            <input
              type="checkbox"
              checked={includeTags}
              onChange={(e) => setIncludeTags(e.target.checked)}
              className="h-4 w-4 rounded accent-[#1769F5]"
            />
            Include Course / Program Outcome (CO / PO) Metadata Tags
          </label>
        </div>

        {/* Preview + Export Buttons */}
        <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <button
            type="button"
            onClick={() => setPreviewOpen(true)}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/25 bg-white/15 px-4 py-3 text-xs font-bold text-white transition hover:bg-white/25"
          >
            <Eye className="h-4 w-4" />
            Preview Paper
          </button>

          <button
            type="button"
            onClick={() => triggerDownload("pdf")}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#1769F5] px-4 py-3 text-xs font-bold text-white shadow-lg shadow-[#1769F5]/35 transition hover:bg-blue-500"
          >
            <Download className="h-4 w-4" />
            Export PDF
          </button>

          <button
            type="button"
            onClick={() => triggerDownload("docx")}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-white px-4 py-3 text-xs font-bold text-[#09245E] shadow-sm transition hover:bg-blue-50"
          >
            <FileDown className="h-4 w-4" />
            Export Word
          </button>
        </div>

        {/* Footer Actions */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-5 text-xs">
          <button
            type="button"
            onClick={onBackToReview}
            className="inline-flex items-center gap-1.5 font-medium text-blue-200 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Review
          </button>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onStartNewPaper}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 px-3 py-1.5 font-semibold text-blue-100 hover:bg-white/10 hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Create Another Paper
            </button>

            <Link
              href={`/exams/new?paperId=${paperRecord.id}`}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1769F5] px-3.5 py-1.5 font-semibold text-white hover:bg-blue-500"
            >
              <PlayCircle className="h-3.5 w-3.5" /> Conduct Exam
            </Link>

            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-3.5 py-1.5 font-semibold text-white hover:bg-white/25"
            >
              <LayoutDashboard className="h-3.5 w-3.5" /> Go to Dashboard
            </Link>
          </div>
        </div>
      </div>

      {/* Institutional Formatted Preview Modal */}
      <PaperPreviewModal
        open={previewOpen}
        paper={paperRecord.paper}
        includeBloom={includeBloom}
        includeAnswerKey={includeAnswerKey}
        includeTags={includeTags}
        onClose={() => setPreviewOpen(false)}
        onExport={triggerDownload}
      />
    </div>
  );
}
