import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import {
  handleLogin,
  handleLogout,
  handleMe,
  handleRegister,
  requireAuth,
  type AuthenticatedRequest,
} from './server/auth.ts';
import { mutateDb, readDb, recordActivity, UPLOADS_DIR } from './server/db.ts';
import { extractTextFromBuffer } from './server/extract.ts';
import {
  chatWithGeminiMentor,
  classifyBloomsQuestionsWithGemini,
  evaluateAssessmentQualityWithGemini,
  generateAssessmentWithGemini,
  generateLearningContentWithGemini,
  gradeQuizResponsesWithGemini,
  understandDocumentWithGemini,
} from './server/gemini.ts';
import {
  BLOOMS_LEVELS,
  type Assessment,
  type BlindRatingSubmission,
  type BlindStudyAnalytics,
  type BlindStudyQuestionPayload,
  type BloomsLevel,
  type ChatbotRole,
  type ChatMessage,
  type ChatSession,
  type ChatTaskMode,
  type DashboardSummary,
  type DifficultyLevel,
  type EducationalDocument,
  type HumanQuestionEntry,
  type LearningArtifact,
  type LearningContentType,
  type QualityReport,
  type QuestionType,
  type QuizAttempt,
} from './src/types/domain.ts';

const PORT = 3000;

// Secret key for sealing Blind Rating Study origin tokens so origin cannot be guessed in browser network tab
const BLIND_CIPHER_KEY = crypto
  .createHash('sha256')
  .update(`edugenius-blind-study-${process.env.SESSION_SECRET || process.cwd()}`)
  .digest();

function sealBlindToken(payload: { studyItemId: string; origin: 'ai' | 'human'; topic: string }): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', BLIND_CIPHER_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf-8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString('base64url');
}

function unsealBlindToken(
  token: string
): { studyItemId: string; origin: 'ai' | 'human'; topic: string } | null {
  try {
    const raw = Buffer.from(token, 'base64url');
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const encrypted = raw.subarray(28);
    const decipher = crypto.createDecipheriv('aes-256-gcm', BLIND_CIPHER_KEY, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf-8');
    return JSON.parse(decrypted) as { studyItemId: string; origin: 'ai' | 'human'; topic: string };
  } catch {
    return null;
  }
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
});

function safeUploadSingle(req: Request, res: Response, next: NextFunction) {
  upload.single('file')(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({ error: 'File exceeds the 50 MB upload limit.' });
        return;
      }
      res.status(400).json({ error: `Upload error: ${err.message}` });
      return;
    }
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to read uploaded file.',
    });
  });
}

function resolveScopedSourceText(doc: EducationalDocument, chapterTitle: string): string {
  if (!chapterTitle || chapterTitle === 'All Chapters') {
    return doc.extractedText;
  }
  const chapter = doc.chapters.find((c) => c.title === chapterTitle);
  if (!chapter) return doc.extractedText;

  // Attempt to locate chapter excerpt/title region in extracted text for maximal grounding
  const idx = doc.extractedText.toLowerCase().indexOf(chapter.title.toLowerCase());
  if (idx !== -1) {
    const nextChapter = doc.chapters.find((c) => c.index === chapter.index + 1);
    const nextIdx = nextChapter
      ? doc.extractedText.toLowerCase().indexOf(nextChapter.title.toLowerCase(), idx + 10)
      : -1;
    const slice =
      nextIdx > idx
        ? doc.extractedText.slice(idx, nextIdx)
        : doc.extractedText.slice(idx, idx + 25000);
    if (slice.length > 250) {
      return `Chapter: ${chapter.title}\nSummary: ${chapter.summary}\n\n${slice}`;
    }
  }
  return `Chapter: ${chapter.title}\nSummary: ${chapter.summary}\nKey Topics: ${chapter.keyTopics.join(', ')}\nExcerpt: ${chapter.excerpt}\n\nFull Document Context:\n${doc.extractedText.slice(0, 20000)}`;
}

function computeMean(values: number[]): number {
  if (values.length === 0) return 0;
  return Number((values.reduce((acc, v) => acc + v, 0) / values.length).toFixed(2));
}

function computeStdDev(values: number[]): number {
  if (values.length < 2) return 0;
  const mean = values.reduce((acc, v) => acc + v, 0) / values.length;
  const variance = values.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / (values.length - 1);
  return Number(Math.sqrt(variance).toFixed(2));
}

function computeBlindAnalytics(ratings: BlindRatingSubmission[]): BlindStudyAnalytics {
  const ai = ratings.filter((r) => r.origin === 'ai');
  const human = ratings.filter((r) => r.origin === 'human');

  const avgFor = (list: BlindRatingSubmission[]) => {
    const clarity = computeMean(list.map((r) => r.clarity));
    const relevance = computeMean(list.map((r) => r.relevance));
    const accuracy = computeMean(list.map((r) => r.accuracy));
    const difficulty = computeMean(list.map((r) => r.difficultyAppropriateness));
    const overall =
      list.length === 0 ? 0 : Number(((clarity + relevance + accuracy + difficulty) / 4).toFixed(2));
    return { clarity, relevance, accuracy, difficulty, overall };
  };

  const itemOverall = (r: BlindRatingSubmission) =>
    (r.clarity + r.relevance + r.accuracy + r.difficultyAppropriateness) / 4;

  return {
    totalRatings: ratings.length,
    aiCount: ai.length,
    humanCount: human.length,
    aiAverages: avgFor(ai),
    humanAverages: avgFor(human),
    aiStdDev: computeStdDev(ai.map(itemOverall)),
    humanStdDev: computeStdDev(human.map(itemOverall)),
    recentRatings: ratings.slice(0, 30),
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));
  app.use(cookieParser());

  // Health endpoint
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', service: 'edugenius-ai' });
  });

  // ==========================================
  // AUTHENTICATION ROUTES
  // ==========================================
  app.post('/api/auth/register', handleRegister);
  app.post('/api/auth/login', handleLogin);
  app.post('/api/auth/logout', handleLogout);
  app.get('/api/auth/me', handleMe);

  // ==========================================
  // DOCUMENT MANAGEMENT ROUTES
  // ==========================================
  app.get('/api/documents', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = readDb();
    const docs = db.documents
      .filter((d) => d.userId === req.user!.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({ documents: docs });
  });

  app.get('/api/documents/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = readDb();
    const doc = db.documents.find((d) => d.id === req.params.id && d.userId === req.user!.id);
    if (!doc) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    res.json({ document: doc });
  });

  app.post(
    '/api/documents/upload',
    requireAuth,
    safeUploadSingle,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const userId = req.user!.id;
        const file = req.file;
        const rawNotesText = typeof req.body?.rawText === 'string' ? req.body.rawText.trim() : '';
        const customTitle = typeof req.body?.title === 'string' ? req.body.title.trim() : '';

        let buffer: Buffer;
        let originalFilename: string;
        let fileType: 'pdf' | 'docx' | 'pptx' | 'ppt' | 'txt';
        let fileSizeBytes: number;

        if (file) {
          const ext = path.extname(file.originalname).toLowerCase();
          if (ext === '.pdf') fileType = 'pdf';
          else if (ext === '.docx') fileType = 'docx';
          else if (ext === '.pptx') fileType = 'pptx';
          else if (ext === '.ppt') fileType = 'ppt';
          else if (ext === '.txt') fileType = 'txt';
          else {
            res.status(400).json({
              error: 'Unsupported file format. Please upload PDF, DOCX, PPTX, PPT, or TXT.',
            });
            return;
          }
          buffer = file.buffer;
          originalFilename = file.originalname;
          fileSizeBytes = file.size;
        } else if (rawNotesText.length >= 40) {
          fileType = 'txt';
          originalFilename = `${(customTitle || 'lecture-notes').replace(/[^a-zA-Z0-9_-]+/g, '_')}.txt`;
          buffer = Buffer.from(rawNotesText, 'utf-8');
          fileSizeBytes = buffer.length;
        } else {
          res.status(400).json({
            error:
              'Please upload a valid PDF, DOCX, PPTX, PPT, or TXT file (or paste at least 40 characters of notes).',
          });
          return;
        }

        const docId = crypto.randomUUID();
        const userUploadDir = path.join(UPLOADS_DIR, userId);
        if (!fs.existsSync(userUploadDir)) {
          fs.mkdirSync(userUploadDir, { recursive: true });
        }
        const safeName = `${docId}_${originalFilename.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
        const storagePath = path.join(userUploadDir, safeName);
        fs.writeFileSync(storagePath, buffer);

        // Extract text (with automatic Gemini OCR fallback for scanned PDFs)
        const extraction = await extractTextFromBuffer(buffer, fileType, originalFilename);

        // Run Gemini Document Understanding Engine
        const understanding = await understandDocumentWithGemini(extraction.text, originalFilename);
        const now = new Date().toISOString();

        const newDoc: EducationalDocument = {
          id: docId,
          userId,
          title: customTitle || understanding.title,
          originalFilename,
          fileType,
          fileSizeBytes,
          storagePath,
          status: 'ready',
          extractionMethod: extraction.extractionMethod,
          pageCount: extraction.pageCount,
          wordCount: extraction.wordCount,
          subject: understanding.subject,
          executiveOverview: understanding.executiveOverview,
          extractedText: extraction.text,
          chapters: understanding.chapters,
          concepts: understanding.concepts,
          definitions: understanding.definitions,
          createdAt: now,
          updatedAt: now,
        };

        await mutateDb((db) => {
          db.documents.unshift(newDoc);
          recordActivity(
            db,
            userId,
            'document_uploaded',
            `Analyzed "${newDoc.title}"`,
            `${newDoc.fileType.toUpperCase()} · ${newDoc.chapters.length} chapters · ${newDoc.wordCount.toLocaleString()} words`
          );
        });

        res.status(201).json({ document: newDoc });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Failed to process document.',
        });
      }
    }
  );

  app.post('/api/documents/:id/reanalyze', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const db = readDb();
      const doc = db.documents.find((d) => d.id === req.params.id && d.userId === req.user!.id);
      if (!doc) {
        res.status(404).json({ error: 'Document not found.' });
        return;
      }

      const understanding = await understandDocumentWithGemini(doc.extractedText, doc.originalFilename);
      const updated = await mutateDb((mutDb) => {
        const target = mutDb.documents.find((d) => d.id === doc.id && d.userId === req.user!.id);
        if (!target) return null;
        target.subject = understanding.subject;
        target.executiveOverview = understanding.executiveOverview;
        target.chapters = understanding.chapters;
        target.concepts = understanding.concepts;
        target.definitions = understanding.definitions;
        target.updatedAt = new Date().toISOString();
        return target;
      });

      res.json({ document: updated });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Re-analysis failed.',
      });
    }
  });

  app.delete('/api/documents/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const docId = req.params.id;
      const userId = req.user!.id;
      const removed = await mutateDb((db) => {
        const idx = db.documents.findIndex((d) => d.id === docId && d.userId === userId);
        if (idx === -1) return null;
        const [doc] = db.documents.splice(idx, 1);
        return doc;
      });

      if (!removed) {
        res.status(404).json({ error: 'Document not found.' });
        return;
      }

      if (removed.storagePath && fs.existsSync(removed.storagePath)) {
        fs.unlinkSync(removed.storagePath);
      }

      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to delete document.',
      });
    }
  });

  // ==========================================
  // LEARNING CONTENT GENERATION ROUTES
  // ==========================================
  app.get('/api/learning', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = readDb();
    const artifacts = db.learningArtifacts
      .filter((a) => a.userId === req.user!.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({ artifacts });
  });

  app.post('/api/learning/generate', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const userId = req.user!.id;
      const { documentId, chapterTitle, topic, contentType, summaryLength, difficulty } = req.body as {
        documentId?: string;
        chapterTitle?: string;
        topic?: string;
        contentType?: LearningContentType;
        summaryLength?: 'concise' | 'standard' | 'comprehensive';
        difficulty?: DifficultyLevel;
      };

      const db = readDb();
      const doc = db.documents.find((d) => d.id === documentId && d.userId === userId);
      if (!doc) {
        res.status(404).json({ error: 'Selected source document not found.' });
        return;
      }

      const resolvedChapter = chapterTitle?.trim() || 'All Chapters';
      const resolvedTopic = topic?.trim() || 'Core Concepts';
      const resolvedType: LearningContentType = contentType || 'study_notes';
      const resolvedLength = summaryLength || 'standard';
      const resolvedDifficulty: DifficultyLevel = difficulty || 'intermediate';

      const scopedText = resolveScopedSourceText(doc, resolvedChapter);
      const generated = await generateLearningContentWithGemini({
        sourceText: scopedText,
        documentTitle: doc.title,
        chapterTitle: resolvedChapter,
        topic: resolvedTopic,
        contentType: resolvedType,
        summaryLength: resolvedLength,
        difficulty: resolvedDifficulty,
      });

      const artifact: LearningArtifact = {
        id: crypto.randomUUID(),
        userId,
        documentId: doc.id,
        documentTitle: doc.title,
        chapterTitle: resolvedChapter,
        topic: resolvedTopic,
        contentType: resolvedType,
        summaryLength: resolvedLength,
        difficulty: resolvedDifficulty,
        title: generated.title,
        overview: generated.overview,
        sections: generated.sections,
        definitions: generated.definitions,
        keyConcepts: generated.keyConcepts,
        flashcards: generated.flashcards,
        createdAt: new Date().toISOString(),
      };

      await mutateDb((mutDb) => {
        mutDb.learningArtifacts.unshift(artifact);
        recordActivity(
          mutDb,
          userId,
          'content_generated',
          `Generated ${resolvedType.replace(/_/g, ' ')}`,
          `${doc.title} · ${artifact.flashcards.length} flashcards · ${resolvedDifficulty}`
        );
      });

      res.status(201).json({ artifact });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to generate learning content.',
      });
    }
  });

  app.patch(
    '/api/learning/:artifactId/flashcards/:cardId',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const { artifactId, cardId } = req.params;
        const { mastered } = req.body as { mastered?: boolean };

        const updated = await mutateDb((db) => {
          const artifact = db.learningArtifacts.find(
            (a) => a.id === artifactId && a.userId === req.user!.id
          );
          if (!artifact) return null;
          const card = artifact.flashcards.find((c) => c.id === cardId);
          if (!card) return null;
          card.mastered = Boolean(mastered);
          return artifact;
        });

        if (!updated) {
          res.status(404).json({ error: 'Flashcard not found.' });
          return;
        }
        res.json({ artifact: updated });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Failed to update flashcard state.',
        });
      }
    }
  );

  app.delete('/api/learning/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const deleted = await mutateDb((db) => {
      const idx = db.learningArtifacts.findIndex(
        (a) => a.id === req.params.id && a.userId === req.user!.id
      );
      if (idx === -1) return false;
      db.learningArtifacts.splice(idx, 1);
      return true;
    });
    if (!deleted) {
      res.status(404).json({ error: 'Learning resource not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // ==========================================
  // ASSESSMENT GENERATION & BLOOM'S ENGINE
  // ==========================================
  app.get('/api/assessments', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = readDb();
    const assessments = db.assessments
      .filter((a) => a.userId === req.user!.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({ assessments });
  });

  app.post('/api/assessments/generate', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const userId = req.user!.id;
      const {
        documentId,
        title,
        chapterTitle,
        topic,
        questionTypes,
        numQuestions,
        difficulty,
        marksPerQuestion,
      } = req.body as {
        documentId?: string;
        title?: string;
        chapterTitle?: string;
        topic?: string;
        questionTypes?: QuestionType[];
        numQuestions?: number;
        difficulty?: DifficultyLevel;
        marksPerQuestion?: number;
      };

      const db = readDb();
      const doc = db.documents.find((d) => d.id === documentId && d.userId === userId);
      if (!doc) {
        res.status(404).json({ error: 'Selected source document not found.' });
        return;
      }

      const validTypes: QuestionType[] =
        Array.isArray(questionTypes) && questionTypes.length > 0 ? questionTypes : ['mcq'];
      const resolvedChapter = chapterTitle?.trim() || 'All Chapters';
      const resolvedTopic = topic?.trim() || 'Core Curriculum';
      const resolvedDifficulty: DifficultyLevel = difficulty || 'intermediate';
      const resolvedMarks = Math.max(1, Math.min(20, Number(marksPerQuestion) || 2));
      const resolvedCount = Math.max(1, Math.min(20, Number(numQuestions) || 6));

      const scopedText = resolveScopedSourceText(doc, resolvedChapter);
      const questions = await generateAssessmentWithGemini({
        sourceText: scopedText,
        documentTitle: doc.title,
        chapterTitle: resolvedChapter,
        topic: resolvedTopic,
        questionTypes: validTypes,
        numQuestions: resolvedCount,
        difficulty: resolvedDifficulty,
        marksPerQuestion: resolvedMarks,
      });

      const assessment: Assessment = {
        id: crypto.randomUUID(),
        userId,
        documentId: doc.id,
        documentTitle: doc.title,
        title:
          title?.trim() ||
          `${doc.title} — ${resolvedChapter === 'All Chapters' ? 'Comprehensive' : resolvedChapter} Assessment`,
        chapterTitle: resolvedChapter,
        topic: resolvedTopic,
        difficulty: resolvedDifficulty,
        totalMarks: questions.reduce((sum, q) => sum + q.marks, 0),
        questions,
        createdAt: new Date().toISOString(),
      };

      await mutateDb((mutDb) => {
        mutDb.assessments.unshift(assessment);
        recordActivity(
          mutDb,
          userId,
          'assessment_generated',
          `Created "${assessment.title}"`,
          `${questions.length} questions · ${assessment.totalMarks} total marks · Bloom-classified`
        );
      });

      res.status(201).json({ assessment });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Assessment generation failed.',
      });
    }
  });

  app.post('/api/assessments/:id/reclassify', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const db = readDb();
      const assessment = db.assessments.find(
        (a) => a.id === req.params.id && a.userId === req.user!.id
      );
      if (!assessment) {
        res.status(404).json({ error: 'Assessment not found.' });
        return;
      }

      const classifications = await classifyBloomsQuestionsWithGemini(
        assessment.questions.map((q) => ({
          id: q.id,
          questionText: q.questionText,
          type: q.type,
          correctAnswer: q.correctAnswer,
        }))
      );

      const map = new Map(classifications.map((c) => [c.id, c]));
      const updated = await mutateDb((mutDb) => {
        const target = mutDb.assessments.find(
          (a) => a.id === assessment.id && a.userId === req.user!.id
        );
        if (!target) return null;
        for (const q of target.questions) {
          const match = map.get(q.id);
          if (match) {
            q.bloomsLevel = match.bloomsLevel;
            q.cognitiveProcess = match.cognitiveProcess;
            q.classificationJustification = match.classificationJustification;
          }
        }
        return target;
      });

      res.json({ assessment: updated });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Bloom reclassification failed.',
      });
    }
  });

  app.delete('/api/assessments/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const deleted = await mutateDb((db) => {
      const idx = db.assessments.findIndex(
        (a) => a.id === req.params.id && a.userId === req.user!.id
      );
      if (idx === -1) return false;
      db.assessments.splice(idx, 1);
      return true;
    });
    if (!deleted) {
      res.status(404).json({ error: 'Assessment not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // ==========================================
  // AI QUALITY EVALUATION ROUTES
  // ==========================================
  app.get('/api/quality', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = readDb();
    const reports = db.qualityReports
      .filter((r) => r.userId === req.user!.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({ reports });
  });

  app.post('/api/assessments/:id/evaluate', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const userId = req.user!.id;
      const db = readDb();
      const assessment = db.assessments.find(
        (a) => a.id === req.params.id && a.userId === userId
      );
      if (!assessment) {
        res.status(404).json({ error: 'Assessment not found.' });
        return;
      }
      const doc = db.documents.find((d) => d.id === assessment.documentId && d.userId === userId);
      const sourceText = doc
        ? resolveScopedSourceText(doc, assessment.chapterTitle)
        : 'Source document was deleted; verify every claim carefully and flag items lacking explicit grounding.';

      const evaluation = await evaluateAssessmentQualityWithGemini({
        sourceText,
        assessmentTitle: assessment.title,
        questions: assessment.questions,
      });

      const report: QualityReport = {
        id: crypto.randomUUID(),
        userId,
        assessmentId: assessment.id,
        assessmentTitle: assessment.title,
        overallScore: evaluation.overallScore,
        dimensions: evaluation.dimensions,
        groundingSummary: evaluation.groundingSummary,
        uncertaintyDisclaimer: evaluation.uncertaintyDisclaimer,
        duplicatePairs: evaluation.duplicatePairs,
        issues: evaluation.issues,
        improvementSuggestions: evaluation.improvementSuggestions,
        questionsRequiringHumanReview: evaluation.questionsRequiringHumanReview,
        createdAt: new Date().toISOString(),
      };

      await mutateDb((mutDb) => {
        mutDb.qualityReports.unshift(report);
        const target = mutDb.assessments.find((a) => a.id === assessment.id && a.userId === userId);
        if (target) {
          target.qualityReportId = report.id;
        }
        recordActivity(
          mutDb,
          userId,
          'quality_evaluated',
          `Quality Audit: ${assessment.title}`,
          `Composite score ${report.overallScore}/100 · ${report.questionsRequiringHumanReview.length} items flagged for review`
        );
      });

      res.status(201).json({ report });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Quality evaluation failed.',
      });
    }
  });

  // ==========================================
  // BLIND RATING STUDY ROUTES
  // ==========================================
  app.get('/api/blind-study/human-questions', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = readDb();
    const humanQuestions = db.humanQuestions
      .filter((h) => h.userId === req.user!.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({ humanQuestions });
  });

  app.post('/api/blind-study/human-questions', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const userId = req.user!.id;
      const {
        topic,
        questionType,
        difficulty,
        questionText,
        options,
        correctAnswer,
        explanation,
        authorAlias,
        documentId,
      } = req.body as {
        topic?: string;
        questionType?: QuestionType;
        difficulty?: DifficultyLevel;
        questionText?: string;
        options?: string[];
        correctAnswer?: string;
        explanation?: string;
        authorAlias?: string;
        documentId?: string;
      };

      if (!questionText?.trim() || !correctAnswer?.trim()) {
        res.status(400).json({ error: 'Question text and correct answer are required.' });
        return;
      }

      const qType: QuestionType = questionType || 'mcq';
      const cleanedOptions =
        qType === 'mcq'
          ? (Array.isArray(options) ? options.map((o) => o.trim()).filter(Boolean) : [])
          : qType === 'true_false'
            ? ['True', 'False']
            : [];

      if (qType === 'mcq' && cleanedOptions.length < 2) {
        res.status(400).json({ error: 'MCQ questions require at least 2 answer options.' });
        return;
      }

      const entry: HumanQuestionEntry = {
        id: crypto.randomUUID(),
        userId,
        documentId: documentId || undefined,
        topic: (topic || 'General').trim(),
        questionType: qType,
        difficulty: difficulty || 'intermediate',
        questionText: questionText.trim(),
        options: cleanedOptions,
        correctAnswer: correctAnswer.trim(),
        explanation: (explanation || '').trim(),
        authorAlias: (authorAlias || 'Faculty Author').trim(),
        createdAt: new Date().toISOString(),
      };

      await mutateDb((db) => {
        db.humanQuestions.unshift(entry);
      });

      res.status(201).json({ humanQuestion: entry });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to save human-written question.',
      });
    }
  });

  app.delete(
    '/api/blind-study/human-questions/:id',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const removed = await mutateDb((db) => {
        const idx = db.humanQuestions.findIndex(
          (h) => h.id === req.params.id && h.userId === req.user!.id
        );
        if (idx === -1) return false;
        db.humanQuestions.splice(idx, 1);
        return true;
      });
      if (!removed) {
        res.status(404).json({ error: 'Human question not found.' });
        return;
      }
      res.json({ ok: true });
    }
  );

  app.get('/api/blind-study/session', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = readDb();
    const userId = req.user!.id;

    // Collect AI-generated questions from user assessments
    const aiItems: BlindStudyQuestionPayload[] = [];
    for (const assessment of db.assessments.filter((a) => a.userId === userId)) {
      for (const q of assessment.questions) {
        aiItems.push({
          studyItemId: q.id,
          itemToken: sealBlindToken({
            studyItemId: q.id,
            origin: 'ai',
            topic: q.topic || assessment.topic,
          }),
          topic: q.topic || assessment.topic,
          questionType: q.type,
          difficulty: q.difficulty,
          questionText: q.questionText,
          options: q.options,
          correctAnswer: q.correctAnswer,
          explanation: q.explanation,
        });
      }
    }

    // Collect Human-written questions
    const humanItems: BlindStudyQuestionPayload[] = db.humanQuestions
      .filter((h) => h.userId === userId)
      .map((h) => ({
        studyItemId: h.id,
        itemToken: sealBlindToken({
          studyItemId: h.id,
          origin: 'human',
          topic: h.topic,
        }),
        topic: h.topic,
        questionType: h.questionType,
        difficulty: h.difficulty,
        questionText: h.questionText,
        options: h.options,
        correctAnswer: h.correctAnswer,
        explanation: h.explanation,
      }));

    // Merge and Fisher-Yates shuffle without exposing origin anywhere in the payload
    const combined = [...aiItems, ...humanItems];
    for (let i = combined.length - 1; i > 0; i--) {
      const j = crypto.randomInt(0, i + 1);
      [combined[i], combined[j]] = [combined[j], combined[i]];
    }

    res.json({
      items: combined,
      poolCounts: {
        aiAvailable: aiItems.length,
        humanAvailable: humanItems.length,
        totalAvailable: combined.length,
      },
    });
  });

  app.post('/api/blind-study/rate', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const userId = req.user!.id;
      const {
        itemToken,
        evaluatorAlias,
        clarity,
        relevance,
        accuracy,
        difficultyAppropriateness,
        notes,
      } = req.body as {
        itemToken?: string;
        evaluatorAlias?: string;
        clarity?: number;
        relevance?: number;
        accuracy?: number;
        difficultyAppropriateness?: number;
        notes?: string;
      };

      const decoded = itemToken ? unsealBlindToken(itemToken) : null;
      if (!decoded) {
        res.status(400).json({ error: 'Invalid or expired blind study item token.' });
        return;
      }

      const clampRating = (val: unknown) => Math.max(1, Math.min(5, Math.round(Number(val) || 3)));

      const submission: BlindRatingSubmission = {
        id: crypto.randomUUID(),
        userId,
        studyItemId: decoded.studyItemId,
        origin: decoded.origin,
        topic: decoded.topic,
        evaluatorAlias: (evaluatorAlias || 'Anonymous Evaluator').trim().slice(0, 60),
        clarity: clampRating(clarity),
        relevance: clampRating(relevance),
        accuracy: clampRating(accuracy),
        difficultyAppropriateness: clampRating(difficultyAppropriateness),
        notes: (notes || '').trim().slice(0, 600),
        createdAt: new Date().toISOString(),
      };

      const analytics = await mutateDb((db) => {
        db.blindRatings.unshift(submission);
        recordActivity(
          db,
          userId,
          'blind_rating_submitted',
          'Blind study evaluation recorded',
          `Topic: ${submission.topic} · Evaluator: ${submission.evaluatorAlias}`
        );
        return computeBlindAnalytics(db.blindRatings.filter((r) => r.userId === userId));
      });

      res.status(201).json({
        revealedOrigin: decoded.origin,
        submission,
        analytics,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to submit blind rating.',
      });
    }
  });

  app.get('/api/blind-study/analytics', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = readDb();
    const ratings = db.blindRatings
      .filter((r) => r.userId === req.user!.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({ analytics: computeBlindAnalytics(ratings) });
  });

  // ==========================================
  // STUDENT ASSESSMENT / QUIZ ROUTES
  // ==========================================
  app.get('/api/quizzes/history', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = readDb();
    const attempts = db.quizAttempts
      .filter((q) => q.userId === req.user!.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({ attempts });
  });

  app.post('/api/quizzes/:assessmentId/submit', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const userId = req.user!.id;
      const { answers, durationSeconds } = req.body as {
        answers?: Record<string, string>;
        durationSeconds?: number;
      };

      const db = readDb();
      const assessment = db.assessments.find(
        (a) => a.id === req.params.assessmentId && a.userId === userId
      );
      if (!assessment) {
        res.status(404).json({ error: 'Assessment not found.' });
        return;
      }

      const feedbackItems = await gradeQuizResponsesWithGemini(assessment.questions, answers || {});
      const marksEarned = Number(
        feedbackItems.reduce((sum, item) => sum + item.marksAwarded, 0).toFixed(2)
      );
      const totalMarks = feedbackItems.reduce((sum, item) => sum + item.maxMarks, 0);
      const scorePercentage =
        totalMarks > 0 ? Math.round((marksEarned / totalMarks) * 100) : 0;

      // Aggregate topic accuracy to identify weak vs strong topics
      const topicStats = new Map<string, { earned: number; max: number }>();
      for (const item of feedbackItems) {
        const key = item.topic || 'General';
        const cur = topicStats.get(key) || { earned: 0, max: 0 };
        cur.earned += item.marksAwarded;
        cur.max += item.maxMarks;
        topicStats.set(key, cur);
      }

      const weakTopics: string[] = [];
      const strongTopics: string[] = [];
      for (const [topicName, stats] of topicStats.entries()) {
        const ratio = stats.max > 0 ? stats.earned / stats.max : 0;
        if (ratio < 0.7) weakTopics.push(topicName);
        else strongTopics.push(topicName);
      }

      const attempt: QuizAttempt = {
        id: crypto.randomUUID(),
        userId,
        assessmentId: assessment.id,
        assessmentTitle: assessment.title,
        documentTitle: assessment.documentTitle,
        scorePercentage,
        marksEarned,
        totalMarks,
        durationSeconds: Math.max(1, Math.round(Number(durationSeconds) || 0)),
        weakTopics,
        strongTopics,
        feedbackItems,
        createdAt: new Date().toISOString(),
      };

      await mutateDb((mutDb) => {
        mutDb.quizAttempts.unshift(attempt);
        recordActivity(
          mutDb,
          userId,
          'quiz_completed',
          `Completed "${assessment.title}"`,
          `Score: ${scorePercentage}% (${marksEarned}/${totalMarks} marks)`
        );
      });

      res.status(201).json({ attempt });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to grade quiz attempt.',
      });
    }
  });

  // ==========================================
  // USER DASHBOARD AGGREGATION
  // ==========================================
  app.get('/api/dashboard', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = readDb();
    const userId = req.user!.id;

    const docs = db.documents.filter((d) => d.userId === userId);
    const artifacts = db.learningArtifacts.filter((a) => a.userId === userId);
    const assessments = db.assessments.filter((a) => a.userId === userId);
    const reports = db.qualityReports.filter((r) => r.userId === userId);
    const ratings = db.blindRatings.filter((r) => r.userId === userId);
    const attempts = db.quizAttempts
      .filter((q) => q.userId === userId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

    const flashcardsCreated = artifacts.reduce((sum, a) => sum + a.flashcards.length, 0);
    const averageQuizScore =
      attempts.length > 0
        ? Math.round(attempts.reduce((sum, a) => sum + a.scorePercentage, 0) / attempts.length)
        : null;

    const bloomsCounts = new Map<BloomsLevel, number>();
    for (const lvl of BLOOMS_LEVELS) bloomsCounts.set(lvl, 0);
    for (const assessment of assessments) {
      for (const q of assessment.questions) {
        bloomsCounts.set(q.bloomsLevel, (bloomsCounts.get(q.bloomsLevel) || 0) + 1);
      }
    }

    const topicAccMap = new Map<string, { earned: number; max: number; count: number }>();
    for (const att of attempts) {
      for (const item of att.feedbackItems) {
        const key = item.topic || 'General';
        const cur = topicAccMap.get(key) || { earned: 0, max: 0, count: 0 };
        cur.earned += item.marksAwarded;
        cur.max += item.maxMarks;
        cur.count += 1;
        topicAccMap.set(key, cur);
      }
    }

    const summary: DashboardSummary = {
      metrics: {
        totalDocuments: docs.length,
        summariesGenerated: artifacts.length,
        flashcardsCreated,
        assessmentsGenerated: assessments.length,
        averageQuizScore,
        totalQuizAttempts: attempts.length,
        qualityEvaluationsRun: reports.length,
        blindRatingsCollected: ratings.length,
      },
      bloomsDistribution: BLOOMS_LEVELS.map((level) => ({
        level,
        count: bloomsCounts.get(level) || 0,
      })),
      quizScoreTrend: attempts.slice(-10).map((a, idx) => ({
        label: `#${idx + 1}`,
        score: a.scorePercentage,
        date: a.createdAt,
        assessmentTitle: a.assessmentTitle,
      })),
      topicPerformance: Array.from(topicAccMap.entries())
        .map(([topic, stat]) => ({
          topic,
          accuracy: stat.max > 0 ? Math.round((stat.earned / stat.max) * 100) : 0,
          attempts: stat.count,
        }))
        .sort((a, b) => a.accuracy - b.accuracy)
        .slice(0, 8),
      recentActivities: db.activities.filter((a) => a.userId === userId).slice(0, 12),
    };

    res.json({ dashboard: summary });
  });

  // ==========================================
  // MULTI-TURN GEMINI CHATBOT ROUTES
  // ==========================================
  app.get('/api/chat/sessions', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = readDb();
    const sessions = db.chatSessions
      .filter((s) => s.userId === req.user!.id)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    res.json({ sessions });
  });

  app.post('/api/chat/sessions', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const userId = req.user!.id;
      const { title, chatbotRole, taskMode, documentId } = req.body as {
        title?: string;
        chatbotRole?: ChatbotRole;
        taskMode?: ChatTaskMode;
        documentId?: string;
      };

      const db = readDb();
      const doc = documentId
        ? db.documents.find((d) => d.id === documentId && d.userId === userId)
        : undefined;

      const now = new Date().toISOString();
      const session: ChatSession = {
        id: crypto.randomUUID(),
        userId,
        title: (title || (doc ? `${doc.title} Discussion` : 'New Study Session')).trim(),
        chatbotRole: chatbotRole || 'socratic_tutor',
        taskMode: taskMode || 'general',
        documentId: doc?.id,
        documentTitle: doc?.title,
        messages: [],
        createdAt: now,
        updatedAt: now,
      };

      await mutateDb((mutDb) => {
        mutDb.chatSessions.unshift(session);
      });

      res.status(201).json({ session });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to create chat session.',
      });
    }
  });

  app.post(
    '/api/chat/sessions/:id/message',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const userId = req.user!.id;
        const { message, chatbotRole, taskMode, documentId } = req.body as {
          message?: string;
          chatbotRole?: ChatbotRole;
          taskMode?: ChatTaskMode;
          documentId?: string;
        };

        const cleanMsg = (message || '').trim();
        if (!cleanMsg) {
          res.status(400).json({ error: 'Message cannot be empty.' });
          return;
        }

        const db = readDb();
        const session = db.chatSessions.find(
          (s) => s.id === req.params.id && s.userId === userId
        );
        if (!session) {
          res.status(404).json({ error: 'Chat session not found.' });
          return;
        }

        const effectiveRole = chatbotRole || session.chatbotRole;
        const effectiveMode = taskMode || session.taskMode;
        const effectiveDocId = documentId !== undefined ? documentId || undefined : session.documentId;
        const doc = effectiveDocId
          ? db.documents.find((d) => d.id === effectiveDocId && d.userId === userId)
          : undefined;

        const { reply, modelUsed } = await chatWithGeminiMentor({
          history: session.messages.map((m) => ({ role: m.role, content: m.content })),
          userMessage: cleanMsg,
          chatbotRole: effectiveRole,
          taskMode: effectiveMode,
          documentContext: doc
            ? {
                title: doc.title,
                subject: doc.subject,
                extractedText: doc.extractedText,
              }
            : undefined,
        });

        const now = new Date().toISOString();
        const userEntry: ChatMessage = {
          id: crypto.randomUUID(),
          role: 'user',
          content: cleanMsg,
          createdAt: now,
        };
        const assistantEntry: ChatMessage = {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: reply,
          modelUsed,
          createdAt: new Date().toISOString(),
        };

        const updatedSession = await mutateDb((mutDb) => {
          const target = mutDb.chatSessions.find(
            (s) => s.id === session.id && s.userId === userId
          );
          if (!target) return null;
          if (target.messages.length === 0 && target.title === 'New Study Session') {
            target.title = cleanMsg.slice(0, 56) + (cleanMsg.length > 56 ? '…' : '');
          }
          target.chatbotRole = effectiveRole;
          target.taskMode = effectiveMode;
          target.documentId = doc?.id;
          target.documentTitle = doc?.title;
          target.messages.push(userEntry, assistantEntry);
          target.updatedAt = assistantEntry.createdAt;
          return target;
        });

        res.json({ session: updatedSession, userMessage: userEntry, assistantMessage: assistantEntry });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Chat response failed.',
        });
      }
    }
  );

  app.delete('/api/chat/sessions/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const deleted = await mutateDb((db) => {
      const idx = db.chatSessions.findIndex(
        (s) => s.id === req.params.id && s.userId === req.user!.id
      );
      if (idx === -1) return false;
      db.chatSessions.splice(idx, 1);
      return true;
    });
    if (!deleted) {
      res.status(404).json({ error: 'Chat session not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // Ensure API errors always serialize as JSON rather than resetting or returning HTML
  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('API Error:', err);
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Internal server error.',
    });
  });

  // Vite dev middleware or static production assets
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`EduGenius AI server listening on http://0.0.0.0:${PORT}`);
  });
  server.requestTimeout = 180_000;
  server.headersTimeout = 65_000;
}

startServer().catch((err) => {
  console.error('Failed to start EduGenius AI server:', err);
  process.exit(1);
});
