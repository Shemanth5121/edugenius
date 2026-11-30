import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Layers,
  RotateCw,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import type {
  DifficultyLevel,
  EducationalDocument,
  LearningArtifact,
  LearningContentType,
} from '../../types/domain';
import { Button, Card, EmptyState } from '../ui/DesignSystem';

interface LearningWorkspaceProps {
  documents: EducationalDocument[];
  artifacts: LearningArtifact[];
  initialDocId?: string | null;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

const CONTENT_TYPES: { value: LearningContentType; label: string }[] = [
  { value: 'short_summary', label: 'Short Summary' },
  { value: 'detailed_summary', label: 'Detailed Summary' },
  { value: 'chapter_summary', label: 'Chapter-Wise Summary' },
  { value: 'study_notes', label: 'Structured Study Notes' },
  { value: 'key_concepts', label: 'Key Concept Extraction' },
  { value: 'definitions', label: 'Important Definitions' },
  { value: 'flashcards', label: 'Active-Recall Flashcards' },
  { value: 'revision_guide', label: 'Topic Revision Guide' },
];

export const LearningWorkspace: React.FC<LearningWorkspaceProps> = ({
  documents,
  artifacts,
  initialDocId,
  onRefresh,
  onNotify,
}) => {
  const [documentId, setDocumentId] = useState(initialDocId || documents[0]?.id || '');
  const [chapterTitle, setChapterTitle] = useState('All Chapters');
  const [topic, setTopic] = useState('');
  const [contentType, setContentType] = useState<LearningContentType>('study_notes');
  const [summaryLength, setSummaryLength] = useState<'concise' | 'standard' | 'comprehensive'>(
    'standard'
  );
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('intermediate');
  const [generating, setGenerating] = useState(false);

  const [selectedArtifactId, setSelectedArtifactId] = useState<string | null>(
    artifacts[0]?.id || null
  );
  const [viewMode, setViewMode] = useState<'notes' | 'flashcards'>('notes');
  const [cardIndex, setCardIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [showHint, setShowHint] = useState(false);

  useEffect(() => {
    if (initialDocId && documents.some((d) => d.id === initialDocId)) {
      setDocumentId(initialDocId);
    } else if (!documentId && documents[0]) {
      setDocumentId(documents[0].id);
    }
  }, [initialDocId, documents, documentId]);

  const selectedDoc = documents.find((d) => d.id === documentId) || null;
  const activeArtifact =
    artifacts.find((a) => a.id === selectedArtifactId) || artifacts[0] || null;

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!documentId) {
      onNotify('error', 'Upload and select a source document first.');
      return;
    }
    setGenerating(true);
    try {
      const res = await apiFetch<{ artifact: LearningArtifact }>('/api/learning/generate', {
        method: 'POST',
        body: JSON.stringify({
          documentId,
          chapterTitle,
          topic: topic.trim() || 'Core Concepts',
          contentType,
          summaryLength,
          difficulty,
        }),
      });
      await onRefresh();
      setSelectedArtifactId(res.artifact.id);
      setCardIndex(0);
      setFlipped(false);
      setViewMode(
        contentType === 'flashcards' && res.artifact.flashcards.length > 0 ? 'flashcards' : 'notes'
      );
      onNotify('success', `Generated "${res.artifact.title}".`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Generation failed.');
    } finally {
      setGenerating(false);
    }
  };

  const handleToggleMastered = async (artifact: LearningArtifact, cardId: string, cur: boolean) => {
    try {
      await apiFetch(`/api/learning/${artifact.id}/flashcards/${cardId}`, {
        method: 'PATCH',
        body: JSON.stringify({ mastered: !cur }),
      });
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not update flashcard.');
    }
  };

  const handleDeleteArtifact = async (id: string) => {
    try {
      await apiFetch(`/api/learning/${id}`, { method: 'DELETE' });
      onNotify('info', 'Removed learning resource.');
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to delete resource.');
    }
  };

  const cards = activeArtifact?.flashcards || [];
  const currentCard = cards[cardIndex] || cards[0] || null;

  return (
    <div className="space-y-6">
      {/* Generator Controls */}
      <Card>
        <div className="mb-5">
          <h2 className="text-lg font-display font-bold text-slate-900">
            Intelligent Learning Content Studio
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Generate source-grounded summaries, definitions, study notes, revision guides, and
            active-recall flashcards tailored to your level.
          </p>
        </div>

        <form onSubmit={handleGenerate} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-4">
          <div className="lg:col-span-2">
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
              {documents.length === 0 && <option value="">No documents uploaded yet</option>}
              {documents.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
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

          <div className="lg:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Topic Focus (Optional)
            </label>
            <input
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g. Thermodynamics, Neural Backprop"
              className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="lg:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Content Format
            </label>
            <select
              value={contentType}
              onChange={(e) => setContentType(e.target.value as LearningContentType)}
              className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              {CONTENT_TYPES.map((ct) => (
                <option key={ct.value} value={ct.value}>
                  {ct.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Summary Length
            </label>
            <select
              value={summaryLength}
              onChange={(e) =>
                setSummaryLength(e.target.value as 'concise' | 'standard' | 'comprehensive')
              }
              className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="concise">Concise</option>
              <option value="standard">Standard</option>
              <option value="comprehensive">Comprehensive</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Difficulty Level
            </label>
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

          <div className="lg:col-span-2 flex items-end">
            <Button
              type="submit"
              variant="ai"
              loading={generating}
              disabled={!documentId}
              icon={<Layers className="w-4 h-4" />}
              className="w-full"
            >
              {generating ? 'Synthesizing with Gemini...' : 'Generate Learning Resource'}
            </Button>
          </div>
        </form>
      </Card>

      {/* Artifacts Library + Reader */}
      {artifacts.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="w-6 h-6" />}
          title="No Learning Materials Generated Yet"
          description="Select a source document above and generate summaries, study notes, key definitions, or interactive flashcards."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Saved Artifacts Sidebar */}
          <Card className="lg:col-span-4" padding="sm">
            <p className="px-2 pb-2.5 text-xs font-semibold text-slate-500 border-b border-slate-100">
              Saved Study Resources ({artifacts.length})
            </p>
            <div className="mt-2 divide-y divide-slate-100 max-h-[580px] overflow-y-auto">
              {artifacts.map((art) => {
                const selected = activeArtifact?.id === art.id;
                return (
                  <button
                    key={art.id}
                    type="button"
                    onClick={() => {
                      setSelectedArtifactId(art.id);
                      setCardIndex(0);
                      setFlipped(false);
                      setShowHint(false);
                    }}
                    className={`w-full text-left p-3 rounded-lg transition-colors cursor-pointer ${
                      selected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <p className="text-sm font-semibold text-slate-900 truncate">{art.title}</p>
                    <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-500 truncate">
                      <span className="capitalize">{art.contentType.replace(/_/g, ' ')}</span>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize">{art.difficulty}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{art.flashcards.length} cards</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </Card>

          {/* Resource Reader / Interactive Flashcards */}
          {activeArtifact && (
            <Card className="lg:col-span-8">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 pb-5 border-b border-slate-200">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span>{activeArtifact.documentTitle}</span>
                    <span aria-hidden="true">·</span>
                    <span>{activeArtifact.chapterTitle}</span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">{activeArtifact.difficulty}</span>
                  </div>
                  <h3 className="mt-1 text-xl font-display font-bold text-slate-900">
                    {activeArtifact.title}
                  </h3>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="inline-flex p-1 bg-slate-100 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setViewMode('notes')}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                        viewMode === 'notes' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                      }`}
                    >
                      Study Notes &amp; Guide
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setViewMode('flashcards');
                        setCardIndex(0);
                        setFlipped(false);
                      }}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                        viewMode === 'flashcards'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      Flashcards ({activeArtifact.flashcards.length})
                    </button>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<Trash2 className="w-4 h-4 text-slate-500" />}
                    onClick={() => handleDeleteArtifact(activeArtifact.id)}
                    aria-label="Delete study resource"
                  >
                    Delete
                  </Button>
                </div>
              </div>

              {viewMode === 'notes' ? (
                <div className="pt-5 space-y-7">
                  <div>
                    <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                      Executive Overview
                    </h4>
                    <p className="mt-2 text-sm text-slate-700 leading-relaxed">
                      {activeArtifact.overview}
                    </p>
                  </div>

                  {activeArtifact.sections.length > 0 && (
                    <div className="space-y-6">
                      {activeArtifact.sections.map((sec, idx) => (
                        <div key={idx} className="pt-5 border-t border-slate-100">
                          <div className="flex items-baseline justify-between gap-4">
                            <h4 className="text-base font-display font-semibold text-slate-900">
                              {idx + 1}. {sec.heading}
                            </h4>
                            <span className="text-xs text-slate-400 shrink-0">
                              Source: {sec.sourceReference}
                            </span>
                          </div>
                          <p className="mt-2 text-sm text-slate-600 leading-relaxed">{sec.body}</p>
                          {sec.bulletPoints.length > 0 && (
                            <ul className="mt-3 space-y-1.5 list-disc pl-5 text-sm text-slate-700">
                              {sec.bulletPoints.map((bp, bIdx) => (
                                <li key={bIdx}>{bp}</li>
                              ))}
                            </ul>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {activeArtifact.keyConcepts.length > 0 && (
                    <div className="pt-5 border-t border-slate-200">
                      <h4 className="text-sm font-display font-semibold text-slate-900 mb-3">
                        Key Concepts &amp; Applications
                      </h4>
                      <div className="divide-y divide-slate-100">
                        {activeArtifact.keyConcepts.map((kc, idx) => (
                          <div key={idx} className="py-3 first:pt-0">
                            <div className="flex items-center justify-between gap-3">
                              <span className="text-sm font-semibold text-slate-900">
                                {kc.concept}
                              </span>
                              <span className="text-xs text-slate-400">{kc.sourceReference}</span>
                            </div>
                            <p className="mt-1 text-sm text-slate-600">{kc.explanation}</p>
                            <p className="mt-1 text-xs text-blue-700">
                              Application: {kc.application}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {activeArtifact.definitions.length > 0 && (
                    <div className="pt-5 border-t border-slate-200">
                      <h4 className="text-sm font-display font-semibold text-slate-900 mb-3">
                        Source-Grounded Definitions
                      </h4>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm">
                          <thead>
                            <tr className="border-b border-slate-200 text-xs text-slate-500">
                              <th className="py-2 pr-4 font-medium">Term</th>
                              <th className="py-2 pr-4 font-medium">Definition</th>
                              <th className="py-2 font-medium">Source</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {activeArtifact.definitions.map((d, idx) => (
                              <tr key={idx}>
                                <td className="py-2.5 pr-4 font-semibold text-slate-900 align-top">
                                  {d.term}
                                </td>
                                <td className="py-2.5 pr-4 text-slate-600 align-top">
                                  {d.definition}
                                </td>
                                <td className="py-2.5 text-xs text-slate-400 align-top">
                                  {d.sourceReference}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="pt-6">
                  {cards.length === 0 || !currentCard ? (
                    <p className="text-sm text-slate-500 text-center py-10">
                      This study artifact does not contain flashcards. Select "Active-Recall
                      Flashcards" or "Topic Revision Guide" to generate flashcards.
                    </p>
                  ) : (
                    <div className="space-y-5">
                      <div className="flex items-center justify-between text-xs text-slate-500">
                        <span className="font-mono tabular-nums">
                          Card {cardIndex + 1} of {cards.length} ·{' '}
                          {cards.filter((c) => c.mastered).length} mastered
                        </span>
                        <span>Topic: {currentCard.topic}</span>
                      </div>

                      {/* Flip Card Surface */}
                      <button
                        type="button"
                        onClick={() => setFlipped((f) => !f)}
                        className={`w-full min-h-[260px] rounded-xl p-8 text-left transition-all duration-200 border cursor-pointer flex flex-col justify-between ${
                          flipped
                            ? 'bg-navy-900 text-white border-navy-800'
                            : 'bg-slate-50 text-slate-900 border-slate-200 hover:border-blue-300'
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className={flipped ? 'text-blue-300' : 'text-blue-600'}>
                            {flipped ? 'Verified Answer' : 'Prompt / Concept'}
                          </span>
                          <span className={flipped ? 'text-slate-400' : 'text-slate-400'}>
                            Click card to flip
                          </span>
                        </div>

                        <p className="my-6 text-lg font-display font-semibold leading-snug">
                          {flipped ? currentCard.back : currentCard.front}
                        </p>

                        <div className="flex items-center justify-between text-xs">
                          <span className={flipped ? 'text-slate-400' : 'text-slate-500'}>
                            Reference: {currentCard.sourceReference}
                          </span>
                          {currentCard.mastered && (
                            <span className="font-medium text-emerald-400">Mastered</span>
                          )}
                        </div>
                      </button>

                      {currentCard.hint && !flipped && (
                        <div className="flex items-center justify-between text-xs">
                          <button
                            type="button"
                            onClick={() => setShowHint((h) => !h)}
                            className="text-blue-600 hover:underline cursor-pointer"
                          >
                            {showHint ? 'Hide Hint' : 'Show Hint'}
                          </button>
                          {showHint && <span className="text-slate-600">{currentCard.hint}</span>}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                        <div className="flex items-center gap-2">
                          <Button
                            variant="secondary"
                            size="sm"
                            icon={<ChevronLeft className="w-4 h-4" />}
                            disabled={cardIndex === 0}
                            onClick={() => {
                              setCardIndex((i) => Math.max(0, i - 1));
                              setFlipped(false);
                              setShowHint(false);
                            }}
                          >
                            Previous
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            icon={<RotateCw className="w-3.5 h-3.5" />}
                            onClick={() => setFlipped((f) => !f)}
                          >
                            Flip Card
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            icon={<ChevronRight className="w-4 h-4" />}
                            disabled={cardIndex >= cards.length - 1}
                            onClick={() => {
                              setCardIndex((i) => Math.min(cards.length - 1, i + 1));
                              setFlipped(false);
                              setShowHint(false);
                            }}
                          >
                            Next
                          </Button>
                        </div>

                        <Button
                          variant={currentCard.mastered ? 'secondary' : 'primary'}
                          size="sm"
                          icon={<Check className="w-4 h-4" />}
                          onClick={() =>
                            handleToggleMastered(
                              activeArtifact,
                              currentCard.id,
                              Boolean(currentCard.mastered)
                            )
                          }
                        >
                          {currentCard.mastered ? 'Marked Mastered' : 'Mark as Mastered'}
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </Card>
          )}
        </div>
      )}
    </div>
  );
};
