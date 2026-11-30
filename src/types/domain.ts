export type BloomsLevel =
  | 'Remember'
  | 'Understand'
  | 'Apply'
  | 'Analyze'
  | 'Evaluate'
  | 'Create';

export const BLOOMS_LEVELS: BloomsLevel[] = [
  'Remember',
  'Understand',
  'Apply',
  'Analyze',
  'Evaluate',
  'Create',
];

export type DifficultyLevel = 'foundational' | 'intermediate' | 'advanced';

export type QuestionType =
  | 'mcq'
  | 'short_answer'
  | 'long_answer'
  | 'true_false'
  | 'fill_blank';

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: 'educator' | 'student' | 'researcher';
  institution?: string;
  createdAt: string;
}

export interface DocumentChapter {
  id: string;
  index: number;
  title: string;
  summary: string;
  keyTopics: string[];
  estimatedReadingMinutes: number;
  excerpt: string;
}

export interface DocumentConcept {
  id: string;
  term: string;
  explanation: string;
  chapterTitle: string;
  importance: 'core' | 'supporting';
}

export interface DocumentDefinition {
  id: string;
  term: string;
  definition: string;
  sourceContext: string;
  chapterTitle: string;
}

export interface EducationalDocument {
  id: string;
  userId: string;
  title: string;
  originalFilename: string;
  fileType: 'pdf' | 'docx' | 'pptx' | 'ppt' | 'txt';
  fileSizeBytes: number;
  storagePath: string;
  status: 'processing' | 'ready' | 'error';
  errorMessage?: string;
  extractionMethod: 'text' | 'ocr_gemini';
  pageCount: number;
  wordCount: number;
  subject: string;
  executiveOverview: string;
  extractedText: string;
  chapters: DocumentChapter[];
  concepts: DocumentConcept[];
  definitions: DocumentDefinition[];
  createdAt: string;
  updatedAt: string;
}

export type ChatbotRole = 'socratic_tutor' | 'exam_coach' | 'research_analyst' | 'quick_explainer';

export type ChatTaskMode = 'general' | 'deep_reasoning' | 'fast';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  modelUsed?: string;
  createdAt: string;
}

export interface ChatSession {
  id: string;
  userId: string;
  title: string;
  chatbotRole: ChatbotRole;
  taskMode: ChatTaskMode;
  documentId?: string;
  documentTitle?: string;
  messages: ChatMessage[];
  createdAt: string;
  updatedAt: string;
}

export type LearningContentType =
  | 'short_summary'
  | 'detailed_summary'
  | 'chapter_summary'
  | 'definitions'
  | 'key_concepts'
  | 'study_notes'
  | 'flashcards'
  | 'revision_guide';

export interface FlashcardItem {
  id: string;
  front: string;
  back: string;
  hint?: string;
  sourceReference: string;
  topic: string;
  mastered?: boolean;
}

export interface LearningArtifact {
  id: string;
  userId: string;
  documentId: string;
  documentTitle: string;
  chapterTitle: string;
  topic: string;
  contentType: LearningContentType;
  summaryLength: 'concise' | 'standard' | 'comprehensive';
  difficulty: DifficultyLevel;
  title: string;
  overview: string;
  sections: {
    heading: string;
    body: string;
    bulletPoints: string[];
    sourceReference: string;
  }[];
  definitions: {
    term: string;
    definition: string;
    sourceReference: string;
  }[];
  keyConcepts: {
    concept: string;
    explanation: string;
    application: string;
    sourceReference: string;
  }[];
  flashcards: FlashcardItem[];
  createdAt: string;
}

export interface AssessmentQuestion {
  id: string;
  index: number;
  type: QuestionType;
  questionText: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
  markingRubric: string[];
  sourceReference: string;
  topic: string;
  chapterTitle: string;
  difficulty: DifficultyLevel;
  marks: number;
  bloomsLevel: BloomsLevel;
  cognitiveProcess: string;
  classificationJustification: string;
  origin: 'ai' | 'human';
}

export interface Assessment {
  id: string;
  userId: string;
  documentId: string;
  documentTitle: string;
  title: string;
  chapterTitle: string;
  topic: string;
  difficulty: DifficultyLevel;
  totalMarks: number;
  questions: AssessmentQuestion[];
  qualityReportId?: string;
  createdAt: string;
}

export interface QuestionQualityIssue {
  questionIndex: number;
  questionId: string;
  dimension:
    | 'factual_accuracy'
    | 'source_relevance'
    | 'clarity'
    | 'ambiguity'
    | 'duplicate'
    | 'answer_correctness'
    | 'difficulty_appropriateness'
    | 'blooms_alignment';
  severity: 'high' | 'medium' | 'low';
  verificationStatus: 'verified_in_source' | 'partially_supported' | 'uncertain_needs_review';
  finding: string;
  suggestion: string;
}

export interface QualityReport {
  id: string;
  userId: string;
  assessmentId: string;
  assessmentTitle: string;
  overallScore: number;
  dimensions: {
    factualAccuracy: number;
    sourceRelevance: number;
    clarity: number;
    ambiguityControl: number;
    uniqueness: number;
    answerCorrectness: number;
    difficultyAppropriateness: number;
    bloomsAlignment: number;
  };
  groundingSummary: string;
  uncertaintyDisclaimer: string;
  duplicatePairs: {
    questionAIndex: number;
    questionBIndex: number;
    reason: string;
  }[];
  issues: QuestionQualityIssue[];
  improvementSuggestions: string[];
  questionsRequiringHumanReview: {
    questionIndex: number;
    questionId: string;
    reason: string;
  }[];
  createdAt: string;
}

export interface HumanQuestionEntry {
  id: string;
  userId: string;
  documentId?: string;
  topic: string;
  questionType: QuestionType;
  difficulty: DifficultyLevel;
  questionText: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
  bloomsLevel?: BloomsLevel;
  authorAlias: string;
  createdAt: string;
}

export interface BlindStudyQuestionPayload {
  studyItemId: string;
  itemToken: string;
  topic: string;
  questionType: QuestionType;
  difficulty: DifficultyLevel;
  questionText: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
}

export interface BlindRatingSubmission {
  id: string;
  userId: string;
  studyItemId: string;
  origin: 'ai' | 'human';
  topic: string;
  evaluatorAlias: string;
  clarity: number;
  relevance: number;
  accuracy: number;
  difficultyAppropriateness: number;
  notes: string;
  createdAt: string;
}

export interface BlindStudyAnalytics {
  totalRatings: number;
  aiCount: number;
  humanCount: number;
  aiAverages: {
    clarity: number;
    relevance: number;
    accuracy: number;
    difficulty: number;
    overall: number;
  };
  humanAverages: {
    clarity: number;
    relevance: number;
    accuracy: number;
    difficulty: number;
    overall: number;
  };
  aiStdDev: number;
  humanStdDev: number;
  recentRatings: BlindRatingSubmission[];
}

export interface QuizQuestionFeedback {
  questionId: string;
  questionIndex: number;
  questionText: string;
  type: QuestionType;
  topic: string;
  bloomsLevel: BloomsLevel;
  userAnswer: string;
  correctAnswer: string;
  isCorrect: boolean;
  marksAwarded: number;
  maxMarks: number;
  feedback: string;
  explanation: string;
  sourceReference: string;
}

export interface QuizAttempt {
  id: string;
  userId: string;
  assessmentId: string;
  assessmentTitle: string;
  documentTitle: string;
  scorePercentage: number;
  marksEarned: number;
  totalMarks: number;
  durationSeconds: number;
  weakTopics: string[];
  strongTopics: string[];
  feedbackItems: QuizQuestionFeedback[];
  createdAt: string;
}

export interface ActivityEvent {
  id: string;
  userId: string;
  type:
    | 'document_uploaded'
    | 'content_generated'
    | 'assessment_generated'
    | 'quality_evaluated'
    | 'quiz_completed'
    | 'blind_rating_submitted';
  title: string;
  detail: string;
  createdAt: string;
}

export interface DashboardSummary {
  metrics: {
    totalDocuments: number;
    summariesGenerated: number;
    flashcardsCreated: number;
    assessmentsGenerated: number;
    averageQuizScore: number | null;
    totalQuizAttempts: number;
    qualityEvaluationsRun: number;
    blindRatingsCollected: number;
  };
  bloomsDistribution: {
    level: BloomsLevel;
    count: number;
  }[];
  quizScoreTrend: {
    label: string;
    score: number;
    date: string;
    assessmentTitle: string;
  }[];
  topicPerformance: {
    topic: string;
    accuracy: number;
    attempts: number;
  }[];
  recentActivities: ActivityEvent[];
}
