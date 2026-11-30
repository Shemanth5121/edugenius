import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, HelpCircle, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import type { Assessment, QualityReport } from '../../types/domain';
import { Button, Card, EmptyState, ProgressBar } from '../ui/DesignSystem';

interface QualityAuditViewProps {
  assessments: Assessment[];
  reports: QualityReport[];
  initialAssessmentId?: string | null;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export const QualityAuditView: React.FC<QualityAuditViewProps> = ({
  assessments,
  reports,
  initialAssessmentId,
  onRefresh,
  onNotify,
}) => {
  const [selectedAssessmentId, setSelectedAssessmentId] = useState(
    initialAssessmentId || assessments[0]?.id || ''
  );
  const [running, setRunning] = useState(false);
  const [activeReportId, setActiveReportId] = useState<string | null>(reports[0]?.id || null);

  useEffect(() => {
    if (initialAssessmentId && assessments.some((a) => a.id === initialAssessmentId)) {
      setSelectedAssessmentId(initialAssessmentId);
      const matching = reports.find((r) => r.assessmentId === initialAssessmentId);
      if (matching) setActiveReportId(matching.id);
    } else if (!selectedAssessmentId && assessments[0]) {
      setSelectedAssessmentId(assessments[0].id);
    }
  }, [initialAssessmentId, assessments, reports, selectedAssessmentId]);

  const activeReport =
    reports.find((r) => r.id === activeReportId) || reports[0] || null;

  const handleRunAudit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAssessmentId) {
      onNotify('error', 'Select an assessment to evaluate.');
      return;
    }
    setRunning(true);
    try {
      const res = await apiFetch<{ report: QualityReport }>(
        `/api/assessments/${selectedAssessmentId}/evaluate`,
        { method: 'POST' }
      );
      await onRefresh();
      setActiveReportId(res.report.id);
      onNotify(
        'success',
        `Quality evaluation complete (${res.report.overallScore}/100 composite score).`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Quality audit failed.');
    } finally {
      setRunning(false);
    }
  };

  const dimensionRows = activeReport
    ? [
        { label: 'Factual Accuracy', score: activeReport.dimensions.factualAccuracy },
        { label: 'Source Relevance', score: activeReport.dimensions.sourceRelevance },
        { label: 'Clarity', score: activeReport.dimensions.clarity },
        { label: 'Ambiguity Control', score: activeReport.dimensions.ambiguityControl },
        { label: 'Duplicate Avoidance', score: activeReport.dimensions.uniqueness },
        { label: 'Answer Key Correctness', score: activeReport.dimensions.answerCorrectness },
        { label: 'Difficulty Fit', score: activeReport.dimensions.difficultyAppropriateness },
        { label: 'Bloom’s Alignment', score: activeReport.dimensions.bloomsAlignment },
      ]
    : [];

  return (
    <div className="space-y-6">
      <Card>
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="max-w-2xl">
            <h2 className="text-lg font-display font-bold text-slate-900">
              AI Quality Evaluation &amp; Source Verification
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Cross-checks generated questions and answer keys against the original source
              document, detects semantic duplicates or ambiguity, and flags uncertain items for
              human review.
            </p>
          </div>

          <form onSubmit={handleRunAudit} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <select
              value={selectedAssessmentId}
              onChange={(e) => setSelectedAssessmentId(e.target.value)}
              className="px-3 py-2.5 text-sm border border-slate-200 rounded-lg bg-white min-w-[260px] focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              {assessments.length === 0 && <option value="">No assessments available</option>}
              {assessments.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.title}
                </option>
              ))}
            </select>
            <Button
              type="submit"
              variant="ai"
              loading={running}
              disabled={!selectedAssessmentId}
              icon={<ShieldCheck className="w-4 h-4" />}
            >
              {running ? 'Verifying Against Source...' : 'Run Quality Evaluation'}
            </Button>
          </form>
        </div>
      </Card>

      {reports.length === 0 ? (
        <EmptyState
          icon={<ShieldCheck className="w-6 h-6" />}
          title="No Quality Audits Conducted Yet"
          description="Select a generated assessment above to run a source-grounded verification report checking accuracy, duplicates, ambiguity, and Bloom's alignment."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Reports History Sidebar */}
          <Card className="lg:col-span-4" padding="sm">
            <p className="px-2 pb-2.5 text-xs font-semibold text-slate-500 border-b border-slate-100">
              Evaluation Reports ({reports.length})
            </p>
            <div className="mt-2 divide-y divide-slate-100 max-h-[540px] overflow-y-auto">
              {reports.map((rep) => {
                const selected = activeReport?.id === rep.id;
                return (
                  <button
                    key={rep.id}
                    type="button"
                    onClick={() => setActiveReportId(rep.id)}
                    className={`w-full text-left p-3 rounded-lg transition-colors cursor-pointer ${
                      selected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {rep.assessmentTitle}
                      </p>
                      <span className="font-mono text-xs font-bold text-blue-700 tabular-nums shrink-0">
                        {rep.overallScore}/100
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {rep.questionsRequiringHumanReview.length} flagged for review ·{' '}
                      {new Date(rep.createdAt).toLocaleDateString()}
                    </p>
                  </button>
                );
              })}
            </div>
          </Card>

          {/* Report Details */}
          {activeReport && (
            <div className="lg:col-span-8 space-y-6">
              <Card>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200">
                  <div>
                    <p className="text-xs text-slate-500">
                      Evaluated {new Date(activeReport.createdAt).toLocaleString()}
                    </p>
                    <h3 className="mt-1 text-xl font-display font-bold text-slate-900">
                      {activeReport.assessmentTitle}
                    </h3>
                  </div>
                  <div className="text-left sm:text-right shrink-0">
                    <p className="text-xs text-slate-500">Composite Quality Score</p>
                    <p className="text-3xl font-display font-bold text-navy-900 tabular-nums">
                      {activeReport.overallScore}
                      <span className="text-base font-normal text-slate-400">/100</span>
                    </p>
                  </div>
                </div>

                {/* Source Grounding & Epistemic Uncertainty Notice */}
                <div className="mt-5 p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                  <p className="text-xs font-semibold text-slate-900">
                    Source-Grounded Verification Summary
                  </p>
                  <p className="text-sm text-slate-700 leading-relaxed">
                    {activeReport.groundingSummary}
                  </p>
                  <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
                    Verification Scope Note: {activeReport.uncertaintyDisclaimer}
                  </p>
                </div>

                {/* 8 Dimensions Grid */}
                <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4">
                  {dimensionRows.map((dim) => (
                    <div key={dim.label} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-700">{dim.label}</span>
                        <span className="font-mono font-semibold tabular-nums text-slate-900">
                          {dim.score}/100
                        </span>
                      </div>
                      <ProgressBar
                        value={dim.score}
                        tone={dim.score >= 80 ? 'emerald' : dim.score >= 60 ? 'amber' : 'red'}
                      />
                    </div>
                  ))}
                </div>
              </Card>

              {/* Human Review Queue & Duplicate Detection */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <Card>
                  <h4 className="text-sm font-display font-semibold text-slate-900 mb-3">
                    Questions Requiring Human Review (
                    {activeReport.questionsRequiringHumanReview.length})
                  </h4>
                  {activeReport.questionsRequiringHumanReview.length === 0 ? (
                    <p className="text-xs text-emerald-700 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      All items passed automated source verification.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {activeReport.questionsRequiringHumanReview.map((item, idx) => (
                        <div key={idx} className="py-2.5 first:pt-0 last:pb-0 text-xs">
                          <span className="font-mono font-semibold text-amber-800">
                            Question #{item.questionIndex}:
                          </span>{' '}
                          <span className="text-slate-700">{item.reason}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>

                <Card>
                  <h4 className="text-sm font-display font-semibold text-slate-900 mb-3">
                    Duplicate Detection ({activeReport.duplicatePairs.length})
                  </h4>
                  {activeReport.duplicatePairs.length === 0 ? (
                    <p className="text-xs text-emerald-700 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      No duplicate or overlapping questions detected.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {activeReport.duplicatePairs.map((dp, idx) => (
                        <div key={idx} className="py-2.5 first:pt-0 last:pb-0 text-xs text-slate-700">
                          <span className="font-mono font-semibold text-red-700">
                            Q{dp.questionAIndex} &amp; Q{dp.questionBIndex}:
                          </span>{' '}
                          {dp.reason}
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              </div>

              {/* Detailed Issues & Recommendations */}
              <Card>
                <h4 className="text-sm font-display font-semibold text-slate-900 mb-4">
                  Item-Level Audit Findings ({activeReport.issues.length})
                </h4>
                {activeReport.issues.length === 0 ? (
                  <p className="text-sm text-slate-500">No item-level issues reported.</p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {activeReport.issues.map((issue, idx) => {
                      const statusIcon =
                        issue.verificationStatus === 'verified_in_source' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        ) : issue.verificationStatus === 'partially_supported' ? (
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        ) : (
                          <HelpCircle className="w-3.5 h-3.5 text-red-600 shrink-0" />
                        );
                      const statusText =
                        issue.verificationStatus === 'verified_in_source'
                          ? 'Verified in Source'
                          : issue.verificationStatus === 'partially_supported'
                            ? 'Partially Supported'
                            : 'Uncertain — Needs Review';

                      return (
                        <div key={idx} className="py-4 first:pt-0 last:pb-0 space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-semibold text-slate-900">
                                Q{issue.questionIndex}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="capitalize text-slate-600">
                                {issue.dimension.replace(/_/g, ' ')}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="capitalize font-medium text-slate-700">
                                Severity: {issue.severity}
                              </span>
                            </div>
                            <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                              {statusIcon}
                              {statusText}
                            </span>
                          </div>
                          <p className="text-sm text-slate-800">{issue.finding}</p>
                          <p className="text-xs text-blue-700">
                            Suggestion: {issue.suggestion}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}

                {activeReport.improvementSuggestions.length > 0 && (
                  <div className="mt-6 pt-5 border-t border-slate-200">
                    <h4 className="text-sm font-display font-semibold text-slate-900 mb-2">
                      Overall Improvement Recommendations
                    </h4>
                    <ul className="list-disc pl-5 space-y-1 text-sm text-slate-600">
                      {activeReport.improvementSuggestions.map((sug, idx) => (
                        <li key={idx}>{sug}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </Card>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
