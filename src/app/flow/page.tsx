"use client";

import React, { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  LayoutDashboard,
  Loader2,
  Sparkles,
  X,
} from "lucide-react";
import { FlowStepBlueprint } from "@/components/flow/FlowStepBlueprint";
import { FlowStepExport } from "@/components/flow/FlowStepExport";
import { FlowStepMaterials } from "@/components/flow/FlowStepMaterials";
import { FlowStepReview } from "@/components/flow/FlowStepReview";
import { FlowStepWorkspace } from "@/components/flow/FlowStepWorkspace";
import {
  QuestionPaperRecord,
  StudyDocument,
  TeacherProfile,
} from "@/lib/types";

type FlowStep = 1 | 2 | 3 | 4 | 5;

const STEP_LABELS: Array<{ step: FlowStep; label: string }> = [
  { step: 1, label: "Materials" },
  { step: 2, label: "Blueprint" },
  { step: 3, label: "AI Studio" },
  { step: 4, label: "Review" },
  { step: 5, label: "Export" },
];

export default function QuestionPaperFlowPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [step, setStep] = useState<FlowStep>(1);

  const [teacher, setTeacher] = useState<TeacherProfile | null>(null);
  const [documents, setDocuments] = useState<StudyDocument[]>([]);
  const [paperRecord, setPaperRecord] = useState<QuestionPaperRecord | null>(null);

  // Neon-style floating breadcrumb pills
  const [materialSummary, setMaterialSummary] = useState<string | null>(null);
  const [blueprintSummary, setBlueprintSummary] = useState<string | null>(null);

  // Quick Gemini API Key modal & upfront gate inside flow
  const [keyGateSkipped, setKeyGateSkipped] = useState(false);
  const [keyModalOpen, setKeyModalOpen] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [savingKey, setSavingKey] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);

  const refreshDocuments = useCallback(async (): Promise<StudyDocument[]> => {
    const res = await fetch("/api/documents");
    if (res.status === 401) {
      router.replace("/login?next=/flow");
      return [];
    }
    const data = await res.json().catch(() => ({}));
    const list: StudyDocument[] = data.documents || [];
    setDocuments(list);
    return list;
  }, [router]);

  useEffect(() => {
    let active = true;
    Promise.all([fetch("/api/profile"), fetch("/api/documents")])
      .then(async ([profRes, docsRes]) => {
        if (profRes.status === 401 || docsRes.status === 401) {
          router.replace("/login?next=/flow");
          return;
        }
        const profJson = await profRes.json().catch(() => ({}));
        const docsJson = await docsRes.json().catch(() => ({}));
        if (!active) return;

        if (profJson.teacher) {
          setTeacher(profJson.teacher);
        }
        const docList: StudyDocument[] = docsJson.documents || [];
        setDocuments(docList);
        if (docList.length > 0) {
          setMaterialSummary(`${docList.length} document(s)`);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [router]);

  const handleSaveGeminiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiKeyInput.trim()) return;
    setSavingKey(true);
    setKeyError(null);
    try {
      const res = await fetch("/api/profile/api-key", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ apiKey: apiKeyInput.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setKeyError(data.error || "Invalid Gemini API key.");
        return;
      }
      if (data.teacher) setTeacher(data.teacher);
      setApiKeyInput("");
      setKeyModalOpen(false);
    } finally {
      setSavingKey(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[radial-gradient(ellipse_at_top_left,#1769F530,transparent_50%),linear-gradient(160deg,#040d24_0%,#09245E_55%,#040e27_100%)] text-white">
        <div className="flex items-center gap-3 text-sm font-medium text-blue-100">
          <Loader2 className="h-5 w-5 animate-spin text-[#1769F5]" />
          Preparing PaperCraft AI Guided Studio...
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-hidden bg-[radial-gradient(ellipse_at_top_left,#1769F536,transparent_45%),radial-gradient(ellipse_at_bottom_right,#1769F526,transparent_45%),linear-gradient(160deg,#030b1e_0%,#09245E_52%,#040d24_100%)] text-white">
      {/* Minimal Floating Top Bar */}
      <header className="relative z-10 mx-auto flex w-full max-w-7xl items-center justify-between gap-3 px-4 py-4 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-white px-2.5 py-1 shadow-md">
            <Image
              src="/logo-transparent.png"
              alt="PaperCraft AI"
              width={90}
              height={60}
              priority
              className="h-7 w-auto object-contain"
            />
          </div>

          {step > 1 && (
            <button
              type="button"
              onClick={() => setStep((s) => Math.max(1, s - 1) as FlowStep)}
              className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1.5 text-xs font-medium text-blue-100 hover:bg-white/20 hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back
            </button>
          )}
        </div>

        {/* Neon-style Previous Choice Pills + Gemini Key + Exit */}
        <div className="flex flex-wrap items-center justify-end gap-2">
          {materialSummary && step >= 2 && (
            <span className="hidden rounded-lg border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-medium text-blue-100 sm:inline-block">
              {materialSummary}
            </span>
          )}
          {blueprintSummary && step >= 3 && (
            <span className="hidden rounded-lg border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-medium text-blue-100 sm:inline-block">
              {blueprintSummary}
            </span>
          )}

          <button
            type="button"
            onClick={() => setKeyModalOpen(true)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-semibold transition ${
              teacher?.activeAiSource === "local-fallback"
                ? "border border-amber-400/50 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30"
                : "border border-emerald-400/30 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
            }`}
          >
            <KeyRound className="h-3 w-3" />
            {teacher?.activeAiSource === "local-fallback"
              ? "Add Gemini Key"
              : "Gemini Active"}
          </button>

          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-3 py-1.5 text-[11px] font-semibold text-blue-100 transition hover:bg-white/20 hover:text-white"
          >
            <LayoutDashboard className="h-3.5 w-3.5" />
            Dashboard
          </Link>
        </div>
      </header>

      {/* Main Centered Floating Canvas */}
      <main className="relative z-10 flex flex-1 items-center justify-center px-4 py-4 sm:px-6">
        {teacher?.activeAiSource === "local-fallback" && !keyGateSkipped ? (
          <div className="mx-auto w-full max-w-lg animate-in fade-in duration-300">
            <div className="mb-6 flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1769F5]/25 text-blue-300 ring-1 ring-[#1769F5]/40">
                <KeyRound className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-blue-300">
                  Before We Begin · AI Engine
                </p>
                <h2 className="text-xl font-bold text-white sm:text-2xl">
                  Connect your Gemini API key
                </h2>
              </div>
            </div>

            <div className="space-y-4 rounded-2xl border border-white/15 bg-white/8 p-6 backdrop-blur-xl shadow-2xl">
              <p className="text-xs leading-relaxed text-blue-100/90">
                Your personal Google Gemini API key powers PDF vector indexing
                and AI question generation. It is saved privately to your
                account only.
              </p>

              {keyError && (
                <div className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-3.5 py-2.5 text-xs text-rose-200">
                  {keyError}
                </div>
              )}

              <form onSubmit={handleSaveGeminiKey} className="space-y-3">
                <input
                  type="password"
                  required
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder="Paste your Gemini API key (AIzaSy...)"
                  className="w-full rounded-xl border border-white/15 bg-[#04102b]/80 px-3.5 py-2.5 text-sm text-white placeholder:text-blue-200/40 focus:border-[#1769F5] focus:outline-none"
                />

                <div className="flex items-center justify-between text-xs">
                  <a
                    href="https://aistudio.google.com/apikey"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-blue-300 hover:text-white"
                  >
                    Get free Gemini API key <ExternalLink className="h-3 w-3" />
                  </a>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setKeyGateSkipped(true)}
                    className="text-xs font-medium text-blue-200/70 hover:text-white"
                  >
                    Skip for now (basic mode)
                  </button>

                  <button
                    type="submit"
                    disabled={savingKey || !apiKeyInput.trim()}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#1769F5] px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-[#1769F5]/30 transition hover:bg-blue-500 disabled:opacity-50"
                  >
                    {savingKey ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Verifying...
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-4 w-4" />
                        Verify &amp; Continue
                        <ArrowRight className="h-4 w-4" />
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        ) : step === 1 ? (
          <FlowStepMaterials
            documents={documents}
            hasGeminiKey={teacher?.activeAiSource !== "local-fallback"}
            onRequestGeminiKey={() => setKeyModalOpen(true)}
            onRefreshDocuments={refreshDocuments}
            onSubStepSummary={(s) => setMaterialSummary(s)}
            onNext={() => setStep(2)}
          />
        ) : null}

        {step === 2 && (
          <FlowStepBlueprint
            teacher={teacher}
            documents={documents}
            onBackToMaterials={() => setStep(1)}
            onSubStepSummary={(s) => setBlueprintSummary(s)}
            onGenerated={(createdPaper) => {
              setPaperRecord(createdPaper);
              setStep(3);
            }}
          />
        )}

        {step === 3 && paperRecord && (
          <FlowStepWorkspace
            paperRecord={paperRecord}
            onPaperUpdated={(updated) => setPaperRecord(updated)}
            onBackToBlueprint={() => setStep(2)}
            onNextToReview={() => setStep(4)}
          />
        )}

        {step === 4 && paperRecord && (
          <FlowStepReview
            paperRecord={paperRecord}
            onPaperUpdated={(updated) => setPaperRecord(updated)}
            onBackToWorkspace={() => setStep(3)}
            onApprovedContinue={() => setStep(5)}
          />
        )}

        {step === 5 && paperRecord && (
          <FlowStepExport
            paperRecord={paperRecord}
            onBackToReview={() => setStep(4)}
            onStartNewPaper={() => {
              setPaperRecord(null);
              setBlueprintSummary(null);
              setStep(1);
            }}
          />
        )}
      </main>

      {/* Bottom Centered Neon-Style Progress Bar */}
      <footer className="relative z-10 mx-auto flex w-full max-w-2xl flex-col items-center gap-2 px-4 pb-6 pt-2">
        <div className="flex w-full items-center justify-center gap-2">
          {STEP_LABELS.map((item) => {
            const isActive = step === item.step;
            const isCompleted = step > item.step;
            const clickable =
              item.step === 1 ||
              (item.step === 2 && documents.length > 0) ||
              (item.step >= 3 && Boolean(paperRecord));

            return (
              <button
                key={item.step}
                type="button"
                disabled={!clickable}
                onClick={() => clickable && setStep(item.step)}
                className="group flex flex-1 flex-col items-center gap-1.5 disabled:cursor-default"
              >
                <div
                  className={`h-1.5 w-full rounded-full transition-all ${
                    isActive
                      ? "bg-[#1769F5] shadow-[0_0_12px_#1769F5]"
                      : isCompleted
                        ? "bg-emerald-400/80"
                        : "bg-white/15"
                  }`}
                />
                <span
                  className={`text-[10px] font-semibold tracking-wide ${
                    isActive
                      ? "text-white"
                      : isCompleted
                        ? "text-emerald-300"
                        : "text-blue-200/50"
                  }`}
                >
                  {item.step}. {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </footer>

      {/* Optional Gemini API Key Modal */}
      {keyModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#09245E]">
                  Connect Your Gemini API Key
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  Required for vector embeddings &amp; Gemini AI generation. Saved
                  privately to your account.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setKeyModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {teacher?.hasCustomGeminiKey && (
              <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                Active Key: {teacher.maskedGeminiKey}
              </div>
            )}

            {keyError && (
              <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {keyError}
              </div>
            )}

            <form onSubmit={handleSaveGeminiKey} className="mt-4 space-y-3">
              <input
                type="password"
                required
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder="Paste your Gemini API key (AIza...)"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setKeyModalOpen(false)}
                  className="rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={savingKey}
                  className="rounded-lg bg-[#1769F5] px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {savingKey ? "Verifying..." : "Verify & Save Key"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
