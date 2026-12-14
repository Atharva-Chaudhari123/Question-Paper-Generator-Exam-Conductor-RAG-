import crypto from "node:crypto";
import {
  formatGeminiError,
  generateStructuredJSON,
  getGeminiEmbeddingModel,
  hasGeminiKey,
} from "./gemini";
import { rankChunksForQuery, retrieveChunksForBlueprint } from "./rag";
import {
  BloomLevel,
  ChatMessageRecord,
  DifficultyLevel,
  DocumentChunk,
  PaperSection,
  QuestionItem,
  QuestionPaperConfig,
  QuestionPaperContent,
  QuestionSourceRef,
  QuestionType,
  RetrievedChunk,
} from "./types";

function uid(prefix = "q"): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

export function inferCourseOutcome(unitOrTopic: string, idx = 0): string {
  const match = unitOrTopic?.match(/(?:unit|module|chapter|co)\s*[-:]?\s*([1-6])/i);
  if (match) return `CO${match[1]}`;
  return `CO${(idx % 4) + 1}`;
}

export function inferProgramOutcomes(bloomLevel: BloomLevel): string {
  switch (bloomLevel) {
    case "Remember":
    case "Understand":
      return "PO1";
    case "Apply":
      return "PO1, PO2";
    case "Analyze":
      return "PO2, PO4";
    case "Evaluate":
    case "Create":
      return "PO2, PO3";
    default:
      return "PO1";
  }
}

function buildPaperHeader(config: QuestionPaperConfig): QuestionPaperContent["header"] {
  const todayFormatted = new Date().toLocaleDateString("en-GB");
  return {
    institutionName: config.institutionName,
    institutionShortName: config.institutionShortName,
    organizationName: config.organizationName,
    department: config.department,
    examName: config.examName,
    subject: config.subject,
    subjectCode: config.subjectCode,
    className: config.className,
    semester: config.semester,
    academicYear: config.academicYear || config.academicTerm,
    examDate: config.examDate,
    preparationDate: todayFormatted,
    diNo: config.diNo,
    revision: config.revision,
    setLabel: config.setLabel,
    durationMinutes: config.durationMinutes,
    totalMarks: config.totalMarks,
    academicTerm: config.academicTerm,
  };
}

function normalizeQuestionNumbers(sections: PaperSection[]): PaperSection[] {
  let num = 1;
  return sections.map((sec) => ({
    ...sec,
    questions: sec.questions.map((q) => ({
      ...q,
      questionNumber: num++,
      approved: Boolean(q.approved),
      needsReview: Boolean(q.needsReview),
      sourceRefs: Array.isArray(q.sourceRefs) ? q.sourceRefs : [],
    })),
  }));
}

function distributeDifficulties(
  total: number,
  dist: { Easy: number; Medium: number; Hard: number }
): DifficultyLevel[] {
  const sum = (dist.Easy || 0) + (dist.Medium || 0) + (dist.Hard || 0) || 100;
  const easyCount = Math.round((total * (dist.Easy || 0)) / sum);
  const hardCount = Math.round((total * (dist.Hard || 0)) / sum);
  const mediumCount = Math.max(0, total - easyCount - hardCount);

  const list: DifficultyLevel[] = [
    ...Array(easyCount).fill("Easy"),
    ...Array(mediumCount).fill("Medium"),
    ...Array(hardCount).fill("Hard"),
  ];
  while (list.length < total) list.push("Medium");
  return list.slice(0, total);
}

function extractSentencesFromChunk(content: string): string[] {
  return content
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter((s) => s.length >= 35 && s.length <= 240);
}

function extractConceptPhrase(sentence: string): string {
  const cleaned = sentence
    .replace(/^(unit|module|chapter|section)\s*\d+[:\-\s]*/i, "")
    .trim();
  const words = cleaned.split(/\s+/);
  return words.slice(0, Math.min(8, words.length)).join(" ").replace(/[,:;.]$/, "");
}

function buildFallbackQuestion(params: {
  type: QuestionType;
  marks: number;
  difficulty: DifficultyLevel;
  bloomLevel: BloomLevel;
  unit: string;
  chunk: RetrievedChunk;
  allChunks: RetrievedChunk[];
  variantIndex: number;
  subject: string;
}): QuestionItem {
  const { type, marks, difficulty, bloomLevel, unit, chunk, allChunks, variantIndex, subject } =
    params;

  const sentences = extractSentencesFromChunk(chunk.content);
  const mainSentence =
    sentences[variantIndex % Math.max(1, sentences.length)] ||
    chunk.content.slice(0, 180).trim();
  const concept = extractConceptPhrase(mainSentence);

  const otherConcepts = allChunks
    .filter((c) => c.chunkId !== chunk.chunkId)
    .slice(0, 3)
    .map((c) => {
      const s = extractSentencesFromChunk(c.content)[0] || c.content.slice(0, 90);
      return extractConceptPhrase(s);
    });

  const sourceRef: QuestionSourceRef = {
    documentId: chunk.documentId,
    documentTitle: chunk.documentTitle,
    chunkIndex: chunk.chunkIndex,
    excerpt: mainSentence.slice(0, 180),
  };

  if (type === "MCQ") {
    const correctOption = mainSentence.length > 95 ? `${concept} (${unit.split(":")[0]})` : mainSentence;
    const distractors = [
      otherConcepts[0]
        ? `Only applies when ${otherConcepts[0].toLowerCase()}`
        : `Static compile-time allocation independent of ${subject}`,
      otherConcepts[1]
        ? `Requires bypassing ${otherConcepts[1].toLowerCase()}`
        : "Eliminates kernel-mode transitions entirely",
      "Occurs strictly during cold hardware boot initialization",
    ];
    const options = [correctOption, ...distractors];
    // Deterministic rotation so correct answer isn't always option A
    const shift = variantIndex % options.length;
    const rotated = [...options.slice(shift), ...options.slice(0, shift)];

    return {
      id: uid("q"),
      questionNumber: 1,
      text: `With reference to ${unit}, which statement accurately characterizes "${concept}"?`,
      type: "MCQ",
      marks,
      difficulty,
      bloomLevel,
      unitOrTopic: unit,
      courseOutcome: inferCourseOutcome(unit, variantIndex),
      programOutcomes: inferProgramOutcomes(bloomLevel),
      options: rotated,
      correctAnswer: correctOption,
      markingGuidance: `${marks} mark(s) for selecting the accurate concept statement.`,
      sourceRefs: [sourceRef],
      approved: false,
      needsReview: false,
    };
  }

  if (type === "Short Answer") {
    const stem =
      difficulty === "Easy"
        ? `Define and briefly explain the role of ${concept} in ${unit}.`
        : difficulty === "Medium"
          ? `Explain how ${concept} operates within ${subject}, highlighting its key trade-offs.`
          : `Analyze the operational edge cases associated with ${concept} in ${unit}.`;
    return {
      id: uid("q"),
      questionNumber: 1,
      text: stem,
      type: "Short Answer",
      marks,
      difficulty,
      bloomLevel,
      unitOrTopic: unit,
      courseOutcome: inferCourseOutcome(unit, variantIndex),
      programOutcomes: inferProgramOutcomes(bloomLevel),
      markingGuidance: `Award ${Math.max(1, Math.floor(marks / 2))} marks for core definition and ${marks - Math.max(1, Math.floor(marks / 2))} marks for technical justification grounded in ${unit}.`,
      sourceRefs: [sourceRef],
      approved: false,
      needsReview: false,
    };
  }

  if (type === "Case Study") {
    return {
      id: uid("q"),
      questionNumber: 1,
      text: `Scenario (${unit}): A production system exhibits bottlenecks related to "${concept}". Based on the principles described in the study material, diagnose the root cause, propose a mitigation strategy, and evaluate its impact on system throughput.`,
      type: "Case Study",
      marks,
      difficulty,
      bloomLevel,
      unitOrTopic: unit,
      courseOutcome: inferCourseOutcome(unit, variantIndex),
      programOutcomes: inferProgramOutcomes(bloomLevel),
      markingGuidance: `Root cause diagnosis (${Math.ceil(marks * 0.35)} marks), mitigation design (${Math.ceil(marks * 0.4)} marks), trade-off evaluation (${marks - Math.ceil(marks * 0.35) - Math.ceil(marks * 0.4)} marks).`,
      sourceRefs: [sourceRef],
      approved: false,
      needsReview: false,
    };
  }

  // Long Answer
  return {
    id: uid("q"),
    questionNumber: 1,
    text: `Discuss "${concept}" in detail with respect to ${unit}. Illustrate its architecture or algorithm step-by-step, compare alternative approaches, and examine potential failure or performance bottlenecks.`,
    type: "Long Answer",
    marks,
    difficulty,
    bloomLevel,
    unitOrTopic: unit,
    courseOutcome: inferCourseOutcome(unit, variantIndex),
    programOutcomes: inferProgramOutcomes(bloomLevel),
    markingGuidance: `Conceptual architecture (${Math.ceil(marks * 0.4)} marks), step-by-step illustration (${Math.ceil(marks * 0.35)} marks), comparative evaluation (${marks - Math.ceil(marks * 0.4) - Math.ceil(marks * 0.35)} marks).`,
    sourceRefs: [sourceRef],
    approved: false,
    needsReview: false,
  };
}

export async function generateQuestionPaperWithRAG(params: {
  config: QuestionPaperConfig;
  chunks: Array<DocumentChunk & { documentTitle: string }>;
  defaultInstructions: string;
  avoidQuestions?: string[];
}): Promise<QuestionPaperContent> {
  const { config, chunks, defaultInstructions, avoidQuestions } = params;

  const { passages: retrieved, strategy } = await retrieveChunksForBlueprint(
    config,
    chunks,
    18
  );
  const instructionsList = defaultInstructions
    .split("\n")
    .map((l) => l.replace(/^\d+\.\s*/, "").trim())
    .filter(Boolean);

  let fallbackReason: string | undefined;

  if (hasGeminiKey() && retrieved.length > 0) {
    try {
      const contextBlock = retrieved
        .map(
          (c, idx) =>
            `[PASSAGE ${idx + 1} | DocId: ${c.documentId} | Title: "${c.documentTitle}" | Chunk: ${c.chunkIndex} | Score: ${c.score} | Unit: ${c.unitHint || "General"}]\n${c.content.slice(0, 950)}`
        )
        .join("\n\n");

      const avoidBlock =
        avoidQuestions && avoidQuestions.length > 0
          ? `\nQUESTIONS TO AVOID (DO NOT REPEAT OR CLOSELY PARAPHRASE FOR THIS ALTERNATE SET):\n${avoidQuestions.map((q, i) => `${i + 1}. ${q}`).join("\n")}`
          : "";

      const systemPrompt = `You are an expert academic examination paper setter for ${config.institutionName}.
Your task is to generate a rigorous, syllabus-grounded question paper strictly following the teacher's blueprint and ONLY using facts/topics grounded in the retrieved study material passages.
Return valid JSON matching this exact schema:
{
  "generalInstructions": ["string"],
  "sections": [
    {
      "id": "string",
      "title": "string",
      "description": "string",
      "questionType": "MCQ | Short Answer | Long Answer | Case Study",
      "marksPerQuestion": number,
      "questions": [
        {
          "text": "string",
          "type": "MCQ | Short Answer | Long Answer | Case Study",
          "marks": number,
          "difficulty": "Easy | Medium | Hard",
          "bloomLevel": "Remember | Understand | Apply | Analyze | Evaluate | Create",
          "unitOrTopic": "string",
          "courseOutcome": "CO1 | CO2 | CO3 | CO4 | CO5 | CO6",
          "programOutcomes": "e.g. PO1, PO2",
          "options": ["string (4 options if MCQ, omit otherwise)"],
          "correctAnswer": "string (exact option string if MCQ)",
          "markingGuidance": "string",
          "sourceRefs": [
            {
              "documentId": "string",
              "documentTitle": "string",
              "chunkIndex": number,
              "excerpt": "short exact quote from the passage"
            }
          ]
        }
      ]
    }
  ]
}
CRITICAL RULES:
1. Total marks across all questions MUST equal ${config.totalMarks} exactly.
2. Each section MUST contain the exact questionCount and marksPerQuestion specified in the blueprint.
3. No duplicate or near-duplicate questions across sections.
4. For every MCQ, provide 4 distinct options and set correctAnswer to one of those exact options.
5. Cover all requested units proportionally: ${config.units.join(", ") || "All covered units"}.`;

      const userPrompt = `BLUEPRINT CONFIGURATION:
- Title: ${config.title}
- Subject: ${config.subject} (${config.subjectCode || "N/A"})
- Exam: ${config.examName}
- Set Label: ${config.setLabel}
- Total Marks: ${config.totalMarks}
- Duration: ${config.durationMinutes} minutes
- Difficulty Target (%): Easy=${config.difficultyDistribution.Easy}%, Medium=${config.difficultyDistribution.Medium}%, Hard=${config.difficultyDistribution.Hard}%
- Bloom's Taxonomy Enabled: ${config.bloomEnabled} (Preferred levels: ${config.bloomLevels.join(", ")})
- Units/Topics to Cover: ${config.units.join(", ") || "Cover all major topics in passages"}
- Additional Teacher Instructions: ${config.additionalInstructions || "None"}

SECTIONS BLUEPRINT:
${JSON.stringify(config.sectionBlueprints, null, 2)}
${avoidBlock}

RETRIEVED STUDY MATERIAL PASSAGES (Ranked via ${strategy}):
${contextBlock}`;

      const { data, model } = await generateStructuredJSON<{
        generalInstructions?: string[];
        sections: Array<{
          id?: string;
          title: string;
          description?: string;
          questionType: QuestionType;
          marksPerQuestion: number;
          questions: Array<Partial<QuestionItem>>;
        }>;
      }>(systemPrompt, userPrompt);

      const normalizedSections: PaperSection[] = config.sectionBlueprints.map(
        (bp, sIdx) => {
          const aiSec = data.sections?.[sIdx];
          const qs = (aiSec?.questions || []).slice(0, bp.questionCount);
          return {
            id: bp.id,
            title: aiSec?.title || bp.title,
            description:
              aiSec?.description ||
              `Answer all questions. (${bp.questionCount} x ${bp.marksPerQuestion} = ${bp.questionCount * bp.marksPerQuestion} Marks)`,
            questionType: bp.questionType,
            marksPerQuestion: bp.marksPerQuestion,
            questions: qs.map((q, qIdx) => {
              const bloom = (q.bloomLevel as BloomLevel) || "Understand";
              const unit =
                q.unitOrTopic ||
                config.units[qIdx % Math.max(1, config.units.length)] ||
                config.subject;
              return {
                id: uid("q"),
                questionNumber: qIdx + 1,
                text: q.text || `Explain key concepts from ${config.subject}.`,
                type: bp.questionType,
                marks: bp.marksPerQuestion,
                difficulty: (q.difficulty as DifficultyLevel) || "Medium",
                bloomLevel: bloom,
                unitOrTopic: unit,
                courseOutcome: q.courseOutcome || inferCourseOutcome(unit, qIdx),
                programOutcomes: q.programOutcomes || inferProgramOutcomes(bloom),
                options: bp.questionType === "MCQ" ? q.options?.slice(0, 4) : undefined,
                correctAnswer: bp.questionType === "MCQ" ? q.correctAnswer : undefined,
                markingGuidance: q.markingGuidance || "Award marks for accurate conceptual points.",
                sourceRefs:
                  Array.isArray(q.sourceRefs) && q.sourceRefs.length > 0
                    ? q.sourceRefs
                    : retrieved[0]
                      ? [
                          {
                            documentId: retrieved[0].documentId,
                            documentTitle: retrieved[0].documentTitle,
                            chunkIndex: retrieved[0].chunkIndex,
                            excerpt: retrieved[0].content.slice(0, 140),
                          },
                        ]
                      : [],
                approved: false,
                needsReview: false,
              };
            }),
          };
        }
      );

      return {
        header: buildPaperHeader(config),
        generalInstructions:
          data.generalInstructions && data.generalInstructions.length > 0
            ? data.generalInstructions
            : instructionsList,
        sections: normalizeQuestionNumbers(normalizedSections),
        generationMeta: {
          mode: "gemini",
          model,
          embeddingModel: getGeminiEmbeddingModel(),
          retrievalStrategy: strategy,
          retrievedChunkCount: retrieved.length,
          retrievedPassages: retrieved.map((r) => ({
            ...r,
            content: r.content.slice(0, 320),
          })),
          generatedAt: new Date().toISOString(),
        },
      };
    } catch (err) {
      fallbackReason = formatGeminiError(err);
      console.warn("[Gemini Generation Failed, falling back to Local RAG]", fallbackReason);
    }
  } else if (!hasGeminiKey()) {
    fallbackReason = "GEMINI_API_KEY not configured.";
  }

  // Context-grounded Local RAG Synthesizer fallback
  const totalQuestions = config.sectionBlueprints.reduce(
    (sum, s) => sum + s.questionCount,
    0
  );
  const diffSchedule = distributeDifficulties(totalQuestions, config.difficultyDistribution);
  const bloomPool: BloomLevel[] =
    config.bloomEnabled && config.bloomLevels.length > 0
      ? config.bloomLevels
      : ["Remember", "Understand", "Apply", "Analyze"];

  const unitsPool =
    config.units.length > 0
      ? config.units
      : Array.from(
          new Set(retrieved.map((c) => c.unitHint).filter(Boolean) as string[])
        );
  if (unitsPool.length === 0) unitsPool.push(config.subject);

  const effectiveChunks: RetrievedChunk[] =
    retrieved.length > 0
      ? retrieved
      : [
          {
            chunkId: "fallback-chunk",
            documentId: "none",
            documentTitle: config.subject,
            chunkIndex: 0,
            unitHint: unitsPool[0],
            content: `${config.subject} covers core theoretical foundations, problem solving, architectural trade-offs, and practical applications across ${unitsPool.join(", ")}.`,
            score: 0.5,
          },
        ];

  let globalQIdx = 0;
  const sections: PaperSection[] = config.sectionBlueprints.map((bp) => {
    const questions: QuestionItem[] = [];
    for (let i = 0; i < bp.questionCount; i++) {
      const unit = unitsPool[globalQIdx % unitsPool.length];
      // Prefer chunk matching the unit if available
      const matchingChunks = effectiveChunks.filter(
        (c) =>
          c.unitHint &&
          (c.unitHint.toLowerCase().includes(unit.toLowerCase()) ||
            unit.toLowerCase().includes(c.unitHint.toLowerCase()))
      );
      const chunkPool = matchingChunks.length > 0 ? matchingChunks : effectiveChunks;
      const chosenChunk = chunkPool[globalQIdx % chunkPool.length];

      questions.push(
        buildFallbackQuestion({
          type: bp.questionType,
          marks: bp.marksPerQuestion,
          difficulty: diffSchedule[globalQIdx] || "Medium",
          bloomLevel: bloomPool[globalQIdx % bloomPool.length],
          unit,
          chunk: chosenChunk,
          allChunks: effectiveChunks,
          variantIndex: globalQIdx,
          subject: config.subject,
        })
      );
      globalQIdx++;
    }

    return {
      id: bp.id,
      title: bp.title,
      description: `Answer all questions. (${bp.questionCount} x ${bp.marksPerQuestion} = ${bp.questionCount * bp.marksPerQuestion} Marks)`,
      questionType: bp.questionType,
      marksPerQuestion: bp.marksPerQuestion,
      questions,
    };
  });

  return {
    header: buildPaperHeader(config),
    generalInstructions:
      instructionsList.length > 0
        ? instructionsList
        : [
            "All questions are compulsory.",
            "Figures to the right indicate full marks.",
          ],
    sections: normalizeQuestionNumbers(sections),
    generationMeta: {
      mode: "local-rag-fallback",
      model: "local-rag-synthesizer",
      retrievalStrategy: strategy,
      retrievedChunkCount: retrieved.length,
      retrievedPassages: retrieved.map((r) => ({
        ...r,
        content: r.content.slice(0, 320),
      })),
      fallbackReason,
      generatedAt: new Date().toISOString(),
    },
  };
}

export async function regenerateSingleQuestion(params: {
  paper: QuestionPaperContent;
  config: QuestionPaperConfig;
  questionId: string;
  instruction?: string;
  chunks: Array<DocumentChunk & { documentTitle: string }>;
}): Promise<{ updatedPaper: QuestionPaperContent; regeneratedQuestion: QuestionItem }> {
  const { paper, config, questionId, instruction, chunks } = params;

  let targetSectionIndex = -1;
  let targetQIndex = -1;
  let targetQ: QuestionItem | null = null;

  paper.sections.forEach((sec, sIdx) => {
    sec.questions.forEach((q, qIdx) => {
      if (q.id === questionId) {
        targetSectionIndex = sIdx;
        targetQIndex = qIdx;
        targetQ = q;
      }
    });
  });

  if (!targetQ || targetSectionIndex === -1) {
    throw new Error("Question not found in paper.");
  }

  const existingQuestion: QuestionItem = targetQ;
  const trimmedInstruction = instruction?.trim() || "";
  const query = trimmedInstruction
    ? `${trimmedInstruction} ${config.subject}`
    : `${existingQuestion.unitOrTopic} ${config.subject}`;
  const retrieved = await rankChunksForQuery(query, chunks, 8);

  const existingTexts = paper.sections
    .flatMap((s) => s.questions)
    .filter((q) => q.id !== existingQuestion.id)
    .map((q) => `- Q${q.questionNumber}: ${q.text}`)
    .join("\n");

  let newQuestion: QuestionItem | null = null;

  if (hasGeminiKey()) {
    try {
      const passages =
        retrieved.length > 0
          ? retrieved
              .map(
                (c, i) =>
                  `[PASSAGE ${i + 1} | DocId: ${c.documentId} | Title: "${c.documentTitle}" | Chunk: ${c.chunkIndex} | Score: ${c.score}]\n${c.content}`
              )
              .join("\n\n")
          : "No directly matching passages found in the currently selected study materials.";

      const systemPrompt = `You are regenerating ONE question in a ${config.subject} examination paper.
Return valid JSON for a single question object:
{
  "text": "string",
  "difficulty": "Easy | Medium | Hard",
  "bloomLevel": "Remember | Understand | Apply | Analyze | Evaluate | Create",
  "unitOrTopic": "string",
  "options": ["4 options if type is MCQ, omit otherwise"],
  "correctAnswer": "exact option string if MCQ",
  "markingGuidance": "string",
  "sourceRefs": [{ "documentId": "string", "documentTitle": "string", "chunkIndex": number, "excerpt": "string" }]
}
CRITICAL RULES:
1. HIGHEST PRIORITY — STRICTLY OBEY THE TEACHER'S REGENERATION INSTRUCTION. If the teacher asks for a specific topic, concept, scenario, numerical problem, difficulty, or Bloom's level, your new question MUST directly satisfy that instruction and update "unitOrTopic", "difficulty", and "bloomLevel" accordingly.
2. Ground the question in the provided STUDY MATERIAL PASSAGES whenever they cover the requested topic. If the teacher's instruction explicitly requests a topic not detailed in the passages, STILL fulfill the teacher's instruction accurately using academic subject knowledge (leave sourceRefs empty in that case rather than ignoring the teacher's instruction).
3. Do NOT repeat or closely paraphrase the previous question or any existing question listed below.`;

      const userPrompt = `PREVIOUS QUESTION BEING REPLACED:
- Question Text: "${existingQuestion.text}"
- Type: ${existingQuestion.type}
- Marks: ${existingQuestion.marks}
- Current Difficulty: ${existingQuestion.difficulty}
- Current Bloom's Level: ${existingQuestion.bloomLevel}
- Current Unit/Topic: ${existingQuestion.unitOrTopic}

MANDATORY TEACHER INSTRUCTION FOR REPLACEMENT:
"${trimmedInstruction || "Generate a fresh, distinct, non-overlapping question covering the syllabus."}"

OTHER EXISTING QUESTIONS IN PAPER (DO NOT DUPLICATE):
${existingTexts || "None"}

RETRIEVED STUDY MATERIAL PASSAGES:
${passages}`;

      const { data } = await generateStructuredJSON<Partial<QuestionItem>>(
        systemPrompt,
        userPrompt
      );

      newQuestion = {
        id: existingQuestion.id,
        questionNumber: existingQuestion.questionNumber,
        text: data.text || existingQuestion.text,
        type: existingQuestion.type,
        marks: existingQuestion.marks,
        difficulty: (data.difficulty as DifficultyLevel) || existingQuestion.difficulty,
        bloomLevel: (data.bloomLevel as BloomLevel) || existingQuestion.bloomLevel,
        unitOrTopic: data.unitOrTopic || existingQuestion.unitOrTopic,
        options:
          existingQuestion.type === "MCQ"
            ? data.options?.slice(0, 4) || existingQuestion.options
            : undefined,
        correctAnswer:
          existingQuestion.type === "MCQ"
            ? data.correctAnswer || data.options?.[0] || existingQuestion.correctAnswer
            : undefined,
        markingGuidance: data.markingGuidance || existingQuestion.markingGuidance,
        sourceRefs: Array.isArray(data.sourceRefs) ? data.sourceRefs : [],
        approved: false,
        needsReview: true,
        reviewNote: trimmedInstruction
          ? `Regenerated: "${trimmedInstruction}"`
          : "Regenerated — please review.",
      };
    } catch (err) {
      console.warn("[Gemini Single Question Regen Fallback]", err);
    }
  }

  if (!newQuestion) {
    const fallbackChunk =
      retrieved[Math.min(1, Math.max(0, retrieved.length - 1))] ||
      ({
        chunkId: "regen",
        documentId: existingQuestion.sourceRefs[0]?.documentId || "doc",
        documentTitle: existingQuestion.sourceRefs[0]?.documentTitle || config.subject,
        chunkIndex: 0,
        unitHint: existingQuestion.unitOrTopic,
        content: `${existingQuestion.unitOrTopic} principles, implementation mechanisms, and comparative evaluation in ${config.subject}.`,
        score: 0.5,
      } satisfies RetrievedChunk);

    const requestedDiff: DifficultyLevel = instruction?.toLowerCase().includes("hard")
      ? "Hard"
      : instruction?.toLowerCase().includes("easy")
        ? "Easy"
        : existingQuestion.difficulty;

    const generated = buildFallbackQuestion({
      type: existingQuestion.type,
      marks: existingQuestion.marks,
      difficulty: requestedDiff,
      bloomLevel:
        requestedDiff === "Hard"
          ? "Analyze"
          : requestedDiff === "Easy"
            ? "Remember"
            : existingQuestion.bloomLevel,
      unit: trimmedInstruction || existingQuestion.unitOrTopic,
      chunk: fallbackChunk,
      allChunks: retrieved,
      variantIndex: Math.floor(Math.random() * 7) + 2,
      subject: config.subject,
    });

    newQuestion = {
      ...generated,
      id: existingQuestion.id,
      questionNumber: existingQuestion.questionNumber,
      text: trimmedInstruction
        ? `[${trimmedInstruction}] Explain and analyze the key principles, mechanisms, and practical implications of ${trimmedInstruction} in the context of ${config.subject}.`
        : generated.text,
      approved: false,
      needsReview: true,
      reviewNote: trimmedInstruction
        ? `Regenerated (${trimmedInstruction})`
        : "Regenerated — please review.",
    };
  }

  const nextSections = paper.sections.map((sec, sIdx) =>
    sIdx === targetSectionIndex
      ? {
          ...sec,
          questions: sec.questions.map((q, qIdx) =>
            qIdx === targetQIndex ? newQuestion! : q
          ),
        }
      : sec
  );

  return {
    updatedPaper: {
      ...paper,
      sections: normalizeQuestionNumbers(nextSections),
    },
    regeneratedQuestion: newQuestion,
  };
}

export async function applyWorkspaceChatInstruction(params: {
  paper: QuestionPaperContent;
  config: QuestionPaperConfig;
  instruction: string;
  history?: ChatMessageRecord[];
  chunks: Array<DocumentChunk & { documentTitle: string }>;
}): Promise<{
  assistantReply: string;
  appliedSummary: string | null;
  updatedPaper: QuestionPaperContent | null;
}> {
  const { paper, config, instruction, history = [], chunks } = params;

  const recentTurns = history.slice(-14);
  const recentContextTerms = recentTurns
    .slice(-4)
    .map((m) => m.content)
    .join(" ");

  const retrieved = await rankChunksForQuery(
    `${instruction} ${recentContextTerms} ${config.subject} ${config.units.join(" ")}`,
    chunks,
    10
  );

  // Build crisp paper configuration summary for complete situational awareness
  const sectionBlueprintSummary = config.sectionBlueprints
    .map(
      (s, i) =>
        `  ${i + 1}. "${s.title}" — ${s.questionType}, ${s.questionCount} question(s) × ${s.marksPerQuestion} mark(s) = ${s.questionCount * s.marksPerQuestion} marks`
    )
    .join("\n");

  const actualSectionSummary = paper.sections
    .map((s) => {
      const sum = s.questions.reduce((acc, q) => acc + (Number(q.marks) || 0), 0);
      return `  - "${s.title}" (${s.questionType}): ${s.questions.length} question(s), ${sum} marks total`;
    })
    .join("\n");

  const conversationTranscript =
    recentTurns.length > 0
      ? recentTurns
          .map(
            (m) =>
              `${m.role === "user" ? "TEACHER" : "ASSISTANT"}: ${m.content}${
                m.appliedSummary ? ` [Canvas Action: ${m.appliedSummary}]` : ""
              }`
          )
          .join("\n\n")
      : "No prior messages yet in this workspace session.";

  // Compact paper representation (strips bulky sourceRefs) so Gemini responds in <2s
  const compactSections = paper.sections.map((sec, sIdx) => ({
    sectionIndex: sIdx,
    title: sec.title,
    questionType: sec.questionType,
    marksPerQuestion: sec.marksPerQuestion,
    questions: sec.questions.map((q) => ({
      questionNumber: q.questionNumber,
      type: q.type,
      marks: q.marks,
      difficulty: q.difficulty,
      bloomLevel: q.bloomLevel,
      unitOrTopic: q.unitOrTopic,
      courseOutcome: q.courseOutcome,
      programOutcomes: q.programOutcomes,
      text: q.text,
      options: q.options,
      correctAnswer: q.correctAnswer,
    })),
  }));

  if (hasGeminiKey()) {
    try {
      const passages =
        retrieved.length > 0
          ? retrieved
              .map(
                (c, i) =>
                  `[PASSAGE ${i + 1} | DocId: ${c.documentId} | Title: "${c.documentTitle}" | Chunk: ${c.chunkIndex} | Unit: ${c.unitHint || "General"}]\n${c.content}`
              )
              .join("\n\n")
          : "No study material passages available.";

      const systemPrompt = `You are the AI Co-Author inside the Question Paper Generation Workspace.
You have FULL memory of the ongoing conversation with the teacher, full knowledge of the configured paper blueprint (sections, marks per section, total marks, duration, difficulty targets, Bloom's Taxonomy, and syllabus units), every question currently on the paper, and retrieved study material passages.

Return valid JSON matching this compact patch schema (DO NOT repeat unchanged questions!):
{
  "assistantReply": "Helpful conversational response referencing prior messages when relevant, knowing exact sections/marks, and explaining any changes.",
  "appliedSummary": "Short 5-10 word summary badge of the canvas update, or null if no edits made",
  "operations": [
    // Leave [] if the teacher only asked a question/suggestion/discussion!
    // Supported operations:
    // { "action": "replace_question", "questionNumber": number, "question": { "text": string, "marks"?: number, "difficulty": "Easy|Medium|Hard", "bloomLevel": "Remember|Understand|Apply|Analyze|Evaluate|Create", "unitOrTopic": string, "courseOutcome"?: string, "programOutcomes"?: string, "options"?: string[], "correctAnswer"?: string, "markingGuidance"?: string } }
    // { "action": "add_question", "sectionIndex": number, "question": { "text": string, "type"?: "MCQ|Short Answer|Long Answer|Case Study", "marks"?: number, "difficulty": "Easy|Medium|Hard", "bloomLevel": "Remember|Understand|Apply|Analyze|Evaluate|Create", "unitOrTopic": string, "courseOutcome"?: string, "programOutcomes"?: string, "options"?: string[], "correctAnswer"?: string, "markingGuidance"?: string } }
    // { "action": "remove_question", "questionNumber": number }
    // { "action": "update_instructions", "generalInstructions": string[] }
  ]
}

RULES:
1. CONVERSATION MEMORY: Use CONVERSATION HISTORY to answer questions about earlier turns and resolve follow-ups (e.g., "apply your suggestion to Q2", "make that harder").
2. WHEN TO EDIT VS DISCUSS:
   - Return "operations": [] and "appliedSummary": null if the teacher is only asking a question, asking about sections/marks, or requesting suggestions without asking to apply them yet.
   - Return specific "operations" when the teacher asks to modify, replace, add, remove, or update questions or instructions.
3. For MCQs, always provide 4 distinct options and a valid correctAnswer matching one option.`;

      const userPrompt = `QUESTION PAPER CONFIGURATION (TEACHER'S BLUEPRINT):
- Title: ${config.title}
- Subject: ${config.subject} (${config.subjectCode || "N/A"})
- Exam: ${config.examName} | Set: ${config.setLabel} | Duration: ${config.durationMinutes} mins
- Target Total Marks: ${config.totalMarks} | Target Question Count: ${config.questionCount}
- Difficulty Target (%): Easy=${config.difficultyDistribution.Easy}%, Medium=${config.difficultyDistribution.Medium}%, Hard=${config.difficultyDistribution.Hard}%
- Bloom's Taxonomy Enabled: ${config.bloomEnabled} (Levels: ${config.bloomLevels.join(", ") || "All"})
- Configured Units/Topics: ${config.units.join(", ") || "All"}
- Original Additional Instructions: ${config.additionalInstructions || "None"}
- Configured Section Blueprints:
${sectionBlueprintSummary}

CURRENT PAPER SECTIONS & QUESTIONS:
${JSON.stringify({ generalInstructions: paper.generalInstructions, sections: compactSections }, null, 2)}

CONVERSATION HISTORY (OLDEST TO NEWEST):
${conversationTranscript}

NEW TEACHER MESSAGE:
"${instruction}"

RETRIEVED STUDY MATERIAL PASSAGES:
${passages}`;

      type PatchOp =
        | { action: "replace_question"; questionNumber: number; question: Partial<QuestionItem> }
        | { action: "add_question"; sectionIndex: number; question: Partial<QuestionItem> }
        | { action: "remove_question"; questionNumber: number }
        | { action: "update_instructions"; generalInstructions: string[] };

      const { data } = await generateStructuredJSON<{
        assistantReply: string;
        appliedSummary?: string | null;
        operations?: PatchOp[];
      }>(systemPrompt, userPrompt);

      const ops = Array.isArray(data.operations) ? data.operations : [];
      if (ops.length > 0) {
        const nextPaper: QuestionPaperContent = JSON.parse(JSON.stringify(paper));

        for (const op of ops) {
          if (op.action === "replace_question" && op.question) {
            for (const sec of nextPaper.sections) {
              sec.questions = sec.questions.map((q) => {
                if (q.questionNumber !== op.questionNumber) return q;
                const nextBloom = (op.question.bloomLevel as BloomLevel) || q.bloomLevel;
                const nextUnit = op.question.unitOrTopic || q.unitOrTopic;
                return {
                  ...q,
                  text: op.question.text || q.text,
                  marks: op.question.marks ?? q.marks,
                  difficulty: (op.question.difficulty as DifficultyLevel) || q.difficulty,
                  bloomLevel: nextBloom,
                  unitOrTopic: nextUnit,
                  courseOutcome: op.question.courseOutcome || inferCourseOutcome(nextUnit, q.questionNumber),
                  programOutcomes: op.question.programOutcomes || inferProgramOutcomes(nextBloom),
                  options:
                    q.type === "MCQ"
                      ? op.question.options?.slice(0, 4) || q.options
                      : undefined,
                  correctAnswer:
                    q.type === "MCQ"
                      ? op.question.correctAnswer || op.question.options?.[0] || q.correctAnswer
                      : undefined,
                  markingGuidance: op.question.markingGuidance || q.markingGuidance,
                  approved: false,
                  needsReview: true,
                  reviewNote: "Updated via AI Workspace Chat",
                };
              });
            }
          } else if (op.action === "add_question" && op.question) {
            const targetSec =
              nextPaper.sections[op.sectionIndex] || nextPaper.sections[0];
            if (targetSec) {
              const qType = (op.question.type as QuestionType) || targetSec.questionType;
              const bloom = (op.question.bloomLevel as BloomLevel) || "Understand";
              const unit = op.question.unitOrTopic || config.units[0] || config.subject;
              targetSec.questions.push({
                id: uid("q"),
                questionNumber: targetSec.questions.length + 1,
                text: op.question.text || `Discuss ${unit}.`,
                type: qType,
                marks: op.question.marks ?? targetSec.marksPerQuestion,
                difficulty: (op.question.difficulty as DifficultyLevel) || "Medium",
                bloomLevel: bloom,
                unitOrTopic: unit,
                courseOutcome: op.question.courseOutcome || inferCourseOutcome(unit, targetSec.questions.length),
                programOutcomes: op.question.programOutcomes || inferProgramOutcomes(bloom),
                options: qType === "MCQ" ? op.question.options?.slice(0, 4) : undefined,
                correctAnswer: qType === "MCQ" ? op.question.correctAnswer : undefined,
                markingGuidance: op.question.markingGuidance || "Award marks for accurate conceptual points.",
                sourceRefs: [],
                approved: false,
                needsReview: true,
                reviewNote: "Added via AI Workspace Chat",
              });
            }
          } else if (op.action === "remove_question") {
            for (const sec of nextPaper.sections) {
              sec.questions = sec.questions.filter(
                (q) => q.questionNumber !== op.questionNumber
              );
            }
          } else if (
            op.action === "update_instructions" &&
            Array.isArray(op.generalInstructions)
          ) {
            nextPaper.generalInstructions = op.generalInstructions;
          }
        }

        nextPaper.sections = normalizeQuestionNumbers(nextPaper.sections);
        return {
          assistantReply: data.assistantReply,
          appliedSummary: data.appliedSummary || "Updated question paper via AI",
          updatedPaper: nextPaper,
        };
      }

      if (data?.assistantReply) {
        return {
          assistantReply: data.assistantReply,
          appliedSummary: null,
          updatedPaper: null,
        };
      }
    } catch (err) {
      console.warn("[Gemini Chat Edit Fallback]", err);
    }
  }

  // Smart deterministic natural-language command parser fallback
  const lower = instruction.toLowerCase();
  const nextPaper: QuestionPaperContent = JSON.parse(JSON.stringify(paper));

  // Match question number like "q3", "question 3"
  const qMatch = lower.match(/\b(?:q|question)\s*(\d+)\b/);
  const targetQNum = qMatch ? Number(qMatch[1]) : null;

  // 1. Difficulty / replacement change on specific question
  if (
    targetQNum &&
    (lower.includes("hard") ||
      lower.includes("easy") ||
      lower.includes("medium") ||
      lower.includes("replace") ||
      lower.includes("regenerate") ||
      lower.includes("apply") ||
      lower.includes("change") ||
      lower.includes("update"))
  ) {
    const flat = nextPaper.sections.flatMap((s) => s.questions);
    const found = flat.find((q) => q.questionNumber === targetQNum);
    if (found) {
      const regen = await regenerateSingleQuestion({
        paper: nextPaper,
        config,
        questionId: found.id,
        instruction,
        chunks,
      });
      return {
        assistantReply: `I updated **Q${targetQNum}** based on your instruction ("${instruction}") using passages from your study materials, and marked it for teacher review.`,
        appliedSummary: `Updated Q${targetQNum} on canvas`,
        updatedPaper: regen.updatedPaper,
      };
    }
  }

  // 2. Add question(s)
  if (lower.includes("add") || lower.includes("insert")) {
    const wantMcq = lower.includes("mcq") || lower.includes("multiple choice");
    const wantLong = lower.includes("long") || lower.includes("descriptive");
    const targetSec =
      nextPaper.sections.find((s) =>
        wantMcq
          ? s.questionType === "MCQ"
          : wantLong
            ? s.questionType === "Long Answer"
            : s.questionType === "Short Answer"
      ) || nextPaper.sections[0];

    if (targetSec) {
      const unitGuess =
        config.units.find((u) => lower.includes(u.toLowerCase().slice(0, 8))) ||
        config.units[0] ||
        config.subject;
      const chunk = retrieved[0] || {
        chunkId: "add-fallback",
        documentId: "doc",
        documentTitle: config.subject,
        chunkIndex: 0,
        unitHint: unitGuess,
        content: `${unitGuess} concepts and problem solving in ${config.subject}.`,
        score: 0.6,
      };
      const newQ = buildFallbackQuestion({
        type: targetSec.questionType,
        marks: targetSec.marksPerQuestion,
        difficulty: lower.includes("hard") ? "Hard" : lower.includes("easy") ? "Easy" : "Medium",
        bloomLevel: lower.includes("analyze") ? "Analyze" : "Apply",
        unit: unitGuess,
        chunk,
        allChunks: retrieved,
        variantIndex: targetSec.questions.length + 3,
        subject: config.subject,
      });
      newQ.needsReview = true;
      newQ.reviewNote = "Added via AI Chat";
      targetSec.questions.push(newQ);
      nextPaper.sections = normalizeQuestionNumbers(nextPaper.sections);
      return {
        assistantReply: `Added a new **${targetSec.questionType}** (${targetSec.marksPerQuestion} marks) to **${targetSec.title}** covering **${unitGuess}**. Note: adding questions changes the total marks—check the validation bar before approving.`,
        appliedSummary: `Added ${targetSec.questionType} to ${targetSec.title}`,
        updatedPaper: nextPaper,
      };
    }
  }

  // 3. Remove / delete specific question
  if (targetQNum && (lower.includes("remove") || lower.includes("delete"))) {
    for (const sec of nextPaper.sections) {
      const before = sec.questions.length;
      sec.questions = sec.questions.filter((q) => q.questionNumber !== targetQNum);
      if (sec.questions.length < before) {
        nextPaper.sections = normalizeQuestionNumbers(nextPaper.sections);
        return {
          assistantReply: `Removed **Q${targetQNum}** from **${sec.title}** and renumbered the remaining questions.`,
          appliedSummary: `Removed Q${targetQNum} and renumbered`,
          updatedPaper: nextPaper,
        };
      }
    }
  }

  // 4. Make paper harder / easier / balance
  if (lower.includes("harder") || lower.includes("more challenging")) {
    let changed = 0;
    for (const sec of nextPaper.sections) {
      for (const q of sec.questions) {
        if (q.difficulty === "Easy" && changed < 2) {
          q.difficulty = "Medium";
          q.bloomLevel = "Apply";
          q.needsReview = true;
          q.approved = false;
          changed++;
        } else if (q.difficulty === "Medium" && changed < 2) {
          q.difficulty = "Hard";
          q.bloomLevel = "Analyze";
          q.needsReview = true;
          q.approved = false;
          changed++;
        }
      }
    }
    return {
      assistantReply: `Adjusted ${changed} question(s) upward in difficulty and Bloom's cognitive level. Consider clicking Regenerate on the flagged items if you want deeper analytical stems.`,
      appliedSummary: `Elevated difficulty on ${changed} question(s)`,
      updatedPaper: nextPaper,
    };
  }

  // 5. Conversational question about paper structure / sections / marks / previous turns
  if (
    lower.includes("how many") ||
    lower.includes("section") ||
    lower.includes("summary") ||
    lower.includes("marks") ||
    lower.includes("what did i") ||
    lower.includes("previous") ||
    lower.startsWith("what ") ||
    lower.startsWith("why ") ||
    lower.endsWith("?")
  ) {
    const prevUserMsgs = recentTurns.filter((m) => m.role === "user").slice(-3);
    const prevNote =
      prevUserMsgs.length > 0
        ? `\n\nRecent requests in this session: ${prevUserMsgs.map((m) => `"${m.content}"`).join(", ")}.`
        : "";
    return {
      assistantReply: `This paper (**${config.title}**, ${config.subject}) is configured for **${config.totalMarks} marks** across **${paper.sections.length} section(s)** (${config.durationMinutes} mins):\n${actualSectionSummary}${prevNote}`,
      appliedSummary: null,
      updatedPaper: null,
    };
  }

  // Default: regenerate the last flagged or first question with the instruction
  const allQs = nextPaper.sections.flatMap((s) => s.questions);
  const candidate = allQs.find((q) => q.needsReview) || allQs[allQs.length - 1];
  if (candidate) {
    const regen = await regenerateSingleQuestion({
      paper: nextPaper,
      config,
      questionId: candidate.id,
      instruction,
      chunks,
    });
    return {
      assistantReply: `I applied your request ("${instruction}") by updating **Q${candidate.questionNumber}** using retrieved passages from **${candidate.sourceRefs[0]?.documentTitle || config.subject}**. Review the updated question on the canvas.`,
      appliedSummary: `Updated Q${candidate.questionNumber} from instruction`,
      updatedPaper: regen.updatedPaper,
    };
  }

  return {
    assistantReply: `I noted your instruction ("${instruction}"), though no questions exist in the paper yet to modify.`,
    appliedSummary: "No canvas changes applied",
    updatedPaper: nextPaper,
  };
}
