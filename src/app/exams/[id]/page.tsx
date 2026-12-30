"use client";

import React, { use, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Ban,
  BarChart3,
  CalendarClock,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  ExternalLink,
  Link2,
  Radio,
  Shield,
  Trash2,
  Users,
} from "lucide-react";
import { ExamStatusBadge } from "@/components/ExamStatusBadge";
import { ExaminationRecord, ExamQuestionSnapshot } from "@/lib/types";

export default function ExamDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();
  const [exam, setExam] = useState<ExaminationRecord | null>(null);
  const [snapshot, setSnapshot] = useState<ExamQuestionSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(`/api/exams/${id}`)
      .then(async (res) => ({ ok: res.ok, data: await res.json() }))
      .then(({ ok, data }) => {
        if (!active) return;
        if (!ok) {
          setError(data.error || "Failed to load examination.");
          return;
        }
        setExam(data.exam);
        setSnapshot(data.snapshot);
      })
      .catch(() => {
        if (active) setError("Network error while loading examination.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id]);

  const handleLifecycleAction = async (action: "publish" | "cancel") => {
    if (
      action === "cancel" &&
      !confirm("Cancel this examination? Students will no longer be able to enter.")
    ) {
      return;
    }
    setBusyAction(action);
    setError(null);
    try {
      const res = await fetch(`/api/exams/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || `Failed to ${action} examination.`);
        return;
      }
      setExam(data.exam);
    } finally {
      setBusyAction(null);
    }
  };

  const handleDelete = async () => {
    if (!confirm("Delete this examination permanently?")) return;
    setBusyAction("delete");
    try {
      const res = await fetch(`/api/exams/${id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Cannot delete examination.");
        return;
      }
      router.push("/exams");
    } finally {
      setBusyAction(null);
    }
  };

  const copyLink = async () => {
    if (!exam) return;
    const shareUrl = `${window.location.origin}/exam/${exam.accessToken}`;
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-6 py-12 text-sm text-slate-500">
        Loading examination...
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

  const sharePath = `/exam/${exam.accessToken}`;
  const fullShareUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}${sharePath}`
      : sharePath;

  const isPublished = exam.status !== "Draft" && exam.status !== "Cancelled";

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-center">
        <div>
          <Link
            href="/exams"
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#1769F5] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> All Examinations
          </Link>
          <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-[#09245E]">
              {exam.title}
            </h1>
            <ExamStatusBadge status={exam.effectiveStatus} />
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            {exam.subject}
            {exam.className ? ` · ${exam.className}` : ""}
            {exam.semester ? ` · Sem ${exam.semester}` : ""}
            {exam.batch ? ` · Batch ${exam.batch}` : ""} · {exam.maxMarks} Marks ·{" "}
            {exam.durationMinutes} Minutes
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/exams/${exam.id}/monitor`}
            className="inline-flex items-center gap-1.5 rounded-2xl bg-[#09245E] px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-[#1769F5]"
          >
            <Radio className="h-4 w-4" />
            Live Monitor
          </Link>

          <Link
            href={`/exams/${exam.id}/submissions`}
            className="inline-flex items-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-[#09245E] shadow-xs hover:bg-slate-50"
          >
            <ClipboardCheck className="h-4 w-4 text-[#1769F5]" />
            Submissions ({exam.submittedCount || 0})
          </Link>

          <Link
            href={`/exams/${exam.id}/results`}
            className="inline-flex items-center gap-1.5 rounded-2xl bg-[#1769F5] px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-blue-700"
          >
            <BarChart3 className="h-4 w-4" />
            Results &amp; Export
          </Link>

          {exam.status === "Draft" && (
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() => handleLifecycleAction("publish")}
              className="inline-flex items-center gap-1.5 rounded-2xl bg-[#1769F5] px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-blue-700"
            >
              <CheckCircle2 className="h-4 w-4" />
              {busyAction === "publish" ? "Publishing..." : "Publish Examination"}
            </button>
          )}

          {exam.status !== "Cancelled" &&
            exam.status !== "Results Published" && (
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => handleLifecycleAction("cancel")}
                className="inline-flex items-center gap-1.5 rounded-2xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100"
              >
                <Ban className="h-3.5 w-3.5" />
                Cancel Exam
              </button>
            )}

          {(exam.status === "Draft" ||
            exam.status === "Cancelled" ||
            (exam.attemptCount || 0) === 0) && (
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={handleDelete}
              className="inline-flex items-center gap-1.5 rounded-2xl border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
          {error}
        </div>
      )}

      {/* Shareable Student Link */}
      <section className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-[0_8px_30px_rgb(9,36,94,0.04)]">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <div className="flex items-center gap-2 text-sm font-bold text-[#09245E]">
              <Link2 className="h-4 w-4 text-[#1769F5]" />
              Shareable Student Examination Link
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {isPublished
                ? "Share this secure link with students. Entry opens strictly within the scheduled window."
                : "Publish this examination to activate student entry on this link."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={copyLink}
              disabled={!isPublished}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#09245E] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#1769F5] disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5" /> Copied!
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" /> Copy Exam Link
                </>
              )}
            </button>

            {isPublished && (
              <Link
                href={sharePath}
                target="_blank"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Open Student View <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            )}
          </div>
        </div>

        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-xs text-slate-700 break-all">
          {fullShareUrl}
        </div>
      </section>

      {/* Timing & Rules Grid */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <section className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-[0_8px_30px_rgb(9,36,94,0.04)]">
          <h2 className="flex items-center gap-2 text-sm font-bold text-[#09245E]">
            <CalendarClock className="h-4 w-4 text-[#1769F5]" />
            Schedule &amp; Login Window
          </h2>
          <dl className="mt-4 space-y-2.5 text-xs">
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Scheduled Start</dt>
              <dd className="font-semibold text-slate-900">
                {new Date(exam.scheduledStartAt).toLocaleString()}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Login Window</dt>
              <dd className="font-semibold text-slate-900">
                {exam.loginWindowMinutes} minutes
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Login Deadline (Inclusive)</dt>
              <dd className="font-bold text-[#1769F5]">
                {new Date(exam.loginDeadlineAt).toLocaleString()}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Student Test Duration</dt>
              <dd className="font-semibold text-slate-900">
                {exam.durationMinutes} minutes from student start
              </dd>
            </div>
          </dl>
        </section>

        <section className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-[0_8px_30px_rgb(9,36,94,0.04)]">
          <h2 className="flex items-center gap-2 text-sm font-bold text-[#09245E]">
            <Shield className="h-4 w-4 text-[#1769F5]" />
            Security &amp; Participation
          </h2>
          <dl className="mt-4 space-y-2.5 text-xs">
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Student Attempts</dt>
              <dd className="inline-flex items-center gap-1 font-semibold text-slate-900">
                <Users className="h-3.5 w-3.5 text-slate-400" />
                {exam.attemptCount || 0} entered · {exam.submittedCount || 0} submitted
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Camera Monitoring</dt>
              <dd className="font-semibold text-slate-900">
                {exam.cameraRequired ? "Mandatory" : "Disabled"}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Copy / Paste Restriction</dt>
              <dd className="font-semibold text-slate-900">
                {exam.allowCopyPaste ? "Allowed" : "Restricted"}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Violation Policy</dt>
              <dd className="font-semibold text-slate-900">
                Max {exam.maxViolations} →{" "}
                {exam.violationPolicy === "terminate"
                  ? "Terminate"
                  : "Auto-Submit"}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">MCQ Negative Marking</dt>
              <dd className="font-semibold text-slate-900">
                {exam.negativeMarkingRatio > 0
                  ? `-${Math.round(exam.negativeMarkingRatio * 100)}% per wrong MCQ`
                  : "None"}
              </dd>
            </div>
          </dl>
        </section>
      </div>

      {/* Immutable Snapshot Summary */}
      {snapshot && (
        <section className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-[0_8px_30px_rgb(9,36,94,0.04)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#09245E]">
                Locked Examination Paper Snapshot ({snapshot.setLabel})
              </h2>
              <p className="text-xs text-slate-500">
                {snapshot.institutionName} · {snapshot.examName} · {snapshot.sections.length} section(s)
              </p>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {snapshot.sections.map((sec) => (
              <div
                key={sec.id}
                className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4"
              >
                <p className="text-xs font-bold text-[#09245E]">{sec.title}</p>
                <p className="mt-1 text-xs text-slate-600">
                  {sec.questionType} · {sec.questions.length} question(s) ·{" "}
                  {sec.questions.reduce((s, q) => s + q.marks, 0)} marks
                </p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
