"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  Shield,
  Video,
} from "lucide-react";
import { QuestionPaperRecord, ViolationPolicy } from "@/lib/types";

function toLocalDateTimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const LOGIN_WINDOW_PRESETS = [
  { label: "10 mins", minutes: 10 },
  { label: "15 mins", minutes: 15 },
  { label: "30 mins", minutes: 30 },
  { label: "1 hr", minutes: 60 },
  { label: "2 hrs", minutes: 120 },
  { label: "6 hrs", minutes: 360 },
  { label: "12 hrs", minutes: 720 },
];

function CreateExamForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialPaperId = searchParams.get("paperId") || "";

  const [papers, setPapers] = useState<QuestionPaperRecord[]>([]);
  const [loadingPapers, setLoadingPapers] = useState(true);
  const [submitting, setSubmitting] = useState<"draft" | "publish" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [paperId, setPaperId] = useState(initialPaperId);
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [className, setClassName] = useState("");
  const [semester, setSemester] = useState("");
  const [batch, setBatch] = useState("");
  const [scheduledStartLocal, setScheduledStartLocal] = useState(() =>
    toLocalDateTimeInput(new Date(Date.now() + 2 * 60_000))
  );
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [loginWindowMinutes, setLoginWindowMinutes] = useState(15);
  const [cameraRequired, setCameraRequired] = useState(false);
  const [restrictCopyPaste, setRestrictCopyPaste] = useState(true);
  const [maxViolations, setMaxViolations] = useState(3);
  const [violationPolicy, setViolationPolicy] =
    useState<ViolationPolicy>("auto_submit");
  const [negativeMarkingRatio, setNegativeMarkingRatio] = useState(0);
  const [instructionsText, setInstructionsText] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/papers")
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        const list = (data.papers || []) as QuestionPaperRecord[];
        setPapers(list);
        const chosen =
          list.find((p) => p.id === initialPaperId) || list[0] || null;
        if (chosen) {
          setPaperId(chosen.id);
          setTitle(chosen.title);
          setSubject(chosen.subject);
          setClassName(chosen.config?.className || "");
          setSemester(chosen.config?.semester || "");
          setDurationMinutes(chosen.durationMinutes || 60);
          setInstructionsText(
            (chosen.paper?.generalInstructions || []).join("\n")
          );
        }
      })
      .catch(() => setError("Failed to load question papers."))
      .finally(() => {
        if (active) setLoadingPapers(false);
      });
    return () => {
      active = false;
    };
  }, [initialPaperId]);

  const selectedPaper = useMemo(
    () => papers.find((p) => p.id === paperId) || null,
    [papers, paperId]
  );

  const paperBreakdown = useMemo(() => {
    if (!selectedPaper) return { totalMarks: 0, totalQ: 0, mcqCount: 0, descCount: 0 };
    const qs = selectedPaper.paper.sections.flatMap((s) => s.questions);
    const totalMarks = qs.reduce((s, q) => s + (Number(q.marks) || 0), 0);
    const mcqCount = qs.filter((q) => q.type === "MCQ").length;
    return {
      totalMarks: totalMarks || selectedPaper.totalMarks,
      totalQ: qs.length,
      mcqCount,
      descCount: qs.length - mcqCount,
    };
  }, [selectedPaper]);

  const handlePaperSelect = (nextId: string) => {
    setPaperId(nextId);
    const found = papers.find((p) => p.id === nextId);
    if (found) {
      setTitle(found.title);
      setSubject(found.subject);
      setClassName(found.config?.className || "");
      setSemester(found.config?.semester || "");
      setDurationMinutes(found.durationMinutes || 60);
      setInstructionsText((found.paper?.generalInstructions || []).join("\n"));
    }
  };

  const cutoffPreview = useMemo(() => {
    const start = new Date(scheduledStartLocal);
    if (Number.isNaN(start.getTime())) return null;
    const clamped = Math.max(5, Math.min(720, Number(loginWindowMinutes) || 15));
    const cutoff = new Date(start.getTime() + clamped * 60_000);
    return { start, cutoff };
  }, [scheduledStartLocal, loginWindowMinutes]);

  const submitExam = async (publishImmediately: boolean) => {
    if (!paperId) {
      setError("Please select a question paper.");
      return;
    }
    const startDate = new Date(scheduledStartLocal);
    if (Number.isNaN(startDate.getTime())) {
      setError("Please enter a valid scheduled date and start time.");
      return;
    }

    setError(null);
    setSubmitting(publishImmediately ? "publish" : "draft");
    try {
      const res = await fetch("/api/exams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paperId,
          title,
          subject,
          className,
          semester,
          batch,
          scheduledStartAt: startDate.toISOString(),
          durationMinutes,
          loginWindowMinutes,
          cameraRequired,
          allowCopyPaste: !restrictCopyPaste,
          maxViolations,
          violationPolicy,
          negativeMarkingRatio,
          instructions: instructionsText
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean),
          publishImmediately,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to create examination.");
        return;
      }
      router.push(`/exams/${data.exam.id}`);
    } catch {
      setError("Network error while creating examination.");
    } finally {
      setSubmitting(null);
    }
  };

  if (loadingPapers) {
    return (
      <div className="mx-auto max-w-5xl px-6 py-12 text-sm text-slate-500">
        Loading generated question papers...
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <div>
        <Link
          href="/exams"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1769F5] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Examinations
        </Link>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#09245E]">
          Conduct Online Examination
        </h1>
        <p className="mt-0.5 text-xs text-slate-500">
          Freeze an immutable snapshot of your question paper, set the student login window, and publish a secure exam link.
        </p>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
          {error}
        </div>
      )}

      {papers.length === 0 ? (
        <div className="rounded-3xl border border-slate-200 bg-white p-10 text-center">
          <p className="text-sm font-semibold text-[#09245E]">
            No generated question papers available yet.
          </p>
          <Link
            href="/generator"
            className="mt-4 inline-flex items-center gap-2 rounded-2xl bg-[#1769F5] px-4 py-2 text-xs font-semibold text-white"
          >
            Generate a Question Paper First
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            {/* 1. Paper & Metadata */}
            <section className="space-y-4 rounded-3xl border border-slate-200/80 bg-white p-6 shadow-[0_8px_30px_rgb(9,36,94,0.04)]">
              <div className="flex items-center gap-2">
                <ClipboardCheck className="h-4 w-4 text-[#1769F5]" />
                <h2 className="text-sm font-bold text-[#09245E]">
                  1. Question Paper &amp; Cohort Details
                </h2>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Source Question Paper
                </label>
                <select
                  value={paperId}
                  onChange={(e) => handlePaperSelect(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2.5 text-sm text-slate-900 focus:border-[#1769F5] focus:bg-white focus:outline-hidden"
                >
                  {papers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title} ({p.subject} · {p.totalMarks} Marks · {p.status})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Examination Title
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-[#1769F5] focus:outline-hidden"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Subject
                  </label>
                  <input
                    type="text"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-[#1769F5] focus:outline-hidden"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Class / Year
                  </label>
                  <input
                    type="text"
                    value={className}
                    onChange={(e) => setClassName(e.target.value)}
                    placeholder="e.g., TE / SY B.Tech"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-[#1769F5] focus:outline-hidden"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Semester
                    </label>
                    <input
                      type="text"
                      value={semester}
                      onChange={(e) => setSemester(e.target.value)}
                      placeholder="e.g., Sem 5"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-[#1769F5] focus:outline-hidden"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Batch
                    </label>
                    <input
                      type="text"
                      value={batch}
                      onChange={(e) => setBatch(e.target.value)}
                      placeholder="e.g., A1"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-[#1769F5] focus:outline-hidden"
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* 2. Schedule & Student Login Window */}
            <section className="space-y-4 rounded-3xl border border-slate-200/80 bg-white p-6 shadow-[0_8px_30px_rgb(9,36,94,0.04)]">
              <div className="flex items-center gap-2">
                <CalendarClock className="h-4 w-4 text-[#1769F5]" />
                <h2 className="text-sm font-bold text-[#09245E]">
                  2. Timing &amp; Student Login Window
                </h2>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Scheduled Start Date &amp; Time
                  </label>
                  <input
                    type="datetime-local"
                    value={scheduledStartLocal}
                    onChange={(e) => setScheduledStartLocal(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-[#1769F5] focus:outline-hidden"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Duration (Minutes)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={360}
                    value={durationMinutes}
                    onChange={(e) =>
                      setDurationMinutes(Math.max(5, Number(e.target.value) || 60))
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-[#1769F5] focus:outline-hidden"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-700">
                    Allowed Login Window After Start (5 mins – 12 hrs)
                  </label>
                  <span className="text-xs font-bold text-[#1769F5]">
                    {loginWindowMinutes} mins
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {LOGIN_WINDOW_PRESETS.map((preset) => (
                    <button
                      key={preset.minutes}
                      type="button"
                      onClick={() => setLoginWindowMinutes(preset.minutes)}
                      className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                        loginWindowMinutes === preset.minutes
                          ? "bg-[#09245E] text-white"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                  <input
                    type="number"
                    min={5}
                    max={720}
                    value={loginWindowMinutes}
                    onChange={(e) =>
                      setLoginWindowMinutes(
                        Math.max(5, Math.min(720, Number(e.target.value) || 15))
                      )
                    }
                    className="w-24 rounded-full border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-900 focus:border-[#1769F5] focus:outline-hidden"
                  />
                </div>

                {cutoffPreview && (
                  <p className="mt-2.5 rounded-xl bg-blue-50/70 px-3.5 py-2 text-xs text-[#09245E]">
                    Students can enter between{" "}
                    <strong>{cutoffPreview.start.toLocaleString()}</strong> and{" "}
                    <strong>{cutoffPreview.cutoff.toLocaleString()}</strong>{" "}
                    (inclusive). Each student receives the full{" "}
                    <strong>{durationMinutes} minutes</strong> from when they start.
                  </p>
                )}
              </div>
            </section>

            {/* 3. Security & Instructions */}
            <section className="space-y-4 rounded-3xl border border-slate-200/80 bg-white p-6 shadow-[0_8px_30px_rgb(9,36,94,0.04)]">
              <div className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-[#1769F5]" />
                <h2 className="text-sm font-bold text-[#09245E]">
                  3. Security, Proctoring &amp; Instructions
                </h2>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="flex cursor-pointer items-start gap-2.5 rounded-2xl border border-slate-200 p-3.5 hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={cameraRequired}
                    onChange={(e) => setCameraRequired(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded accent-[#1769F5]"
                  />
                  <div>
                    <span className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                      <Video className="h-3.5 w-3.5 text-[#1769F5]" />
                      Require Live Camera Monitoring
                    </span>
                    <span className="mt-0.5 block text-[11px] text-slate-500">
                      Students must grant webcam permission before starting (LiveKit WebRTC).
                    </span>
                  </div>
                </label>

                <label className="flex cursor-pointer items-start gap-2.5 rounded-2xl border border-slate-200 p-3.5 hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={restrictCopyPaste}
                    onChange={(e) => setRestrictCopyPaste(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded accent-[#1769F5]"
                  />
                  <div>
                    <span className="block text-xs font-bold text-slate-900">
                      Restrict Copy / Paste / Drop
                    </span>
                    <span className="mt-0.5 block text-[11px] text-slate-500">
                      Deters pasting external text into descriptive answers and logs attempts.
                    </span>
                  </div>
                </label>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Violation Threshold
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={maxViolations}
                    onChange={(e) =>
                      setMaxViolations(Math.max(1, Math.min(10, Number(e.target.value) || 3)))
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Threshold Action
                  </label>
                  <select
                    value={violationPolicy}
                    onChange={(e) =>
                      setViolationPolicy(e.target.value as ViolationPolicy)
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900"
                  >
                    <option value="auto_submit">Auto-Submit Attempt</option>
                    <option value="terminate">Terminate Attempt</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    MCQ Negative Marking
                  </label>
                  <select
                    value={negativeMarkingRatio}
                    onChange={(e) => setNegativeMarkingRatio(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900"
                  >
                    <option value={0}>None (0)</option>
                    <option value={0.25}>1/4th (-25%)</option>
                    <option value={0.33}>1/3rd (-33%)</option>
                    <option value={0.5}>Half (-50%)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Student Instructions (one per line)
                </label>
                <textarea
                  rows={4}
                  value={instructionsText}
                  onChange={(e) => setInstructionsText(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 p-3 text-xs leading-relaxed text-slate-900 focus:border-[#1769F5] focus:outline-hidden"
                />
              </div>
            </section>
          </div>

          {/* Right Summary Card */}
          <div className="space-y-4">
            <div className="sticky top-6 rounded-3xl border border-slate-200/80 bg-white p-6 shadow-[0_8px_30px_rgb(9,36,94,0.04)]">
              <h3 className="text-sm font-bold text-[#09245E]">
                Examination Summary
              </h3>
              <dl className="mt-4 space-y-2.5 text-xs">
                <div className="flex justify-between">
                  <dt className="text-slate-500">Maximum Marks</dt>
                  <dd className="font-bold text-[#09245E]">
                    {paperBreakdown.totalMarks} Marks
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Questions Snapshot</dt>
                  <dd className="font-semibold text-slate-800">
                    {paperBreakdown.totalQ} ({paperBreakdown.mcqCount} MCQ /{" "}
                    {paperBreakdown.descCount} Descriptive)
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Duration</dt>
                  <dd className="font-semibold text-slate-800">
                    {durationMinutes} minutes
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Login Window</dt>
                  <dd className="font-semibold text-slate-800">
                    {loginWindowMinutes} minutes
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Camera Proctoring</dt>
                  <dd className="font-semibold text-slate-800">
                    {cameraRequired ? "Mandatory" : "Off"}
                  </dd>
                </div>
              </dl>

              <p className="mt-4 rounded-xl bg-slate-50 p-3 text-[11px] leading-relaxed text-slate-600">
                Publishing locks an immutable snapshot of the selected question paper so later paper edits cannot alter this live test.
              </p>

              <div className="mt-5 space-y-2.5">
                <button
                  type="button"
                  disabled={Boolean(submitting)}
                  onClick={() => submitExam(true)}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#1769F5] px-4 py-3 text-sm font-bold text-white shadow-md shadow-[#1769F5]/20 transition hover:bg-blue-700 disabled:opacity-50"
                >
                  {submitting === "publish" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" />
                  )}
                  Publish Exam &amp; Get Link
                </button>

                <button
                  type="button"
                  disabled={Boolean(submitting)}
                  onClick={() => submitExam(false)}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                >
                  {submitting === "draft" && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  )}
                  Save as Draft
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function NewExamPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-5xl px-6 py-12 text-sm text-slate-500">
          Loading exam configurator...
        </div>
      }
    >
      <CreateExamForm />
    </Suspense>
  );
}
