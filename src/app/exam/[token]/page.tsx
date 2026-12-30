"use client";

import React, { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Ban,
  Camera,
  Clock,
  Eraser,
  FileCheck2,
  Loader2,
  Lock,
  Send,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import {
  AttemptStatus,
  CameraStatus,
  ExamStatus,
  StudentExamPaperView,
  StudentSanitizedQuestion,
} from "@/lib/types";
import { StudentCameraPublisher } from "@/components/exam/StudentCameraPublisher";

interface PublicExamMeta {
  title: string;
  subject: string;
  institutionName: string;
  examName: string;
  setLabel: string;
  className: string;
  semester: string;
  batch: string;
  maxMarks: number;
  durationMinutes: number;
  loginWindowMinutes: number;
  scheduledStartAt: string;
  loginDeadlineAt: string;
  cameraRequired: boolean;
  allowCopyPaste: boolean;
  maxViolations: number;
  negativeMarkingRatio: number;
  instructions: string[];
  status: ExamStatus;
  effectiveStatus: ExamStatus;
}

interface StudentAttemptMeta {
  id: string;
  studentName: string;
  rollNumber: string;
  status: AttemptStatus;
  startedAt: string | null;
  expiresAt: string | null;
  submittedAt: string | null;
  cameraStatus: string;
  violationCount: number;
  terminationReason?: string | null;
}

interface WindowState {
  state: "draft" | "cancelled" | "concluded" | "not_started" | "open" | "expired";
  message: string | null;
}

interface SavedAnswerState {
  selectedOption?: string | null;
  writtenAnswer?: string | null;
}

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

export default function StudentExamPortalPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = use(params);

  const [loading, setLoading] = useState(true);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [exam, setExam] = useState<PublicExamMeta | null>(null);
  const [windowState, setWindowState] = useState<WindowState | null>(null);
  const [attempt, setAttempt] = useState<StudentAttemptMeta | null>(null);
  const [paper, setPaper] = useState<StudentExamPaperView | null>(null);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);

  // Entry form
  const [studentName, setStudentName] = useState("");
  const [rollNumber, setRollNumber] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [entering, setEntering] = useState(false);
  const [entryError, setEntryError] = useState<string | null>(null);

  // Pre-exam verification
  const [rulesAccepted, setRulesAccepted] = useState(false);
  const [cameraAcknowledged, setCameraAcknowledged] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const previewStreamRef = useRef<MediaStream | null>(null);

  // Active exam workspace
  const [answers, setAnswers] = useState<Record<string, SavedAnswerState>>({});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">(
    "idle"
  );
  const [remainingMs, setRemainingMs] = useState<number | null>(null);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [deterrentToast, setDeterrentToast] = useState<string | null>(null);
  const [violationWarning, setViolationWarning] = useState<{
    count: number;
    max: number;
    strong: boolean;
  } | null>(null);
  const [answeredCountOnSubmit, setAnsweredCountOnSubmit] = useState<number | null>(
    null
  );

  const dirtyQueueRef = useRef<Set<string>>(new Set());
  const answersRef = useRef<Record<string, SavedAnswerState>>({});
  const autoSubmittedRef = useRef(false);
  const cameraStatusRef = useRef<CameraStatus>("Not Required");
  const lastViolationSignalRef = useRef<number>(0);

  const syncServerOffset = (serverNowIso?: string) => {
    if (!serverNowIso) return;
    const serverMs = Date.parse(serverNowIso);
    if (Number.isFinite(serverMs)) {
      setServerOffsetMs(serverMs - Date.now());
    }
  };

  const loadExamSession = useCallback(async () => {
    setFatalError(null);
    try {
      const res = await fetch(`/api/exam/${token}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) {
        setFatalError(data.error || "Invalid or unavailable examination link.");
        return;
      }
      syncServerOffset(data.serverNow);
      setExam(data.exam);
      setWindowState(data.window);
      setAttempt(data.attempt);
      setPaper(data.paper || null);

      const initialAnswers: Record<string, SavedAnswerState> = {};
      if (Array.isArray(data.responses)) {
        for (const r of data.responses) {
          initialAnswers[r.questionId] = {
            selectedOption: r.selectedOption ?? null,
            writtenAnswer: r.writtenAnswer ?? null,
          };
        }
      }
      answersRef.current = initialAnswers;
      setAnswers(initialAnswers);
    } catch {
      setFatalError("Network error while connecting to examination server.");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    let active = true;
    fetch(`/api/exam/${token}`, { cache: "no-store" })
      .then(async (res) => ({ ok: res.ok, data: await res.json() }))
      .then(({ ok, data }) => {
        if (!active) return;
        if (!ok) {
          setFatalError(data.error || "Invalid or unavailable examination link.");
          return;
        }
        syncServerOffset(data.serverNow);
        setExam(data.exam);
        setWindowState(data.window);
        setAttempt(data.attempt);
        setPaper(data.paper || null);

        const initialAnswers: Record<string, SavedAnswerState> = {};
        if (Array.isArray(data.responses)) {
          for (const r of data.responses) {
            initialAnswers[r.questionId] = {
              selectedOption: r.selectedOption ?? null,
              writtenAnswer: r.writtenAnswer ?? null,
            };
          }
        }
        answersRef.current = initialAnswers;
        setAnswers(initialAnswers);
      })
      .catch(() => {
        if (active) {
          setFatalError("Network error while connecting to examination server.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (previewStreamRef.current) {
        previewStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, [token]);

  const flatQuestions = useMemo<
    Array<{ sectionTitle: string; q: StudentSanitizedQuestion }>
  >(() => {
    if (!paper) return [];
    const list: Array<{ sectionTitle: string; q: StudentSanitizedQuestion }> = [];
    for (const sec of paper.sections) {
      for (const q of sec.questions) {
        list.push({ sectionTitle: sec.title, q });
      }
    }
    return list;
  }, [paper]);

  const flushDirtyResponses = useCallback(
    async (questionIds?: string[]) => {
      const idsToSave = questionIds || Array.from(dirtyQueueRef.current);
      if (idsToSave.length === 0) return;

      const payload = idsToSave.map((qId) => ({
        questionId: qId,
        selectedOption: answersRef.current[qId]?.selectedOption ?? null,
        writtenAnswer: answersRef.current[qId]?.writtenAnswer ?? null,
      }));

      setSaveState("saving");
      try {
        const res = await fetch(`/api/exam/${token}/responses`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ answers: payload }),
        });
        const data = await res.json();
        syncServerOffset(data.serverNow);
        if (data.autoSubmitted && data.attempt) {
          setAttempt(data.attempt);
          setPaper(null);
          return;
        }
        if (res.ok) {
          for (const id of idsToSave) {
            dirtyQueueRef.current.delete(id);
          }
          setSaveState("saved");
        } else {
          setSaveState("error");
        }
      } catch {
        setSaveState("error");
      }
    },
    [token]
  );

  // Debounced autosave when dirty answers exist
  useEffect(() => {
    if (attempt?.status !== "Active") return;
    const interval = setInterval(() => {
      if (dirtyQueueRef.current.size > 0) {
        flushDirtyResponses();
      }
    }, 1500);
    return () => clearInterval(interval);
  }, [attempt?.status, flushDirtyResponses]);

  const handleFinalSubmit = useCallback(
    async (mode: "manual" | "auto") => {
      if (submitting) return;
      setSubmitting(true);
      try {
        const allPayload = Object.entries(answersRef.current).map(
          ([questionId, val]) => ({
            questionId,
            selectedOption: val.selectedOption ?? null,
            writtenAnswer: val.writtenAnswer ?? null,
          })
        );
        const res = await fetch(`/api/exam/${token}/submit`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode, answers: allPayload }),
        });
        const data = await res.json();
        syncServerOffset(data.serverNow);
        if (res.ok && data.confirmation) {
          setAnsweredCountOnSubmit(data.confirmation.answeredCount ?? null);
          setAttempt((prev) =>
            prev
              ? {
                  ...prev,
                  status: data.confirmation.status,
                  submittedAt: data.confirmation.submittedAt,
                }
              : data.confirmation
          );
          setPaper(null);
          setConfirmSubmitOpen(false);
        }
      } finally {
        setSubmitting(false);
      }
    },
    [submitting, token]
  );

  // Server-controlled countdown timer
  useEffect(() => {
    if (attempt?.status !== "Active" || !attempt.expiresAt) {
      return;
    }

    const expiresMs = Date.parse(attempt.expiresAt);
    const tick = () => {
      const estimatedServerNow = Date.now() + serverOffsetMs;
      const diff = expiresMs - estimatedServerNow;
      setRemainingMs(Math.max(0, diff));
      if (diff <= 0 && !autoSubmittedRef.current) {
        autoSubmittedRef.current = true;
        handleFinalSubmit("auto");
      }
    };

    const initTimeout = setTimeout(tick, 0);
    const timer = setInterval(tick, 1000);
    return () => {
      clearTimeout(initTimeout);
      clearInterval(timer);
    };
  }, [attempt?.status, attempt?.expiresAt, serverOffsetMs, handleFinalSubmit]);

  const sendViolationEvent = useCallback(
    async (eventType: string, metadata: Record<string, unknown> = {}) => {
      try {
        const res = await fetch(`/api/exam/${token}/violation`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ eventType, metadata }),
        });
        const data = await res.json();
        syncServerOffset(data.serverNow);
        if (!res.ok) return;

        if (data.countedAsStrike && !data.deduplicated) {
          setAttempt((prev) =>
            prev
              ? {
                  ...prev,
                  violationCount: data.violationCount,
                  status: data.attemptStatus || prev.status,
                  submittedAt: data.submittedAt ?? prev.submittedAt,
                  terminationReason:
                    data.terminationReason ?? prev.terminationReason,
                }
              : prev
          );

          if (data.thresholdReached) {
            setPaper(null);
          } else {
            setViolationWarning({
              count: data.violationCount,
              max: data.maxViolations,
              strong: data.violationCount >= Math.max(2, data.maxViolations - 1),
            });
          }
        }
      } catch {
        // fail gracefully without disrupting student typing
      }
    },
    [token]
  );

  // Heartbeat loop (every 10s) to track live presence, camera status, and remote teacher actions
  useEffect(() => {
    if (attempt?.status !== "Active" && attempt?.status !== "Disconnected") {
      return;
    }

    const sendBeat = async () => {
      try {
        const res = await fetch(`/api/exam/${token}/heartbeat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ cameraStatus: cameraStatusRef.current }),
        });
        const data = await res.json();
        syncServerOffset(data.serverNow);
        if (res.ok && data.attemptStatus) {
          setAttempt((prev) =>
            prev
              ? {
                  ...prev,
                  status: data.attemptStatus,
                  submittedAt: data.submittedAt ?? prev.submittedAt,
                  violationCount: data.violationCount ?? prev.violationCount,
                  terminationReason:
                    data.terminationReason ?? prev.terminationReason,
                }
              : prev
          );
          if (
            data.attemptStatus === "Terminated" ||
            data.attemptStatus === "Auto-Submitted" ||
            data.attemptStatus === "Submitted"
          ) {
            setPaper(null);
          }
        }
      } catch {
        // temporary network drop handled on next heartbeat
      }
    };

    const initBeat = setTimeout(sendBeat, 500);
    const beatTimer = setInterval(sendBeat, 10_000);
    return () => {
      clearTimeout(initBeat);
      clearInterval(beatTimer);
    };
  }, [attempt?.status, token]);

  // Tab switch, sustained window blur, and unload detection
  useEffect(() => {
    if (attempt?.status !== "Active") return;

    let blurTimeout: ReturnType<typeof setTimeout> | null = null;

    const handleVisibility = () => {
      if (document.hidden) {
        const now = Date.now();
        if (now - lastViolationSignalRef.current > 1200) {
          lastViolationSignalRef.current = now;
          sendViolationEvent("tab_switch", {
            visibilityState: document.visibilityState,
          });
        }
      }
    };

    const handleBlur = () => {
      if (blurTimeout) clearTimeout(blurTimeout);
      // Delay 800ms so brief notification popups do not trigger false positives
      blurTimeout = setTimeout(() => {
        if (!document.hasFocus() && !document.hidden) {
          const now = Date.now();
          if (now - lastViolationSignalRef.current > 1200) {
            lastViolationSignalRef.current = now;
            sendViolationEvent("window_blur", { sustainedMs: 800 });
          }
        }
      }, 800);
    };

    const handleFocus = () => {
      if (blurTimeout) {
        clearTimeout(blurTimeout);
        blurTimeout = null;
      }
    };

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("blur", handleBlur);
    window.addEventListener("focus", handleFocus);
    window.addEventListener("beforeunload", handleBeforeUnload);

    return () => {
      if (blurTimeout) clearTimeout(blurTimeout);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("blur", handleBlur);
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [attempt?.status, sendViolationEvent]);

  const handleCameraStatusChange = useCallback(
    (status: CameraStatus) => {
      cameraStatusRef.current = status;
      if (attempt?.status === "Active" || attempt?.status === "Disconnected") {
        fetch(`/api/exam/${token}/heartbeat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ cameraStatus: status }),
        }).catch(() => {});
      }
    },
    [attempt?.status, token]
  );

  const handleEnterExam = async (e: React.FormEvent) => {
    e.preventDefault();
    setEntryError(null);
    setEntering(true);
    try {
      const res = await fetch(`/api/exam/${token}/enter`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studentName, rollNumber, phoneNumber }),
      });
      const data = await res.json();
      if (!res.ok) {
        setEntryError(data.error || "Unable to verify examination entry.");
        return;
      }
      await loadExamSession();
    } catch {
      setEntryError("Network error while registering your attempt.");
    } finally {
      setEntering(false);
    }
  };

  const requestCameraCheck = async () => {
    setCameraError(null);
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError(
          "This browser does not support webcam access. Switch to a modern Chrome, Edge, or Firefox browser."
        );
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 320, height: 240, frameRate: 10 },
        audio: false,
      });
      previewStreamRef.current = stream;
      if (previewVideoRef.current) {
        previewVideoRef.current.srcObject = stream;
      }
      setCameraReady(true);
    } catch {
      setCameraReady(false);
      setCameraError(
        "Camera access was denied or no webcam was detected. Camera permission is mandatory for this exam — enable camera permissions or contact your instructor."
      );
    }
  };

  const handleStartExam = async () => {
    if (!rulesAccepted) return;
    if (exam?.cameraRequired && (!cameraReady || !cameraAcknowledged)) return;
    setStarting(true);
    setEntryError(null);
    try {
      const res = await fetch(`/api/exam/${token}/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cameraAcknowledged }),
      });
      const data = await res.json();
      if (!res.ok) {
        setEntryError(data.error || "Unable to start examination.");
        return;
      }
      if (previewStreamRef.current) {
        previewStreamRef.current.getTracks().forEach((t) => t.stop());
        previewStreamRef.current = null;
      }
      syncServerOffset(data.serverNow);
      setAttempt(data.attempt);
      setPaper(data.paper || null);
      const loaded: Record<string, SavedAnswerState> = {};
      for (const r of data.responses || []) {
        loaded[r.questionId] = {
          selectedOption: r.selectedOption ?? null,
          writtenAnswer: r.writtenAnswer ?? null,
        };
      }
      answersRef.current = loaded;
      setAnswers(loaded);
    } finally {
      setStarting(false);
    }
  };

  const updateAnswer = (
    questionId: string,
    patch: Partial<SavedAnswerState>,
    immediateSave = false
  ) => {
    const nextEntry: SavedAnswerState = {
      ...answersRef.current[questionId],
      ...patch,
    };
    answersRef.current = { ...answersRef.current, [questionId]: nextEntry };
    setAnswers((prev) => ({ ...prev, [questionId]: nextEntry }));
    dirtyQueueRef.current.add(questionId);
    setSaveState("saving");
    if (immediateSave) {
      flushDirtyResponses([questionId]);
    }
  };

  const showDeterrentNotice = (msg: string) => {
    setDeterrentToast(msg);
    setTimeout(() => setDeterrentToast(null), 2600);
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <div className="flex items-center gap-2.5 text-sm font-medium text-slate-600">
          <Loader2 className="h-5 w-5 animate-spin text-[#1769F5]" />
          Loading examination portal...
        </div>
      </div>
    );
  }

  if (fatalError || !exam) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-lg">
          <ShieldAlert className="mx-auto h-12 w-12 text-rose-500" />
          <h1 className="mt-4 text-lg font-bold text-[#09245E]">
            Examination Unavailable
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            {fatalError || "This examination link is invalid."}
          </p>
        </div>
      </div>
    );
  }

  // Stage 4: Submitted / Auto-Submitted / Terminated Confirmation
  if (
    attempt &&
    (attempt.status === "Submitted" ||
      attempt.status === "Auto-Submitted" ||
      attempt.status === "Terminated")
  ) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <div className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-xl">
          <div
            className={`mx-auto flex h-14 w-14 items-center justify-center rounded-2xl ring-1 ${
              attempt.status === "Terminated"
                ? "bg-rose-50 text-rose-600 ring-rose-200"
                : "bg-emerald-50 text-emerald-600 ring-emerald-200"
            }`}
          >
            {attempt.status === "Terminated" ? (
              <ShieldAlert className="h-7 w-7" />
            ) : (
              <FileCheck2 className="h-7 w-7" />
            )}
          </div>
          <p
            className={`mt-4 text-xs font-bold uppercase tracking-wider ${
              attempt.status === "Terminated"
                ? "text-rose-600"
                : "text-emerald-600"
            }`}
          >
            {attempt.status}
          </p>
          <h1 className="mt-1 text-xl font-bold text-[#09245E]">{exam.title}</h1>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            {attempt.status === "Terminated"
              ? attempt.terminationReason ||
                "This examination attempt was closed due to security policy enforcement or instructor intervention."
              : "Your responses have been recorded securely. Official scores will be published after instructor review."}
          </p>

          <dl className="mt-6 space-y-2 rounded-2xl bg-slate-50 p-4 text-left text-xs">
            <div className="flex justify-between">
              <dt className="text-slate-500">Student</dt>
              <dd className="font-semibold text-slate-900">
                {attempt.studentName} ({attempt.rollNumber})
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Subject</dt>
              <dd className="font-semibold text-slate-900">{exam.subject}</dd>
            </div>
            {answeredCountOnSubmit !== null && (
              <div className="flex justify-between">
                <dt className="text-slate-500">Questions Answered</dt>
                <dd className="font-semibold text-slate-900">
                  {answeredCountOnSubmit}
                </dd>
              </div>
            )}
            <div className="flex justify-between">
              <dt className="text-slate-500">Submitted At</dt>
              <dd className="font-semibold text-slate-900">
                {attempt.submittedAt
                  ? new Date(attempt.submittedAt).toLocaleString()
                  : "Recorded"}
              </dd>
            </div>
          </dl>
        </div>
      </div>
    );
  }

  // Stage 3: Active Online Examination Interface
  if (attempt && attempt.status === "Active" && paper && flatQuestions.length > 0) {
    const currentItem = flatQuestions[currentIndex] || flatQuestions[0];
    const currentAnswer = answers[currentItem.q.id] || {};
    const answeredTotal = flatQuestions.filter(({ q }) => {
      const a = answers[q.id];
      return q.type === "MCQ"
        ? Boolean(a?.selectedOption?.trim())
        : Boolean(a?.writtenAnswer?.trim());
    }).length;
    const isUrgent = remainingMs !== null && remainingMs <= 5 * 60_000;

    return (
      <div className="flex min-h-screen flex-col bg-slate-50">
        {/* Sticky Exam Header */}
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white px-4 py-3 shadow-xs sm:px-6">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-sm font-bold text-[#09245E] sm:text-base">
                {exam.title}
              </h1>
              <p className="text-xs text-slate-500">
                {exam.subject} · {attempt.studentName} ({attempt.rollNumber})
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {attempt.violationCount > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 ring-1 ring-amber-200">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Warnings: {attempt.violationCount}/{exam.maxViolations}
                </span>
              )}

              <span
                className={`text-xs font-medium ${
                  saveState === "error"
                    ? "text-rose-600"
                    : saveState === "saving"
                      ? "text-amber-600"
                      : "text-emerald-600"
                }`}
              >
                {saveState === "saving"
                  ? "Saving..."
                  : saveState === "error"
                    ? "Retry save pending"
                    : "Autosaved"}
              </span>

              <div
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 font-mono text-sm font-bold ${
                  isUrgent
                    ? "bg-rose-50 text-rose-700 ring-1 ring-rose-300"
                    : "bg-[#09245E] text-white"
                }`}
              >
                <Clock className="h-4 w-4" />
                {remainingMs !== null ? formatCountdown(remainingMs) : "--:--"}
              </div>

              <button
                type="button"
                onClick={() => setConfirmSubmitOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#1769F5] px-4 py-2 text-xs font-bold text-white hover:bg-blue-700"
              >
                <Send className="h-3.5 w-3.5" />
                Submit Exam
              </button>
            </div>
          </div>
        </header>

        {deterrentToast && (
          <div className="mx-auto mt-3 max-w-xl rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-800 shadow-xs">
            {deterrentToast}
          </div>
        )}

        {/* Exam Body */}
        <div className="mx-auto grid w-full max-w-7xl flex-1 grid-cols-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-4">
          {/* Question Palette */}
          <aside className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-1">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wide text-[#09245E]">
                Question Navigator
              </h2>
              <span className="text-xs font-semibold text-slate-500">
                {answeredTotal}/{flatQuestions.length}
              </span>
            </div>

            <div className="mt-4 grid grid-cols-5 gap-2">
              {flatQuestions.map(({ q }, idx) => {
                const a = answers[q.id];
                const isAnswered =
                  q.type === "MCQ"
                    ? Boolean(a?.selectedOption?.trim())
                    : Boolean(a?.writtenAnswer?.trim());
                const isCurrent = idx === currentIndex;
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => {
                      flushDirtyResponses();
                      setCurrentIndex(idx);
                    }}
                    className={`rounded-xl py-2 text-xs font-bold transition ${
                      isCurrent
                        ? "bg-[#1769F5] text-white ring-2 ring-[#1769F5]/30"
                        : isAnswered
                          ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-300"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>

            <div className="mt-5 space-y-1.5 border-t border-slate-100 pt-4 text-[11px] text-slate-500">
              <p className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                Answered ({answeredTotal})
              </p>
              <p className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
                Unanswered ({flatQuestions.length - answeredTotal})
              </p>
            </div>

            <StudentCameraPublisher
              examToken={token}
              enabled={exam.cameraRequired && attempt.status === "Active"}
              onStatusChange={handleCameraStatusChange}
            />
          </aside>

          {/* Question Canvas */}
          <main className="flex flex-col justify-between rounded-3xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-3">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
                <div>
                  <span className="text-xs font-bold text-[#1769F5]">
                    {currentItem.sectionTitle}
                  </span>
                  <h2 className="mt-0.5 text-sm font-bold text-[#09245E]">
                    Question {currentIndex + 1} of {flatQuestions.length}
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
                    {currentItem.q.type}
                  </span>
                  <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-[#09245E]">
                    {currentItem.q.marks} Marks
                  </span>
                </div>
              </div>

              {currentItem.q.orWithPrevious && (
                <div className="mt-4 rounded-xl bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800">
                  Alternative Question (OR with previous question)
                </div>
              )}

              <p className="mt-5 whitespace-pre-wrap text-sm leading-relaxed font-medium text-slate-900 sm:text-base">
                {currentItem.q.text}
              </p>

              {/* Answer Input */}
              {currentItem.q.type === "MCQ" ? (
                <div className="mt-6 space-y-2.5">
                  {(currentItem.q.options || []).map((opt, i) => {
                    const selected = currentAnswer.selectedOption === opt;
                    return (
                      <label
                        key={`${currentItem.q.id}-${i}`}
                        className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 text-sm transition ${
                          selected
                            ? "border-[#1769F5] bg-blue-50/60 text-[#09245E]"
                            : "border-slate-200 bg-white text-slate-800 hover:bg-slate-50"
                        }`}
                      >
                        <input
                          type="radio"
                          name={`q-${currentItem.q.id}`}
                          checked={selected}
                          onChange={() =>
                            updateAnswer(
                              currentItem.q.id,
                              { selectedOption: opt },
                              true
                            )
                          }
                          className="mt-1 h-4 w-4 accent-[#1769F5]"
                        />
                        <span>{opt}</span>
                      </label>
                    );
                  })}

                  {currentAnswer.selectedOption && (
                    <button
                      type="button"
                      onClick={() =>
                        updateAnswer(
                          currentItem.q.id,
                          { selectedOption: null },
                          true
                        )
                      }
                      className="inline-flex items-center gap-1.5 pt-2 text-xs font-semibold text-slate-500 hover:text-rose-600"
                    >
                      <Eraser className="h-3.5 w-3.5" /> Clear Selected Option
                    </button>
                  )}
                </div>
              ) : (
                <div className="mt-6">
                  <label className="mb-2 block text-xs font-semibold text-slate-600">
                    Your Answer (Autosaved automatically)
                  </label>
                  <textarea
                    rows={10}
                    value={currentAnswer.writtenAnswer || ""}
                    onChange={(e) =>
                      updateAnswer(currentItem.q.id, {
                        writtenAnswer: e.target.value,
                      })
                    }
                    onPaste={(e) => {
                      if (!exam.allowCopyPaste) {
                        e.preventDefault();
                        showDeterrentNotice(
                          "Paste is restricted during this examination."
                        );
                        sendViolationEvent("paste_attempt", {
                          questionId: currentItem.q.id,
                        });
                      }
                    }}
                    onCopy={(e) => {
                      if (!exam.allowCopyPaste) {
                        e.preventDefault();
                        showDeterrentNotice(
                          "Copy is restricted during this examination."
                        );
                        sendViolationEvent("copy_attempt", {
                          questionId: currentItem.q.id,
                        });
                      }
                    }}
                    onCut={(e) => {
                      if (!exam.allowCopyPaste) {
                        e.preventDefault();
                        sendViolationEvent("cut_attempt", {
                          questionId: currentItem.q.id,
                        });
                      }
                    }}
                    onDrop={(e) => {
                      if (!exam.allowCopyPaste) {
                        e.preventDefault();
                        showDeterrentNotice("Drag and drop text is restricted.");
                        sendViolationEvent("drop_attempt", {
                          questionId: currentItem.q.id,
                        });
                      }
                    }}
                    placeholder="Write your detailed answer here..."
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50/40 p-4 text-sm leading-relaxed text-slate-900 focus:border-[#1769F5] focus:bg-white focus:outline-hidden"
                  />
                </div>
              )}
            </div>

            {/* Bottom Navigation */}
            <div className="mt-8 flex items-center justify-between border-t border-slate-100 pt-5">
              <button
                type="button"
                disabled={currentIndex === 0}
                onClick={() => {
                  flushDirtyResponses();
                  setCurrentIndex((i) => Math.max(0, i - 1));
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Previous
              </button>

              <button
                type="button"
                disabled={currentIndex >= flatQuestions.length - 1}
                onClick={() => {
                  flushDirtyResponses();
                  setCurrentIndex((i) =>
                    Math.min(flatQuestions.length - 1, i + 1)
                  );
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#09245E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1769F5] disabled:opacity-40"
              >
                Next <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </main>
        </div>

        {/* Violation Warning Modal */}
        {violationWarning && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 p-4 backdrop-blur-xs">
            <div className="w-full max-w-md rounded-3xl border border-amber-200 bg-white p-6 shadow-2xl">
              <div className="flex items-center gap-2.5 text-amber-700">
                <AlertTriangle className="h-6 w-6 shrink-0" />
                <h3 className="text-base font-bold">
                  {violationWarning.strong
                    ? `Final Warning (${violationWarning.count}/${violationWarning.max})`
                    : `Examination Warning (${violationWarning.count}/${violationWarning.max})`}
                </h3>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-slate-700">
                {violationWarning.strong
                  ? `You switched away from the examination screen again. Reaching ${violationWarning.max} violations will immediately end and ${
                      exam.effectiveStatus ? "auto-submit or terminate" : "close"
                    } your examination.`
                  : "Tab switching or leaving the examination window has been detected and logged for instructor review. Stay inside this examination tab."}
              </p>
              <div className="mt-5 flex justify-end">
                <button
                  type="button"
                  onClick={() => setViolationWarning(null)}
                  className="rounded-xl bg-[#09245E] px-4 py-2 text-xs font-bold text-white hover:bg-[#1769F5]"
                >
                  Acknowledge &amp; Return to Exam
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Submit Confirmation Modal */}
        {confirmSubmitOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
            <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl">
              <h3 className="text-base font-bold text-[#09245E]">
                Submit Examination?
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                You have answered <strong>{answeredTotal}</strong> of{" "}
                <strong>{flatQuestions.length}</strong> questions. Once submitted, you cannot modify your answers.
              </p>

              <div className="mt-6 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setConfirmSubmitOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Continue Exam
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleFinalSubmit("manual")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#1769F5] px-4 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Confirm Final Submit
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Stage 2: Pre-Examination Instructions & Verification
  if (attempt && attempt.status === "Not Started") {
    const startAllowed =
      rulesAccepted &&
      (!exam.cameraRequired || (cameraReady && cameraAcknowledged));

    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4 sm:p-6">
        <div className="w-full max-w-2xl space-y-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-xl sm:p-8">
          <div className="border-b border-slate-100 pb-4">
            <p className="text-xs font-bold uppercase tracking-wider text-[#1769F5]">
              Pre-Examination Verification
            </p>
            <h1 className="mt-1 text-xl font-bold text-[#09245E]">{exam.title}</h1>
            <p className="mt-0.5 text-xs text-slate-500">
              Candidate: <strong>{attempt.studentName}</strong> ({attempt.rollNumber})
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="rounded-2xl bg-slate-50 p-3.5">
              <p className="text-[11px] text-slate-500">Duration</p>
              <p className="text-sm font-bold text-[#09245E]">
                {exam.durationMinutes} Minutes
              </p>
            </div>
            <div className="rounded-2xl bg-slate-50 p-3.5">
              <p className="text-[11px] text-slate-500">Maximum Marks</p>
              <p className="text-sm font-bold text-[#09245E]">
                {exam.maxMarks} Marks
              </p>
            </div>
            <div className="col-span-2 rounded-2xl bg-slate-50 p-3.5 sm:col-span-1">
              <p className="text-[11px] text-slate-500">Autosave</p>
              <p className="text-sm font-bold text-emerald-700">Enabled</p>
            </div>
          </div>

          <div className="space-y-2 rounded-2xl border border-slate-200 p-4 text-xs text-slate-700">
            <p className="font-bold text-[#09245E]">Important Examination Rules</p>
            <ul className="list-disc space-y-1 pl-4">
              <li>
                Your {exam.durationMinutes}-minute timer begins when you click{" "}
                <strong>Start Examination</strong> and is enforced by the server.
              </li>
              <li>
                Refreshing the browser preserves your answers and remaining time without resetting the clock.
              </li>
              {!exam.allowCopyPaste && (
                <li>
                  Copy, paste, and drag-drop into answer fields are restricted.
                </li>
              )}
              {exam.instructions.map((inst, idx) => (
                <li key={idx}>{inst}</li>
              ))}
            </ul>
          </div>

          {exam.cameraRequired && (
            <div className="space-y-3 rounded-2xl border border-blue-200 bg-blue-50/50 p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-[#09245E]">
                  <Camera className="h-4 w-4 text-[#1769F5]" />
                  Camera Permission &amp; Monitoring Verification
                </div>
                {!cameraReady && (
                  <button
                    type="button"
                    onClick={requestCameraCheck}
                    className="rounded-xl bg-[#1769F5] px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    Enable Camera Preview
                  </button>
                )}
              </div>

              <p className="text-xs text-slate-600">
                Your webcam feed may be monitored live by the instructor during the exam. Video is used strictly for live supervision.
              </p>

              <video
                ref={previewVideoRef}
                autoPlay
                muted
                playsInline
                className={`w-48 rounded-xl border border-slate-300 bg-slate-900 ${
                  cameraReady ? "block" : "hidden"
                }`}
              />

              {cameraError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                  {cameraError}
                </div>
              )}

              <label className="flex cursor-pointer items-start gap-2 text-xs text-slate-800">
                <input
                  type="checkbox"
                  checked={cameraAcknowledged}
                  onChange={(e) => setCameraAcknowledged(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded accent-[#1769F5]"
                />
                <span>
                  I consent to live camera monitoring for this examination.
                </span>
              </label>
            </div>
          )}

          <label className="flex cursor-pointer items-start gap-2.5 text-xs text-slate-800">
            <input
              type="checkbox"
              checked={rulesAccepted}
              onChange={(e) => setRulesAccepted(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded accent-[#1769F5]"
            />
            <span>
              I have read and agree to the examination rules, timer policy, and automatic submission terms.
            </span>
          </label>

          {entryError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
              {entryError}
            </div>
          )}

          <button
            type="button"
            disabled={!startAllowed || starting}
            onClick={handleStartExam}
            className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#1769F5] px-5 py-3 text-sm font-bold text-white shadow-md shadow-[#1769F5]/20 transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            {starting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ShieldCheck className="h-4 w-4" />
            )}
            Start Examination Now
          </button>
        </div>
      </div>
    );
  }

  // Stage 1: Entry Page or Access Error Screen
  const blockedWindow =
    windowState && windowState.state !== "open" ? windowState : null;

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4 sm:p-6">
      <div className="w-full max-w-2xl space-y-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-xl sm:p-8">
        <div className="border-b border-slate-100 pb-4">
          <p className="text-xs font-bold uppercase tracking-wider text-[#1769F5]">
            {exam.institutionName || "PaperCraft AI Examination Portal"}
          </p>
          <h1 className="mt-1 text-2xl font-bold text-[#09245E]">{exam.title}</h1>
          <p className="mt-1 text-xs text-slate-500">
            {exam.subject}
            {exam.className ? ` · ${exam.className}` : ""}
            {exam.semester ? ` · Sem ${exam.semester}` : ""} · {exam.setLabel}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl bg-slate-50 p-3">
            <p className="text-[11px] text-slate-500">Max Marks</p>
            <p className="text-sm font-bold text-[#09245E]">{exam.maxMarks}</p>
          </div>
          <div className="rounded-2xl bg-slate-50 p-3">
            <p className="text-[11px] text-slate-500">Duration</p>
            <p className="text-sm font-bold text-[#09245E]">
              {exam.durationMinutes} mins
            </p>
          </div>
          <div className="rounded-2xl bg-slate-50 p-3">
            <p className="text-[11px] text-slate-500">Starts At</p>
            <p className="text-xs font-bold text-slate-800">
              {new Date(exam.scheduledStartAt).toLocaleString()}
            </p>
          </div>
          <div className="rounded-2xl bg-slate-50 p-3">
            <p className="text-[11px] text-slate-500">Login Cutoff</p>
            <p className="text-xs font-bold text-[#1769F5]">
              {new Date(exam.loginDeadlineAt).toLocaleString()}
            </p>
          </div>
        </div>

        {blockedWindow ? (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center">
            {blockedWindow.state === "expired" ? (
              <Lock className="mx-auto h-10 w-10 text-rose-500" />
            ) : blockedWindow.state === "cancelled" ? (
              <Ban className="mx-auto h-10 w-10 text-rose-500" />
            ) : (
              <AlertTriangle className="mx-auto h-10 w-10 text-amber-500" />
            )}
            <h2 className="mt-3 text-base font-bold text-[#09245E]">
              {blockedWindow.state === "expired"
                ? "Login Window Expired"
                : blockedWindow.state === "not_started"
                  ? "Examination Not Started Yet"
                  : blockedWindow.state === "cancelled"
                    ? "Examination Cancelled"
                    : "Entry Unavailable"}
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
              {blockedWindow.message}
            </p>
            {blockedWindow.state === "not_started" && (
              <button
                type="button"
                onClick={loadExamSession}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#09245E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1769F5]"
              >
                Refresh Status
              </button>
            )}
          </div>
        ) : (
          <form onSubmit={handleEnterExam} className="space-y-4">
            <div className="rounded-2xl bg-blue-50/60 px-4 py-3 text-xs text-[#09245E]">
              Entry window is open through{" "}
              <strong>{new Date(exam.loginDeadlineAt).toLocaleTimeString()}</strong>{" "}
              (inclusive). Your full {exam.durationMinutes}-minute duration starts once you enter and verify instructions.
            </div>

            {entryError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
                {entryError}
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Student Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  placeholder="Enter your full name"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1769F5] focus:outline-hidden"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Roll Number *
                </label>
                <input
                  type="text"
                  required
                  value={rollNumber}
                  onChange={(e) => setRollNumber(e.target.value)}
                  placeholder="e.g., CS2026-042"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm uppercase text-slate-900 focus:border-[#1769F5] focus:outline-hidden"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Phone Number *
                </label>
                <input
                  type="tel"
                  required
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="10-digit mobile number"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1769F5] focus:outline-hidden"
                />
              </div>
            </div>

            {exam.instructions.length > 0 && (
              <div className="rounded-2xl border border-slate-200 p-4 text-xs text-slate-600">
                <p className="font-bold text-slate-800">Instructions</p>
                <ul className="mt-1.5 list-disc space-y-1 pl-4">
                  {exam.instructions.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              </div>
            )}

            <button
              type="submit"
              disabled={entering}
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#1769F5] px-5 py-3 text-sm font-bold text-white shadow-md shadow-[#1769F5]/20 transition hover:bg-blue-700 disabled:opacity-50"
            >
              {entering ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <UserCheck className="h-4 w-4" />
              )}
              Proceed to Verification
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
