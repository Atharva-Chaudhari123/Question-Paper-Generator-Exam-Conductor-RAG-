"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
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
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [subjectCode, setSubjectCode] = useState("");
  const [examName, setExamName] = useState("Mid-Semester Examination 2026");
  const [institutionName, setInstitutionName] = useState(
    "National Institute of Technology"
  );
  const [department, setDepartment] = useState("");
  const [className, setClassName] = useState("TE");
  const [semester, setSemester] = useState("Semester – 1");
  const [academicYear, setAcademicYear] = useState("2026–27");
  const [examDate, setExamDate] = useState("");
  const [diNo, setDiNo] = useState("");
  const [showInstitutionalMeta, setShowInstitutionalMeta] = useState(false);
  const [academicTerm] = useState("2026–27");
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
  const [additionalInstructions, setAdditionalInstructions] = useState(
    "Ensure balanced conceptual and problem-solving coverage grounded in the selected syllabus units."
  );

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
      title: title.trim() || `${subject} — ${examName}`,
      subject: subject.trim(),
      subjectCode: subjectCode.trim(),
      examName: examName.trim(),
      institutionName: institutionName.trim(),
      department: department.trim(),
      className: className.trim(),
      semester: semester.trim(),
      academicYear: academicYear.trim(),
      examDate: examDate.trim(),
      diNo: diNo.trim(),
      academicTerm: academicTerm.trim(),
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
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Question Paper Generator
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Configure examination structure, difficulty balance, Bloom&apos;s alignment,
          and RAG source documents to generate a structured draft.
        </p>
        {needsGeminiKey && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
            <span>
              <strong>Gemini API key not set:</strong> Add your personal Gemini API key
              to enable live Vector RAG &amp; Gemini question generation.
            </span>
            <Link
              href="/settings"
              className="font-semibold text-blue-700 underline hover:text-blue-800"
            >
              Add API Key in Profile &amp; Settings →
            </Link>
          </div>
        )}
      </div>

      <form onSubmit={handleGenerate} className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left 8 Columns: Configuration */}
        <div className="space-y-6 lg:col-span-8">
          {/* 1. Exam Details */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <h2 className="text-base font-bold text-slate-900">
              1. Examination &amp; Subject Details
            </h2>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Paper Title (optional — auto-generated from subject &amp; exam if blank)
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Computer Networks Mid-Semester Examination (Set A)"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Subject Name
                </label>
                <input
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="e.g. Computer Networks, Data Structures, Physics"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-hidden"
                />
                {documents.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1">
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
                          className={`rounded-md px-2 py-0.5 text-[10px] font-semibold transition ${
                            subject === sub
                              ? "bg-blue-600 text-white"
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
                  Examination Name
                </label>
                <input
                  type="text"
                  required
                  value={examName}
                  onChange={(e) => setExamName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Institution Name
                </label>
                <input
                  type="text"
                  required
                  value={institutionName}
                  onChange={(e) => setInstitutionName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-hidden"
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
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Duration (min)
                  </label>
                  <input
                    type="number"
                    min={15}
                    max={360}
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Total Marks
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={500}
                    value={targetTotalMarks}
                    onChange={(e) => setTargetTotalMarks(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm text-slate-900"
                  />
                </div>
              </div>

              {/* Optional Institutional Grid Fields */}
              <div className="sm:col-span-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setShowInstitutionalMeta(!showInstitutionalMeta)}
                  className="text-xs font-semibold text-blue-600 hover:underline"
                >
                  {showInstitutionalMeta
                    ? "− Hide Institutional Header Fields (Department, Course Code, Class, DI No.)"
                    : "+ Customize Institutional Header Fields (Department, Course Code, Class, DI No.)"}
                </button>

                {showInstitutionalMeta && (
                  <div className="mt-3 grid grid-cols-1 gap-3 rounded-xl bg-slate-50 p-3.5 sm:grid-cols-3">
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-600">
                        Department
                      </label>
                      <input
                        type="text"
                        value={department}
                        onChange={(e) => setDepartment(e.target.value)}
                        placeholder="e.g. Department of Artificial Intelligence & Data Science"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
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
                        placeholder="e.g. 317521"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600">
                        Class
                      </label>
                      <input
                        type="text"
                        value={className}
                        onChange={(e) => setClassName(e.target.value)}
                        placeholder="e.g. TE / B.Tech V"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600">
                        Academic Year
                      </label>
                      <input
                        type="text"
                        value={academicYear}
                        onChange={(e) => setAcademicYear(e.target.value)}
                        placeholder="e.g. 2026–27"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600">
                        Semester
                      </label>
                      <input
                        type="text"
                        value={semester}
                        onChange={(e) => setSemester(e.target.value)}
                        placeholder="e.g. Semester – 1"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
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
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-600">
                        DI No. (optional)
                      </label>
                      <input
                        type="text"
                        value={diNo}
                        onChange={(e) => setDiNo(e.target.value)}
                        placeholder="e.g. ACAD/DI/13"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* 2. Section & Marks Blueprint */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  2. Sections, Question Types &amp; Marks Distribution
                </h2>
                <p className="text-xs text-slate-500">
                  Define exact section structure. Computed total:{" "}
                  <strong className="text-slate-900">{computedMarks} Marks</strong> (
                  {computedQuestionCount} questions)
                </p>
              </div>
              <div className="flex items-center gap-2">
                {computedMarks !== targetTotalMarks && (
                  <button
                    type="button"
                    onClick={() => setTargetTotalMarks(computedMarks)}
                    className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 ring-1 ring-amber-300 hover:bg-amber-100"
                  >
                    Sync Target to {computedMarks}
                  </button>
                )}
                <button
                  type="button"
                  onClick={addSection}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Section
                </button>
              </div>
            </div>

            <div className="mt-4 space-y-3">
              {sections.map((sec, idx) => (
                <div
                  key={sec.id}
                  className="grid grid-cols-1 items-end gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 sm:grid-cols-12"
                >
                  <div className="sm:col-span-5">
                    <label className="block text-[11px] font-semibold text-slate-600">
                      Section Heading
                    </label>
                    <input
                      type="text"
                      value={sec.title}
                      onChange={(e) => updateSection(idx, { title: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-[11px] font-semibold text-slate-600">
                      Question Type
                    </label>
                    <select
                      value={sec.questionType}
                      onChange={(e) =>
                        updateSection(idx, {
                          questionType: e.target.value as QuestionType,
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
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
                      <label className="block text-[11px] font-semibold text-slate-600">
                        Count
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
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600">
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
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 sm:col-span-1 sm:justify-end">
                    <span className="text-xs font-bold text-slate-700 sm:hidden">
                      = {sec.questionCount * sec.marksPerQuestion}m
                    </span>
                    <button
                      type="button"
                      onClick={() => removeSection(idx)}
                      disabled={sections.length <= 1}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30"
                      title="Remove section"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* 3. Difficulty & Bloom's Taxonomy */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900">
                3. Difficulty Distribution &amp; Bloom&apos;s Taxonomy
              </h2>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setEasyPct(30);
                    setMediumPct(50);
                    setHardPct(20);
                  }}
                  className="rounded-md bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-200"
                >
                  Balanced (30/50/20)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEasyPct(20);
                    setMediumPct(40);
                    setHardPct(40);
                  }}
                  className="rounded-md bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-200"
                >
                  Rigorous (20/40/40)
                </button>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-emerald-700">
                  Easy (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={easyPct}
                  onChange={(e) => setEasyPct(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-amber-700">
                  Medium (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={mediumPct}
                  onChange={(e) => setMediumPct(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-rose-700">
                  Hard (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={hardPct}
                  onChange={(e) => setHardPct(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>
            </div>
            <p
              className={`mt-2 text-xs font-medium ${
                difficultySum === 100 ? "text-emerald-600" : "text-rose-600"
              }`}
            >
              Total allocation: {difficultySum}%{" "}
              {difficultySum === 100 ? "✓" : "(must equal 100%)"}
            </p>

            {/* Bloom's Taxonomy */}
            <div className="mt-5 border-t border-slate-100 pt-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-slate-800">
                    Align with Bloom&apos;s Taxonomy (Optional)
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Tag and shape questions across cognitive levels
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={bloomEnabled}
                  onChange={(e) => setBloomEnabled(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600"
                />
              </div>

              {bloomEnabled && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {BLOOM_LEVELS.map((lvl) => {
                    const active = selectedBloom.includes(lvl);
                    return (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => toggleBloom(lvl)}
                        className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                          active
                            ? "bg-blue-600 text-white shadow-xs"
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

          {/* 4. Study Materials & Units */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  4. RAG Knowledge Sources &amp; Syllabus Units
                </h2>
                <p className="text-xs text-slate-500">
                  Select processed study materials to ground AI generation
                </p>
              </div>
              <Link
                href="/materials"
                className="text-xs font-semibold text-blue-600 hover:underline"
              >
                + Upload more
              </Link>
            </div>

            {documents.length === 0 ? (
              <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800">
                No processed study materials found. Please{" "}
                <Link href="/materials" className="font-bold underline">
                  upload a PDF or DOCX
                </Link>{" "}
                first.
              </div>
            ) : (
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {documents.map((doc) => {
                  const checked = selectedDocIds.includes(doc.id);
                  return (
                    <label
                      key={doc.id}
                      className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition ${
                        checked
                          ? "border-blue-500 bg-blue-50/40 ring-1 ring-blue-500/20"
                          : "border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleDoc(doc.id)}
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-slate-900">
                          {doc.title}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {doc.fileType} · {doc.chunkCount} chunks · {doc.subject}
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}

            {/* Units */}
            <div className="mt-5 border-t border-slate-100 pt-4">
              <label className="block text-xs font-semibold text-slate-700">
                Units / Topics to Cover
              </label>
              <div className="mt-2 flex flex-wrap gap-2">
                {availableUnits.map((unit) => {
                  const active = selectedUnits.includes(unit);
                  return (
                    <button
                      key={unit}
                      type="button"
                      onClick={() => toggleUnit(unit)}
                      className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                        active
                          ? "bg-slate-900 text-white"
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
                  placeholder="Add custom topic or unit..."
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900"
                />
                <button
                  type="button"
                  onClick={addCustomUnit}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  Add Topic
                </button>
              </div>
            </div>

            {/* Additional instructions */}
            <div className="mt-5">
              <label className="block text-xs font-semibold text-slate-700">
                Additional Instructions for AI
              </label>
              <textarea
                rows={3}
                value={additionalInstructions}
                onChange={(e) => setAdditionalInstructions(e.target.value)}
                placeholder="e.g., Include one numerical problem, avoid rote definitions in Section C..."
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-hidden"
              />
            </div>
          </section>
        </div>

        {/* Right 4 Columns: Live Blueprint Summary & Generate CTA */}
        <div className="lg:col-span-4">
          <div className="sticky top-6 space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-blue-600" />
              <h2 className="text-base font-bold text-slate-900">
                Paper Blueprint Summary
              </h2>
            </div>

            <div className="space-y-2.5 rounded-xl bg-slate-50 p-4 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Subject</span>
                <span className="font-semibold text-slate-900">{subject || "—"}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Duration</span>
                <span className="font-semibold text-slate-900">
                  {durationMinutes} mins
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Total Questions</span>
                <span className="font-semibold text-slate-900">
                  {computedQuestionCount}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Computed Marks</span>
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
                <span className="text-slate-500">Selected Sources</span>
                <span className="inline-flex items-center gap-1 font-semibold text-slate-900">
                  <BookOpen className="h-3.5 w-3.5 text-blue-600" />
                  {selectedDocIds.length} doc(s)
                </span>
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-slate-700">Sections</p>
              {sections.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2 text-xs"
                >
                  <span className="truncate font-medium text-slate-700">
                    {s.questionType} ({s.questionCount} × {s.marksPerQuestion})
                  </span>
                  <span className="font-bold text-slate-900">
                    {s.questionCount * s.marksPerQuestion}m
                  </span>
                </div>
              ))}
            </div>

            {computedMarks === targetTotalMarks && difficultySum === 100 ? (
              <div className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                Blueprint marks &amp; difficulty rules are valid.
              </div>
            ) : (
              <div className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Ensure section marks equal {targetTotalMarks} and difficulty sums
                  to 100%.
                </span>
              </div>
            )}

            {error && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={generating}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-60"
            >
              {generating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Generating Paper...
                </>
              ) : (
                <>
                  <Wand2 className="h-4 w-4" />
                  Generate Question Paper
                </>
              )}
            </button>

            {generating && (
              <p className="text-center text-xs font-medium text-blue-700">
                {genStage}
              </p>
            )}
          </div>
        </div>
      </form>
    </div>
  );
}
