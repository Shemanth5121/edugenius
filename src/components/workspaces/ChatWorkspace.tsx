import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bot,
  FileText,
  Loader2,
  MessageSquarePlus,
  Send,
  Trash2,
  User as UserIcon,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import type {
  ChatbotRole,
  ChatSession,
  ChatTaskMode,
  EducationalDocument,
} from '../../types/domain';
import { Button, Card, EmptyState } from '../ui/DesignSystem';

interface ChatWorkspaceProps {
  documents: EducationalDocument[];
  initialDocId?: string | null;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

const CHATBOT_ROLES: { value: ChatbotRole; label: string; description: string }[] = [
  {
    value: 'socratic_tutor',
    label: 'Socratic Study Tutor',
    description: 'Step-by-step guided reasoning and conceptual analogies',
  },
  {
    value: 'exam_coach',
    label: 'Exam & Rubric Coach',
    description: 'Practice questions, distractor analysis, and Bloom’s tips',
  },
  {
    value: 'research_analyst',
    label: 'Research Analyst',
    description: 'Technical synthesis, proofs, and comparative breakdowns',
  },
  {
    value: 'quick_explainer',
    label: 'Quick Explainer',
    description: 'Crisp definitions, key takeaways, and revision mnemonics',
  },
];

const TASK_MODES: { value: ChatTaskMode; label: string; modelNote: string }[] = [
  { value: 'general', label: 'Balanced Tutor', modelNote: 'gemini-4-hydrogen' },
  { value: 'deep_reasoning', label: 'Deep Reasoning', modelNote: 'gemini-4-hydrogen (High Thinking)' },
  { value: 'fast', label: 'Fast Quick-Help', modelNote: 'gemini-3.1-flash-lite' },
];

const STARTER_PROMPTS = [
  'Summarize the core thesis and 3 hardest concepts from this material.',
  'Quiz me interactively with one question at a time and explain my mistakes.',
  'Compare the main mechanisms or definitions using a structured table.',
  'Create a concise 2-minute oral revision script for my upcoming exam.',
];

export const ChatWorkspace: React.FC<ChatWorkspaceProps> = ({
  documents,
  initialDocId,
  onNotify,
}) => {
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [loadingSessions, setLoadingSessions] = useState(true);

  const [chatbotRole, setChatbotRole] = useState<ChatbotRole>('socratic_tutor');
  const [taskMode, setTaskMode] = useState<ChatTaskMode>('general');
  const [documentId, setDocumentId] = useState<string>(initialDocId || '');

  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const threadEndRef = useRef<HTMLDivElement | null>(null);

  const loadSessions = useCallback(async () => {
    setLoadingSessions(true);
    try {
      const res = await apiFetch<{ sessions: ChatSession[] }>('/api/chat/sessions');
      setSessions(res.sessions);
      if (res.sessions.length > 0) {
        setActiveSessionId((prev) => prev || res.sessions[0].id);
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to load chat threads.');
    } finally {
      setLoadingSessions(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  const activeSession = sessions.find((s) => s.id === activeSessionId) || null;

  useEffect(() => {
    if (activeSession) {
      setChatbotRole(activeSession.chatbotRole);
      setTaskMode(activeSession.taskMode);
      setDocumentId(activeSession.documentId || '');
    }
  }, [activeSession]);

  useEffect(() => {
    if (initialDocId && documents.some((d) => d.id === initialDocId)) {
      setDocumentId(initialDocId);
    }
  }, [initialDocId, documents]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeSession?.messages.length, sending]);

  const createNewSession = async (overrideDocId?: string) => {
    try {
      const targetDocId = overrideDocId !== undefined ? overrideDocId : documentId;
      const res = await apiFetch<{ session: ChatSession }>('/api/chat/sessions', {
        method: 'POST',
        body: JSON.stringify({
          chatbotRole,
          taskMode,
          documentId: targetDocId || undefined,
        }),
      });
      setSessions((prev) => [res.session, ...prev]);
      setActiveSessionId(res.session.id);
      return res.session;
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not start chat session.');
      return null;
    }
  };

  const handleDeleteSession = async (id: string) => {
    try {
      await apiFetch(`/api/chat/sessions/${id}`, { method: 'DELETE' });
      setSessions((prev) => {
        const remaining = prev.filter((s) => s.id !== id);
        if (activeSessionId === id) {
          setActiveSessionId(remaining[0]?.id || null);
        }
        return remaining;
      });
      onNotify('info', 'Chat thread deleted.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to delete chat thread.');
    }
  };

  const sendMessage = async (textOverride?: string) => {
    const content = (textOverride ?? draft).trim();
    if (!content || sending) return;

    setSending(true);
    if (!textOverride) setDraft('');

    try {
      let targetSessionId = activeSessionId;
      if (!targetSessionId) {
        const created = await createNewSession();
        if (!created) {
          setSending(false);
          return;
        }
        targetSessionId = created.id;
      }

      const res = await apiFetch<{ session: ChatSession }>(
        `/api/chat/sessions/${targetSessionId}/message`,
        {
          method: 'POST',
          body: JSON.stringify({
            message: content,
            chatbotRole,
            taskMode,
            documentId: documentId || '',
          }),
        }
      );

      setSessions((prev) =>
        prev.map((s) => (s.id === res.session.id ? res.session : s))
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to get AI response.');
      if (!textOverride) setDraft(content);
    } finally {
      setSending(false);
    }
  };

  const activeRoleMeta =
    CHATBOT_ROLES.find((r) => r.value === chatbotRole) || CHATBOT_ROLES[0];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Sidebar: Threads & Persona Configuration */}
      <div className="lg:col-span-4 space-y-5">
        <Card padding="sm">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 px-1">
            <div>
              <h2 className="text-sm font-display font-bold text-slate-900">
                Conversation Threads
              </h2>
              <p className="text-xs text-slate-500">Persistent multi-turn history</p>
            </div>
            <Button
              variant="ai"
              size="sm"
              icon={<MessageSquarePlus className="w-3.5 h-3.5" />}
              onClick={() => createNewSession()}
            >
              New Chat
            </Button>
          </div>

          <div className="mt-2 divide-y divide-slate-100 max-h-[260px] overflow-y-auto">
            {loadingSessions ? (
              <p className="py-6 text-center text-xs text-slate-400">Loading threads...</p>
            ) : sessions.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">
                Start a conversation below or click New Chat.
              </p>
            ) : (
              sessions.map((s) => {
                const selected = s.id === activeSession?.id;
                return (
                  <div
                    key={s.id}
                    className={`flex items-center justify-between gap-2 p-2.5 rounded-lg transition-colors ${
                      selected ? 'bg-blue-50/80' : 'hover:bg-slate-50'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setActiveSessionId(s.id)}
                      className="flex-1 text-left min-w-0 cursor-pointer"
                    >
                      <p className="text-sm font-semibold text-slate-900 truncate">{s.title}</p>
                      <p className="text-xs text-slate-500 truncate">
                        {s.messages.length} msgs · {s.documentTitle || 'General Study'}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSession(s.id)}
                      className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer shrink-0"
                      aria-label="Delete thread"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </Card>

        <Card>
          <h3 className="text-sm font-display font-semibold text-slate-900 mb-3">
            Mentor Role &amp; Grounding
          </h3>
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Chatbot Persona (System Instruction)
              </label>
              <select
                value={chatbotRole}
                onChange={(e) => setChatbotRole(e.target.value as ChatbotRole)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {CHATBOT_ROLES.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-slate-500">{activeRoleMeta.description}</p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Reasoning Mode
              </label>
              <div className="space-y-1.5">
                {TASK_MODES.map((tm) => (
                  <button
                    key={tm.value}
                    type="button"
                    onClick={() => setTaskMode(tm.value)}
                    className={`w-full text-left px-3 py-2 rounded-lg border text-xs transition-colors cursor-pointer flex items-center justify-between ${
                      taskMode === tm.value
                        ? 'bg-navy-900 text-white border-navy-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <span className="font-medium">{tm.label}</span>
                    <span
                      className={`font-mono text-[11px] ${
                        taskMode === tm.value ? 'text-blue-300' : 'text-slate-400'
                      }`}
                    >
                      {tm.modelNote}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Attached Source Material (Optional)
              </label>
              <select
                value={documentId}
                onChange={(e) => setDocumentId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">General Knowledge (No Document)</option>
                {documents.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.title} ({doc.fileType.toUpperCase()})
                  </option>
                ))}
              </select>
            </div>
          </div>
        </Card>
      </div>

      {/* Right Main Scrollable Chat Thread */}
      <Card className="lg:col-span-8 flex flex-col h-[700px]" padding="none">
        {/* Chat Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 bg-white rounded-t-xl">
          <div className="min-w-0">
            <h2 className="text-base font-display font-bold text-slate-900 truncate">
              {activeSession?.title || 'AI Study Mentor'}
            </h2>
            <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5 truncate">
              <span>{activeRoleMeta.label}</span>
              <span aria-hidden="true">·</span>
              <span>
                {documentId
                  ? `Grounded in: ${documents.find((d) => d.id === documentId)?.title || 'Document'}`
                  : 'General Curriculum Mode'}
              </span>
            </div>
          </div>
        </div>

        {/* Scrollable Message Thread */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5 bg-slate-50/60">
          {!activeSession || activeSession.messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center max-w-lg mx-auto py-8">
              <EmptyState
                icon={<Bot className="w-6 h-6 text-blue-600" />}
                title={`Ready as your ${activeRoleMeta.label}`}
                description={
                  documentId
                    ? 'Ask questions, request worked examples, or test your understanding directly against your attached slide deck or document.'
                    : 'Ask any academic question, or attach an uploaded PDF, PPTX, DOCX, or TXT source on the left for grounded tutoring.'
                }
              />
              <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => sendMessage(prompt)}
                    className="text-left p-3 rounded-lg bg-white border border-slate-200 hover:border-blue-400 hover:bg-blue-50/40 text-xs text-slate-700 transition-colors cursor-pointer"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            activeSession.messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex items-start gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
                >
                  {!isUser && (
                    <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-600 to-violet-600 text-white flex items-center justify-center shrink-0 mt-0.5">
                      <Bot className="w-4 h-4" />
                    </div>
                  )}

                  <div
                    className={`max-w-[82%] rounded-xl px-4 py-3 text-sm leading-relaxed ${
                      isUser
                        ? 'bg-navy-900 text-white'
                        : 'bg-white border border-slate-200 text-slate-800 shadow-2xs'
                    }`}
                  >
                    <div className="whitespace-pre-wrap">{msg.content}</div>
                    <div
                      className={`mt-2 flex items-center gap-2 text-[11px] font-mono ${
                        isUser ? 'text-slate-400 justify-end' : 'text-slate-400'
                      }`}
                    >
                      <span>{new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                      {msg.modelUsed && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{msg.modelUsed}</span>
                        </>
                      )}
                    </div>
                  </div>

                  {isUser && (
                    <div className="w-8 h-8 rounded-lg bg-slate-200 text-slate-700 flex items-center justify-center shrink-0 mt-0.5">
                      <UserIcon className="w-4 h-4" />
                    </div>
                  )}
                </div>
              );
            })
          )}

          {sending && (
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-600 to-violet-600 text-white flex items-center justify-center shrink-0">
                <Loader2 className="w-4 h-4 animate-spin" />
              </div>
              <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 text-sm text-slate-500">
                Thinking with Gemini...
              </div>
            </div>
          )}

          <div ref={threadEndRef} />
        </div>

        {/* Message Input Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage();
          }}
          className="p-4 border-t border-slate-200 bg-white rounded-b-xl flex items-end gap-3"
        >
          <div className="flex-1">
            {documentId && (
              <div className="mb-1.5 flex items-center gap-1.5 text-xs text-blue-700">
                <FileText className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  Context: {documents.find((d) => d.id === documentId)?.title}
                </span>
              </div>
            )}
            <textarea
              rows={2}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  sendMessage();
                }
              }}
              placeholder="Ask a question, request an explanation, or practice with your AI tutor... (Enter to send)"
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
            />
          </div>
          <Button
            type="submit"
            variant="ai"
            size="lg"
            loading={sending}
            disabled={!draft.trim()}
            icon={<Send className="w-4 h-4" />}
          >
            Send
          </Button>
        </form>
      </Card>
    </div>
  );
};
