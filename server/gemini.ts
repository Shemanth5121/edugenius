import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  AssessmentQuestion,
  BloomsLevel,
  ChatbotRole,
  ChatTaskMode,
  DifficultyLevel,
  DocumentChapter,
  DocumentConcept,
  DocumentDefinition,
  LearningContentType,
  QuestionType,
  QuizQuestionFeedback,
} from '../src/types/domain.ts';

const MODEL = 'gemini-4-hydrogen';
const FAST_MODEL = 'gemini-3.1-flash-lite';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add your Gemini API key in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient =
        msg.includes('503') ||
        msg.includes('500') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('ETIMEDOUT') ||
        msg.includes('ECONNRESET');
      if (!isTransient || attempt === maxRetries) {
        throw formatGeminiError(err);
      }
      await new Promise((r) => setTimeout(r, 700 * Math.pow(2, attempt)));
    }
  }
  throw formatGeminiError(lastError);
}

function formatGeminiError(err: unknown): Error {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED')) {
    return new Error(
      'Gemini API authentication failed. Please verify GEMINI_API_KEY in Settings > Secrets.'
    );
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
    return new Error(
      'Gemini API rate limit or quota reached. Please wait a moment and try again.'
    );
  }
  return err instanceof Error ? err : new Error(msg);
}

function parseJsonSafe<T>(rawText: string | undefined, fallbackDescription: string): T {
  if (!rawText || !rawText.trim()) {
    throw new Error(`AI returned an empty response while generating ${fallbackDescription}.`);
  }
  const trimmed = rawText
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    throw new Error(`AI produced malformed structured JSON for ${fallbackDescription}. Please retry.`);
  }
}

export function truncateSourceForPrompt(text: string, maxChars = 65000): string {
  if (text.length <= maxChars) return text;
  const head = text.slice(0, Math.floor(maxChars * 0.7));
  const tail = text.slice(-Math.floor(maxChars * 0.28));
  return `${head}\n\n[... middle excerpt omitted for token budget ...]\n\n${tail}`;
}

/**
 * OCR / Document transcription for scanned PDFs using Gemini multimodal PDF input.
 */
export async function ocrPdfWithGemini(pdfBase64: string, filename: string): Promise<string> {
  const ai = getAiClient();
  return withRetry(async () => {
    const response = await ai.models.generateContent({
      model: MODEL,
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: 'application/pdf',
              data: pdfBase64,
            },
          },
          {
            text: `Perform high-accuracy OCR and structural text extraction on this educational document (${filename}). Preserve headings, chapter titles, numbered lists, definitions, formulas, and paragraphs verbatim. Output only the extracted plain text without commentary.`,
          },
        ],
      },
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });
    const text = (response.text || '').trim();
    if (!text) {
      throw new Error('Scanned PDF OCR returned no readable text.');
    }
    return text;
  });
}

/**
 * OCR / Visual Slide Transcription for image-heavy PowerPoint decks.
 */
export async function ocrSlideImagesWithGemini(
  images: { mimeType: string; data: string }[],
  filename: string
): Promise<string> {
  const ai = getAiClient();
  return withRetry(async () => {
    const parts = [
      ...images.map((img) => ({
        inlineData: {
          mimeType: img.mimeType,
          data: img.data,
        },
      })),
      {
        text: `Transcribe all text, slide titles, bullet points, diagrams, and equations from these presentation slides (${filename}). Structure cleanly by slide. Output only the extracted educational content.`,
      },
    ];
    const response = await ai.models.generateContent({
      model: MODEL,
      contents: { parts },
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });
    const text = (response.text || '').trim();
    if (!text) {
      throw new Error('Slide OCR returned no readable content.');
    }
    return text;
  });
}

/**
 * A. Document Understanding Engine
 */
export async function understandDocumentWithGemini(
  extractedText: string,
  filename: string
): Promise<{
  title: string;
  subject: string;
  executiveOverview: string;
  chapters: DocumentChapter[];
  concepts: DocumentConcept[];
  definitions: DocumentDefinition[];
}> {
  const ai = getAiClient();
  const boundedText = truncateSourceForPrompt(extractedText, 65000);

  return withRetry(async () => {
    const response = await ai.models.generateContent({
      model: MODEL,
      contents: `Analyze the following educational document ("${filename}") and extract its pedagogical structure strictly grounded in the text.\n\nSOURCE DOCUMENT:\n${boundedText}`,
      config: {
        systemInstruction:
          'You are an expert curriculum architect and academic document analyzer. Extract real chapters/sections, core concepts, and verbatim-grounded definitions directly from the supplied source text. Do not invent facts outside the document. Provide clean, concise titles and accurate excerpts.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING, description: 'Clean academic title for the document.' },
            subject: {
              type: Type.STRING,
              description: 'Primary academic subject or discipline (e.g., Biology, Computer Science).',
            },
            executiveOverview: {
              type: Type.STRING,
              description: '3-5 sentence overview summarizing the scope and learning objectives of the document.',
            },
            chapters: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  index: { type: Type.INTEGER },
                  title: { type: Type.STRING },
                  summary: { type: Type.STRING },
                  keyTopics: { type: Type.ARRAY, items: { type: Type.STRING } },
                  estimatedReadingMinutes: { type: Type.INTEGER },
                  excerpt: {
                    type: Type.STRING,
                    description: 'Representative direct snippet or key passage from this section.',
                  },
                },
                required: ['index', 'title', 'summary', 'keyTopics', 'estimatedReadingMinutes', 'excerpt'],
              },
            },
            concepts: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  term: { type: Type.STRING },
                  explanation: { type: Type.STRING },
                  chapterTitle: { type: Type.STRING },
                  importance: { type: Type.STRING, enum: ['core', 'supporting'] },
                },
                required: ['term', 'explanation', 'chapterTitle', 'importance'],
              },
            },
            definitions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  term: { type: Type.STRING },
                  definition: { type: Type.STRING },
                  sourceContext: { type: Type.STRING },
                  chapterTitle: { type: Type.STRING },
                },
                required: ['term', 'definition', 'sourceContext', 'chapterTitle'],
              },
            },
          },
          required: ['title', 'subject', 'executiveOverview', 'chapters', 'concepts', 'definitions'],
        },
      },
    });

    const parsed = parseJsonSafe<{
      title: string;
      subject: string;
      executiveOverview: string;
      chapters: Omit<DocumentChapter, 'id'>[];
      concepts: Omit<DocumentConcept, 'id'>[];
      definitions: Omit<DocumentDefinition, 'id'>[];
    }>(response.text, 'document understanding');

    return {
      title: parsed.title || filename.replace(/\.[^.]+$/, ''),
      subject: parsed.subject || 'General Studies',
      executiveOverview: parsed.executiveOverview || '',
      chapters: (parsed.chapters || []).map((c, idx) => ({
        id: crypto.randomUUID(),
        index: c.index || idx + 1,
        title: c.title || `Section ${idx + 1}`,
        summary: c.summary || '',
        keyTopics: Array.isArray(c.keyTopics) ? c.keyTopics : [],
        estimatedReadingMinutes: Math.max(1, Number(c.estimatedReadingMinutes) || 5),
        excerpt: c.excerpt || '',
      })),
      concepts: (parsed.concepts || []).map((c) => ({
        id: crypto.randomUUID(),
        term: c.term,
        explanation: c.explanation,
        chapterTitle: c.chapterTitle || 'General',
        importance: c.importance === 'supporting' ? 'supporting' : 'core',
      })),
      definitions: (parsed.definitions || []).map((d) => ({
        id: crypto.randomUUID(),
        term: d.term,
        definition: d.definition,
        sourceContext: d.sourceContext || '',
        chapterTitle: d.chapterTitle || 'General',
      })),
    };
  });
}

/**
 * B. Learning Content Engine
 */
export async function generateLearningContentWithGemini(params: {
  sourceText: string;
  documentTitle: string;
  chapterTitle: string;
  topic: string;
  contentType: LearningContentType;
  summaryLength: 'concise' | 'standard' | 'comprehensive';
  difficulty: DifficultyLevel;
}) {
  const ai = getAiClient();
  const boundedSource = truncateSourceForPrompt(params.sourceText, 60000);

  const lengthGuidance =
    params.summaryLength === 'concise'
      ? 'Keep explanations crisp and focused (around 2-3 sections, concise bullets).'
      : params.summaryLength === 'comprehensive'
        ? 'Provide thorough academic depth with 4-6 well-structured sections, detailed bullets, and nuanced distinctions.'
        : 'Provide balanced study depth with 3-4 clear sections.';

  const contentGuidanceMap: Record<LearningContentType, string> = {
    short_summary: 'Create a tight, high-signal short summary capturing essential takeaways.',
    detailed_summary: 'Create a comprehensive detailed summary covering mechanisms, relationships, and evidence.',
    chapter_summary: 'Create a structured chapter-wise breakdown highlighting sequence and synthesis.',
    definitions: 'Focus primarily on extracting rigorous formal definitions with source context.',
    key_concepts: 'Focus primarily on deep conceptual explanations and real applications grounded in the text.',
    study_notes: 'Create structured exam-ready lecture study notes with organized headings and takeaways.',
    flashcards: 'Generate 8 to 12 high-yield active-recall flashcards (front question/cue, back concise accurate answer, optional hint, sourceReference).',
    revision_guide: 'Create a complete topic-wise revision guide combining overview, study sections, key definitions, and 6 active-recall flashcards.',
  };

  return withRetry(async () => {
    const response = await ai.models.generateContent({
      model: MODEL,
      contents: `Generate personalized learning material strictly grounded in the source material below.

Configuration:
- Document: ${params.documentTitle}
- Chapter Scope: ${params.chapterTitle || 'All Chapters'}
- Focus Topic: ${params.topic || 'Core material'}
- Requested Output Mode: ${params.contentType}
- Length Preference: ${params.summaryLength} (${lengthGuidance})
- Learner Difficulty Level: ${params.difficulty}
- Specific Directive: ${contentGuidanceMap[params.contentType]}

SOURCE TEXT:
${boundedSource}`,
      config: {
        systemInstruction:
          'You are an expert university instructional designer. Every statement, definition, concept, and flashcard MUST be grounded strictly in the provided source text. Include accurate sourceReference citations (e.g., chapter/section name or phrase anchor). Tailor vocabulary and depth to the requested difficulty level.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            overview: { type: Type.STRING },
            sections: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  heading: { type: Type.STRING },
                  body: { type: Type.STRING },
                  bulletPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
                  sourceReference: { type: Type.STRING },
                },
                required: ['heading', 'body', 'bulletPoints', 'sourceReference'],
              },
            },
            definitions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  term: { type: Type.STRING },
                  definition: { type: Type.STRING },
                  sourceReference: { type: Type.STRING },
                },
                required: ['term', 'definition', 'sourceReference'],
              },
            },
            keyConcepts: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  concept: { type: Type.STRING },
                  explanation: { type: Type.STRING },
                  application: { type: Type.STRING },
                  sourceReference: { type: Type.STRING },
                },
                required: ['concept', 'explanation', 'application', 'sourceReference'],
              },
            },
            flashcards: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  front: { type: Type.STRING },
                  back: { type: Type.STRING },
                  hint: { type: Type.STRING },
                  sourceReference: { type: Type.STRING },
                  topic: { type: Type.STRING },
                },
                required: ['front', 'back', 'sourceReference', 'topic'],
              },
            },
          },
          required: ['title', 'overview', 'sections', 'definitions', 'keyConcepts', 'flashcards'],
        },
      },
    });

    const parsed = parseJsonSafe<{
      title: string;
      overview: string;
      sections: { heading: string; body: string; bulletPoints: string[]; sourceReference: string }[];
      definitions: { term: string; definition: string; sourceReference: string }[];
      keyConcepts: { concept: string; explanation: string; application: string; sourceReference: string }[];
      flashcards: { front: string; back: string; hint?: string; sourceReference: string; topic: string }[];
    }>(response.text, 'learning content');

    return {
      title: parsed.title || `${params.documentTitle} — Study Resource`,
      overview: parsed.overview || '',
      sections: Array.isArray(parsed.sections) ? parsed.sections : [],
      definitions: Array.isArray(parsed.definitions) ? parsed.definitions : [],
      keyConcepts: Array.isArray(parsed.keyConcepts) ? parsed.keyConcepts : [],
      flashcards: (Array.isArray(parsed.flashcards) ? parsed.flashcards : []).map((fc) => ({
        id: crypto.randomUUID(),
        front: fc.front,
        back: fc.back,
        hint: fc.hint || '',
        sourceReference: fc.sourceReference || params.chapterTitle || 'Source document',
        topic: fc.topic || params.topic || 'General',
        mastered: false,
      })),
    };
  });
}

/**
 * C & D. Assessment Generation + Cognitive Bloom's Taxonomy Classification Engine
 */
export async function generateAssessmentWithGemini(params: {
  sourceText: string;
  documentTitle: string;
  chapterTitle: string;
  topic: string;
  questionTypes: QuestionType[];
  numQuestions: number;
  difficulty: DifficultyLevel;
  marksPerQuestion: number;
}): Promise<AssessmentQuestion[]> {
  const ai = getAiClient();
  const boundedSource = truncateSourceForPrompt(params.sourceText, 60000);
  const count = Math.min(Math.max(params.numQuestions, 1), 20);
  const typesStr = params.questionTypes.join(', ');

  return withRetry(async () => {
    const response = await ai.models.generateContent({
      model: MODEL,
      contents: `Generate an academic assessment of exactly ${count} questions grounded strictly in the provided source text.

Configuration:
- Document: ${params.documentTitle}
- Chapter Scope: ${params.chapterTitle || 'All Chapters'}
- Topic Focus: ${params.topic || 'Key concepts across selected chapter'}
- Allowed Question Types: ${typesStr} (distribute evenly across the requested types)
- Difficulty Level: ${params.difficulty}
- Marks per Question: ${params.marksPerQuestion}

Formatting Rules by Question Type:
1. "mcq": Must include EXACTLY 4 distinct plausible answer options in "options", "correctAnswer" must match one of the 4 options verbatim, plus explanation and sourceReference.
2. "true_false": Must include ["True", "False"] in "options", and "correctAnswer" must be "True" or "False".
3. "fill_blank": Question text must include a clear blank "_____", "options" should be [], and "correctAnswer" must be the exact expected word/phrase.
4. "short_answer": "options" should be [], provide a concise model answer in "correctAnswer", and 2-3 rubric criteria in "markingRubric".
5. "long_answer": "options" should be [], provide a structured model answer in "correctAnswer", and 3-5 rubric criteria in "markingRubric".

Bloom's Taxonomy Classification Rules (CRITICAL):
Classify every question into Remember, Understand, Apply, Analyze, Evaluate, or Create based on the ACTUAL COGNITIVE ACTIVITY REQUIRED by the learner to solve it — NEVER solely on surface action verbs. Provide a rigorous "cognitiveProcess" and "classificationJustification".

SOURCE TEXT:
${boundedSource}`,
      config: {
        systemInstruction:
          'You are an educational psychometrician and subject-matter assessment designer. Generate unambiguous, non-duplicate, factually accurate questions strictly grounded in the source text. Classify each question using revised Bloom’s Taxonomy by analyzing the cognitive task required rather than keyword matching.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            questions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  type: {
                    type: Type.STRING,
                    enum: ['mcq', 'short_answer', 'long_answer', 'true_false', 'fill_blank'],
                  },
                  questionText: { type: Type.STRING },
                  options: { type: Type.ARRAY, items: { type: Type.STRING } },
                  correctAnswer: { type: Type.STRING },
                  explanation: { type: Type.STRING },
                  markingRubric: { type: Type.ARRAY, items: { type: Type.STRING } },
                  sourceReference: { type: Type.STRING },
                  topic: { type: Type.STRING },
                  bloomsLevel: {
                    type: Type.STRING,
                    enum: ['Remember', 'Understand', 'Apply', 'Analyze', 'Evaluate', 'Create'],
                  },
                  cognitiveProcess: { type: Type.STRING },
                  classificationJustification: { type: Type.STRING },
                },
                required: [
                  'type',
                  'questionText',
                  'options',
                  'correctAnswer',
                  'explanation',
                  'markingRubric',
                  'sourceReference',
                  'topic',
                  'bloomsLevel',
                  'cognitiveProcess',
                  'classificationJustification',
                ],
              },
            },
          },
          required: ['questions'],
        },
      },
    });

    const parsed = parseJsonSafe<{
      questions: {
        type: QuestionType;
        questionText: string;
        options: string[];
        correctAnswer: string;
        explanation: string;
        markingRubric: string[];
        sourceReference: string;
        topic: string;
        bloomsLevel: BloomsLevel;
        cognitiveProcess: string;
        classificationJustification: string;
      }[];
    }>(response.text, 'assessment generation');

    const questions = (parsed.questions || []).slice(0, count);
    if (questions.length === 0) {
      throw new Error('No questions were generated from the source text.');
    }

    return questions.map((q, idx) => {
      let options = Array.isArray(q.options) ? q.options : [];
      if (q.type === 'true_false') {
        options = ['True', 'False'];
      } else if (q.type === 'mcq' && options.length !== 4) {
        options = options.slice(0, 4);
      } else if (q.type !== 'mcq') {
        options = [];
      }

      return {
        id: crypto.randomUUID(),
        index: idx + 1,
        type: q.type,
        questionText: q.questionText,
        options,
        correctAnswer: q.correctAnswer,
        explanation: q.explanation,
        markingRubric: Array.isArray(q.markingRubric) ? q.markingRubric : [],
        sourceReference: q.sourceReference || params.chapterTitle || 'Source document',
        topic: q.topic || params.topic || 'General',
        chapterTitle: params.chapterTitle || 'All Chapters',
        difficulty: params.difficulty,
        marks: params.marksPerQuestion,
        bloomsLevel: q.bloomsLevel,
        cognitiveProcess: q.cognitiveProcess,
        classificationJustification: q.classificationJustification,
        origin: 'ai' as const,
      };
    });
  });
}

/**
 * Re-run dedicated Cognitive Bloom's Taxonomy Classification on an existing question list
 */
export async function classifyBloomsQuestionsWithGemini(
  questions: { id: string; questionText: string; type: QuestionType; correctAnswer: string }[]
): Promise<
  {
    id: string;
    bloomsLevel: BloomsLevel;
    cognitiveProcess: string;
    classificationJustification: string;
  }[]
> {
  const ai = getAiClient();
  return withRetry(async () => {
    const response = await ai.models.generateContent({
      model: MODEL,
      contents: `Classify each question below into Revised Bloom's Taxonomy (Remember, Understand, Apply, Analyze, Evaluate, Create).
CRITICAL: Do NOT classify based solely on action verbs/keywords (e.g., "Explain" or "Describe" can actually require Analyze or Evaluate depending on context). Inspect the underlying cognitive activity required to formulate the correct answer.

Questions JSON:
${JSON.stringify(questions, null, 2)}`,
      config: {
        systemInstruction:
          'You are an educational assessment researcher specializing in Revised Bloom’s Taxonomy (Anderson & Krathwohl). Evaluate the true cognitive demand of each question.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            classifications: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  bloomsLevel: {
                    type: Type.STRING,
                    enum: ['Remember', 'Understand', 'Apply', 'Analyze', 'Evaluate', 'Create'],
                  },
                  cognitiveProcess: { type: Type.STRING },
                  classificationJustification: { type: Type.STRING },
                },
                required: ['id', 'bloomsLevel', 'cognitiveProcess', 'classificationJustification'],
              },
            },
          },
          required: ['classifications'],
        },
      },
    });

    const parsed = parseJsonSafe<{
      classifications: {
        id: string;
        bloomsLevel: BloomsLevel;
        cognitiveProcess: string;
        classificationJustification: string;
      }[];
    }>(response.text, 'Bloom classification');
    return parsed.classifications || [];
  });
}

/**
 * E. AI Quality Evaluation Engine (Source-Grounded Verification)
 */
export async function evaluateAssessmentQualityWithGemini(params: {
  sourceText: string;
  assessmentTitle: string;
  questions: AssessmentQuestion[];
}) {
  const ai = getAiClient();
  const boundedSource = truncateSourceForPrompt(params.sourceText, 55000);
  const compactQuestions = params.questions.map((q) => ({
    index: q.index,
    id: q.id,
    type: q.type,
    questionText: q.questionText,
    options: q.options,
    correctAnswer: q.correctAnswer,
    explanation: q.explanation,
    sourceReference: q.sourceReference,
    difficulty: q.difficulty,
    bloomsLevel: q.bloomsLevel,
  }));

  return withRetry(async () => {
    const response = await ai.models.generateContent({
      model: MODEL,
      contents: `Conduct an independent, skeptical academic quality audit of this assessment against its source document.

Assessment Title: ${params.assessmentTitle}

QUESTIONS TO AUDIT:
${JSON.stringify(compactQuestions, null, 2)}

SOURCE DOCUMENT FOR FACTUAL VERIFICATION:
${boundedSource}`,
      config: {
        systemInstruction:
          'You are an independent academic quality auditor. Cross-check every question and answer key against the provided source document text. IMPORTANT: Do NOT treat your own confidence as proof of factual correctness. If a claim cannot be explicitly verified in the provided source text, mark verificationStatus as "uncertain_needs_review" and flag it for human review. Detect semantic duplicates, ambiguous phrasing, flawed distractors, and Bloom taxonomy misalignments.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            overallScore: { type: Type.INTEGER, description: '0-100 composite quality score.' },
            dimensions: {
              type: Type.OBJECT,
              properties: {
                factualAccuracy: { type: Type.INTEGER },
                sourceRelevance: { type: Type.INTEGER },
                clarity: { type: Type.INTEGER },
                ambiguityControl: { type: Type.INTEGER },
                uniqueness: { type: Type.INTEGER },
                answerCorrectness: { type: Type.INTEGER },
                difficultyAppropriateness: { type: Type.INTEGER },
                bloomsAlignment: { type: Type.INTEGER },
              },
              required: [
                'factualAccuracy',
                'sourceRelevance',
                'clarity',
                'ambiguityControl',
                'uniqueness',
                'answerCorrectness',
                'difficultyAppropriateness',
                'bloomsAlignment',
              ],
            },
            groundingSummary: { type: Type.STRING },
            uncertaintyDisclaimer: { type: Type.STRING },
            duplicatePairs: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  questionAIndex: { type: Type.INTEGER },
                  questionBIndex: { type: Type.INTEGER },
                  reason: { type: Type.STRING },
                },
                required: ['questionAIndex', 'questionBIndex', 'reason'],
              },
            },
            issues: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  questionIndex: { type: Type.INTEGER },
                  questionId: { type: Type.STRING },
                  dimension: {
                    type: Type.STRING,
                    enum: [
                      'factual_accuracy',
                      'source_relevance',
                      'clarity',
                      'ambiguity',
                      'duplicate',
                      'answer_correctness',
                      'difficulty_appropriateness',
                      'blooms_alignment',
                    ],
                  },
                  severity: { type: Type.STRING, enum: ['high', 'medium', 'low'] },
                  verificationStatus: {
                    type: Type.STRING,
                    enum: ['verified_in_source', 'partially_supported', 'uncertain_needs_review'],
                  },
                  finding: { type: Type.STRING },
                  suggestion: { type: Type.STRING },
                },
                required: [
                  'questionIndex',
                  'questionId',
                  'dimension',
                  'severity',
                  'verificationStatus',
                  'finding',
                  'suggestion',
                ],
              },
            },
            improvementSuggestions: { type: Type.ARRAY, items: { type: Type.STRING } },
            questionsRequiringHumanReview: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  questionIndex: { type: Type.INTEGER },
                  questionId: { type: Type.STRING },
                  reason: { type: Type.STRING },
                },
                required: ['questionIndex', 'questionId', 'reason'],
              },
            },
          },
          required: [
            'overallScore',
            'dimensions',
            'groundingSummary',
            'uncertaintyDisclaimer',
            'duplicatePairs',
            'issues',
            'improvementSuggestions',
            'questionsRequiringHumanReview',
          ],
        },
      },
    });

    return parseJsonSafe<{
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
      duplicatePairs: { questionAIndex: number; questionBIndex: number; reason: string }[];
      issues: {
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
      }[];
      improvementSuggestions: string[];
      questionsRequiringHumanReview: { questionIndex: number; questionId: string; reason: string }[];
    }>(response.text, 'quality evaluation');
  });
}

/**
 * F. Student Assessment Subjective Answer Grading via Gemini
 */
export async function gradeQuizResponsesWithGemini(
  questions: AssessmentQuestion[],
  answers: Record<string, string>
): Promise<QuizQuestionFeedback[]> {
  const objectiveFeedback: QuizQuestionFeedback[] = [];
  const subjectiveItems: {
    question: AssessmentQuestion;
    userAnswer: string;
  }[] = [];

  for (const q of questions) {
    const userAns = (answers[q.id] || '').trim();
    if (q.type === 'mcq' || q.type === 'true_false' || q.type === 'fill_blank') {
      const normalizedUser = userAns.toLowerCase().replace(/\s+/g, ' ').trim();
      const normalizedCorrect = q.correctAnswer.toLowerCase().replace(/\s+/g, ' ').trim();
      const isCorrect = normalizedUser.length > 0 && normalizedUser === normalizedCorrect;
      objectiveFeedback.push({
        questionId: q.id,
        questionIndex: q.index,
        questionText: q.questionText,
        type: q.type,
        topic: q.topic,
        bloomsLevel: q.bloomsLevel,
        userAnswer: userAns || '(No answer submitted)',
        correctAnswer: q.correctAnswer,
        isCorrect,
        marksAwarded: isCorrect ? q.marks : 0,
        maxMarks: q.marks,
        feedback: isCorrect
          ? 'Correct response matching the verified answer key.'
          : `Incorrect. Expected "${q.correctAnswer}".`,
        explanation: q.explanation,
        sourceReference: q.sourceReference,
      });
    } else {
      subjectiveItems.push({ question: q, userAnswer: userAns });
    }
  }

  if (subjectiveItems.length === 0) {
    return objectiveFeedback.sort((a, b) => a.questionIndex - b.questionIndex);
  }

  const ai = getAiClient();
  const payload = subjectiveItems.map(({ question, userAnswer }) => ({
    questionId: question.id,
    questionText: question.questionText,
    maxMarks: question.marks,
    modelAnswer: question.correctAnswer,
    markingRubric: question.markingRubric,
    studentAnswer: userAnswer || '(No answer submitted)',
  }));

  const aiGrades = await withRetry(async () => {
    const response = await ai.models.generateContent({
      model: MODEL,
      contents: `Evaluate the student responses against the model answers and marking rubrics. Award fair partial marks (from 0 to maxMarks, allow 0.5 increments) and provide specific constructive feedback.\n\nITEMS:\n${JSON.stringify(payload, null, 2)}`,
      config: {
        systemInstruction:
          'You are an objective academic grader. Grade student answers strictly against the model answer and rubric. If no answer was submitted, award 0.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            grades: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  questionId: { type: Type.STRING },
                  marksAwarded: { type: Type.NUMBER },
                  isCorrect: { type: Type.BOOLEAN },
                  feedback: { type: Type.STRING },
                },
                required: ['questionId', 'marksAwarded', 'isCorrect', 'feedback'],
              },
            },
          },
          required: ['grades'],
        },
      },
    });
    const parsed = parseJsonSafe<{
      grades: { questionId: string; marksAwarded: number; isCorrect: boolean; feedback: string }[];
    }>(response.text, 'student answer grading');
    return parsed.grades || [];
  });

  const gradeMap = new Map(aiGrades.map((g) => [g.questionId, g]));
  for (const { question, userAnswer } of subjectiveItems) {
    const g = gradeMap.get(question.id);
    const marksAwarded = userAnswer
      ? Math.min(question.marks, Math.max(0, Number(g?.marksAwarded ?? 0)))
      : 0;
    const isCorrect = marksAwarded >= question.marks * 0.6;
    objectiveFeedback.push({
      questionId: question.id,
      questionIndex: question.index,
      questionText: question.questionText,
      type: question.type,
      topic: question.topic,
      bloomsLevel: question.bloomsLevel,
      userAnswer: userAnswer || '(No answer submitted)',
      correctAnswer: question.correctAnswer,
      isCorrect,
      marksAwarded,
      maxMarks: question.marks,
      feedback: g?.feedback || (userAnswer ? 'Evaluated against rubric.' : 'No response submitted.'),
      explanation: question.explanation,
      sourceReference: question.sourceReference,
    });
  }

  return objectiveFeedback.sort((a, b) => a.questionIndex - b.questionIndex);
}

/**
 * G. Multi-Turn Gemini Study Mentor Chatbot
 */
export async function chatWithGeminiMentor(params: {
  history: { role: 'user' | 'assistant'; content: string }[];
  userMessage: string;
  chatbotRole: ChatbotRole;
  taskMode: ChatTaskMode;
  documentContext?: {
    title: string;
    subject: string;
    extractedText: string;
  };
}): Promise<{ reply: string; modelUsed: string }> {
  const ai = getAiClient();

  const roleInstructions: Record<ChatbotRole, string> = {
    socratic_tutor:
      'You are EduGenius Socratic Tutor. Guide learners through concepts step-by-step using clear explanations, probing follow-up questions, and intuitive analogies rather than dumping final answers prematurely.',
    exam_coach:
      'You are EduGenius Exam & Assessment Coach. Help learners master exam topics, analyze why distractor options fail, connect questions to Bloom’s Taxonomy levels, and suggest targeted revision strategies.',
    research_analyst:
      'You are EduGenius Academic Research Analyst. Synthesize complex mechanisms, formal definitions, proofs, and comparative evidence with scholarly precision and structured clarity.',
    quick_explainer:
      'You are EduGenius Quick Explainer. Deliver crisp, high-signal definitions, concise bullet takeaways, and memorable mnemonics in minimal words.',
  };

  let systemInstruction = roleInstructions[params.chatbotRole];
  if (params.documentContext) {
    const excerpt = truncateSourceForPrompt(params.documentContext.extractedText, 35000);
    systemInstruction += `\n\nATTACHED SOURCE DOCUMENT ("${params.documentContext.title}", Subject: ${params.documentContext.subject}):\nGround your answers in this document whenever relevant and cite slide/chapter sections accurately. If something is outside the document, explicitly state so.\n\n${excerpt}`;
  }

  const modelToUse = params.taskMode === 'fast' ? FAST_MODEL : MODEL;
  const thinkingConfig =
    params.taskMode === 'fast'
      ? undefined
      : {
          thinkingLevel:
            params.taskMode === 'deep_reasoning' ? ThinkingLevel.HIGH : ThinkingLevel.MEDIUM,
        };

  return withRetry(async () => {
    const chat = ai.chats.create({
      model: modelToUse,
      history: params.history.slice(-20).map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      })),
      config: {
        systemInstruction,
        ...(thinkingConfig ? { thinkingConfig } : {}),
      },
    });

    const response = await chat.sendMessage({
      message: params.userMessage,
    });

    const reply = (response.text || '').trim();
    if (!reply) {
      throw new Error('The AI tutor returned an empty response. Please try again.');
    }
    return { reply, modelUsed: modelToUse };
  });
}

