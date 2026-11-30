import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  GraduationCap,
  History,
  Play,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import type { Assessment, QuizAttempt } from '../../types/domain';
import { Button, Card, EmptyState, ProgressBar } from '../ui/DesignSystem';

interface StudentQuizViewProps {
  assessments: Assessment[];
  attempts: QuizAttempt[];
  initialAssessmentId?: string | null;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
  onReviewTopicInLearning: () => void;
}

export const StudentQuizView: React.FC<StudentQuizViewProps> = ({
  assessments,
  attempts,
  initialAssessmentId,
  onRefresh,
  onNotify,
  onReviewTopicInLearning,
}) => {
  const [activeAssessment, setActiveAssessment] = useState<Assessment | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [latestResult, setLatestResult] = useState<QuizAttempt | null>(null);

  useEffect(() => {
    if (initialAssessmentId) {
      const target = assessments.find((a) => a.id === initialAssessmentId);
      if (target) {
        startAttempt(target);
      }
    }
  }, [initialAssessmentId, assessments]);

  useEffect(() => {
    if (!activeAssessment) return;
    const timer = window.setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeAssessment]);

  const startAttempt = (assessment: Assessment) => {
    setActiveAssessment(assessment);
    setAnswers({});
    setElapsedSeconds(0);
    setLatestResult(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAssessment) return;
    setSubmitting(true);
    try {
      const res = await apiFetch<{ attempt: QuizAttempt }>(
        `/api/quizzes/${activeAssessment.id}/submit`,
        {
          method: 'POST',
          body: JSON.stringify({ answers, durationSeconds: elapsedSeconds }),
        }
      );
      setLatestResult(res.attempt);
      setActiveAssessment(null);
      await onRefresh();
      onNotify(
        'success',
        `Quiz graded: ${res.attempt.scorePercentage}% (${res.attempt.marksEarned}/${res.attempt.totalMarks} marks).`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Quiz submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  // Active Quiz Runner Mode
  if (activeAssessment) {
    const answeredCount = activeAssessment.questions.filter(
      (q) => (answers[q.id] || '').trim().length > 0
    ).length;

    return (
      <div className="max-w-4xl mx-auto space-y-6">
        <Card>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-xs text-slate-500">
                {activeAssessment.documentTitle} · {activeAssessment.totalMarks} Total Marks
              </p>
              <h2 className="mt-1 text-xl font-display font-bold text-slate-900">
                {activeAssessment.title}
              </h2>
            </div>

            <div className="flex items-center gap-4 shrink-0">
              <div className="flex items-center gap-1.5 text-sm font-mono tabular-nums text-slate-700">
                <Clock className="w-4 h-4 text-blue-600" />
                {formatTimer(elapsedSeconds)}
              </div>
              <Button variant="secondary" size="sm" onClick={() => setActiveAssessment(null)}>
                Exit Quiz
              </Button>
            </div>
          </div>

          <div className="mt-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Completion Progress</span>
              <span className="font-mono tabular-nums">
                {answeredCount} / {activeAssessment.questions.length} answered
              </span>
            </div>
            <ProgressBar value={answeredCount} max={activeAssessment.questions.length} />
          </div>
        </Card>

        <form onSubmit={handleSubmit} className="space-y-4">
          {activeAssessment.questions.map((q) => (
            <Card key={q.id}>
              <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
                <span>
                  Question {q.index} · {q.topic} · Bloom’s: {q.bloomsLevel}
                </span>
                <span className="font-mono tabular-nums">
                  {q.marks} {q.marks === 1 ? 'mark' : 'marks'}
                </span>
              </div>
              <p className="text-sm font-medium text-slate-900 leading-relaxed mb-4">
                {q.questionText}
              </p>

              {(q.type === 'mcq' || q.type === 'true_false') && (
                <div className="space-y-2">
                  {q.options.map((opt, idx) => {
                    const checked = answers[q.id] === opt;
                    return (
                      <label
                        key={idx}
                        className={`flex items-center gap-3 px-4 py-3 rounded-lg border text-sm transition-colors cursor-pointer ${
                          checked
                            ? 'bg-blue-50 border-blue-500 text-slate-900 font-medium'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type="radio"
                          name={`q-${q.id}`}
                          value={opt}
                          checked={checked}
                          onChange={() => setAnswers((prev) => ({ ...prev, [q.id]: opt }))}
                          className="accent-blue-600"
                        />
                        <span>{opt}</span>
                      </label>
                    );
                  })}
                </div>
              )}

              {q.type === 'fill_blank' && (
                <input
                  type="text"
                  value={answers[q.id] || ''}
                  onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                  placeholder="Type the missing term or phrase..."
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              )}

              {(q.type === 'short_answer' || q.type === 'long_answer') && (
                <textarea
                  rows={q.type === 'long_answer' ? 5 : 3}
                  value={answers[q.id] || ''}
                  onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                  placeholder="Write your response (evaluated against the verified rubric)..."
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              )}
            </Card>
          ))}

          <div className="flex justify-end">
            <Button type="submit" variant="ai" size="lg" loading={submitting}>
              {submitting ? 'Grading Answers...' : 'Submit Assessment'}
            </Button>
          </div>
        </form>
      </div>
    );
  }

  // Review Result Mode (selected from submission or history)
  const displayedAttempt = latestResult;

  return (
    <div className="space-y-6">
      {displayedAttempt && (
        <Card>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200">
            <div>
              <p className="text-xs text-slate-500">
                Assessment Result · Completed in {formatTimer(displayedAttempt.durationSeconds)}
              </p>
              <h2 className="mt-1 text-xl font-display font-bold text-slate-900">
                {displayedAttempt.assessmentTitle}
              </h2>
            </div>
            <div className="flex items-center gap-6 shrink-0">
              <div>
                <p className="text-xs text-slate-500">Marks Earned</p>
                <p className="text-lg font-mono font-bold text-slate-900 tabular-nums">
                  {displayedAttempt.marksEarned} / {displayedAttempt.totalMarks}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Score</p>
                <p className="text-3xl font-display font-bold text-blue-600 tabular-nums">
                  {displayedAttempt.scorePercentage}%
                </p>
              </div>
            </div>
          </div>

          {/* Weak & Strong Topics Summary */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 py-5 border-b border-slate-200">
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
              <p className="text-xs font-semibold text-slate-900">Weak Topics Identified</p>
              {displayedAttempt.weakTopics.length === 0 ? (
                <p className="mt-1 text-xs text-emerald-700">
                  No weak topics detected (all topics ≥ 70%).
                </p>
              ) : (
                <div className="mt-2 flex items-center justify-between gap-3">
                  <p className="text-xs text-red-700">
                    {displayedAttempt.weakTopics.join(' · ')}
                  </p>
                  <Button variant="secondary" size="sm" onClick={onReviewTopicInLearning}>
                    Review in Learning Studio
                  </Button>
                </div>
              )}
            </div>

            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
              <p className="text-xs font-semibold text-slate-900">Strong Topics</p>
              <p className="mt-1 text-xs text-emerald-700">
                {displayedAttempt.strongTopics.length > 0
                  ? displayedAttempt.strongTopics.join(' · ')
                  : 'Review explanations below to build topic mastery.'}
              </p>
            </div>
          </div>

          {/* Item-by-Item Feedback */}
          <div className="divide-y divide-slate-100 pt-2">
            {displayedAttempt.feedbackItems.map((fb) => (
              <div key={fb.questionId} className="py-4 space-y-2">
                <div className="flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2">
                    {fb.isCorrect ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <XCircle className="w-4 h-4 text-red-600 shrink-0" />
                    )}
                    <span className="font-mono font-semibold text-slate-900">
                      Q{fb.questionIndex}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="text-slate-500">{fb.topic}</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-slate-500">Bloom’s: {fb.bloomsLevel}</span>
                  </div>
                  <span className="font-mono font-semibold tabular-nums text-slate-800">
                    {fb.marksAwarded} / {fb.maxMarks} marks
                  </span>
                </div>

                <p className="text-sm font-medium text-slate-900">{fb.questionText}</p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <span className="font-semibold text-slate-700">Your Answer:</span>{' '}
                    <span className="text-slate-800">{fb.userAnswer}</span>
                  </div>
                  <div className="p-3 rounded-lg bg-emerald-50/70 border border-emerald-200">
                    <span className="font-semibold text-emerald-900">Verified Key:</span>{' '}
                    <span className="text-emerald-950">{fb.correctAnswer}</span>
                  </div>
                </div>
                <p className="text-xs text-slate-700">
                  <span className="font-semibold">Evaluation:</span> {fb.feedback}
                </p>
                <p className="text-xs text-slate-500">
                  <span className="font-semibold">Explanation:</span> {fb.explanation} · Reference:{' '}
                  {fb.sourceReference}
                </p>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Available Assessments + History */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <Card className="lg:col-span-7">
          <div className="mb-4">
            <h2 className="text-lg font-display font-bold text-slate-900">
              Available Practice Assessments
            </h2>
            <p className="text-xs text-slate-500">
              Attempt any generated assessment with automatic grading and topic diagnostics.
            </p>
          </div>

          {assessments.length === 0 ? (
            <EmptyState
              icon={<GraduationCap className="w-6 h-6" />}
              title="No Assessments Ready to Attempt"
              description="Generate an assessment from your uploaded documents first, then return here to take the quiz."
            />
          ) : (
            <div className="divide-y divide-slate-100">
              {assessments.map((a) => (
                <div
                  key={a.id}
                  className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">{a.title}</p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {a.documentTitle} · {a.questions.length} questions · {a.totalMarks} marks ·{' '}
                      <span className="capitalize">{a.difficulty}</span>
                    </p>
                  </div>
                  <Button
                    variant="primary"
                    size="sm"
                    icon={<Play className="w-3.5 h-3.5" />}
                    onClick={() => startAttempt(a)}
                  >
                    Start Attempt
                  </Button>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="lg:col-span-5">
          <div className="flex items-center gap-2 mb-4">
            <History className="w-4 h-4 text-slate-500" />
            <h3 className="text-base font-display font-semibold text-slate-900">
              Attempt History ({attempts.length})
            </h3>
          </div>

          {attempts.length === 0 ? (
            <p className="text-sm text-slate-400 py-8 text-center">
              Your completed quiz results and weak-topic diagnostics will appear here.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
              {attempts.map((att) => (
                <button
                  key={att.id}
                  type="button"
                  onClick={() => setLatestResult(att)}
                  className="w-full text-left py-3 first:pt-0 last:pb-0 hover:bg-slate-50 rounded-lg px-2 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-slate-900 truncate">
                      {att.assessmentTitle}
                    </span>
                    <span className="font-mono text-sm font-bold text-blue-700 tabular-nums shrink-0">
                      {att.scorePercentage}%
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {att.marksEarned}/{att.totalMarks} marks ·{' '}
                    {new Date(att.createdAt).toLocaleDateString()}
                  </p>
                </button>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
};
