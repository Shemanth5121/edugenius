import React, { useRef, useState } from 'react';
import {
  BookMarked,
  FileText,
  MessageSquare,
  Presentation,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import type { EducationalDocument } from '../../types/domain';
import { Button, Card, EmptyState, Modal } from '../ui/DesignSystem';

interface DocumentsViewProps {
  documents: EducationalDocument[];
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
  onGenerateFromDoc: (docId: string, target: 'learning' | 'assessments' | 'chat') => void;
}

const ACCEPTED_EXTENSIONS = ['pdf', 'docx', 'pptx', 'ppt', 'txt'];

export const DocumentsView: React.FC<DocumentsViewProps> = ({
  documents,
  onRefresh,
  onNotify,
  onGenerateFromDoc,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadTab, setUploadTab] = useState<'file' | 'paste'>('file');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [customTitle, setCustomTitle] = useState('');
  const [rawText, setRawText] = useState('');
  const [uploading, setUploading] = useState(false);

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'pdf' | 'pptx' | 'docx' | 'txt'>('all');
  const [activeDocId, setActiveDocId] = useState<string | null>(documents[0]?.id || null);
  const [inspectorTab, setInspectorTab] = useState<'chapters' | 'concepts' | 'definitions' | 'text'>(
    'chapters'
  );
  const [reanalyzing, setReanalyzing] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<EducationalDocument | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filteredDocs = documents.filter((d) => {
    const matchesType =
      typeFilter === 'all' ||
      d.fileType === typeFilter ||
      (typeFilter === 'pptx' && d.fileType === 'ppt');
    const q = search.trim().toLowerCase();
    const matchesQuery =
      !q ||
      d.title.toLowerCase().includes(q) ||
      d.subject.toLowerCase().includes(q) ||
      d.originalFilename.toLowerCase().includes(q);
    return matchesType && matchesQuery;
  });

  const activeDoc =
    documents.find((d) => d.id === activeDocId) || filteredDocs[0] || documents[0] || null;

  const acceptPickedFile = (file: File) => {
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (!ext || !ACCEPTED_EXTENSIONS.includes(ext)) {
      onNotify(
        'error',
        'Unsupported file format. Please select a PDF, PPTX, PPT, DOCX, or TXT file.'
      );
      return;
    }
    if (file.size > 50 * 1024 * 1024) {
      onNotify('error', 'File exceeds the 50 MB upload limit.');
      return;
    }
    setSelectedFile(file);
    if (!customTitle) {
      setCustomTitle(file.name.replace(/\.[^.]+$/, ''));
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) acceptPickedFile(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) acceptPickedFile(file);
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setUploading(true);
    try {
      let created: EducationalDocument;
      if (uploadTab === 'file') {
        if (!selectedFile) {
          onNotify('error', 'Please choose a PDF, PPTX, PPT, DOCX, or TXT file to upload.');
          setUploading(false);
          return;
        }
        const formData = new FormData();
        formData.append('file', selectedFile);
        if (customTitle.trim()) formData.append('title', customTitle.trim());
        const res = await apiFetch<{ document: EducationalDocument }>('/api/documents/upload', {
          method: 'POST',
          body: formData,
        });
        created = res.document;
      } else {
        if (rawText.trim().length < 40) {
          onNotify('error', 'Please paste at least 40 characters of educational text.');
          setUploading(false);
          return;
        }
        const res = await apiFetch<{ document: EducationalDocument }>('/api/documents/upload', {
          method: 'POST',
          body: JSON.stringify({
            title: customTitle.trim() || 'Lecture Notes',
            rawText: rawText.trim(),
          }),
        });
        created = res.document;
      }

      setSelectedFile(null);
      setCustomTitle('');
      setRawText('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      await onRefresh();
      setActiveDocId(created.id);
      onNotify(
        'success',
        `Processed "${created.title}" (${created.chapters.length} sections extracted${
          created.extractionMethod === 'ocr_gemini' ? ' via Gemini OCR' : ''
        }).`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Document processing failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleReanalyze = async (doc: EducationalDocument) => {
    setReanalyzing(true);
    try {
      await apiFetch(`/api/documents/${doc.id}/reanalyze`, { method: 'POST' });
      await onRefresh();
      onNotify('success', `Re-analyzed "${doc.title}" with Gemini.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Re-analysis failed.');
    } finally {
      setReanalyzing(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiFetch(`/api/documents/${deleteTarget.id}`, { method: 'DELETE' });
      onNotify('info', `Deleted "${deleteTarget.title}".`);
      setDeleteTarget(null);
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to delete document.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Ingestion Panel */}
      <Card>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-5">
          <div>
            <h2 className="text-lg font-display font-bold text-slate-900">
              Document &amp; Presentation Understanding
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Upload PowerPoint decks (PPTX, PPT), PDFs (including scanned PDFs via Gemini OCR),
              Word documents (DOCX), or TXT lecture notes.
            </p>
          </div>
          <div className="inline-flex p-1 bg-slate-100 rounded-lg self-start">
            <button
              type="button"
              onClick={() => setUploadTab('file')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                uploadTab === 'file' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Upload File
            </button>
            <button
              type="button"
              onClick={() => setUploadTab('paste')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                uploadTab === 'paste' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Paste Lecture Notes
            </button>
          </div>
        </div>

        <form onSubmit={handleUploadSubmit} className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            <div className="lg:col-span-4">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Document Title (Optional)
              </label>
              <input
                type="text"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder="Auto-detected if left blank"
                className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <p className="mt-2 text-xs text-slate-400">
                Supported: PPTX · PPT · PDF · DOCX · TXT (up to 50 MB)
              </p>
            </div>

            <div className="lg:col-span-8">
              {uploadTab === 'file' ? (
                <div className="space-y-3">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.docx,.pptx,.ppt,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/vnd.ms-powerpoint,text/plain"
                    onChange={handleFileChange}
                    className="hidden"
                    id="doc-file-input"
                  />
                  <label
                    htmlFor="doc-file-input"
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragActive(true);
                    }}
                    onDragLeave={() => setDragActive(false)}
                    onDrop={handleDrop}
                    className={`flex flex-col sm:flex-row items-center justify-between gap-4 px-5 py-5 border-2 border-dashed rounded-xl transition-all cursor-pointer ${
                      dragActive
                        ? 'border-blue-500 bg-blue-50/70'
                        : selectedFile
                          ? 'border-blue-300 bg-blue-50/30'
                          : 'border-slate-300 hover:border-blue-400 hover:bg-slate-50/80'
                    }`}
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-10 h-10 rounded-lg bg-navy-900 text-white flex items-center justify-center shrink-0">
                        {selectedFile?.name.toLowerCase().endsWith('.ppt') ||
                        selectedFile?.name.toLowerCase().endsWith('.pptx') ? (
                          <Presentation className="w-5 h-5 text-blue-300" />
                        ) : (
                          <Upload className="w-5 h-5 text-blue-300" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-800 truncate">
                          {selectedFile
                            ? selectedFile.name
                            : 'Drop your PPTX, PPT, PDF, DOCX, or TXT file here'}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {selectedFile
                            ? `${(selectedFile.size / (1024 * 1024) >= 1
                                ? `${(selectedFile.size / (1024 * 1024)).toFixed(2)} MB`
                                : `${(selectedFile.size / 1024).toFixed(1)} KB`)} · Ready for AI extraction`
                            : 'Click to browse files or drag and drop'}
                        </p>
                      </div>
                    </div>

                    <Button
                      type="submit"
                      variant="ai"
                      loading={uploading}
                      disabled={!selectedFile}
                      icon={<Upload className="w-4 h-4" />}
                      onClick={(e) => {
                        if (!selectedFile) return;
                        e.stopPropagation();
                      }}
                    >
                      {uploading ? 'Extracting & Analyzing...' : 'Upload & Analyze'}
                    </Button>
                  </label>
                </div>
              ) : (
                <div className="space-y-3">
                  <label className="block text-xs font-medium text-slate-700">
                    Paste Syllabus, Slide Transcript, Textbook Excerpt, or Lecture Notes
                  </label>
                  <textarea
                    rows={4}
                    value={rawText}
                    onChange={(e) => setRawText(e.target.value)}
                    placeholder="Paste educational content here (minimum 40 characters)..."
                    className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <div className="flex justify-end">
                    <Button
                      type="submit"
                      variant="ai"
                      loading={uploading}
                      icon={<Upload className="w-4 h-4" />}
                    >
                      {uploading ? 'Analyzing Content...' : 'Ingest & Analyze'}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </form>
      </Card>

      {/* Document Library + Inspector */}
      {documents.length === 0 ? (
        <EmptyState
          icon={<FileText className="w-6 h-6" />}
          title="Your Document Library is Empty"
          description="Upload a PowerPoint deck (PPTX/PPT), PDF paper, DOCX syllabus, or paste lecture notes above. Gemini will extract chapters, concepts, and definitions."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Library Sidebar List */}
          <Card className="lg:col-span-4" padding="sm">
            <div className="space-y-3 pb-3 border-b border-slate-100">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter library..."
                  className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {(['all', 'pdf', 'pptx', 'docx', 'txt'] as const).map((ft) => (
                  <button
                    key={ft}
                    type="button"
                    onClick={() => setTypeFilter(ft)}
                    className={`flex-1 py-1 text-xs font-medium rounded-md uppercase transition-colors cursor-pointer ${
                      typeFilter === ft
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {ft === 'pptx' ? 'PPT' : ft}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-2 divide-y divide-slate-100 max-h-[540px] overflow-y-auto">
              {filteredDocs.map((doc) => {
                const selected = activeDoc?.id === doc.id;
                return (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => setActiveDocId(doc.id)}
                    className={`w-full text-left p-3 rounded-lg transition-colors cursor-pointer ${
                      selected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <p className="text-sm font-semibold text-slate-900 truncate">{doc.title}</p>
                    <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-500 truncate">
                      <span className="uppercase font-mono">{doc.fileType}</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{doc.subject}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums shrink-0">{doc.chapters.length} ch</span>
                    </div>
                  </button>
                );
              })}
              {filteredDocs.length === 0 && (
                <p className="text-xs text-slate-400 text-center py-6">
                  No documents match your filter.
                </p>
              )}
            </div>
          </Card>

          {/* Document Understanding Inspector */}
          {activeDoc && (
            <Card className="lg:col-span-8">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 pb-5 border-b border-slate-200">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span>{activeDoc.subject}</span>
                    <span aria-hidden="true">·</span>
                    <span className="uppercase font-mono">{activeDoc.fileType}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{activeDoc.pageCount} slides/pages</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{activeDoc.wordCount.toLocaleString()} words</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {activeDoc.extractionMethod === 'ocr_gemini'
                        ? 'Gemini Multimodal OCR'
                        : 'Direct Extraction'}
                    </span>
                  </div>
                  <h3 className="mt-1.5 text-xl font-display font-bold text-slate-900">
                    {activeDoc.title}
                  </h3>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                    {activeDoc.executiveOverview}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={reanalyzing}
                    icon={<RefreshCw className="w-3.5 h-3.5" />}
                    onClick={() => handleReanalyze(activeDoc)}
                  >
                    Re-analyze
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    icon={<Trash2 className="w-3.5 h-3.5" />}
                    onClick={() => setDeleteTarget(activeDoc)}
                  >
                    Delete
                  </Button>
                </div>
              </div>

              {/* Quick Handoff Actions */}
              <div className="py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex p-1 bg-slate-100 rounded-lg">
                  {(
                    [
                      { id: 'chapters', label: `Sections (${activeDoc.chapters.length})` },
                      { id: 'concepts', label: `Concepts (${activeDoc.concepts.length})` },
                      { id: 'definitions', label: `Definitions (${activeDoc.definitions.length})` },
                      { id: 'text', label: 'Extracted Text' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setInspectorTab(tab.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                        inspectorTab === tab.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={<MessageSquare className="w-3.5 h-3.5" />}
                    onClick={() => onGenerateFromDoc(activeDoc.id, 'chat')}
                  >
                    Discuss in AI Mentor
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={<BookMarked className="w-3.5 h-3.5" />}
                    onClick={() => onGenerateFromDoc(activeDoc.id, 'learning')}
                  >
                    Create Study Material
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => onGenerateFromDoc(activeDoc.id, 'assessments')}
                  >
                    Generate Assessment
                  </Button>
                </div>
              </div>

              {/* Tab Content */}
              <div className="pt-5">
                {inspectorTab === 'chapters' && (
                  <div className="divide-y divide-slate-100">
                    {activeDoc.chapters.map((ch) => (
                      <div key={ch.id} className="py-4 first:pt-0 last:pb-0">
                        <div className="flex items-baseline justify-between gap-3">
                          <h4 className="text-sm font-display font-semibold text-slate-900">
                            {ch.index}. {ch.title}
                          </h4>
                          <span className="text-xs font-mono tabular-nums text-slate-400 shrink-0">
                            {ch.estimatedReadingMinutes} min read
                          </span>
                        </div>
                        <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">{ch.summary}</p>
                        {ch.keyTopics.length > 0 && (
                          <p className="mt-2 text-xs text-slate-500">
                            Topics: {ch.keyTopics.join(' · ')}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {inspectorTab === 'concepts' && (
                  <div className="divide-y divide-slate-100">
                    {activeDoc.concepts.map((c) => (
                      <div key={c.id} className="py-3.5 first:pt-0 last:pb-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-slate-900">{c.term}</span>
                          <span className="text-xs text-slate-500">
                            {c.importance === 'core' ? 'Core Concept' : 'Supporting'} ·{' '}
                            {c.chapterTitle}
                          </span>
                        </div>
                        <p className="mt-1 text-sm text-slate-600 leading-relaxed">
                          {c.explanation}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                {inspectorTab === 'definitions' && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 text-xs text-slate-500">
                          <th className="py-2.5 pr-4 font-medium">Term</th>
                          <th className="py-2.5 pr-4 font-medium">Definition</th>
                          <th className="py-2.5 font-medium">Section</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {activeDoc.definitions.map((d) => (
                          <tr key={d.id}>
                            <td className="py-3 pr-4 font-semibold text-slate-900 align-top whitespace-nowrap">
                              {d.term}
                            </td>
                            <td className="py-3 pr-4 text-slate-600 align-top leading-relaxed">
                              {d.definition}
                            </td>
                            <td className="py-3 text-xs text-slate-500 align-top">
                              {d.chapterTitle}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {inspectorTab === 'text' && (
                  <pre className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs font-mono text-slate-700 whitespace-pre-wrap max-h-[420px] overflow-y-auto leading-relaxed">
                    {activeDoc.extractedText}
                  </pre>
                )}
              </div>
            </Card>
          )}
        </div>
      )}

      {/* Delete Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Document"
        subtitle="This removes the uploaded file and extracted structure from your library."
      >
        <p className="text-sm text-slate-600">
          Are you sure you want to delete{' '}
          <span className="font-semibold text-slate-900">{deleteTarget?.title}</span>? This action
          cannot be undone.
        </p>
        <div className="mt-6 flex justify-end gap-2.5">
          <Button variant="secondary" onClick={() => setDeleteTarget(null)}>
            Cancel
          </Button>
          <Button variant="danger" loading={deleting} onClick={confirmDelete}>
            Delete Document
          </Button>
        </div>
      </Modal>
    </div>
  );
};
