"use client";

import React, { useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calendar,
  Check,
  Layers,
  Loader2,
  Plus,
  Sliders,
  Sparkles,
  Trash2,
  Wand2,
} from "lucide-react";
import {
  BloomLevel,
  QuestionPaperConfig,
  QuestionPaperRecord,
  QuestionType,
  SectionBlueprint,
  StudyDocument,
  TeacherProfile,
} from "@/lib/types";

interface FlowStepBlueprintProps {
  teacher: TeacherProfile | null;
  documents: StudyDocument[];
  onBackToMaterials: () => void;
  onGenerated: (paper: QuestionPaperRecord) => void;
  onSubStepSummary?: (pill: string) => void;
}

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

export function FlowStepBlueprint({
  teacher,
  documents,
  onBackToMaterials,
  onGenerated,
  onSubStepSummary,
}: FlowStepBlueprintProps) {
  const processedDocs = useMemo(
    () => documents.filter((d) => d.status === "Processed"),
    [documents]
  );

  const [microStep, setMicroStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [generating, setGenerating] = useState(false);
  const [genStage, setGenStage] = useState(
    "Retrieving relevant syllabus passages via Hybrid RAG..."
  );
  const [error, setError] = useState<string | null>(null);

  // Micro-step 1: Metadata
  const [subject, setSubject] = useState(processedDocs[0]?.subject || "");
  const [institutionName, setInstitutionName] = useState(
    teacher?.institution || ""
  );
  const [department, setDepartment] = useState(teacher?.department || "");
  const [subjectCode, setSubjectCode] = useState("");
  const [className, setClassName] = useState("");
  const [examName, setExamName] = useState("End-Semester Examination");
  const [examDate, setExamDate] = useState("");
  const [durationMinutes, setDurationMinutes] = useState(
    teacher?.preferences?.defaultDurationMinutes || 120
  );
  const [targetTotalMarks, setTargetTotalMarks] = useState(50);

  // Micro-step 2: Sections
  const [sections, setSections] = useState<SectionBlueprint[]>([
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

  // Micro-step 3: Difficulty & Bloom's
  const [easyPct, setEasyPct] = useState(30);
  const [mediumPct, setMediumPct] = useState(50);
  const [hardPct, setHardPct] = useState(20);
  const [bloomEnabled, setBloomEnabled] = useState(
    teacher?.preferences?.includeBloomByDefault ?? true
  );
  const [selectedBloom, setSelectedBloom] = useState<BloomLevel[]>([
    "Remember",
    "Understand",
    "Apply",
    "Analyze",
  ]);

  // Micro-step 4: RAG Knowledge Base & Topics
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>(() =>
    processedDocs.map((d) => d.id)
  );
  const availableUnits = useMemo(() => {
    const chosen = processedDocs.filter((d) => selectedDocIds.includes(d.id));
    return Array.from(new Set(chosen.flatMap((d) => d.unitTags || [])));
  }, [processedDocs, selectedDocIds]);

  const [selectedUnits, setSelectedUnits] = useState<string[]>(() =>
    Array.from(new Set(processedDocs.flatMap((d) => d.unitTags || [])))
  );
  const [customUnit, setCustomUnit] = useState("");

  // Micro-step 5: Additional AI Instructions
  const [additionalInstructions, setAdditionalInstructions] = useState(
    "Generate balanced, syllabus-grounded questions covering key definitions, conceptual comparisons, and problem-solving scenarios."
  );

  const computedSectionMarks = sections.reduce(
    (s, sec) => s + sec.questionCount * sec.marksPerQuestion,
    0
  );
  const computedQuestionCount = sections.reduce(
    (s, sec) => s + sec.questionCount,
    0
  );
  const difficultySum = easyPct + mediumPct + hardPct;

  const applySectionPreset = (preset: "ut30" | "mid50" | "end60") => {
    if (preset === "ut30") {
      setTargetTotalMarks(30);
      setDurationMinutes(60);
      setExamName("Unit Test");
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
      setTargetTotalMarks(50);
      setDurationMinutes(120);
      setExamName("Mid-Semester Examination");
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
      setTargetTotalMarks(60);
      setDurationMinutes(150);
      setExamName("End-Semester Examination");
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

  const addSection = () => {
    const letter = String.fromCharCode(65 + sections.length);
    setSections((prev) => [
      ...prev,
      {
        id: `sec-${letter.toLowerCase()}-${Date.now().toString(36)}`,
        title: `Section ${letter} — Short Answer Questions`,
        questionType: "Short Answer",
        questionCount: 2,
        marksPerQuestion: 5,
      },
    ]);
  };

  const updateSection = (idx: number, patch: Partial<SectionBlueprint>) => {
    setSections((prev) =>
      prev.map((s, i) => (i === idx ? { ...s, ...patch } : s))
    );
  };

  const toggleDoc = (docId: string) => {
    setSelectedDocIds((prev) =>
      prev.includes(docId)
        ? prev.filter((id) => id !== docId)
        : [...prev, docId]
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

  const handleGenerate = async () => {
    setError(null);
    if (!subject.trim()) {
      setError("Subject name is required.");
      setMicroStep(1);
      return;
    }
    if (sections.length === 0 || computedQuestionCount === 0) {
      setError("Add at least one section with 1+ question.");
      setMicroStep(2);
      return;
    }
    if (difficultySum !== 100) {
      setError(`Difficulty percentages must equal 100% (currently ${difficultySum}%).`);
      setMicroStep(3);
      return;
    }
    if (selectedDocIds.length === 0 && processedDocs.length > 0) {
      setError("Select at least one Study Material from your RAG library.");
      setMicroStep(4);
      return;
    }

    const finalMarks = computedSectionMarks;
    const config: QuestionPaperConfig = {
      title: `${subject.trim()} — ${examName.trim() || "Examination"}`,
      subject: subject.trim(),
      subjectCode: subjectCode.trim() || undefined,
      examName: examName.trim() || "Examination",
      institutionName: institutionName.trim() || teacher?.institution || "Academic Institution",
      department: department.trim() || teacher?.department || undefined,
      className: className.trim() || undefined,
      examDate: examDate.trim() || undefined,
      setLabel: "Set A",
      totalMarks: finalMarks,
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
    setGenStage("Retrieving top relevant syllabus chunks via Hybrid RAG...");
    const t1 = setTimeout(
      () => setGenStage("Crafting syllabus-grounded questions with Gemini AI..."),
      1800
    );
    const t2 = setTimeout(
      () => setGenStage("Checking marks balance & semantic duplicate similarity..."),
      4200
    );

    try {
      const res = await fetch("/api/papers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(config),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.paper) {
        setError(data.error || "Failed to generate question paper.");
        setGenerating(false);
        return;
      }
      onSubStepSummary?.(`${subject.trim()} · ${finalMarks} Marks`);
      onGenerated(data.paper as QuestionPaperRecord);
    } catch {
      setError("Network error while generating question paper.");
      setGenerating(false);
    } finally {
      clearTimeout(t1);
      clearTimeout(t2);
    }
  };

  if (generating) {
    return (
      <div className="mx-auto w-full max-w-md text-center animate-in fade-in duration-300">
        <div className="rounded-3xl border border-white/15 bg-white/10 p-8 backdrop-blur-xl shadow-2xl">
          <div className="relative mx-auto flex h-24 w-24 items-center justify-center">
            <span className="absolute inset-0 animate-ping rounded-full bg-[#1769F5]/30" />
            <span className="absolute inset-2 animate-pulse rounded-full bg-[#1769F5]/20 ring-1 ring-[#1769F5]/50" />
            <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl bg-[#1769F5] text-white shadow-lg shadow-[#1769F5]/40">
              <Wand2 className="h-8 w-8 animate-pulse" />
            </div>
          </div>

          <h3 className="mt-6 text-lg font-bold text-white">
            Crafting Your Question Paper
          </h3>
          <p className="mt-2 text-xs font-medium text-blue-200">{genStage}</p>

          <div className="mt-6 flex items-center justify-center gap-2 text-[11px] text-blue-200/80">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-300" />
            <span>
              {computedQuestionCount} questions · {computedSectionMarks} marks ·{" "}
              {selectedDocIds.length} source doc(s)
            </span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`mx-auto w-full transition-all duration-300 animate-in fade-in ${
        microStep === 2 ? "max-w-3xl" : "max-w-2xl"
      }`}
    >
      {/* Header + Mini Blueprint Progress */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-300">
            Step 2.{microStep} · Configure Blueprint
          </p>
          <h2 className="text-xl font-bold text-white sm:text-2xl">
            {microStep === 1 && "Course & Examination Metadata"}
            {microStep === 2 && "Design Question Paper Sections"}
            {microStep === 3 && "Difficulty Mix & Bloom's Taxonomy"}
            {microStep === 4 && "Select RAG Knowledge Base & Topics"}
            {microStep === 5 && "Additional AI Instructions"}
          </h2>
        </div>

        <div className="flex items-center gap-1.5">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setMicroStep(n as 1 | 2 | 3 | 4 | 5)}
              className={`h-2 rounded-full transition-all ${
                microStep === n
                  ? "w-7 bg-[#1769F5]"
                  : microStep > n
                    ? "w-2.5 bg-blue-300"
                    : "w-2.5 bg-white/20"
              }`}
              title={`Blueprint step ${n}`}
            />
          ))}
        </div>
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-rose-400/40 bg-rose-500/15 px-4 py-2.5 text-xs text-rose-200">
          {error}
        </div>
      )}

      <div className="rounded-2xl border border-white/15 bg-white/8 p-6 backdrop-blur-xl shadow-2xl">
        {/* --- MICRO-STEP 1: METADATA --- */}
        {microStep === 1 && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-blue-100">
                  Subject Name *
                </label>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="e.g., Computer Networks"
                  className="mt-1 w-full rounded-xl border border-white/15 bg-[#04102b]/80 px-3 py-2 text-sm text-white placeholder:text-blue-200/40 focus:border-[#1769F5] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-blue-100">
                  Institution Name *
                </label>
                <input
                  type="text"
                  value={institutionName}
                  onChange={(e) => setInstitutionName(e.target.value)}
                  placeholder="e.g., Institute of Engineering"
                  className="mt-1 w-full rounded-xl border border-white/15 bg-[#04102b]/80 px-3 py-2 text-sm text-white placeholder:text-blue-200/40 focus:border-[#1769F5] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-blue-100">
                  Course Code
                </label>
                <input
                  type="text"
                  value={subjectCode}
                  onChange={(e) => setSubjectCode(e.target.value)}
                  placeholder="e.g., CS301 / 317521"
                  className="mt-1 w-full rounded-xl border border-white/15 bg-[#04102b]/80 px-3 py-2 text-sm text-white placeholder:text-blue-200/40 focus:border-[#1769F5] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-blue-100">
                  Department
                </label>
                <input
                  type="text"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  placeholder="e.g., Computer Engineering"
                  className="mt-1 w-full rounded-xl border border-white/15 bg-[#04102b]/80 px-3 py-2 text-sm text-white placeholder:text-blue-200/40 focus:border-[#1769F5] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-blue-100">
                  Class / Semester
                </label>
                <input
                  type="text"
                  value={className}
                  onChange={(e) => setClassName(e.target.value)}
                  placeholder="e.g., TE / Sem V"
                  className="mt-1 w-full rounded-xl border border-white/15 bg-[#04102b]/80 px-3 py-2 text-sm text-white placeholder:text-blue-200/40 focus:border-[#1769F5] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-blue-100">
                  Exam Date
                </label>
                <div className="relative mt-1">
                  <Calendar className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-blue-300/60" />
                  <input
                    type="text"
                    value={examDate}
                    onChange={(e) => setExamDate(e.target.value)}
                    placeholder="e.g., 10/12/2026"
                    className="w-full rounded-xl border border-white/15 bg-[#04102b]/80 py-2 pl-8 pr-3 text-sm text-white placeholder:text-blue-200/40 focus:border-[#1769F5] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-blue-100">
                  Duration (Minutes)
                </label>
                <input
                  type="number"
                  min={15}
                  max={360}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Number(e.target.value) || 60)}
                  className="mt-1 w-full rounded-xl border border-white/15 bg-[#04102b]/80 px-3 py-2 text-sm text-white focus:border-[#1769F5] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-blue-100">
                  Target Total Marks
                </label>
                <input
                  type="number"
                  min={5}
                  max={200}
                  value={targetTotalMarks}
                  onChange={(e) => setTargetTotalMarks(Number(e.target.value) || 30)}
                  className="mt-1 w-full rounded-xl border border-white/15 bg-[#04102b]/80 px-3 py-2 text-sm text-white focus:border-[#1769F5] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-white/10 pt-4">
              <button
                type="button"
                onClick={onBackToMaterials}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-200 hover:text-white"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Back to Materials
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!subject.trim()) {
                    setError("Please enter the Subject Name.");
                    return;
                  }
                  setError(null);
                  onSubStepSummary?.(subject.trim());
                  setMicroStep(2);
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-[#1769F5] px-5 py-2.5 text-xs font-semibold text-white shadow-lg shadow-[#1769F5]/30 hover:bg-blue-500"
              >
                Next: Sections <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* --- MICRO-STEP 2: SECTIONS --- */}
        {microStep === 2 && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-blue-200/80">
                  Quick Presets:
                </span>
                <button
                  type="button"
                  onClick={() => applySectionPreset("ut30")}
                  className="rounded-lg border border-white/15 bg-white/10 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#1769F5]/40"
                >
                  Unit Test (30m)
                </button>
                <button
                  type="button"
                  onClick={() => applySectionPreset("mid50")}
                  className="rounded-lg border border-white/15 bg-white/10 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#1769F5]/40"
                >
                  Mid-Sem (50m)
                </button>
                <button
                  type="button"
                  onClick={() => applySectionPreset("end60")}
                  className="rounded-lg border border-white/15 bg-white/10 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#1769F5]/40"
                >
                  End-Sem (60m)
                </button>
              </div>

              <span className="rounded-full bg-[#1769F5]/25 px-3 py-1 text-xs font-bold text-blue-200 ring-1 ring-[#1769F5]/40">
                {computedQuestionCount} Qs · {computedSectionMarks} Marks
              </span>
            </div>

            <div className="max-h-[42vh] space-y-3 overflow-y-auto pr-1">
              {sections.map((sec, idx) => (
                <div
                  key={sec.id}
                  className="space-y-2.5 rounded-xl border border-white/15 bg-[#04102b]/75 p-3.5"
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={sec.title}
                      onChange={(e) => updateSection(idx, { title: e.target.value })}
                      placeholder="Section title"
                      className="min-w-0 flex-1 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-white focus:border-[#1769F5] focus:outline-none"
                    />
                    <span className="shrink-0 rounded-md bg-[#1769F5]/20 px-2 py-1 text-[11px] font-bold text-blue-200">
                      = {sec.questionCount * sec.marksPerQuestion}m
                    </span>
                    <button
                      type="button"
                      disabled={sections.length <= 1}
                      onClick={() =>
                        setSections((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="shrink-0 rounded-lg p-1.5 text-rose-300 hover:bg-rose-500/15 hover:text-rose-200 disabled:opacity-30"
                      title="Remove section"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <div className="min-w-[140px] flex-1">
                      <label className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-blue-200/70">
                        Type
                      </label>
                      <select
                        value={sec.questionType}
                        onChange={(e) =>
                          updateSection(idx, {
                            questionType: e.target.value as QuestionType,
                          })
                        }
                        className="w-full rounded-lg border border-white/15 bg-[#09245E] px-2.5 py-1.5 text-xs text-white focus:border-[#1769F5] focus:outline-none"
                      >
                        {QUESTION_TYPES.map((qt) => (
                          <option key={qt} value={qt}>
                            {qt}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="w-28">
                      <label className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-blue-200/70">
                        Questions
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={30}
                        value={sec.questionCount}
                        onChange={(e) =>
                          updateSection(idx, {
                            questionCount: Math.max(1, Number(e.target.value) || 1),
                          })
                        }
                        className="w-full rounded-lg border border-white/15 bg-white/10 px-2.5 py-1.5 text-center text-xs font-bold text-white focus:border-[#1769F5] focus:outline-none"
                      />
                    </div>

                    <div className="w-28">
                      <label className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-blue-200/70">
                        Marks Each
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={50}
                        value={sec.marksPerQuestion}
                        onChange={(e) =>
                          updateSection(idx, {
                            marksPerQuestion: Math.max(1, Number(e.target.value) || 1),
                          })
                        }
                        className="w-full rounded-lg border border-white/15 bg-white/10 px-2.5 py-1.5 text-center text-xs font-bold text-white focus:border-[#1769F5] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={addSection}
              className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-white/25 px-3 py-1.5 text-xs font-semibold text-blue-200 hover:border-white/50 hover:text-white"
            >
              <Plus className="h-3.5 w-3.5" /> Add Section
            </button>

            <div className="flex items-center justify-between border-t border-white/10 pt-4">
              <button
                type="button"
                onClick={() => setMicroStep(1)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-200 hover:text-white"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Back
              </button>
              <button
                type="button"
                onClick={() => {
                  setTargetTotalMarks(computedSectionMarks);
                  setMicroStep(3);
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-[#1769F5] px-5 py-2.5 text-xs font-semibold text-white shadow-lg shadow-[#1769F5]/30 hover:bg-blue-500"
              >
                Next: Difficulty &amp; Bloom&apos;s <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* --- MICRO-STEP 3: DIFFICULTY & BLOOMS --- */}
        {microStep === 3 && (
          <div className="space-y-5">
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-blue-100">
                  <Sliders className="h-3.5 w-3.5 text-blue-300" />
                  Difficulty Distribution (%)
                </span>
                <span
                  className={`text-xs font-bold ${
                    difficultySum === 100 ? "text-emerald-300" : "text-rose-300"
                  }`}
                >
                  Total: {difficultySum}%
                </span>
              </div>

              <div className="grid grid-cols-3 gap-3">
                {[
                  {
                    label: "Easy %",
                    val: easyPct,
                    set: setEasyPct,
                    color: "text-emerald-300",
                  },
                  {
                    label: "Medium %",
                    val: mediumPct,
                    set: setMediumPct,
                    color: "text-amber-300",
                  },
                  {
                    label: "Hard %",
                    val: hardPct,
                    set: setHardPct,
                    color: "text-rose-300",
                  },
                ].map((d) => (
                  <div
                    key={d.label}
                    className="rounded-xl border border-white/15 bg-[#04102b]/75 p-3 text-center"
                  >
                    <label className={`block text-[11px] font-bold ${d.color}`}>
                      {d.label}
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={d.val}
                      onChange={(e) => d.set(Number(e.target.value) || 0)}
                      className="mt-1.5 w-full rounded-lg border border-white/15 bg-white/5 px-2 py-1.5 text-center text-base font-bold text-white"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-white/15 bg-[#04102b]/60 p-4">
              <label className="flex cursor-pointer items-center justify-between">
                <span className="text-xs font-semibold text-white">
                  Enable Bloom&apos;s Taxonomy Mapping (BL1–BL6)
                </span>
                <input
                  type="checkbox"
                  checked={bloomEnabled}
                  onChange={(e) => setBloomEnabled(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#1769F5]"
                />
              </label>

              {bloomEnabled && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {BLOOM_LEVELS.map((level) => {
                    const active = selectedBloom.includes(level);
                    return (
                      <button
                        key={level}
                        type="button"
                        onClick={() =>
                          setSelectedBloom((prev) =>
                            active
                              ? prev.filter((l) => l !== level)
                              : [...prev, level]
                          )
                        }
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                          active
                            ? "bg-[#1769F5] text-white"
                            : "border border-white/15 bg-white/5 text-blue-200 hover:bg-white/10"
                        }`}
                      >
                        {level}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-white/10 pt-4">
              <button
                type="button"
                onClick={() => setMicroStep(2)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-200 hover:text-white"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Back
              </button>
              <button
                type="button"
                onClick={() => {
                  if (difficultySum !== 100) {
                    setError("Difficulty percentages must add up to 100%.");
                    return;
                  }
                  setError(null);
                  setMicroStep(4);
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-[#1769F5] px-5 py-2.5 text-xs font-semibold text-white shadow-lg shadow-[#1769F5]/30 hover:bg-blue-500"
              >
                Next: RAG Sources &amp; Topics <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* --- MICRO-STEP 4: RAG KNOWLEDGE BASE & TOPICS --- */}
        {microStep === 4 && (
          <div className="space-y-4">
            <div>
              <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-blue-100">
                <BookOpen className="h-3.5 w-3.5 text-blue-300" />
                Choose RAG Knowledge Base Documents
              </p>
              <div className="max-h-[22vh] space-y-2 overflow-y-auto pr-1">
                {processedDocs.map((doc) => {
                  const active = selectedDocIds.includes(doc.id);
                  return (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => toggleDoc(doc.id)}
                      className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition ${
                        active
                          ? "border-[#1769F5] bg-[#1769F5]/20 text-white"
                          : "border-white/15 bg-[#04102b]/60 text-blue-200/80 hover:bg-white/10"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold">{doc.title}</p>
                        <p className="text-[11px] opacity-75">
                          {doc.subject} · {doc.chunkCount} chunks
                        </p>
                      </div>
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                          active
                            ? "border-[#1769F5] bg-[#1769F5] text-white"
                            : "border-white/25"
                        }`}
                      >
                        {active && <Check className="h-3.5 w-3.5" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-blue-100">
                <Layers className="h-3.5 w-3.5 text-blue-300" />
                Units / Topics to Cover
              </p>
              <div className="flex flex-wrap gap-1.5">
                {Array.from(new Set([...availableUnits, ...selectedUnits])).map(
                  (u) => {
                    const active = selectedUnits.includes(u);
                    return (
                      <button
                        key={u}
                        type="button"
                        onClick={() => toggleUnit(u)}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                          active
                            ? "bg-[#1769F5] text-white"
                            : "border border-white/15 bg-white/5 text-blue-200 hover:bg-white/10"
                        }`}
                      >
                        {u}
                      </button>
                    );
                  }
                )}
              </div>

              <div className="mt-2.5 flex gap-2">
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
                  placeholder="Add custom unit or topic (e.g., TCP Congestion Control)"
                  className="flex-1 rounded-xl border border-white/15 bg-[#04102b]/80 px-3 py-2 text-xs text-white placeholder:text-blue-200/40 focus:border-[#1769F5] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={addCustomUnit}
                  className="rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-xs font-semibold text-white hover:bg-white/20"
                >
                  Add
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-white/10 pt-4">
              <button
                type="button"
                onClick={() => setMicroStep(3)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-200 hover:text-white"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Back
              </button>
              <button
                type="button"
                onClick={() => setMicroStep(5)}
                className="inline-flex items-center gap-2 rounded-xl bg-[#1769F5] px-5 py-2.5 text-xs font-semibold text-white shadow-lg shadow-[#1769F5]/30 hover:bg-blue-500"
              >
                Next: AI Instructions <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* --- MICRO-STEP 5: ADDITIONAL INSTRUCTIONS & GENERATE --- */}
        {microStep === 5 && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-1.5">
              {[
                "Include practical numericals & worked examples",
                "Focus on conceptual comparisons & trade-offs",
                "Add diagram-based descriptive questions",
              ].map((tip) => (
                <button
                  key={tip}
                  type="button"
                  onClick={() =>
                    setAdditionalInstructions((prev) =>
                      prev.includes(tip) ? prev : `${prev.trim()} ${tip}.`.trim()
                    )
                  }
                  className="rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] font-medium text-blue-100 hover:bg-[#1769F5]/30"
                >
                  + {tip}
                </button>
              ))}
            </div>

            <textarea
              rows={4}
              value={additionalInstructions}
              onChange={(e) => setAdditionalInstructions(e.target.value)}
              placeholder="Any specific emphasis, excluded topics, or formatting guidance for Gemini..."
              className="w-full rounded-xl border border-white/15 bg-[#04102b]/80 p-3.5 text-sm text-white placeholder:text-blue-200/40 focus:border-[#1769F5] focus:outline-none"
            />

            <div className="rounded-xl border border-white/10 bg-[#04102b]/60 p-3.5 text-xs text-blue-100/90">
              <strong className="text-white">Ready to Generate:</strong> {subject} ·{" "}
              {computedQuestionCount} questions · {computedSectionMarks} marks ·{" "}
              {selectedDocIds.length} RAG document(s)
            </div>

            <div className="flex items-center justify-between border-t border-white/10 pt-4">
              <button
                type="button"
                onClick={() => setMicroStep(4)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-200 hover:text-white"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Back
              </button>

              <button
                type="button"
                onClick={handleGenerate}
                className="inline-flex items-center gap-2 rounded-xl bg-[#1769F5] px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-[#1769F5]/40 transition hover:bg-blue-500"
              >
                <Sparkles className="h-4 w-4" />
                Generate Question Paper
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
