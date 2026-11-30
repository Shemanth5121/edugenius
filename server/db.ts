import fs from 'node:fs';
import path from 'node:path';
import type {
  ActivityEvent,
  Assessment,
  BlindRatingSubmission,
  ChatSession,
  EducationalDocument,
  HumanQuestionEntry,
  LearningArtifact,
  QualityReport,
  QuizAttempt,
  UserProfile,
} from '../src/types/domain.ts';

export interface StoredUser extends UserProfile {
  passwordHash: string;
  passwordSalt: string;
}

export interface DatabaseSchema {
  users: StoredUser[];
  documents: EducationalDocument[];
  learningArtifacts: LearningArtifact[];
  assessments: Assessment[];
  qualityReports: QualityReport[];
  humanQuestions: HumanQuestionEntry[];
  blindRatings: BlindRatingSubmission[];
  quizAttempts: QuizAttempt[];
  activities: ActivityEvent[];
  chatSessions: ChatSession[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const DB_PATH = path.join(DATA_DIR, 'edugenius_db.json');

const EMPTY_DB: DatabaseSchema = {
  users: [],
  documents: [],
  learningArtifacts: [],
  assessments: [],
  qualityReports: [],
  humanQuestions: [],
  blindRatings: [],
  quizAttempts: [],
  activities: [],
  chatSessions: [],
};

function ensureDirs() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
}

let writeQueue: Promise<void> = Promise.resolve();
let cachedDb: DatabaseSchema | null = null;

export function readDb(): DatabaseSchema {
  ensureDirs();
  if (cachedDb) {
    return cachedDb;
  }
  if (!fs.existsSync(DB_PATH)) {
    cachedDb = structuredClone(EMPTY_DB);
    fs.writeFileSync(DB_PATH, JSON.stringify(cachedDb, null, 2), 'utf-8');
    return cachedDb;
  }
  try {
    const raw = fs.readFileSync(DB_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
    cachedDb = {
      users: parsed.users ?? [],
      documents: parsed.documents ?? [],
      learningArtifacts: parsed.learningArtifacts ?? [],
      assessments: parsed.assessments ?? [],
      qualityReports: parsed.qualityReports ?? [],
      humanQuestions: parsed.humanQuestions ?? [],
      blindRatings: parsed.blindRatings ?? [],
      quizAttempts: parsed.quizAttempts ?? [],
      activities: parsed.activities ?? [],
      chatSessions: parsed.chatSessions ?? [],
    };
    return cachedDb;
  } catch {
    cachedDb = structuredClone(EMPTY_DB);
    return cachedDb;
  }
}

export async function mutateDb<T>(mutator: (db: DatabaseSchema) => T | Promise<T>): Promise<T> {
  let result!: T;
  const operation = writeQueue.then(async () => {
    const db = readDb();
    result = await mutator(db);
    ensureDirs();
    const tmpPath = `${DB_PATH}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf-8');
    fs.renameSync(tmpPath, DB_PATH);
  });
  writeQueue = operation.catch(() => {});
  await operation;
  return result;
}

export function recordActivity(
  db: DatabaseSchema,
  userId: string,
  type: ActivityEvent['type'],
  title: string,
  detail: string
) {
  db.activities.unshift({
    id: crypto.randomUUID(),
    userId,
    type,
    title,
    detail,
    createdAt: new Date().toISOString(),
  });
  // Keep latest 100 events per user
  const userEvents = db.activities.filter((a) => a.userId === userId);
  if (userEvents.length > 100) {
    const keepIds = new Set(userEvents.slice(0, 100).map((a) => a.id));
    db.activities = db.activities.filter((a) => a.userId !== userId || keepIds.has(a.id));
  }
}
