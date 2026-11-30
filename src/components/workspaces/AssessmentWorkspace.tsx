import React, { useEffect, useState } from 'react';
import {
  ClipboardCheck,
  Download,
  Eye,
  EyeOff,
  GraduationCap,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import {
  BLOOMS_LEVELS,
  type Assessment,
  type BloomsLevel,
  type DifficultyLevel,
  type EducationalDocument,
  type QuestionType,
} from '../../types/domain';
import { BloomsDistributionChart } from '../charts/AnalyticsCharts';
import { Button, Card, EmptyState } from '../ui/DesignSystem';

interface AssessmentWorkspaceProps {
  documents: EducationalDocument[];
  assessments: Assessment[];
  initialDocId?: string | null;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
  onRunQualityAudit: (assessmentId: string) => void;
  onStartQuiz: (assessmentId: string) => void;
}

const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  mcq: 'Multiple Choice (4 Options)',
  short_answer: 'Short Answer',
  long_answer: 'Long Answer',
  true_false: 'True / False',
  fill_blank: 'Fill in the Blanks',
};

export const AssessmentWorkspace: React.FC<AssessmentWorkspaceProps> = ({
  documents,
  assessments,
  initialDocId,
  onRefresh,
  onNotify,
  onRunQualityAudit,
  onStartQuiz,
}) => {
  const [documentId, setDocumentId] = useState(initialDocId || documents[0]?.id || '');
  const [title, setTitle] = useState('');
  const [chapterTitle, setChapterTitle] = useState('All Chapters');
  const [topic, setTopic] = useState('');
  const [selectedTypes, setSelectedTypes] = useState<QuestionType[]>(['mcq', 'short_answer']);
  const [numQuestions, setNumQuestions] = useState(6);
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('intermediate');
  const [marksPerQuestion, setMarksPerQuestion] = useState(2);
  const [generating, setGenerating] = useState(false);

  const [activeAssessmentId, setActiveAssessmentId] = useState<string | null>(
    assessments[0]?.id || null
  );
  const [bloomsFilter, setBloomsFilter] = useState<BloomsLevel | 'All'>('All');
  const [showAnswerKeys, setShowAnswerKeys] = useState(true);
  const [reclassifying, setReclassifying] = useState(false);

  useEffect(() => {
    if (initialDocId && documents.some((d) => d.id === initialDocId)) {
      setDocumentId(initialDocId);
    } else if (!documentId && documents[0]) {
      setDocumentId(documents[0].id);
    }
  }, [initialDocId, documents, documentId]);

  const selectedDoc = documents.find((d) => d.id === documentId) || null;
  const activeAssessment =
    assessments.find((a) => a.id === activeAssessmentId) || assessments[0] || null;

  const toggleQuestionType = (qt: QuestionType) => {
    setSelectedTypes((prev) => {
      if (prev.includes(qt)) {
        return prev.length > 1 ? prev.filter((item) => item !== qt) : prev;
      }
      return [...prev, qt];
    });
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!documentId) {
      onNotify('error', 'Upload and select a source document first.');
      return;
    }
    setGenerating(true);
    try {
      const res = await apiFetch<{ assessment: Assessment }>('/api/assessments/generate', {
        method: 'POST',
        body: JSON.stringify({
          documentId,
          title: title.trim() || undefined,
          chapterTitle,
          topic: topic.trim() || undefined,
          questionTypes: selectedTypes,
          numQuestions,
          difficulty,
          marksPerQuestion,
        }),
      });
      await onRefresh();
      setActiveAssessmentId(res.assessment.id);
      setBloomsFilter('All');
      setTitle('');
      onNotify(
        'success',
        `Generated "${res.assessment.title}" with ${res.assessment.questions.length} Bloom-classified questions.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Assessment generation failed.');
    } finally {
      setGenerating(false);
    }
  };

  const handleReclassify = async (assessment: Assessment) => {
    setReclassifying(true);
    try {
      await apiFetch(`/api/assessments/${assessment.id}/reclassify`, { method: 'POST' });
      await onRefresh();
      onNotify('success', 'Re-evaluated cognitive Bloom’s Taxonomy levels across all items.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Bloom classification failed.');
    } finally {
      setReclassifying(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiFetch(`/api/assessments/${id}`, { method: 'DELETE' });
      onNotify('info', 'Assessment deleted.');
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to delete assessment.');
    }
  };

  const handleExportJson = (assessment: Assessment) => {
    const blob = new Blob([JSON.stringify(assessment, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${assessment.title.replace(/[^a-zA-Z0-9_-]+/g, '_')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const bloomsDistribution = BLOOMS_LEVELS.map((level) => ({
    level,
    count: activeAssessment
      ? activeAssessment.questions.filter((q) => q.bloomsLevel === level).length
      : 0,
  }));

  const filteredQuestions = activeAssessment
    ? activeAssessment.questions.filter(
        (q) => bloomsFilter === 'All' || q.bloomsLevel === bloomsFilter
      )
    : [];

  return (
    <div className="space-y-6">
      {/* Assessment Generator Configuration */}
      <Card>
        <div className="mb-5">
          <h2 className="text-lg font-display font-bold text-slate-900">
            Intelligent Assessment &amp; Bloom’s Taxonomy Generator
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Configure multi-format questions grounded in your source text, complete with verified
            answer keys, rubrics, and cognitive Bloom’s Taxonomy classification.
          </p>
        </div>

        <form onSubmit={handleGenerate} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Source Document
              </label>
              <select
                value={documentId}
                onChange={(e) => {
                  setDocumentId(e.target.value);
                  setChapterTitle('All Chapters');
                }}
                className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {documents.length === 0 && <option value="">Upload a document first</option>}
                {documents.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Chapter</label>
              <select
                value={chapterTitle}
                onChange={(e) => setChapterTitle(e.target.value)}
                disabled={!selectedDoc}
                className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="All Chapters">All Chapters</option>
                {selectedDoc?.chapters.map((ch) => (
                  <option key={ch.id} value={ch.title}>
                    {ch.index}. {ch.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Topic Focus (Optional)
              </label>
              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="e.g. Enzyme Kinetics"
                className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Assessment Title (Optional)
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Midterm Practice Set"
                className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
            <div className="lg:col-span-6">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Question Types (Select one or more)
              </label>
              <div className="flex flex-wrap gap-1.5">
                {(Object.keys(QUESTION_TYPE_LABELS) as QuestionType[]).map((qt) => {
                  const active = selectedTypes.includes(qt);
                  return (
                    <button
                      key={qt}
                      type="button"
                      onClick={() => toggleQuestionType(qt)}
                      className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-navy-900 text-white border-navy-900'
                          : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      {QUESTION_TYPE_LABELS[qt]}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Questions ({numQuestions})
              </label>
              <input
                type="number"
                min={1}
                max={20}
                value={numQuestions}
                onChange={(e) =>
                  setNumQuestions(Math.max(1, Math.min(20, Number(e.target.value) || 1)))
                }
                className="w-full px-3 py-2.5 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="lg:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Difficulty</label>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as DifficultyLevel)}
                className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="foundational">Foundational</option>
                <option value="intermediate">Intermediate</option>
                <option value="advanced">Advanced</option>
              </select>
            </div>

            <div className="lg:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Marks / Question
              </label>
              <input
                type="number"
                min={1}
                max={20}
                value={marksPerQuestion}
                onChange={(e) =>
                  setMarksPerQuestion(Math.max(1, Math.min(20, Number(e.target.value) || 1)))
                }
                className="w-full px-3 py-2.5 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <div className="flex justify-end pt-1">
            <Button
              type="submit"
              variant="ai"
              loading={generating}
              disabled={!documentId}
              icon={<ClipboardCheck className="w-4 h-4" />}
            >
              {generating ? 'Generating & Classifying...' : 'Generate Assessment'}
            </Button>
          </div>
        </form>
      </Card>

      {/* Saved Assessments + Bloom Explorer */}
      {assessments.length === 0 ? (
        <EmptyState
          icon={<ClipboardCheck className="w-6 h-6" />}
          title="No Assessments Generated Yet"
          description="Choose a source document above to generate MCQs, short/long answers, True/False, and fill-in-the-blank questions with Bloom's Taxonomy analysis."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Assessment List + Bloom's Distribution */}
          <div className="lg:col-span-4 space-y-6">
            <Card padding="sm">
              <p className="px-2 pb-2.5 text-xs font-semibold text-slate-500 border-b border-slate-100">
                Generated Assessments ({assessments.length})
              </p>
              <div className="mt-2 divide-y divide-slate-100 max-h-[300px] overflow-y-auto">
                {assessments.map((a) => {
                  const selected = activeAssessment?.id === a.id;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => {
                        setActiveAssessmentId(a.id);
                        setBloomsFilter('All');
                      }}
                      className={`w-full text-left p-3 rounded-lg transition-colors cursor-pointer ${
                        selected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <p className="text-sm font-semibold text-slate-900 truncate">{a.title}</p>
                      <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
                        <span className="tabular-nums">{a.questions.length} Qs</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{a.totalMarks} marks</span>
                        <span aria-hidden="true">·</span>
                        <span className="capitalize">{a.difficulty}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </Card>

            {activeAssessment && (
              <Card>
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <h3 className="text-sm font-display font-semibold text-slate-900">
                      Bloom’s Taxonomy Distribution
                    </h3>
                    <p className="text-xs text-slate-500">Click a cognitive level to filter</p>
                  </div>
                  {bloomsFilter !== 'All' && (
                    <button
                      type="button"
                      onClick={() => setBloomsFilter('All')}
                      className="text-xs text-blue-600 hover:underline cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <BloomsDistributionChart
                  data={bloomsDistribution}
                  activeLevel={bloomsFilter}
                  onSelectLevel={(lvl) =>
                    setBloomsFilter((prev) => (prev === lvl ? 'All' : lvl))
                  }
                />
              </Card>
            )}
          </div>

          {/* Right Column: Questions & Cognitive Justification */}
          {activeAssessment && (
            <Card className="lg:col-span-8">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 pb-5 border-b border-slate-200">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span>{activeAssessment.documentTitle}</span>
                    <span aria-hidden="true">·</span>
                    <span>{activeAssessment.chapterTitle}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {activeAssessment.totalMarks} Total Marks
                    </span>
                  </div>
                  <h3 className="mt-1 text-xl font-display font-bold text-slate-900">
                    {activeAssessment.title}
                  </h3>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={showAnswerKeys ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    onClick={() => setShowAnswerKeys((v) => !v)}
                  >
                    {showAnswerKeys ? 'Hide Keys' : 'Show Keys'}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={reclassifying}
                    icon={<RefreshCw className="w-3.5 h-3.5" />}
                    onClick={() => handleReclassify(activeAssessment)}
                  >
                    Reclassify Bloom’s
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={<ShieldCheck className="w-3.5 h-3.5" />}
                    onClick={() => onRunQualityAudit(activeAssessment.id)}
                  >
                    Quality Audit
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    icon={<GraduationCap className="w-3.5 h-3.5" />}
                    onClick={() => onStartQuiz(activeAssessment.id)}
                  >
                    Attempt Quiz
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<Download className="w-3.5 h-3.5" />}
                    onClick={() => handleExportJson(activeAssessment)}
                  >
                    Export
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<Trash2 className="w-3.5 h-3.5 text-red-600" />}
                    onClick={() => handleDelete(activeAssessment.id)}
                  >
                    Delete
                  </Button>
                </div>
              </div>

              {/* Cognitive Level Filter Strip */}
              <div className="py-3 border-b border-slate-100 flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setBloomsFilter('All')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    bloomsFilter === 'All'
                      ? 'bg-navy-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                  }`}
                >
                  All ({activeAssessment.questions.length})
                </button>
                {BLOOMS_LEVELS.map((lvl) => {
                  const cnt = activeAssessment.questions.filter(
                    (q) => q.bloomsLevel === lvl
                  ).length;
                  return (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setBloomsFilter(lvl)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                        bloomsFilter === lvl
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {lvl} ({cnt})
                    </button>
                  );
                })}
              </div>

              {/* Questions List */}
              <div className="divide-y divide-slate-200 pt-2">
                {filteredQuestions.map((q) => (
                  <div key={q.id} className="py-5 first:pt-4 last:pb-0 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold text-slate-900">
                          Q{q.index}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{QUESTION_TYPE_LABELS[q.type]}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-blue-700">
                          Bloom’s: {q.bloomsLevel}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{q.topic}</span>
                      </div>
                      <span className="font-mono tabular-nums text-slate-600">
                        {q.marks} {q.marks === 1 ? 'mark' : 'marks'}
                      </span>
                    </div>

                    <p className="text-sm font-medium text-slate-900 leading-relaxed">
                      {q.questionText}
                    </p>

                    {q.options.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                        {q.options.map((opt, oIdx) => {
                          const isCorrect =
                            showAnswerKeys &&
                            opt.trim().toLowerCase() === q.correctAnswer.trim().toLowerCase();
                          return (
                            <div
                              key={oIdx}
                              className={`px-3.5 py-2.5 rounded-lg border text-sm ${
                                isCorrect
                                  ? 'bg-emerald-50 border-emerald-300 text-emerald-950 font-medium'
                                  : 'bg-slate-50/70 border-slate-200 text-slate-700'
                              }`}
                            >
                              <span className="font-mono text-xs text-slate-400 mr-2">
                                {String.fromCharCode(65 + oIdx)}.
                              </span>
                              {opt}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Cognitive Justification */}
                    <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5">
                      <span className="font-semibold text-slate-800">
                        Cognitive Activity ({q.cognitiveProcess}):
                      </span>{' '}
                      {q.classificationJustification}
                    </div>

                    {showAnswerKeys && (
                      <div className="text-xs space-y-1.5 pt-1 text-slate-600">
                        <p>
                          <span className="font-semibold text-slate-900">Verified Answer Key:</span>{' '}
                          {q.correctAnswer}
                        </p>
                        <p>
                          <span className="font-semibold text-slate-900">Explanation:</span>{' '}
                          {q.explanation}
                        </p>
                        {q.markingRubric.length > 0 && (
                          <p>
                            <span className="font-semibold text-slate-900">Rubric Criteria:</span>{' '}
                            {q.markingRubric.join(' · ')}
                          </p>
                        )}
                        <p className="text-slate-400">Source Reference: {q.sourceReference}</p>
                      </div>
                    )}
                  </div>
                ))}

                {filteredQuestions.length === 0 && (
                  <p className="py-10 text-center text-sm text-slate-400">
                    No questions in this assessment match the "{bloomsFilter}" cognitive level.
                  </p>
                )}
              </div>
            </Card>
          )}
        </div>
      )}
    </div>
  );
};
