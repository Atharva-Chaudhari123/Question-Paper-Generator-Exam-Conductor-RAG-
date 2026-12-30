"use client";

import React, { use, useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Ban,
  CheckCircle2,
  Clock,
  History,
  Radio,
  RotateCcw,
  ShieldAlert,
  Users,
  Video,
  X,
} from "lucide-react";
import {
  AttemptStatusBadge,
  ExamStatusBadge,
} from "@/components/ExamStatusBadge";
import { TeacherCameraGrid } from "@/components/exam/TeacherCameraGrid";
import {
  ExamAttemptRecord,
  ExamEventRecord,
  ExaminationRecord,
} from "@/lib/types";

interface MonitorSnapshot {
  exam: ExaminationRecord;
  overview: {
    totalEntered: number;
    notStartedCount: number;
    activeCount: number;
    disconnectedCount: number;
    submittedCount: number;
    violatedStudentsCount: number;
    cameraConnectedCount: number;
    cameraDisconnectedCount: number;
  };
  attempts: ExamAttemptRecord[];
  recentEvents: Array<
    ExamEventRecord & { studentName?: string; rollNumber?: string }
  >;
  serverNow: string;
  livekitConfigured: boolean;
}

function formatRemaining(expiresAt: string | null, nowMs: number): string {
  if (!expiresAt) return "—";
  const diff = Math.max(0, Date.parse(expiresAt) - nowMs);
  const totalSec = Math.floor(diff / 1000);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

export default function LiveExamMonitorPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);

  const [snapshot, setSnapshot] = useState<MonitorSnapshot | null>(null);
  const [streamConnected, setStreamConnected] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Activity Log Drawer
  const [historyModal, setHistoryModal] = useState<{
    attempt: ExamAttemptRecord;
    events: ExamEventRecord[];
  } | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [busyAttemptId, setBusyAttemptId] = useState<string | null>(null);

  // Real-time SSE stream subscription
  useEffect(() => {
    let closed = false;
    const source = new EventSource(`/api/exams/${id}/stream`);

    source.addEventListener("snapshot", (ev) => {
      if (closed) return;
      try {
        const parsed = JSON.parse((ev as MessageEvent).data) as MonitorSnapshot;
        setSnapshot(parsed);
        setStreamConnected(true);
        setLoadError(null);
      } catch {
        // ignore malformed packet
      }
    });

    source.onerror = () => {
      if (!closed) {
        setStreamConnected(false);
      }
    };

    return () => {
      closed = true;
      source.close();
    };
  }, [id]);

  // Local 1s tick for remaining-time display
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const refreshManual = async () => {
    try {
      const res = await fetch(`/api/exams/${id}/monitor`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) {
        setLoadError(data.error || "Failed to load monitoring data.");
        return;
      }
      setSnapshot(data);
    } catch {
      setLoadError("Network error refreshing monitoring view.");
    }
  };

  const openStudentHistory = async (attempt: ExamAttemptRecord) => {
    setLoadingHistory(true);
    setHistoryModal({ attempt, events: [] });
    try {
      const res = await fetch(
        `/api/exams/${id}/attempts/${attempt.id}/intervene`
      );
      const data = await res.json();
      if (res.ok && data.events) {
        setHistoryModal({ attempt: data.attempt || attempt, events: data.events });
      }
    } finally {
      setLoadingHistory(false);
    }
  };

  const handleIntervention = async (
    attempt: ExamAttemptRecord,
    action: "terminate" | "reset_violations" | "decrement_violation"
  ) => {
    const defaultReason =
      action === "terminate"
        ? "Terminated by instructor during live monitoring"
        : "Technical interruption / false positive cleared by instructor";

    const reason = prompt(
      action === "terminate"
        ? `Enter reason to TERMINATE ${attempt.studentName} (${attempt.rollNumber}):`
        : `Enter override reason for ${attempt.studentName} (${attempt.rollNumber}):`,
      defaultReason
    );
    if (reason === null) return;

    setBusyAttemptId(attempt.id);
    try {
      const res = await fetch(
        `/api/exams/${id}/attempts/${attempt.id}/intervene`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action, reason }),
        }
      );
      if (res.ok) {
        await refreshManual();
        if (historyModal?.attempt.id === attempt.id) {
          await openStudentHistory(attempt);
        }
      }
    } finally {
      setBusyAttemptId(null);
    }
  };

  if (!snapshot && !loadError) {
    return (
      <div className="mx-auto max-w-7xl px-6 py-12 text-sm text-slate-500">
        Connecting to live examination monitoring stream...
      </div>
    );
  }

  if (loadError || !snapshot) {
    return (
      <div className="mx-auto max-w-2xl px-6 py-16 text-center">
        <p className="text-base font-semibold text-slate-800">
          {loadError || "Examination monitor unavailable."}
        </p>
        <Link
          href={`/exams/${id}`}
          className="mt-4 inline-block rounded-xl bg-[#1769F5] px-4 py-2 text-xs font-semibold text-white"
        >
          Back to Exam Details
        </Link>
      </div>
    );
  }

  const { exam, overview, attempts, recentEvents } = snapshot;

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
              Live Monitoring — {exam.title}
            </h1>
            <ExamStatusBadge status={exam.effectiveStatus} />
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Start: {new Date(exam.scheduledStartAt).toLocaleString()} · Duration:{" "}
            {exam.durationMinutes} mins · Max Violations: {exam.maxViolations}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Link
            href={`/exams/${id}/submissions`}
            className="inline-flex items-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#09245E] hover:bg-slate-50"
          >
            Submissions &amp; Evaluate
          </Link>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ${
              streamConnected
                ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                : "bg-amber-50 text-amber-700 ring-1 ring-amber-200"
            }`}
          >
            <Radio
              className={`h-3.5 w-3.5 ${streamConnected ? "animate-pulse" : ""}`}
            />
            {streamConnected ? "Live Stream Active" : "Reconnecting Stream..."}
          </span>
        </div>
      </div>

      {/* Overview Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <p className="text-[11px] font-semibold uppercase text-slate-400">
            Entered
          </p>
          <p className="mt-1 flex items-center gap-1.5 text-2xl font-bold text-[#09245E]">
            <Users className="h-5 w-5 text-[#1769F5]" />
            {overview.totalEntered}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <p className="text-[11px] font-semibold uppercase text-slate-400">
            Active Now
          </p>
          <p className="mt-1 text-2xl font-bold text-emerald-600">
            {overview.activeCount}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <p className="text-[11px] font-semibold uppercase text-slate-400">
            Submitted
          </p>
          <p className="mt-1 text-2xl font-bold text-[#1769F5]">
            {overview.submittedCount}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <p className="text-[11px] font-semibold uppercase text-slate-400">
            Disconnected
          </p>
          <p className="mt-1 text-2xl font-bold text-amber-600">
            {overview.disconnectedCount}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <p className="text-[11px] font-semibold uppercase text-slate-400">
            Flagged Students
          </p>
          <p className="mt-1 text-2xl font-bold text-rose-600">
            {overview.violatedStudentsCount}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <p className="text-[11px] font-semibold uppercase text-slate-400">
            Cameras Live
          </p>
          <p className="mt-1 flex items-center gap-1.5 text-2xl font-bold text-[#09245E]">
            <Video className="h-5 w-5 text-emerald-600" />
            {exam.cameraRequired ? overview.cameraConnectedCount : "Off"}
          </p>
        </div>
      </div>

      {/* LiveKit Camera Proctoring Grid */}
      <TeacherCameraGrid
        examId={exam.id}
        enabled={exam.cameraRequired}
        attempts={attempts}
      />

      {/* Student Monitoring Table */}
      <section className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-[0_8px_30px_rgb(9,36,94,0.04)]">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <h2 className="text-sm font-bold text-[#09245E]">
            Candidate Attendance &amp; Security Status
          </h2>
          <span className="text-xs text-slate-500">
            {attempts.length} candidate(s)
          </span>
        </div>

        {attempts.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            No students have entered this examination yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3">Student</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3">Start Time</th>
                  <th className="px-4 py-3">Remaining</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Camera</th>
                  <th className="px-4 py-3">Violations</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {attempts.map((a) => {
                  const isLive =
                    a.status === "Active" || a.status === "Disconnected";
                  return (
                    <tr key={a.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5">
                        <p className="font-bold text-[#09245E]">{a.studentName}</p>
                        <p className="font-mono text-[11px] text-slate-500">
                          {a.rollNumber}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-slate-600">
                        {a.phoneNumber}
                      </td>
                      <td className="px-4 py-3.5 text-slate-600">
                        {a.startedAt
                          ? new Date(a.startedAt).toLocaleTimeString()
                          : "—"}
                      </td>
                      <td className="px-4 py-3.5 font-mono font-semibold text-slate-800">
                        {isLive ? (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5 text-[#1769F5]" />
                            {formatRemaining(a.expiresAt, nowMs)}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <AttemptStatusBadge status={a.status} />
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            a.cameraStatus === "Connected"
                              ? "bg-emerald-50 text-emerald-700"
                              : a.cameraStatus === "Disconnected" ||
                                  a.cameraStatus === "Denied"
                                ? "bg-rose-50 text-rose-700"
                                : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {a.cameraStatus}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        {a.violationCount > 0 ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 font-bold text-rose-700">
                            <AlertTriangle className="h-3 w-3" />
                            {a.violationCount}/{exam.maxViolations}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5" /> 0
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openStudentHistory(a)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            <History className="h-3 w-3" /> Log
                          </button>

                          {a.violationCount > 0 && isLive && (
                            <button
                              type="button"
                              disabled={busyAttemptId === a.id}
                              onClick={() =>
                                handleIntervention(a, "reset_violations")
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100"
                            >
                              <RotateCcw className="h-3 w-3" /> Clear Strikes
                            </button>
                          )}

                          {isLive && (
                            <button
                              type="button"
                              disabled={busyAttemptId === a.id}
                              onClick={() => handleIntervention(a, "terminate")}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                            >
                              <Ban className="h-3 w-3" /> Terminate
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Live Event Stream Feed */}
      <section className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-[0_8px_30px_rgb(9,36,94,0.04)]">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
          <Activity className="h-4 w-4 text-[#1769F5]" />
          <h2 className="text-sm font-bold text-[#09245E]">
            Live Security &amp; Session Activity Feed
          </h2>
        </div>

        {recentEvents.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">
            No examination events recorded yet.
          </p>
        ) : (
          <div className="mt-3 max-h-64 space-y-2 overflow-y-auto pr-1">
            {recentEvents.map((ev) => (
              <div
                key={ev.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3.5 py-2 text-xs"
              >
                <div className="flex items-center gap-2">
                  <ShieldAlert
                    className={`h-3.5 w-3.5 shrink-0 ${
                      ev.violationNumber > 0 ||
                      ev.eventType.includes("terminated") ||
                      ev.eventType.includes("lost")
                        ? "text-rose-500"
                        : "text-[#1769F5]"
                    }`}
                  />
                  <span className="font-semibold text-[#09245E]">
                    {ev.studentName || "System"}{" "}
                    {ev.rollNumber ? `(${ev.rollNumber})` : ""}
                  </span>
                  <span className="rounded-md bg-white px-2 py-0.5 font-mono text-[11px] text-slate-700 ring-1 ring-slate-200">
                    {ev.eventType}
                  </span>
                  {ev.violationNumber > 0 && (
                    <span className="text-[11px] font-bold text-rose-600">
                      Strike #{ev.violationNumber}
                    </span>
                  )}
                </div>
                <span className="text-[11px] text-slate-400">
                  {new Date(ev.createdAt).toLocaleTimeString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Individual Student Violation History Modal */}
      {historyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="flex max-h-[82vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h3 className="text-sm font-bold text-[#09245E]">
                  Activity Log — {historyModal.attempt.studentName} (
                  {historyModal.attempt.rollNumber})
                </h3>
                <p className="text-xs text-slate-500">
                  Status: {historyModal.attempt.status} · Strikes:{" "}
                  {historyModal.attempt.violationCount}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryModal(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-2 overflow-y-auto p-6">
              {loadingHistory ? (
                <p className="py-8 text-center text-xs text-slate-500">
                  Loading event timeline...
                </p>
              ) : historyModal.events.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500">
                  No events logged for this candidate yet.
                </p>
              ) : (
                historyModal.events.map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#09245E]">
                        {ev.eventType} ({ev.actorType})
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {new Date(ev.createdAt).toLocaleString()}
                      </span>
                    </div>
                    {Object.keys(ev.metadata || {}).length > 0 && (
                      <pre className="mt-1.5 overflow-x-auto text-[11px] text-slate-600">
                        {JSON.stringify(ev.metadata)}
                      </pre>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
