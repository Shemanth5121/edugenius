import React from 'react';
import {
  Award,
  BookOpen,
  ClipboardCheck,
  FilePlus2,
  FileText,
  FlaskConical,
  GraduationCap,
  Layers,
  MessageSquare,
  ShieldCheck,
} from 'lucide-react';
import type { DashboardSummary } from '../../types/domain';
import { BloomsDistributionChart, QuizTrendChart } from '../charts/AnalyticsCharts';
import { Button, Card, ProgressBar, StatTile } from '../ui/DesignSystem';

export type WorkspaceTab =
  | 'dashboard'
  | 'documents'
  | 'learning'
  | 'assessments'
  | 'quality'
  | 'blind_study'
  | 'student_quiz'
  | 'chat';

interface DashboardViewProps {
  summary: DashboardSummary | null;
  loading: boolean;
  userName: string;
  onNavigate: (tab: WorkspaceTab) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  summary,
  loading,
  userName,
  onNavigate,
}) => {
  if (loading && !summary) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-32 bg-white border border-slate-200 rounded-xl" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-28 bg-white border border-slate-200 rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  const m = summary?.metrics || {
    totalDocuments: 0,
    summariesGenerated: 0,
    flashcardsCreated: 0,
    assessmentsGenerated: 0,
    averageQuizScore: null,
    totalQuizAttempts: 0,
    qualityEvaluationsRun: 0,
    blindRatingsCollected: 0,
  };

  return (
    <div className="space-y-6">
      {/* Elevated Architectural Hero Banner */}
      <div className="relative overflow-hidden bg-gradient-to-br from-navy-950 via-navy-900 to-navy-800 text-white rounded-2xl p-6 sm:p-8 border border-navy-700/60 shadow-sm">
        <div
          className="pointer-events-none absolute -right-16 -top-16 w-72 h-72 rounded-full opacity-25"
          style={{
            background: 'radial-gradient(circle, #3B82F6 0%, #6D28D9 45%, transparent 72%)',
          }}
        />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div>
            <p className="text-xs font-medium tracking-wide text-blue-300">
              EduGenius AI Intelligence Workspace
            </p>
            <h1 className="mt-1.5 text-2xl sm:text-3xl font-display font-bold text-white">
              Welcome back, {userName}
            </h1>
            <p className="mt-2 text-sm text-slate-300 max-w-2xl leading-relaxed">
              Transform Learning. Generate Knowledge. Master Assessments. Upload slide decks,
              PDFs, or notes to generate study guides, Bloom-classified exams, quality audits,
              and personalized AI tutoring.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Button
              variant="ai"
              size="md"
              icon={<FilePlus2 className="w-4 h-4" />}
              onClick={() => onNavigate('documents')}
            >
              Upload Slides / Docs
            </Button>
            <Button
              variant="secondary"
              size="md"
              icon={<MessageSquare className="w-4 h-4" />}
              onClick={() => onNavigate('chat')}
            >
              Ask AI Mentor
            </Button>
          </div>
        </div>
      </div>

      {/* Primary KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <StatTile
          label="Total Documents"
          value={m.totalDocuments}
          meta="PDF, PPTX, DOCX & TXT"
          icon={<FileText className="w-4 h-4" />}
          onClick={() => onNavigate('documents')}
        />
        <StatTile
          label="Study Materials"
          value={m.summariesGenerated}
          meta="Summaries, notes & guides"
          icon={<BookOpen className="w-4 h-4" />}
          onClick={() => onNavigate('learning')}
        />
        <StatTile
          label="Flashcards Created"
          value={m.flashcardsCreated}
          meta="Active-recall study cards"
          icon={<Layers className="w-4 h-4" />}
          onClick={() => onNavigate('learning')}
        />
        <StatTile
          label="Assessments Generated"
          value={m.assessmentsGenerated}
          meta={`${m.qualityEvaluationsRun} quality audits run`}
          icon={<ClipboardCheck className="w-4 h-4" />}
          onClick={() => onNavigate('assessments')}
        />
        <StatTile
          label="Average Quiz Score"
          value={m.averageQuizScore !== null ? `${m.averageQuizScore}%` : '—'}
          meta={`${m.totalQuizAttempts} quiz attempts`}
          icon={<Award className="w-4 h-4" />}
          onClick={() => onNavigate('student_quiz')}
        />
      </div>

      {/* Quick Action Workflow Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('chat')}
          className="text-left bg-white border border-slate-200/90 hover:border-blue-400 hover:shadow-sm rounded-xl p-4 transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-display font-semibold text-slate-900">
              AI Study Mentor
            </span>
            <MessageSquare className="w-4 h-4 text-violet-600" />
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Multi-turn Socratic &amp; exam coaching grounded in your files.
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('learning')}
          className="text-left bg-white border border-slate-200/90 hover:border-blue-400 hover:shadow-sm rounded-xl p-4 transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-display font-semibold text-slate-900">
              Learning Studio
            </span>
            <BookOpen className="w-4 h-4 text-blue-600" />
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Generate chapter summaries, definitions, and flashcards.
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('quality')}
          className="text-left bg-white border border-slate-200/90 hover:border-blue-400 hover:shadow-sm rounded-xl p-4 transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-display font-semibold text-slate-900">
              AI Quality Audit
            </span>
            <ShieldCheck className="w-4 h-4 text-blue-600" />
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Verify factual grounding, ambiguity, and Bloom alignment.
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('blind_study')}
          className="text-left bg-white border border-slate-200/90 hover:border-blue-400 hover:shadow-sm rounded-xl p-4 transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-display font-semibold text-slate-900">
              Blind Rating Study
            </span>
            <FlaskConical className="w-4 h-4 text-violet-600" />
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {m.blindRatingsCollected} blinded evaluations recorded so far.
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('student_quiz')}
          className="text-left bg-white border border-slate-200/90 hover:border-blue-400 hover:shadow-sm rounded-xl p-4 transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-display font-semibold text-slate-900">
              Attempt Quiz
            </span>
            <GraduationCap className="w-4 h-4 text-blue-600" />
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Practice generated tests with automated rubric grading.
          </p>
        </button>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-7">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-display font-semibold text-slate-900">
                Quiz Performance Progression
              </h2>
              <p className="text-xs text-slate-500">
                Percentage scores across your recent assessment attempts
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {m.totalQuizAttempts} total
            </span>
          </div>
          <QuizTrendChart data={summary?.quizScoreTrend || []} />
        </Card>

        <Card className="lg:col-span-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-display font-semibold text-slate-900">
                Bloom’s Taxonomy Coverage
              </h2>
              <p className="text-xs text-slate-500">
                Cognitive distribution across generated questions
              </p>
            </div>
          </div>
          <BloomsDistributionChart data={summary?.bloomsDistribution || []} />
        </Card>
      </div>

      {/* Topic Mastery & Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-display font-semibold text-slate-900">
                Topic Accuracy &amp; Focus Areas
              </h2>
              <p className="text-xs text-slate-500">
                Lowest-scoring topics appear first for targeted review
              </p>
            </div>
          </div>

          {!summary || summary.topicPerformance.length === 0 ? (
            <p className="text-sm text-slate-400 py-8 text-center">
              Complete a student quiz to identify weak and mastered topics.
            </p>
          ) : (
            <div className="space-y-4">
              {summary.topicPerformance.map((tp) => (
                <div key={tp.topic} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-800 truncate pr-3">{tp.topic}</span>
                    <span className="font-mono tabular-nums text-slate-600 shrink-0">
                      {tp.accuracy}% ({tp.attempts} items)
                    </span>
                  </div>
                  <ProgressBar
                    value={tp.accuracy}
                    tone={tp.accuracy >= 75 ? 'emerald' : tp.accuracy >= 50 ? 'amber' : 'red'}
                  />
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="lg:col-span-7">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-display font-semibold text-slate-900">
                Recent Workspace Activity
              </h2>
              <p className="text-xs text-slate-500">
                Persisted document analyses, generations, audits, and quiz submissions
              </p>
            </div>
          </div>

          {!summary || summary.recentActivities.length === 0 ? (
            <p className="text-sm text-slate-400 py-8 text-center">
              No activity recorded yet. Upload your first educational document or slide deck to get
              started.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {summary.recentActivities.map((act) => (
                <div key={act.id} className="py-3 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">{act.title}</p>
                    <p className="text-xs text-slate-500 mt-0.5 truncate">{act.detail}</p>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-slate-400 shrink-0">
                    {new Date(act.createdAt).toLocaleDateString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
};
