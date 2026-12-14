import crypto from "node:crypto";
import { embedTexts, hasGeminiKey } from "./gemini";
import { cosineSimilarity } from "./rag";
import {
  BloomLevel,
  DifficultyLevel,
  DuplicatePair,
  QuestionItem,
  QuestionPaperConfig,
  QuestionPaperContent,
  ValidationIssue,
  ValidationReport,
} from "./types";

const STOP_WORDS = new Set([
  "the", "a", "an", "and", "or", "but", "in", "on", "at", "to", "for", "of",
  "with", "by", "from", "is", "are", "was", "were", "be", "been", "what",
  "which", "how", "why", "when", "where", "explain", "describe", "define",
  "discuss", "compare", "contrast", "following", "state", "write", "short",
  "note", "illustrate", "demonstrate", "analyze", "evaluate", "diagram",
  "neat", "concept", "concepts", "role", "mechanism", "principle", "using",
  "between", "within", "operates", "highlighting", "key", "trade", "offs",
  "reference", "statement", "accurately", "characterizes", "correctly",
  "applies", "question", "questions", "answer", "suitable", "example",
]);

const questionEmbeddingCache = new Map<string, number[]>();

function cacheKeyForQuestion(text: string): string {
  return crypto
    .createHash("sha256")
    .update(text.trim().toLowerCase())
    .digest("hex");
}

function normalizeTokens(text: string, subjectWords?: Set<string>): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(
      (t) => t.length > 2 && !STOP_WORDS.has(t) && !subjectWords?.has(t)
    );
}

function buildBigrams(tokens: string[]): Set<string> {
  const bigrams = new Set<string>();
  for (let i = 0; i < tokens.length - 1; i++) {
    bigrams.add(`${tokens[i]}_${tokens[i + 1]}`);
  }
  return bigrams;
}

export function computeQuestionSimilarity(
  textA: string,
  textB: string,
  subjectHint?: string
): number {
  const subjectWords = subjectHint
    ? new Set(
        subjectHint
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, " ")
          .split(/\s+/)
          .filter((w) => w.length > 2)
      )
    : undefined;

  const tokensA = normalizeTokens(textA, subjectWords);
  const tokensB = normalizeTokens(textB, subjectWords);
  if (tokensA.length === 0 || tokensB.length === 0) return 0;

  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  let tokenIntersection = 0;
  for (const t of setA) {
    if (setB.has(t)) tokenIntersection++;
  }
  const tokenUnion = new Set([...setA, ...setB]).size;
  const jaccardUnigram = tokenUnion === 0 ? 0 : tokenIntersection / tokenUnion;

  const biA = buildBigrams(tokensA);
  const biB = buildBigrams(tokensB);
  let biIntersection = 0;
  for (const b of biA) {
    if (biB.has(b)) biIntersection++;
  }
  const biUnion = new Set([...biA, ...biB]).size;
  const jaccardBigram = biUnion === 0 ? jaccardUnigram : biIntersection / biUnion;

  return Number((0.6 * jaccardUnigram + 0.4 * jaccardBigram).toFixed(2));
}

export function validateQuestionPaper(
  paper: QuestionPaperContent,
  config: QuestionPaperConfig,
  semanticEmbeddings?: Map<string, number[]>
): ValidationReport {
  const blockingErrors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];
  const duplicatePairs: DuplicatePair[] = [];

  const allQuestions: Array<{
    sectionIndex: number;
    sectionTitle: string;
    question: QuestionItem;
    label: string;
  }> = [];

  const sectionBreakdown = paper.sections.map((section, sIdx) => {
    const expectedBlueprint = config.sectionBlueprints?.[sIdx];
    const sectionMarks = section.questions.reduce(
      (sum, q) => sum + (Number(q.marks) || 0),
      0
    );
    const expectedMarks = expectedBlueprint
      ? expectedBlueprint.questionCount * expectedBlueprint.marksPerQuestion
      : section.questions.length * (section.marksPerQuestion || 0);

    if (section.questions.length === 0) {
      blockingErrors.push({
        id: `err-empty-sec-${section.id}`,
        severity: "error",
        code: "EMPTY_SECTION",
        title: `${section.title} has no questions`,
        description:
          "Every section in the question paper must contain at least one question before approval.",
        sectionId: section.id,
      });
    }

    section.questions.forEach((q, qIdx) => {
      const label = `Sec ${String.fromCharCode(65 + sIdx)} · Q${q.questionNumber || qIdx + 1}`;
      allQuestions.push({
        sectionIndex: sIdx,
        sectionTitle: section.title,
        question: q,
        label,
      });

      if (!q.text || q.text.trim().length < 8) {
        blockingErrors.push({
          id: `err-blank-q-${q.id}`,
          severity: "error",
          code: "INVALID_QUESTION_TEXT",
          title: `${label} has incomplete question text`,
          description: "Question text must be meaningful and at least 8 characters long.",
          questionIds: [q.id],
          sectionId: section.id,
        });
      }

      if (!q.marks || q.marks <= 0) {
        blockingErrors.push({
          id: `err-marks-q-${q.id}`,
          severity: "error",
          code: "INVALID_QUESTION_MARKS",
          title: `${label} has invalid marks (${q.marks ?? 0})`,
          description: "Each question must carry positive marks greater than 0.",
          questionIds: [q.id],
          sectionId: section.id,
        });
      }

      if (q.type === "MCQ") {
        const validOpts = (q.options || []).filter((o) => o && o.trim().length > 0);
        if (validOpts.length < 2) {
          blockingErrors.push({
            id: `err-mcq-opts-${q.id}`,
            severity: "error",
            code: "MISSING_MCQ_OPTIONS",
            title: `${label} is missing answer options`,
            description: "MCQs must contain at least 2 non-empty choices.",
            questionIds: [q.id],
            sectionId: section.id,
          });
        }
        if (!q.correctAnswer || q.correctAnswer.trim().length === 0) {
          blockingErrors.push({
            id: `err-mcq-ans-${q.id}`,
            severity: "error",
            code: "MISSING_MCQ_ANSWER",
            title: `${label} has no marked correct answer`,
            description: "Identify the correct option for every MCQ in the answer key.",
            questionIds: [q.id],
            sectionId: section.id,
          });
        }
      }
    });

    return {
      sectionId: section.id,
      title: section.title,
      questionCount: section.questions.length,
      totalMarks: sectionMarks,
      expectedMarks,
    };
  });

  if (paper.sections.length === 0 || allQuestions.length === 0) {
    blockingErrors.push({
      id: "err-no-questions",
      severity: "error",
      code: "NO_QUESTIONS",
      title: "Question paper has no questions",
      description: "Generate or add questions before validating and approving the paper.",
    });
  }

  const computedTotalMarks = sectionBreakdown.reduce((s, b) => s + b.totalMarks, 0);
  const configuredTotalMarks = config.totalMarks || paper.header.totalMarks || 0;

  if (computedTotalMarks !== configuredTotalMarks) {
    blockingErrors.push({
      id: "err-total-marks-mismatch",
      severity: "error",
      code: "TOTAL_MARKS_MISMATCH",
      title: `Total marks mismatch (${computedTotalMarks} vs ${configuredTotalMarks} configured)`,
      description: `The sum of all question marks is ${computedTotalMarks}, which does not match the configured maximum marks of ${configuredTotalMarks}. Adjust question marks or add/remove questions.`,
    });
  }

  const computedQuestionCount = allQuestions.length;
  const configuredQuestionCount = config.questionCount || computedQuestionCount;
  if (computedQuestionCount !== configuredQuestionCount) {
    warnings.push({
      id: "warn-question-count",
      severity: "warning",
      code: "QUESTION_COUNT_DIFFERS",
      title: `Question count differs (${computedQuestionCount} vs ${configuredQuestionCount} target)`,
      description: `You configured ${configuredQuestionCount} questions, while the paper currently contains ${computedQuestionCount}.`,
    });
  }

  // Pairwise duplicate & similarity detection (Semantic embeddings + lexical check)
  const subjectHint = config.subject || paper.header.subject;
  for (let i = 0; i < allQuestions.length; i++) {
    for (let j = i + 1; j < allQuestions.length; j++) {
      const a = allQuestions[i];
      const b = allQuestions[j];
      const vecA = semanticEmbeddings?.get(a.question.id);
      const vecB = semanticEmbeddings?.get(b.question.id);
      const semanticScore =
        vecA && vecB
          ? Number(Math.max(0, cosineSimilarity(vecA, vecB)).toFixed(2))
          : null;
      const lexicalScore = computeQuestionSimilarity(
        a.question.text,
        b.question.text,
        subjectHint
      );

      let detectedSeverity: "error" | "warning" | null = null;
      let detectedScore = 0;
      let detectedMethod: "semantic" | "lexical" = "lexical";

      if (semanticScore !== null) {
        if (semanticScore >= 0.88) {
          detectedSeverity = "error";
          detectedScore = semanticScore;
          detectedMethod = "semantic";
        } else if (semanticScore >= 0.78) {
          detectedSeverity = "warning";
          detectedScore = semanticScore;
          detectedMethod = "semantic";
        }
      }

      if (lexicalScore >= 0.78 && detectedSeverity !== "error") {
        detectedSeverity = "error";
        detectedScore = Math.max(detectedScore, lexicalScore);
        detectedMethod = "lexical";
      } else if (lexicalScore >= 0.58 && detectedSeverity === null) {
        detectedSeverity = "warning";
        detectedScore = lexicalScore;
        detectedMethod = "lexical";
      }

      if (detectedSeverity === "error") {
        duplicatePairs.push({
          questionAId: a.question.id,
          questionANumber: a.label,
          questionBId: b.question.id,
          questionBNumber: b.label,
          similarity: detectedScore,
          method: detectedMethod,
          severity: "error",
          excerptA: a.question.text.slice(0, 120),
          excerptB: b.question.text.slice(0, 120),
        });
        blockingErrors.push({
          id: `err-dup-${a.question.id}-${b.question.id}`,
          severity: "error",
          code: "DUPLICATE_QUESTION",
          title: `Near-duplicate questions detected (${a.label} & ${b.label})`,
          description: `${Math.round(detectedScore * 100)}% ${
            detectedMethod === "semantic" ? "semantic meaning" : "textual"
          } overlap detected. Replace or regenerate one of these questions.`,
          questionIds: [a.question.id, b.question.id],
        });
      } else if (detectedSeverity === "warning") {
        duplicatePairs.push({
          questionAId: a.question.id,
          questionANumber: a.label,
          questionBId: b.question.id,
          questionBNumber: b.label,
          similarity: detectedScore,
          method: detectedMethod,
          severity: "warning",
          excerptA: a.question.text.slice(0, 120),
          excerptB: b.question.text.slice(0, 120),
        });
        warnings.push({
          id: `warn-sim-${a.question.id}-${b.question.id}`,
          severity: "warning",
          code: "SIMILAR_QUESTION",
          title: `Similar concept or wording (${a.label} & ${b.label})`,
          description: `${Math.round(detectedScore * 100)}% ${
            detectedMethod === "semantic" ? "semantic" : "textual"
          } overlap detected. Verify both questions test distinct concepts.`,
          questionIds: [a.question.id, b.question.id],
        });
      }
    }
  }

  // Difficulty distribution check
  const difficultyLevels: DifficultyLevel[] = ["Easy", "Medium", "Hard"];
  const difficultyBreakdown = difficultyLevels.map((level) => {
    const count = allQuestions.filter((item) => item.question.difficulty === level).length;
    const percentage =
      computedQuestionCount > 0 ? Math.round((count / computedQuestionCount) * 100) : 0;
    const targetPercentage = config.difficultyDistribution?.[level] ?? 0;
    if (
      computedQuestionCount >= 3 &&
      Math.abs(percentage - targetPercentage) > 20
    ) {
      warnings.push({
        id: `warn-diff-${level}`,
        severity: "warning",
        code: "DIFFICULTY_IMBALANCE",
        title: `${level} difficulty share is ${percentage}% (target ${targetPercentage}%)`,
        description: `Adjust difficulty of ${level.toLowerCase()} questions or regenerate to align closer with your target blueprint.`,
      });
    }
    return {
      level,
      count,
      percentage,
      targetPercentage,
    };
  });

  // Bloom's breakdown
  const bloomOrder: BloomLevel[] = [
    "Remember",
    "Understand",
    "Apply",
    "Analyze",
    "Evaluate",
    "Create",
  ];
  const bloomBreakdown = bloomOrder.map((level) => {
    const count = allQuestions.filter((item) => item.question.bloomLevel === level).length;
    return {
      level,
      count,
      percentage:
        computedQuestionCount > 0 ? Math.round((count / computedQuestionCount) * 100) : 0,
    };
  });

  // Unit coverage check
  const configuredUnits = config.units?.length
    ? config.units
    : Array.from(new Set(allQuestions.map((q) => q.question.unitOrTopic).filter(Boolean)));

  const unitCoverage = configuredUnits.map((unit) => {
    const unitLower = unit.toLowerCase();
    const matched = allQuestions.filter((item) => {
      const topic = (item.question.unitOrTopic || "").toLowerCase();
      return (
        topic === unitLower ||
        topic.includes(unitLower) ||
        unitLower.includes(topic)
      );
    });
    const totalMarks = matched.reduce((sum, m) => sum + (m.question.marks || 0), 0);
    const covered = matched.length > 0;
    if (!covered) {
      warnings.push({
        id: `warn-unit-${unit}`,
        severity: "warning",
        code: "UNCOVERED_UNIT",
        title: `Topic/Unit not covered: "${unit}"`,
        description: `No questions currently map to "${unit}". Consider adding or regenerating a question for complete syllabus coverage.`,
      });
    }
    return {
      unit,
      questionCount: matched.length,
      totalMarks,
      covered,
    };
  });

  // Unapproved / needsReview checks
  const unapprovedItems = allQuestions.filter((item) => !item.question.approved);
  const needsReviewItems = allQuestions.filter((item) => item.question.needsReview);
  const approvedQuestionCount = allQuestions.length - unapprovedItems.length;

  if (needsReviewItems.length > 0) {
    warnings.push({
      id: "warn-needs-review",
      severity: "warning",
      code: "QUESTIONS_FLAGGED_FOR_REVIEW",
      title: `${needsReviewItems.length} question(s) flagged for teacher review`,
      description:
        "Review highlighted questions and verify accuracy, phrasing, and marks before final approval.",
      questionIds: needsReviewItems.map((i) => i.question.id),
    });
  }

  if (unapprovedItems.length > 0) {
    warnings.push({
      id: "warn-unapproved-questions",
      severity: "warning",
      code: "UNAPPROVED_QUESTIONS",
      title: `${unapprovedItems.length} question(s) awaiting individual sign-off`,
      description:
        "AI-generated questions should be verified by the teacher. You can approve individual questions or approve the paper after inspection.",
      questionIds: unapprovedItems.map((i) => i.question.id),
    });
  }

  return {
    valid: blockingErrors.length === 0,
    computedTotalMarks,
    configuredTotalMarks,
    computedQuestionCount,
    configuredQuestionCount,
    approvedQuestionCount,
    unapprovedQuestionCount: unapprovedItems.length,
    sectionBreakdown,
    difficultyBreakdown,
    bloomBreakdown,
    unitCoverage,
    duplicatePairs,
    blockingErrors,
    warnings,
    validatedAt: new Date().toISOString(),
  };
}

export async function validateQuestionPaperSemantic(
  paper: QuestionPaperContent,
  config: QuestionPaperConfig
): Promise<ValidationReport> {
  const questions = paper.sections.flatMap((sec) => sec.questions);
  if (!hasGeminiKey() || questions.length < 2) {
    return validateQuestionPaper(paper, config);
  }

  const semanticEmbeddings = new Map<string, number[]>();
  const missing: Array<{ id: string; text: string; key: string }> = [];

  for (const q of questions) {
    const cleanText = q.text?.trim();
    if (!cleanText) continue;
    const key = cacheKeyForQuestion(cleanText);
    const cached = questionEmbeddingCache.get(key);
    if (cached) {
      semanticEmbeddings.set(q.id, cached);
    } else {
      missing.push({ id: q.id, text: cleanText, key });
    }
  }

  if (missing.length > 0) {
    try {
      const vectors = await embedTexts(missing.map((m) => m.text));
      missing.forEach((item, idx) => {
        const vec = vectors[idx];
        if (vec && vec.length > 0) {
          semanticEmbeddings.set(item.id, vec);
          if (questionEmbeddingCache.size >= 500) {
            const oldestKey = questionEmbeddingCache.keys().next().value;
            if (oldestKey) questionEmbeddingCache.delete(oldestKey);
          }
          questionEmbeddingCache.set(item.key, vec);
        }
      });
    } catch (err) {
      console.warn(
        "[validateQuestionPaperSemantic] Embedding check skipped:",
        err instanceof Error ? err.message : String(err)
      );
    }
  }

  return validateQuestionPaper(paper, config, semanticEmbeddings);
}
