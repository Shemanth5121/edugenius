import React, { useCallback, useEffect, useState } from 'react';
import { Eye, FlaskConical, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import type {
  BlindStudyAnalytics,
  BlindStudyQuestionPayload,
  DifficultyLevel,
  HumanQuestionEntry,
  QuestionType,
} from '../../types/domain';
import { BlindComparisonChart } from '../charts/AnalyticsCharts';
import { Button, Card, EmptyState } from '../ui/DesignSystem';

interface BlindStudyViewProps {
  onRefreshDashboard: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export const BlindStudyView: React.FC<BlindStudyViewProps> = ({
  onRefreshDashboard,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<'evaluate' | 'human_bank' | 'analytics'>('evaluate');

  // Blind Session State
  const [poolItems, setPoolItems] = useState<BlindStudyQuestionPayload[]>([]);
  const [poolCounts, setPoolCounts] = useState({ aiAvailable: 0, humanAvailable: 0, totalAvailable: 0 });
  const [currentIdx, setCurrentIdx] = useState(0);
  const [evaluatorAlias, setEvaluatorAlias] = useState('Anonymous Evaluator');
  const [clarity, setClarity] = useState(4);
  const [relevance, setRelevance] = useState(4);
  const [accuracy, setAccuracy] = useState(4);
  const [difficultyFit, setDifficultyFit] = useState(4);
  const [notes, setNotes] = useState('');
  const [submittingRating, setSubmittingRating] = useState(false);
  const [revealedResult, setRevealedResult] = useState<{
    origin: 'ai' | 'human';
    topic: string;
  } | null>(null);

  // Human Question Bank State
  const [humanQuestions, setHumanQuestions] = useState<HumanQuestionEntry[]>([]);
  const [hqTopic, setHqTopic] = useState('');
  const [hqType, setHqType] = useState<QuestionType>('mcq');
  const [hqDifficulty, setHqDifficulty] = useState<DifficultyLevel>('intermediate');
  const [hqText, setHqText] = useState('');
  const [hqOptionsText, setHqOptionsText] = useState('');
  const [hqCorrect, setHqCorrect] = useState('');
  const [hqExplanation, setHqExplanation] = useState('');
  const [hqAlias, setHqAlias] = useState('Faculty Author');
  const [savingHuman, setSavingHuman] = useState(false);

  // Analytics State
  const [analytics, setAnalytics] = useState<BlindStudyAnalytics | null>(null);
  const [loading, setLoading] = useState(true);

  const loadBlindData = useCallback(async () => {
    setLoading(true);
    try {
      const [sessionRes, humanRes, analyticsRes] = await Promise.all([
        apiFetch<{
          items: BlindStudyQuestionPayload[];
          poolCounts: { aiAvailable: number; humanAvailable: number; totalAvailable: number };
        }>('/api/blind-study/session'),
        apiFetch<{ humanQuestions: HumanQuestionEntry[] }>('/api/blind-study/human-questions'),
        apiFetch<{ analytics: BlindStudyAnalytics }>('/api/blind-study/analytics'),
      ]);
      setPoolItems(sessionRes.items);
      setPoolCounts(sessionRes.poolCounts);
      setHumanQuestions(humanRes.humanQuestions);
      setAnalytics(analyticsRes.analytics);
      setCurrentIdx(0);
      setRevealedResult(null);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to load blind study data.');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadBlindData();
  }, [loadBlindData]);

  const currentItem = poolItems[currentIdx] || null;

  const handleSubmitRating = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentItem) return;
    setSubmittingRating(true);
    try {
      const res = await apiFetch<{
        revealedOrigin: 'ai' | 'human';
        analytics: BlindStudyAnalytics;
      }>('/api/blind-study/rate', {
        method: 'POST',
        body: JSON.stringify({
          itemToken: currentItem.itemToken,
          evaluatorAlias: evaluatorAlias.trim() || 'Anonymous Evaluator',
          clarity,
          relevance,
          accuracy,
          difficultyAppropriateness: difficultyFit,
          notes,
        }),
      });
      setAnalytics(res.analytics);
      setRevealedResult({ origin: res.revealedOrigin, topic: currentItem.topic });
      setNotes('');
      await onRefreshDashboard();
      onNotify('success', 'Blind evaluation recorded.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to submit rating.');
    } finally {
      setSubmittingRating(false);
    }
  };

  const handleNextItem = () => {
    setRevealedResult(null);
    setClarity(4);
    setRelevance(4);
    setAccuracy(4);
    setDifficultyFit(4);
    setCurrentIdx((idx) => (idx + 1 < poolItems.length ? idx + 1 : 0));
  };

  const handleAddHumanQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingHuman(true);
    try {
      const options =
        hqType === 'mcq'
          ? hqOptionsText
              .split('\n')
              .map((line) => line.trim())
              .filter(Boolean)
          : [];
      await apiFetch('/api/blind-study/human-questions', {
        method: 'POST',
        body: JSON.stringify({
          topic: hqTopic.trim() || 'General',
          questionType: hqType,
          difficulty: hqDifficulty,
          questionText: hqText,
          options,
          correctAnswer: hqCorrect,
          explanation: hqExplanation,
          authorAlias: hqAlias.trim() || 'Faculty Author',
        }),
      });
      setHqText('');
      setHqOptionsText('');
      setHqCorrect('');
      setHqExplanation('');
      await loadBlindData();
      onNotify('success', 'Human-written question added to blind study pool.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not save question.');
    } finally {
      setSavingHuman(false);
    }
  };

  const handleDeleteHuman = async (id: string) => {
    try {
      await apiFetch(`/api/blind-study/human-questions/${id}`, { method: 'DELETE' });
      await loadBlindData();
      onNotify('info', 'Removed human-written question.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to delete question.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Navigation Tabs */}
      <Card>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-display font-bold text-slate-900">
              Blind Rating Study (AI vs. Human Assessment Comparison)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Questions are randomized and cryptographically origin-blinded during evaluation.
              Origin is revealed only after submitting ratings.
            </p>
          </div>

          <div className="inline-flex p-1 bg-slate-100 rounded-lg self-start">
            <button
              type="button"
              onClick={() => setActiveTab('evaluate')}
              className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'evaluate'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Blind Evaluation ({poolCounts.totalAvailable})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('human_bank')}
              className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'human_bank'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Human Question Bank ({humanQuestions.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('analytics')}
              className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'analytics'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Statistical Results ({analytics?.totalRatings || 0})
            </button>
          </div>
        </div>
      </Card>

      {/* TAB 1: Blind Evaluation */}
      {activeTab === 'evaluate' && (
        <>
          {loading ? (
            <Card>
              <p className="text-sm text-slate-500 py-8 text-center">
                Preparing randomized blind evaluation queue...
              </p>
            </Card>
          ) : poolItems.length === 0 ? (
            <EmptyState
              icon={<FlaskConical className="w-6 h-6" />}
              title="No Questions in Study Pool"
              description="Generate an AI assessment or add human-written questions in the Human Question Bank tab to start a blind comparative rating study."
              action={
                <Button variant="primary" onClick={() => setActiveTab('human_bank')}>
                  Add Human-Written Question
                </Button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Blinded Question Display */}
              <Card className="lg:col-span-7">
                <div className="flex items-center justify-between pb-4 border-b border-slate-200">
                  <div className="text-xs text-slate-500">
                    <span className="font-mono font-semibold text-slate-900">
                      Item {currentIdx + 1} of {poolItems.length}
                    </span>
                    <span className="mx-2" aria-hidden="true">
                      ·
                    </span>
                    <span>Origin: Hidden (Blind Protocol)</span>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<RefreshCw className="w-3.5 h-3.5" />}
                    onClick={loadBlindData}
                  >
                    Reshuffle Pool
                  </Button>
                </div>

                {currentItem && (
                  <div className="pt-5 space-y-4">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span>Topic: {currentItem.topic}</span>
                      <span aria-hidden="true">·</span>
                      <span className="uppercase font-mono">{currentItem.questionType}</span>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize">{currentItem.difficulty}</span>
                    </div>

                    <p className="text-base font-medium text-slate-900 leading-relaxed">
                      {currentItem.questionText}
                    </p>

                    {currentItem.options.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {currentItem.options.map((opt, idx) => (
                          <div
                            key={idx}
                            className="px-3.5 py-2.5 rounded-lg border border-slate-200 bg-slate-50 text-sm text-slate-700"
                          >
                            <span className="font-mono text-xs text-slate-400 mr-2">
                              {String.fromCharCode(65 + idx)}.
                            </span>
                            {opt}
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1.5 text-slate-700">
                      <p>
                        <span className="font-semibold text-slate-900">Provided Answer Key:</span>{' '}
                        {currentItem.correctAnswer}
                      </p>
                      {currentItem.explanation && (
                        <p>
                          <span className="font-semibold text-slate-900">Explanation:</span>{' '}
                          {currentItem.explanation}
                        </p>
                      )}
                    </div>

                    <div className="text-xs text-slate-400 pt-2">
                      Study pool composition: {poolCounts.aiAvailable} AI-generated ·{' '}
                      {poolCounts.humanAvailable} Human-written
                    </div>
                  </div>
                )}
              </Card>

              {/* Evaluator Rubric Form */}
              <Card className="lg:col-span-5">
                {revealedResult ? (
                  <div className="space-y-5">
                    <div className="p-5 rounded-xl bg-navy-900 text-white">
                      <p className="text-xs text-blue-300 flex items-center gap-1.5">
                        <Eye className="w-3.5 h-3.5" />
                        Origin Revealed Post-Submission
                      </p>
                      <h3 className="mt-1.5 text-xl font-display font-bold">
                        {revealedResult.origin === 'ai'
                          ? 'AI-Generated Question'
                          : 'Human-Written Question'}
                      </h3>
                      <p className="mt-1 text-xs text-slate-300">
                        Rating persisted to study dataset ({analytics?.totalRatings || 0} total
                        evaluations).
                      </p>
                    </div>

                    <div className="flex items-center gap-3">
                      <Button variant="primary" onClick={handleNextItem} className="flex-1">
                        Evaluate Next Item
                      </Button>
                      <Button variant="secondary" onClick={() => setActiveTab('analytics')}>
                        View Study Analytics
                      </Button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleSubmitRating} className="space-y-4">
                    <div>
                      <h3 className="text-base font-display font-semibold text-slate-900">
                        Evaluator Rating Scale (1–5)
                      </h3>
                      <p className="text-xs text-slate-500">
                        1 = Poor · 3 = Acceptable · 5 = Exemplary
                      </p>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Evaluator Alias (Anonymized)
                      </label>
                      <input
                        type="text"
                        value={evaluatorAlias}
                        onChange={(e) => setEvaluatorAlias(e.target.value)}
                        placeholder="e.g. Rater-01"
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>

                    {(
                      [
                        { label: 'Clarity & Unambiguity', val: clarity, set: setClarity },
                        { label: 'Source / Topic Relevance', val: relevance, set: setRelevance },
                        { label: 'Factual & Key Accuracy', val: accuracy, set: setAccuracy },
                        {
                          label: 'Difficulty Appropriateness',
                          val: difficultyFit,
                          set: setDifficultyFit,
                        },
                      ] as const
                    ).map((criterion) => (
                      <div key={criterion.label} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-slate-700">{criterion.label}</span>
                          <span className="font-mono font-bold text-blue-700 tabular-nums">
                            {criterion.val} / 5
                          </span>
                        </div>
                        <div className="grid grid-cols-5 gap-1.5">
                          {[1, 2, 3, 4, 5].map((score) => (
                            <button
                              key={score}
                              type="button"
                              onClick={() => criterion.set(score)}
                              className={`py-2 text-xs font-mono font-semibold rounded-md border transition-colors cursor-pointer ${
                                criterion.val === score
                                  ? 'bg-navy-900 text-white border-navy-900'
                                  : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                              }`}
                            >
                              {score}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Qualitative Notes (Optional)
                      </label>
                      <textarea
                        rows={2}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Observations on distractor quality or phrasing..."
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>

                    <Button
                      type="submit"
                      variant="ai"
                      loading={submittingRating}
                      className="w-full"
                    >
                      Submit Blind Rating &amp; Reveal Origin
                    </Button>
                  </form>
                )}
              </Card>
            </div>
          )}
        </>
      )}

      {/* TAB 2: Human Question Bank */}
      {activeTab === 'human_bank' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <Card className="lg:col-span-5">
            <h3 className="text-base font-display font-semibold text-slate-900 mb-1">
              Add Human-Written Benchmark Question
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              Enter genuine human-authored questions for controlled comparison against AI-generated
              items.
            </p>

            <form onSubmit={handleAddHumanQuestion} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Topic</label>
                  <input
                    type="text"
                    required
                    value={hqTopic}
                    onChange={(e) => setHqTopic(e.target.value)}
                    placeholder="e.g. Data Structures"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Author Alias
                  </label>
                  <input
                    type="text"
                    value={hqAlias}
                    onChange={(e) => setHqAlias(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Question Type
                  </label>
                  <select
                    value={hqType}
                    onChange={(e) => setHqType(e.target.value as QuestionType)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="mcq">Multiple Choice</option>
                    <option value="short_answer">Short Answer</option>
                    <option value="long_answer">Long Answer</option>
                    <option value="true_false">True / False</option>
                    <option value="fill_blank">Fill in the Blanks</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Difficulty
                  </label>
                  <select
                    value={hqDifficulty}
                    onChange={(e) => setHqDifficulty(e.target.value as DifficultyLevel)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="foundational">Foundational</option>
                    <option value="intermediate">Intermediate</option>
                    <option value="advanced">Advanced</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Question Prompt
                </label>
                <textarea
                  rows={3}
                  required
                  value={hqText}
                  onChange={(e) => setHqText(e.target.value)}
                  placeholder="Write the full question stem..."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              {hqType === 'mcq' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Answer Options (One per line, 4 recommended)
                  </label>
                  <textarea
                    rows={4}
                    required
                    value={hqOptionsText}
                    onChange={(e) => setHqOptionsText(e.target.value)}
                    placeholder={'Option A\nOption B\nOption C\nOption D'}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Correct Answer
                </label>
                <input
                  type="text"
                  required
                  value={hqCorrect}
                  onChange={(e) => setHqCorrect(e.target.value)}
                  placeholder="Exact answer or model solution"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Explanation (Optional)
                </label>
                <input
                  type="text"
                  value={hqExplanation}
                  onChange={(e) => setHqExplanation(e.target.value)}
                  placeholder="Why this answer is correct"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              <Button
                type="submit"
                variant="primary"
                loading={savingHuman}
                icon={<Plus className="w-4 h-4" />}
                className="w-full"
              >
                Add to Blind Study Pool
              </Button>
            </form>
          </Card>

          <Card className="lg:col-span-7">
            <h3 className="text-base font-display font-semibold text-slate-900 mb-4">
              Saved Human-Written Questions ({humanQuestions.length})
            </h3>
            {humanQuestions.length === 0 ? (
              <p className="text-sm text-slate-400 py-10 text-center">
                No human-written questions added yet. Add at least 2–3 human questions to compare
                against AI-generated items in the Blind Evaluation tab.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {humanQuestions.map((hq) => (
                  <div key={hq.id} className="py-4 first:pt-0 last:pb-0 flex items-start justify-between gap-4">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <span>{hq.topic}</span>
                        <span aria-hidden="true">·</span>
                        <span className="uppercase font-mono">{hq.questionType}</span>
                        <span aria-hidden="true">·</span>
                        <span>Author: {hq.authorAlias}</span>
                      </div>
                      <p className="text-sm font-medium text-slate-900">{hq.questionText}</p>
                      <p className="text-xs text-slate-600">Answer: {hq.correctAnswer}</p>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={<Trash2 className="w-4 h-4 text-red-600" />}
                      onClick={() => handleDeleteHuman(hq.id)}
                      aria-label="Delete human question"
                    >
                      Remove
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* TAB 3: Statistical Comparison & Analytics */}
      {activeTab === 'analytics' && (
        <div className="space-y-6">
          {!analytics || analytics.totalRatings === 0 ? (
            <EmptyState
              icon={<FlaskConical className="w-6 h-6" />}
              title="No Blind Study Ratings Submitted Yet"
              description="Submit evaluations in the Blind Evaluation tab. All means, standard deviations, and comparisons are computed strictly from real submitted ratings."
            />
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <Card padding="sm">
                  <p className="text-xs text-slate-500">Total Blind Evaluations</p>
                  <p className="mt-1.5 text-2xl font-display font-bold text-slate-900 tabular-nums">
                    {analytics.totalRatings}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    n={analytics.aiCount} AI · n={analytics.humanCount} Human
                  </p>
                </Card>

                <Card padding="sm">
                  <p className="text-xs text-slate-500">AI Mean Overall Rating</p>
                  <p className="mt-1.5 text-2xl font-display font-bold text-blue-700 tabular-nums">
                    {analytics.aiCount > 0 ? `${analytics.aiAverages.overall} / 5.00` : '—'}
                  </p>
                  <p className="mt-1 text-xs font-mono text-slate-500 tabular-nums">
                    SD = {analytics.aiStdDev}
                  </p>
                </Card>

                <Card padding="sm">
                  <p className="text-xs text-slate-500">Human Mean Overall Rating</p>
                  <p className="mt-1.5 text-2xl font-display font-bold text-navy-900 tabular-nums">
                    {analytics.humanCount > 0 ? `${analytics.humanAverages.overall} / 5.00` : '—'}
                  </p>
                  <p className="mt-1 text-xs font-mono text-slate-500 tabular-nums">
                    SD = {analytics.humanStdDev}
                  </p>
                </Card>

                <Card padding="sm">
                  <p className="text-xs text-slate-500">Mean Score Delta (AI − Human)</p>
                  <p className="mt-1.5 text-2xl font-display font-bold text-slate-900 tabular-nums">
                    {analytics.aiCount > 0 && analytics.humanCount > 0
                      ? `${
                          analytics.aiAverages.overall - analytics.humanAverages.overall >= 0
                            ? '+'
                            : ''
                        }${(analytics.aiAverages.overall - analytics.humanAverages.overall).toFixed(2)}`
                      : 'Needs both groups'}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">Computed from live ratings</p>
                </Card>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <Card className="lg:col-span-6">
                  <h3 className="text-base font-display font-semibold text-slate-900 mb-4">
                    Criterion-by-Criterion Comparison
                  </h3>
                  <BlindComparisonChart ai={analytics.aiAverages} human={analytics.humanAverages} />
                </Card>

                <Card className="lg:col-span-6">
                  <h3 className="text-base font-display font-semibold text-slate-900 mb-4">
                    Submitted Rating Log (Recent {analytics.recentRatings.length})
                  </h3>
                  <div className="overflow-x-auto max-h-[340px] overflow-y-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500">
                          <th className="py-2 pr-3 font-medium">Origin</th>
                          <th className="py-2 pr-3 font-medium">Topic</th>
                          <th className="py-2 pr-3 font-medium">Evaluator</th>
                          <th className="py-2 text-right font-medium">C / R / A / D</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {analytics.recentRatings.map((r) => (
                          <tr key={r.id}>
                            <td className="py-2.5 pr-3 font-semibold text-slate-900">
                              {r.origin === 'ai' ? 'AI' : 'Human'}
                            </td>
                            <td className="py-2.5 pr-3 text-slate-600 truncate max-w-[140px]">
                              {r.topic}
                            </td>
                            <td className="py-2.5 pr-3 text-slate-500">{r.evaluatorAlias}</td>
                            <td className="py-2.5 text-right font-mono tabular-nums text-slate-800">
                              {r.clarity}/{r.relevance}/{r.accuracy}/{r.difficultyAppropriateness}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
