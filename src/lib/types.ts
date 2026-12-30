export type DocumentStatus = "Uploaded" | "Processing" | "Processed" | "Failed";
export type DocumentFileType = "PDF" | "DOCX" | "TXT";

export type QuestionType = "MCQ" | "Short Answer" | "Long Answer" | "Case Study";
export type DifficultyLevel = "Easy" | "Medium" | "Hard";
export type BloomLevel =
  | "Remember"
  | "Understand"
  | "Apply"
  | "Analyze"
  | "Evaluate"
  | "Create";

export type PaperStatus = "Draft" | "Under Review" | "Approved";

export interface TeacherProfile {
  id: string;
  name: string;
  email: string;
  institution: string;
  department: string;
  designation: string;
  defaultInstructions: string;
  preferences: {
    defaultDurationMinutes: number;
    defaultTotalMarks: number;
    includeBloomByDefault: boolean;
    includeMarkingSchemeByDefault: boolean;
    compactPaperLayout: boolean;
  };
  hasCustomGeminiKey?: boolean;
  maskedGeminiKey?: string | null;
  activeAiSource?: "user-key" | "server-env" | "local-fallback";
  createdAt: string;
  updatedAt: string;
}

export interface StudyDocument {
  id: string;
  teacherId: string;
  title: string;
  fileName: string;
  fileType: DocumentFileType;
  subject: string;
  academicLevel: string;
  unitTags: string[];
  fileSize: number;
  filePath: string | null;
  extractedText: string;
  chunkCount: number;
  embeddedChunkCount?: number;
  status: DocumentStatus;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentChunk {
  id: string;
  documentId: string;
  teacherId: string;
  chunkIndex: number;
  content: string;
  unitHint: string | null;
  tokenCount: number;
  embedding: number[] | null;
  keywords: string[];
}

export interface RetrievedChunk {
  chunkId: string;
  documentId: string;
  documentTitle: string;
  chunkIndex: number;
  unitHint: string | null;
  content: string;
  score: number;
  vectorScore?: number;
  keywordScore?: number;
  matchedQuery?: string;
}

export interface QuestionSourceRef {
  documentId: string;
  documentTitle: string;
  chunkIndex: number;
  excerpt: string;
}

export interface QuestionItem {
  id: string;
  questionNumber: number;
  text: string;
  type: QuestionType;
  marks: number;
  difficulty: DifficultyLevel;
  bloomLevel: BloomLevel;
  unitOrTopic: string;
  courseOutcome?: string; // e.g., "CO1" .. "CO6"
  programOutcomes?: string; // e.g., "PO1, PO2"
  orWithPrevious?: boolean; // Optional "OR" divider before this question
  options?: string[];
  correctAnswer?: string;
  markingGuidance?: string;
  sourceRefs: QuestionSourceRef[];
  approved: boolean;
  needsReview: boolean;
  reviewNote?: string;
}

export interface PaperSection {
  id: string;
  title: string;
  description: string;
  questionType: QuestionType;
  marksPerQuestion: number;
  questions: QuestionItem[];
}

export interface QuestionPaperContent {
  header: {
    institutionName: string;
    institutionShortName?: string;
    organizationName?: string;
    department?: string;
    examName: string;
    subject: string;
    subjectCode?: string;
    className?: string;
    semester?: string;
    academicYear?: string;
    examDate?: string;
    preparationDate?: string;
    diNo?: string;
    revision?: string;
    setLabel: string;
    durationMinutes: number;
    totalMarks: number;
    academicTerm?: string;
  };
  generalInstructions: string[];
  sections: PaperSection[];
  generationMeta?: {
    mode: "gemini" | "local-rag-fallback";
    model: string;
    embeddingModel?: string;
    retrievalStrategy?: string;
    retrievedChunkCount: number;
    retrievedPassages?: RetrievedChunk[];
    fallbackReason?: string;
    generatedAt: string;
  };
}

export interface SectionBlueprint {
  id: string;
  title: string;
  questionType: QuestionType;
  questionCount: number;
  marksPerQuestion: number;
}

export interface QuestionPaperConfig {
  title: string;
  subject: string;
  subjectCode?: string;
  examName: string;
  institutionName: string;
  institutionShortName?: string;
  organizationName?: string;
  department?: string;
  className?: string;
  semester?: string;
  academicYear?: string;
  examDate?: string;
  diNo?: string;
  revision?: string;
  academicTerm?: string;
  setLabel: string;
  totalMarks: number;
  durationMinutes: number;
  questionCount: number;
  questionTypes: QuestionType[];
  difficultyDistribution: {
    Easy: number;
    Medium: number;
    Hard: number;
  };
  bloomEnabled: boolean;
  bloomLevels: BloomLevel[];
  units: string[];
  documentIds: string[];
  sectionBlueprints: SectionBlueprint[];
  additionalInstructions: string;
}

export interface ValidationIssue {
  id: string;
  severity: "error" | "warning";
  code: string;
  title: string;
  description: string;
  questionIds?: string[];
  sectionId?: string;
}

export interface DuplicatePair {
  questionAId: string;
  questionANumber: string;
  questionBId: string;
  questionBNumber: string;
  similarity: number;
  method?: "semantic" | "lexical";
  severity: "error" | "warning";
  excerptA: string;
  excerptB: string;
}

export interface ValidationReport {
  valid: boolean; // true when blockingErrors.length === 0
  computedTotalMarks: number;
  configuredTotalMarks: number;
  computedQuestionCount: number;
  configuredQuestionCount: number;
  approvedQuestionCount: number;
  unapprovedQuestionCount: number;
  sectionBreakdown: {
    sectionId: string;
    title: string;
    questionCount: number;
    totalMarks: number;
    expectedMarks: number;
  }[];
  difficultyBreakdown: {
    level: DifficultyLevel;
    count: number;
    percentage: number;
    targetPercentage: number;
  }[];
  bloomBreakdown: {
    level: BloomLevel;
    count: number;
    percentage: number;
  }[];
  unitCoverage: {
    unit: string;
    questionCount: number;
    totalMarks: number;
    covered: boolean;
  }[];
  duplicatePairs: DuplicatePair[];
  blockingErrors: ValidationIssue[];
  warnings: ValidationIssue[];
  validatedAt: string;
}

export interface QuestionPaperRecord {
  id: string;
  teacherId: string;
  title: string;
  subject: string;
  examName: string;
  institutionName: string;
  totalMarks: number;
  durationMinutes: number;
  status: PaperStatus;
  setLabel: string;
  config: QuestionPaperConfig;
  paper: QuestionPaperContent;
  validation: ValidationReport;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessageRecord {
  id: string;
  paperId: string;
  teacherId: string;
  role: "user" | "assistant" | "system";
  content: string;
  appliedSummary?: string | null;
  createdAt: string;
}

export interface ActivityLogRecord {
  id: string;
  teacherId: string;
  action: string;
  entityType: "document" | "paper" | "profile" | "exam";
  entityId: string;
  summary: string;
  createdAt: string;
}

// ============================================================
// Direct Exam Conductor Types
// ============================================================

export type ExamStatus =
  | "Draft"
  | "Scheduled"
  | "Live"
  | "Completed"
  | "Evaluation Pending"
  | "Evaluated"
  | "Results Published"
  | "Cancelled";

export type AttemptStatus =
  | "Not Started"
  | "Active"
  | "Disconnected"
  | "Submitted"
  | "Auto-Submitted"
  | "Terminated";

export type CameraStatus =
  | "Not Required"
  | "Pending"
  | "Connected"
  | "Disconnected"
  | "Denied";

export type ExamEvaluationStatus = "Pending" | "In Progress" | "Evaluated";
export type ViolationPolicy = "auto_submit" | "terminate";

export interface ExaminationRecord {
  id: string;
  teacherId: string;
  paperId: string | null;
  accessToken: string;
  title: string;
  subject: string;
  className: string;
  semester: string;
  batch: string;
  scheduledStartAt: string;
  durationMinutes: number;
  loginWindowMinutes: number;
  loginDeadlineAt: string;
  maxMarks: number;
  cameraRequired: boolean;
  allowCopyPaste: boolean;
  maxViolations: number;
  violationPolicy: ViolationPolicy;
  negativeMarkingRatio: number;
  instructions: string[];
  status: ExamStatus;
  effectiveStatus: ExamStatus;
  publishedAt: string | null;
  resultsPublishedAt: string | null;
  attemptCount?: number;
  submittedCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface ExamQuestionSnapshot {
  id: string;
  examId: string;
  sourcePaperId: string | null;
  institutionName: string;
  examName: string;
  subject: string;
  setLabel: string;
  header: QuestionPaperContent["header"];
  generalInstructions: string[];
  sections: PaperSection[];
  createdAt: string;
}

export interface StudentSanitizedQuestion {
  id: string;
  questionNumber: number;
  text: string;
  type: QuestionType;
  marks: number;
  unitOrTopic: string;
  orWithPrevious?: boolean;
  options?: string[];
}

export interface StudentSanitizedSection {
  id: string;
  title: string;
  description: string;
  questionType: QuestionType;
  marksPerQuestion: number;
  questions: StudentSanitizedQuestion[];
}

export interface StudentExamPaperView {
  institutionName: string;
  examName: string;
  subject: string;
  setLabel: string;
  generalInstructions: string[];
  sections: StudentSanitizedSection[];
}

export interface ExamAttemptRecord {
  id: string;
  examId: string;
  studentName: string;
  rollNumber: string;
  phoneNumber: string;
  status: AttemptStatus;
  startedAt: string | null;
  expiresAt: string | null;
  submittedAt: string | null;
  lastHeartbeatAt: string | null;
  cameraStatus: CameraStatus;
  violationCount: number;
  mcqScore: number;
  descriptiveScore: number;
  totalScore: number;
  evaluationStatus: ExamEvaluationStatus;
  terminationReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ExamResponseRecord {
  id: string;
  attemptId: string;
  examId: string;
  questionId: string;
  questionType: QuestionType;
  selectedOption: string | null;
  writtenAnswer: string | null;
  maxMarks: number;
  autoMcqMarks: number | null;
  awardedMarks: number | null;
  teacherFeedback: string | null;
  updatedAt: string;
}

export interface ExamEventRecord {
  id: string;
  examId: string;
  attemptId: string | null;
  actorType: "student" | "teacher" | "system";
  eventType: string;
  violationNumber: number;
  metadata: Record<string, unknown>;
  createdAt: string;
}
