"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  AlertCircle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Wand2,
} from "lucide-react";
import {
  BloomLevel,
  QuestionPaperConfig,
  QuestionType,
  SectionBlueprint,
  StudyDocument,
} from "@/lib/types";

const QUESTION_TYPES: QuestionType[] = [
  "MCQ",
  "Short Answer",
  "Long Answer",
  "Case Study",
];

const BLOOM_LEVELS: BloomLevel[] = [
  "Remember",
  "Understand",
  "Apply",
  "Analyze",
  "Evaluate",
  "Create",
];

export default function QuestionPaperGeneratorPage() {
  const router = useRouter();
  const [documents, setDocuments] = useState<StudyDocument[]>([]);
  const [needsGeminiKey, setNeedsGeminiKey] = useState(false);
  const [loadingInit, setLoadingInit] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [genStage, setGenStage] = useState("");
  const [error, setError] = useState<string | null>(null);

  // Configuration state
  const [subject, setSubject] = useState("");
  const [subjectCode, setSubjectCode] = useState("");
  const [examName, setExamName] = useState("Mid-Semester Examination");
  const [institutionName, setInstitutionName] = useState(
    "Academic Institution"
  );
  const [department, setDepartment] = useState("");
  const [className, setClassName] = useState("");
  const [examDate, setExamDate] = useState("");
  const [showOptionalMeta, setShowOptionalMeta] = useState(false);
  const [setLabel, setSetLabel] = useState("Set A");
  const [durationMinutes, setDurationMinutes] = useState(90);
  const [targetTotalMarks, setTargetTotalMarks] = useState(30);

  const [sections, setSections] = useState<SectionBlueprint[]>([
    {
      id: "sec-a",
      title: "Section A — Multiple Choice Questions",
      questionType: "MCQ",
      questionCount: 4,
      marksPerQuestion: 1,
    },
    {
      id: "sec-b",
      title: "Section B — Short Answer Questions",
      questionType: "Short Answer",
      questionCount: 3,
      marksPerQuestion: 4,
    },
    {
      id: "sec-c",
      title: "Section C — Long Answer / Analytical",
      questionType: "Long Answer",
      questionCount: 1,
      marksPerQuestion: 14,
    },
  ]);

  const [easyPct, setEasyPct] = useState(30);
  const [mediumPct, setMediumPct] = useState(50);
  const [hardPct, setHardPct] = useState(20);

  const [bloomEnabled, setBloomEnabled] = useState(true);
  const [selectedBloom, setSelectedBloom] = useState<BloomLevel[]>([
    "Remember",
    "Understand",
    "Apply",
    "Analyze",
  ]);

  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [selectedUnits, setSelectedUnits] = useState<string[]>([]);
  const [customUnit, setCustomUnit] = useState("");
  const [additionalInstructions, setAdditionalInstructions] = useState("");

  useEffect(() => {
    Promise.all([
      fetch("/api/documents").then((r) => r.json()),
      fetch("/api/profile").then((r) => r.json()),
    ])
      .then(([docRes, profRes]) => {
        const docs: StudyDocument[] = (docRes.documents || []).filter(
          (d: StudyDocument) => d.status === "Processed"
        );
        setDocuments(docs);
        if (docs.length > 0) {
          const uniqueSubjects = Array.from(new Set(docs.map((d) => d.subject)));
          const initialSubject = uniqueSubjects[0] || "";
          setSubject(initialSubject);
          const matchingDocs = docs.filter((d) => d.subject === initialSubject);
          setSelectedDocIds(matchingDocs.map((d) => d.id));
          const initialUnits = Array.from(
            new Set(matchingDocs.flatMap((d) => d.unitTags || []))
          );
          setSelectedUnits(initialUnits);
        }
        if (profRes.teacher) {
          setInstitutionName(profRes.teacher.institution);
          setDepartment(profRes.teacher.department || "");
          setBloomEnabled(profRes.teacher.preferences?.includeBloomByDefault ?? true);
          setNeedsGeminiKey(profRes.teacher.activeAiSource === "local-fallback");
        }
      })
      .catch(console.error)
      .finally(() => setLoadingInit(false));
  }, []);

  const availableUnits = useMemo(() => {
    const selectedDocs = documents.filter((d) => selectedDocIds.includes(d.id));
    const fromDocs = selectedDocs.flatMap((d) => d.unitTags || []);
    return Array.from(new Set([...fromDocs, ...selectedUnits]));
  }, [documents, selectedDocIds, selectedUnits]);

  const computedMarks = useMemo(
    () =>
      sections.reduce(
        (sum, s) => sum + (Number(s.questionCount) || 0) * (Number(s.marksPerQuestion) || 0),
        0
      ),
    [sections]
  );

  const computedQuestionCount = useMemo(
    () => sections.reduce((sum, s) => sum + (Number(s.questionCount) || 0), 0),
    [sections]
  );

  const difficultySum = easyPct + mediumPct + hardPct;

  const toggleDoc = (id: string) => {
    setSelectedDocIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleUnit = (unit: string) => {
    setSelectedUnits((prev) =>
      prev.includes(unit) ? prev.filter((u) => u !== unit) : [...prev, unit]
    );
  };

  const addCustomUnit = () => {
    const trimmed = customUnit.trim();
    if (!trimmed) return;
    if (!selectedUnits.includes(trimmed)) {
      setSelectedUnits((prev) => [...prev, trimmed]);
    }
    setCustomUnit("");
  };

  const toggleBloom = (lvl: BloomLevel) => {
    setSelectedBloom((prev) =>
      prev.includes(lvl) ? prev.filter((x) => x !== lvl) : [...prev, lvl]
    );
  };

  const addSection = () => {
    const nextChar = String.fromCharCode(65 + sections.length);
    setSections((prev) => [
      ...prev,
      {
        id: `sec-${Date.now().toString().slice(-4)}`,
        title: `Section ${nextChar} — Descriptive Questions`,
        questionType: "Short Answer",
        questionCount: 2,
        marksPerQuestion: 5,
      },
    ]);
  };

  const updateSection = (
    idx: number,
    patch: Partial<SectionBlueprint>
  ) => {
    setSections((prev) =>
      prev.map((s, i) => (i === idx ? { ...s, ...patch } : s))
    );
  };

  const removeSection = (idx: number) => {
    if (sections.length <= 1) return;
    setSections((prev) => prev.filter((_, i) => i !== idx));
  };

  const applyPreset = (preset: "ut30" | "mid50" | "end60") => {
    if (preset === "ut30") {
      setExamName("Unit Test");
      setDurationMinutes(60);
      setTargetTotalMarks(30);
      setSections([
        {
          id: "sec-a",
          title: "Section A — Multiple Choice Questions",
          questionType: "MCQ",
          questionCount: 5,
          marksPerQuestion: 2,
        },
        {
          id: "sec-b",
          title: "Section B — Short Answer Questions",
          questionType: "Short Answer",
          questionCount: 4,
          marksPerQuestion: 5,
        },
      ]);
    } else if (preset === "mid50") {
      setExamName("Mid-Semester Examination");
      setDurationMinutes(120);
      setTargetTotalMarks(50);
      setSections([
        {
          id: "sec-a",
          title: "Section A — Multiple Choice Questions",
          questionType: "MCQ",
          questionCount: 5,
          marksPerQuestion: 2,
        },
        {
          id: "sec-b",
          title: "Section B — Short Answer Questions",
          questionType: "Short Answer",
          questionCount: 4,
          marksPerQuestion: 5,
        },
        {
          id: "sec-c",
          title: "Section C — Long Answer Questions",
          questionType: "Long Answer",
          questionCount: 2,
          marksPerQuestion: 10,
        },
      ]);
    } else {
      setExamName("End-Semester Examination");
      setDurationMinutes(150);
      setTargetTotalMarks(60);
      setSections([
        {
          id: "sec-a",
          title: "Section A — Multiple Choice Questions",
          questionType: "MCQ",
          questionCount: 6,
          marksPerQuestion: 1,
        },
        {
          id: "sec-b",
          title: "Section B — Short Answer Questions",
          questionType: "Short Answer",
          questionCount: 6,
          marksPerQuestion: 4,
        },
        {
          id: "sec-c",
          title: "Section C — Long / Analytical Questions",
          questionType: "Long Answer",
          questionCount: 3,
          marksPerQuestion: 10,
        },
      ]);
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (computedMarks !== targetTotalMarks) {
      setError(
        `Section marks total (${computedMarks}) does not match Target Total Marks (${targetTotalMarks}). Adjust sections or click "Sync Target Marks".`
      );
      return;
    }

    if (difficultySum !== 100) {
      setError(
        `Difficulty percentages must add up to 100% (currently ${difficultySum}%).`
      );
      return;
    }

    if (selectedDocIds.length === 0) {
      setError("Please select at least one processed Study Material for RAG grounding.");
      return;
    }

    const config: QuestionPaperConfig = {
      title: `${subject.trim()} — ${examName.trim()}`,
      subject: subject.trim(),
      subjectCode: subjectCode.trim() || undefined,
      examName: examName.trim(),
      institutionName: institutionName.trim(),
      department: department.trim() || undefined,
      className: className.trim() || undefined,
      examDate: examDate.trim() || undefined,
      setLabel: setLabel.trim() || "Set A",
      totalMarks: targetTotalMarks,
      durationMinutes,
      questionCount: computedQuestionCount,
      questionTypes: Array.from(new Set(sections.map((s) => s.questionType))),
      difficultyDistribution: {
        Easy: easyPct,
        Medium: mediumPct,
        Hard: hardPct,
      },
      bloomEnabled,
      bloomLevels: selectedBloom,
      units: selectedUnits,
      documentIds: selectedDocIds,
      sectionBlueprints: sections,
      additionalInstructions: additionalInstructions.trim(),
    };

    setGenerating(true);
    setGenStage("Retrieving relevant syllabus & lecture passages via RAG...");
    const t1 = setTimeout(
      () => setGenStage("Generating structured questions & marking guidance..."),
      1100
    );
    const t2 = setTimeout(
      () => setGenStage("Running marks & duplicate validation checks..."),
      2400
    );

    try {
      const res = await fetch("/api/papers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(config),
      });
      const data = await res.json();
      if (!res.ok || !data.paper) {
        setError(data.error || "Failed to generate question paper.");
        setGenerating(false);
        return;
      }
      router.push(`/papers/${data.paper.id}/workspace`);
    } catch {
      setError("Network error while generating question paper.");
      setGenerating(false);
    } finally {
      clearTimeout(t1);
      clearTimeout(t2);
    }
  };

  if (loadingInit) {
    return (
      <div className="mx-auto max-w-6xl px-6 py-10 text-sm text-slate-500">
        Loading generator configuration...
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#09245E]">
            Question Paper Generator
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Configure exam pattern, difficulty mix, and study materials
          </p>
        </div>

        <Link
          href="/flow"
          className="inline-flex items-center gap-1.5 rounded-full border border-[#1769F5]/25 bg-[#1769F5]/8 px-4 py-2 text-xs font-semibold text-[#1769F5] transition-all duration-200 hover:bg-[#1769F5] hover:text-white"
        >
          <Sparkles className="h-3.5 w-3.5" />
          Open Guided Flow
        </Link>
      </div>

      {needsGeminiKey && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200/80 bg-amber-50/90 px-4 py-3 text-xs text-amber-900">
          <span>
            <strong>Gemini API key not configured</strong> — add your key to unlock live Vector RAG.
          </span>
          <Link
            href="/settings"
            className="font-semibold text-[#1769F5] hover:underline"
          >
            Add in Settings →
          </Link>
        </div>
      )}

      <form onSubmit={handleGenerate} className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left 8 Columns */}
        <div className="space-y-6 lg:col-span-8">
          {/* 1. Exam Details */}
          <section className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-[0_8px_30px_rgb(9,36,94,0.04)] transition-all duration-300 hover:shadow-[0_12px_32px_rgb(23,105,245,0.07)]">
            <div className="flex items-center gap-2.5">
              <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-[#09245E] text-xs font-bold text-white">
                1
              </span>
              <h2 className="text-base font-bold text-[#09245E]">
                Subject &amp; Examination
              </h2>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Subject
                </label>
                <input
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="e.g. Computer Networks"
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 transition-all focus:border-[#1769F5] focus:bg-white focus:outline-hidden focus:ring-4 focus:ring-[#1769F5]/10"
                />
                {documents.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {Array.from(new Set(documents.map((d) => d.subject))).map(
                      (sub) => (
                        <button
                          key={sub}
                          type="button"
                          onClick={() => {
                            setSubject(sub);
                            const matching = documents.filter(
                              (d) => d.subject === sub
                            );
                            setSelectedDocIds(matching.map((d) => d.id));
                            setSelectedUnits(
                              Array.from(
                                new Set(matching.flatMap((d) => d.unitTags || []))
                              )
                            );
                          }}
                          className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-all duration-200 ${
                            subject === sub
                              ? "bg-[#1769F5] text-white shadow-xs"
                              : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                          }`}
                        >
                          {sub}
                        </button>
                      )
                    )}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Examination
                </label>
                <input
                  type="text"
                  required
                  value={examName}
                  onChange={(e) => setExamName(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 transition-all focus:border-[#1769F5] focus:bg-white focus:outline-hidden focus:ring-4 focus:ring-[#1769F5]/10"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Institution
                </label>
                <input
                  type="text"
                  required
                  value={institutionName}
                  onChange={(e) => setInstitutionName(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 transition-all focus:border-[#1769F5] focus:bg-white focus:outline-hidden focus:ring-4 focus:ring-[#1769F5]/10"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Set
                  </label>
                  <input
                    type="text"
                    value={setLabel}
                    onChange={(e) => setSetLabel(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2.5 text-sm text-slate-900 transition-all focus:border-[#1769F5] focus:bg-white focus:outline-hidden focus:ring-4 focus:ring-[#1769F5]/10"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Mins
                  </label>
                  <input
                    type="number"
                    min={15}
                    max={360}
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(Number(e.target.value))}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2.5 text-sm text-slate-900 transition-all focus:border-[#1769F5] focus:bg-white focus:outline-hidden focus:ring-4 focus:ring-[#1769F5]/10"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Marks
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={500}
                    value={targetTotalMarks}
                    onChange={(e) => setTargetTotalMarks(Number(e.target.value))}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2.5 text-sm text-slate-900 transition-all focus:border-[#1769F5] focus:bg-white focus:outline-hidden focus:ring-4 focus:ring-[#1769F5]/10"
                  />
                </div>
              </div>

              <div className="sm:col-span-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowOptionalMeta((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1769F5] transition hover:text-[#09245E]"
                >
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform duration-200 ${
                      showOptionalMeta ? "rotate-180" : ""
                    }`}
                  />
                  {showOptionalMeta
                    ? "Hide optional course details"
                    : "Course code, department & exam date (optional)"}
                </button>

                {showOptionalMeta && (
                  <div className="mt-3 grid grid-cols-1 gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 sm:grid-cols-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600">
                        Department
                      </label>
                      <input
                        type="text"
                        value={department}
                        onChange={(e) => setDepartment(e.target.value)}
                        placeholder="e.g. Computer Engineering"
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs transition focus:border-[#1769F5] focus:outline-hidden"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600">
                        Course Code
                      </label>
                      <input
                        type="text"
                        value={subjectCode}
                        onChange={(e) => setSubjectCode(e.target.value)}
                        placeholder="e.g. CS301"
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs transition focus:border-[#1769F5] focus:outline-hidden"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600">
                        Class / Semester
                      </label>
                      <input
                        type="text"
                        value={className}
                        onChange={(e) => setClassName(e.target.value)}
                        placeholder="e.g. TE / Sem V"
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs transition focus:border-[#1769F5] focus:outline-hidden"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600">
                        Exam Date
                      </label>
                      <input
                        type="text"
                        value={examDate}
                        onChange={(e) => setExamDate(e.target.value)}
                        placeholder="DD/MM/YYYY"
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs transition focus:border-[#1769F5] focus:outline-hidden"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* 2. Sections */}
          <section className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-[0_8px_30px_rgb(9,36,94,0.04)] transition-all duration-300 hover:shadow-[0_12px_32px_rgb(23,105,245,0.07)]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-[#09245E] text-xs font-bold text-white">
                  2
                </span>
                <h2 className="text-base font-bold text-[#09245E]">
                  Sections &amp; Marks
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => applyPreset("ut30")}
                  className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-[#1769F5]/10 hover:text-[#1769F5]"
                >
                  Unit Test (30m)
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset("mid50")}
                  className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-[#1769F5]/10 hover:text-[#1769F5]"
                >
                  Mid-Sem (50m)
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset("end60")}
                  className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-[#1769F5]/10 hover:text-[#1769F5]"
                >
                  End-Sem (60m)
                </button>
                <button
                  type="button"
                  onClick={addSection}
                  className="inline-flex items-center gap-1 rounded-full bg-[#09245E] px-3 py-1 text-[11px] font-semibold text-white transition hover:bg-[#1769F5]"
                >
                  <Plus className="h-3.5 w-3.5" /> Add
                </button>
              </div>
            </div>

            {computedMarks !== targetTotalMarks && (
              <div className="mt-3 flex items-center justify-between rounded-2xl bg-amber-50 px-3.5 py-2 text-xs text-amber-800">
                <span>
                  Section total is <strong>{computedMarks}</strong> marks (target {targetTotalMarks}).
                </span>
                <button
                  type="button"
                  onClick={() => setTargetTotalMarks(computedMarks)}
                  className="rounded-full bg-amber-900 px-3 py-1 text-[11px] font-semibold text-white hover:bg-amber-800"
                >
                  Sync Target to {computedMarks}
                </button>
              </div>
            )}

            <div className="mt-4 space-y-3">
              {sections.map((sec, idx) => (
                <div
                  key={sec.id}
                  className="grid grid-cols-1 items-end gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 transition-all duration-200 hover:border-blue-200 sm:grid-cols-12"
                >
                  <div className="sm:col-span-5">
                    <label className="block text-[11px] font-semibold text-slate-500">
                      Section Heading
                    </label>
                    <input
                      type="text"
                      value={sec.title}
                      onChange={(e) => updateSection(idx, { title: e.target.value })}
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus:border-[#1769F5] focus:outline-hidden"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-[11px] font-semibold text-slate-500">
                      Type
                    </label>
                    <select
                      value={sec.questionType}
                      onChange={(e) =>
                        updateSection(idx, {
                          questionType: e.target.value as QuestionType,
                        })
                      }
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#1769F5] focus:outline-hidden"
                    >
                      {QUESTION_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:col-span-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-500">
                        Questions
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={30}
                        value={sec.questionCount}
                        onChange={(e) =>
                          updateSection(idx, {
                            questionCount: Math.max(1, Number(e.target.value)),
                          })
                        }
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-center text-xs font-semibold text-slate-900 focus:border-[#1769F5] focus:outline-hidden"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-500">
                        Marks
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={50}
                        value={sec.marksPerQuestion}
                        onChange={(e) =>
                          updateSection(idx, {
                            marksPerQuestion: Math.max(1, Number(e.target.value)),
                          })
                        }
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-center text-xs font-semibold text-slate-900 focus:border-[#1769F5] focus:outline-hidden"
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 sm:col-span-1 sm:justify-end">
                    <span className="text-xs font-bold text-[#09245E] sm:hidden">
                      = {sec.questionCount * sec.marksPerQuestion}m
                    </span>
                    <button
                      type="button"
                      onClick={() => removeSection(idx)}
                      disabled={sections.length <= 1}
                      className="rounded-xl p-2 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30"
                      title="Remove section"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* 3. Difficulty & Bloom's */}
          <section className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-[0_8px_30px_rgb(9,36,94,0.04)] transition-all duration-300 hover:shadow-[0_12px_32px_rgb(23,105,245,0.07)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-[#09245E] text-xs font-bold text-white">
                  3
                </span>
                <h2 className="text-base font-bold text-[#09245E]">
                  Difficulty &amp; Bloom&apos;s Mix
                </h2>
              </div>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setEasyPct(30);
                    setMediumPct(50);
                    setHardPct(20);
                  }}
                  className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-[#1769F5]/10 hover:text-[#1769F5]"
                >
                  Balanced
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEasyPct(20);
                    setMediumPct(40);
                    setHardPct(40);
                  }}
                  className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-[#1769F5]/10 hover:text-[#1769F5]"
                >
                  Challenging
                </button>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-4">
              <div className="rounded-2xl border border-emerald-100 bg-emerald-50/40 p-3">
                <label className="block text-xs font-semibold text-emerald-700">
                  Easy (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={easyPct}
                  onChange={(e) => setEasyPct(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-emerald-200 bg-white px-3 py-2 text-center text-sm font-bold text-slate-900 focus:border-emerald-500 focus:outline-hidden"
                />
              </div>
              <div className="rounded-2xl border border-amber-100 bg-amber-50/40 p-3">
                <label className="block text-xs font-semibold text-amber-700">
                  Medium (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={mediumPct}
                  onChange={(e) => setMediumPct(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-amber-200 bg-white px-3 py-2 text-center text-sm font-bold text-slate-900 focus:border-amber-500 focus:outline-hidden"
                />
              </div>
              <div className="rounded-2xl border border-rose-100 bg-rose-50/40 p-3">
                <label className="block text-xs font-semibold text-rose-700">
                  Hard (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={hardPct}
                  onChange={(e) => setHardPct(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-rose-200 bg-white px-3 py-2 text-center text-sm font-bold text-slate-900 focus:border-rose-500 focus:outline-hidden"
                />
              </div>
            </div>

            {/* Smooth animated difficulty visual bar */}
            <div className="mt-3 flex h-2 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="bg-emerald-500 transition-all duration-300"
                style={{ width: `${Math.max(0, Math.min(100, easyPct))}%` }}
              />
              <div
                className="bg-amber-400 transition-all duration-300"
                style={{ width: `${Math.max(0, Math.min(100, mediumPct))}%` }}
              />
              <div
                className="bg-rose-500 transition-all duration-300"
                style={{ width: `${Math.max(0, Math.min(100, hardPct))}%` }}
              />
            </div>

            {difficultySum !== 100 && (
              <p className="mt-2 text-xs font-semibold text-rose-600">
                Total is {difficultySum}% (must equal 100%)
              </p>
            )}

            {/* Bloom's Taxonomy */}
            <div className="mt-5 border-t border-slate-100 pt-4">
              <label className="flex cursor-pointer items-center justify-between">
                <span className="text-xs font-semibold text-[#09245E]">
                  Bloom&apos;s Taxonomy Alignment
                </span>
                <input
                  type="checkbox"
                  checked={bloomEnabled}
                  onChange={(e) => setBloomEnabled(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 accent-[#1769F5]"
                />
              </label>

              {bloomEnabled && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {BLOOM_LEVELS.map((lvl) => {
                    const active = selectedBloom.includes(lvl);
                    return (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => toggleBloom(lvl)}
                        className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all duration-200 ${
                          active
                            ? "bg-[#1769F5] text-white shadow-xs"
                            : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                        }`}
                      >
                        {lvl}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* 4. Study Materials & Instructions */}
          <section className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-[0_8px_30px_rgb(9,36,94,0.04)] transition-all duration-300 hover:shadow-[0_12px_32px_rgb(23,105,245,0.07)]">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-[#09245E] text-xs font-bold text-white">
                  4
                </span>
                <h2 className="text-base font-bold text-[#09245E]">
                  Study Materials &amp; Topics
                </h2>
              </div>
              <Link
                href="/materials"
                className="text-xs font-semibold text-[#1769F5] hover:underline"
              >
                + Upload
              </Link>
            </div>

            {documents.length === 0 ? (
              <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800">
                No study materials uploaded yet.{" "}
                <Link href="/materials" className="font-bold underline">
                  Upload a PDF or DOCX
                </Link>
                .
              </div>
            ) : (
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {documents.map((doc) => {
                  const checked = selectedDocIds.includes(doc.id);
                  return (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => toggleDoc(doc.id)}
                      className={`flex items-center justify-between gap-3 rounded-2xl border p-3.5 text-left transition-all duration-200 ${
                        checked
                          ? "border-[#1769F5] bg-[#1769F5]/5 ring-2 ring-[#1769F5]/15"
                          : "border-slate-200 bg-slate-50/40 hover:bg-slate-50"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[#09245E]">
                          {doc.title}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {doc.subject} · {doc.chunkCount} chunks
                        </p>
                      </div>
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition ${
                          checked
                            ? "border-[#1769F5] bg-[#1769F5] text-white"
                            : "border-slate-300 bg-white"
                        }`}
                      >
                        {checked && <Check className="h-3 w-3" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Topics */}
            <div className="mt-5 border-t border-slate-100 pt-4">
              <label className="block text-xs font-semibold text-slate-700">
                Topics
              </label>
              <div className="mt-2 flex flex-wrap gap-2">
                {availableUnits.map((unit) => {
                  const active = selectedUnits.includes(unit);
                  return (
                    <button
                      key={unit}
                      type="button"
                      onClick={() => toggleUnit(unit)}
                      className={`rounded-full px-3 py-1 text-xs font-medium transition-all duration-200 ${
                        active
                          ? "bg-[#09245E] text-white shadow-xs"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                    >
                      {unit}
                    </button>
                  );
                })}
              </div>

              <div className="mt-3 flex gap-2">
                <input
                  type="text"
                  value={customUnit}
                  onChange={(e) => setCustomUnit(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addCustomUnit();
                    }
                  }}
                  placeholder="Add topic..."
                  className="flex-1 rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2 text-xs text-slate-900 focus:border-[#1769F5] focus:bg-white focus:outline-hidden"
                />
                <button
                  type="button"
                  onClick={addCustomUnit}
                  className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  Add
                </button>
              </div>
            </div>

            {/* AI Instructions */}
            <div className="mt-5">
              <label className="block text-xs font-semibold text-slate-700">
                AI Instructions (optional)
              </label>
              <textarea
                rows={2}
                value={additionalInstructions}
                onChange={(e) => setAdditionalInstructions(e.target.value)}
                placeholder="e.g., Include numericals, avoid rote definitions in Section C..."
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 transition focus:border-[#1769F5] focus:bg-white focus:outline-hidden"
              />
            </div>
          </section>
        </div>

        {/* Right 4 Columns: Sleek Summary */}
        <div className="lg:col-span-4">
          <div className="sticky top-6 overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-[0_12px_36px_rgb(9,36,94,0.08)]">
            <div className="bg-gradient-to-r from-[#09245E] to-[#1769F5] px-6 py-4 text-white">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-blue-200" />
                <h2 className="text-sm font-bold">Blueprint Summary</h2>
              </div>
            </div>

            <div className="space-y-4 p-6">
              <div className="space-y-2.5 rounded-2xl bg-slate-50 p-4 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Subject</span>
                  <span className="font-semibold text-[#09245E]">
                    {subject || "—"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Duration</span>
                  <span className="font-semibold text-slate-900">
                    {durationMinutes} mins
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Questions</span>
                  <span className="font-semibold text-slate-900">
                    {computedQuestionCount}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Marks</span>
                  <span
                    className={`font-bold ${
                      computedMarks === targetTotalMarks
                        ? "text-emerald-600"
                        : "text-rose-600"
                    }`}
                  >
                    {computedMarks} / {targetTotalMarks}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Sources</span>
                  <span className="inline-flex items-center gap-1 font-semibold text-slate-900">
                    <BookOpen className="h-3.5 w-3.5 text-[#1769F5]" />
                    {selectedDocIds.length} doc(s)
                  </span>
                </div>
              </div>

              <div className="space-y-1.5">
                {sections.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between rounded-xl border border-slate-100 px-3 py-2 text-xs"
                  >
                    <span className="truncate font-medium text-slate-600">
                      {s.questionType} ({s.questionCount} × {s.marksPerQuestion})
                    </span>
                    <span className="font-bold text-[#09245E]">
                      {s.questionCount * s.marksPerQuestion}m
                    </span>
                  </div>
                ))}
              </div>

              {computedMarks === targetTotalMarks && difficultySum === 100 ? (
                <div className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  Ready to generate
                </div>
              ) : (
                <div className="flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    Match section marks ({targetTotalMarks}) &amp; 100% difficulty.
                  </span>
                </div>
              )}

              {error && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={generating}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#1769F5] px-4 py-3.5 text-sm font-semibold text-white shadow-md shadow-[#1769F5]/25 transition-all duration-200 hover:-translate-y-0.5 hover:bg-blue-700 hover:shadow-lg hover:shadow-[#1769F5]/30 active:translate-y-0 disabled:opacity-60"
              >
                {generating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Generating...
                  </>
                ) : (
                  <>
                    <Wand2 className="h-4 w-4" />
                    Generate Question Paper
                  </>
                )}
              </button>

              {generating && (
                <p className="text-center text-xs font-medium text-[#1769F5]">
                  {genStage}
                </p>
              )}
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}
