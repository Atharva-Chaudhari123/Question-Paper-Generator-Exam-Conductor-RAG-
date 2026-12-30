"use client";

import React from "react";
import {
  Ban,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Radio,
  Sparkles,
} from "lucide-react";
import { AttemptStatus, ExamStatus } from "@/lib/types";

export function ExamStatusBadge({ status }: { status: ExamStatus }) {
  switch (status) {
    case "Live":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-600/25">
          <Radio className="h-3.5 w-3.5 animate-pulse" />
          Live
        </span>
      );
    case "Scheduled":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-[#1769F5] ring-1 ring-inset ring-[#1769F5]/25">
          <CalendarClock className="h-3.5 w-3.5" />
          Scheduled
        </span>
      );
    case "Completed":
    case "Evaluation Pending":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-700 ring-1 ring-inset ring-amber-600/25">
          <Clock className="h-3.5 w-3.5" />
          {status}
        </span>
      );
    case "Evaluated":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700 ring-1 ring-inset ring-indigo-600/25">
          <ClipboardCheck className="h-3.5 w-3.5" />
          Evaluated
        </span>
      );
    case "Results Published":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-600/30">
          <CheckCircle2 className="h-3.5 w-3.5" />
          Results Published
        </span>
      );
    case "Cancelled":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700 ring-1 ring-inset ring-rose-600/25">
          <Ban className="h-3.5 w-3.5" />
          Cancelled
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700 ring-1 ring-inset ring-slate-500/20">
          <Sparkles className="h-3.5 w-3.5" />
          Draft
        </span>
      );
  }
}

export function AttemptStatusBadge({ status }: { status: AttemptStatus }) {
  const styles: Record<AttemptStatus, string> = {
    "Not Started": "bg-slate-100 text-slate-700 ring-slate-500/20",
    Active: "bg-emerald-50 text-emerald-700 ring-emerald-600/25",
    Disconnected: "bg-amber-50 text-amber-700 ring-amber-600/25",
    Submitted: "bg-blue-50 text-[#1769F5] ring-[#1769F5]/25",
    "Auto-Submitted": "bg-indigo-50 text-indigo-700 ring-indigo-600/25",
    Terminated: "bg-rose-50 text-rose-700 ring-rose-600/25",
  };
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${styles[status]}`}
    >
      {status}
    </span>
  );
}
