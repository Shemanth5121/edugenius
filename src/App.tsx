import React, { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  ClipboardCheck,
  FileText,
  FlaskConical,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import { AuthPortal } from './components/auth/AuthPortal';
import { BrandMark } from './components/ui/BrandMark';
import { Button, ToastStack, type ToastMessage } from './components/ui/DesignSystem';
import { AssessmentWorkspace } from './components/workspaces/AssessmentWorkspace';
import { BlindStudyView } from './components/workspaces/BlindStudyView';
import { ChatWorkspace } from './components/workspaces/ChatWorkspace';
import { DashboardView, type WorkspaceTab } from './components/workspaces/DashboardView';
import { DocumentsView } from './components/workspaces/DocumentsView';
import { LearningWorkspace } from './components/workspaces/LearningWorkspace';
import { QualityAuditView } from './components/workspaces/QualityAuditView';
import { StudentQuizView } from './components/workspaces/StudentQuizView';
import { apiFetch, setAuthToken } from './lib/api';
import type {
  Assessment,
  DashboardSummary,
  EducationalDocument,
  LearningArtifact,
  QualityReport,
  QuizAttempt,
  UserProfile,
} from './types/domain';

const NAV_ITEMS: { id: WorkspaceTab; label: string; icon: React.ReactNode }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
  { id: 'documents', label: 'Document Library', icon: <FileText className="w-4 h-4" /> },
  { id: 'learning', label: 'Learning Studio', icon: <BookOpen className="w-4 h-4" /> },
  { id: 'assessments', label: 'Assessments & Bloom’s', icon: <ClipboardCheck className="w-4 h-4" /> },
  { id: 'chat', label: 'AI Study Mentor', icon: <MessageSquare className="w-4 h-4" /> },
  { id: 'quality', label: 'AI Quality Audit', icon: <ShieldCheck className="w-4 h-4" /> },
  { id: 'blind_study', label: 'Blind Rating Study', icon: <FlaskConical className="w-4 h-4" /> },
  { id: 'student_quiz', label: 'Student Quiz', icon: <GraduationCap className="w-4 h-4" /> },
];

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Domain Data State
  const [dashboard, setDashboard] = useState<DashboardSummary | null>(null);
  const [documents, setDocuments] = useState<EducationalDocument[]>([]);
  const [artifacts, setArtifacts] = useState<LearningArtifact[]>([]);
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [qualityReports, setQualityReports] = useState<QualityReport[]>([]);
  const [quizAttempts, setQuizAttempts] = useState<QuizAttempt[]>([]);
  const [loadingData, setLoadingData] = useState(false);

  // Cross-workspace contextual handoffs
  const [handoffDocId, setHandoffDocId] = useState<string | null>(null);
  const [handoffAuditAssessmentId, setHandoffAuditAssessmentId] = useState<string | null>(null);
  const [handoffQuizAssessmentId, setHandoffQuizAssessmentId] = useState<string | null>(null);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const notify = useCallback((type: ToastMessage['type'], message: string) => {
    const id = crypto.randomUUID();
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5000);
  }, []);

  const refreshWorkspace = useCallback(async () => {
    setLoadingData(true);
    try {
      const [dashRes, docsRes, learnRes, assessRes, qualRes, quizRes] = await Promise.all([
        apiFetch<{ dashboard: DashboardSummary }>('/api/dashboard'),
        apiFetch<{ documents: EducationalDocument[] }>('/api/documents'),
        apiFetch<{ artifacts: LearningArtifact[] }>('/api/learning'),
        apiFetch<{ assessments: Assessment[] }>('/api/assessments'),
        apiFetch<{ reports: QualityReport[] }>('/api/quality'),
        apiFetch<{ attempts: QuizAttempt[] }>('/api/quizzes/history'),
      ]);
      setDashboard(dashRes.dashboard);
      setDocuments(docsRes.documents);
      setArtifacts(learnRes.artifacts);
      setAssessments(assessRes.assessments);
      setQualityReports(qualRes.reports);
      setQuizAttempts(quizRes.attempts);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to refresh workspace data.');
    } finally {
      setLoadingData(false);
    }
  }, [notify]);

  useEffect(() => {
    (async () => {
      try {
        const res = await apiFetch<{ user: UserProfile | null }>('/api/auth/me');
        setUser(res.user);
      } catch {
        setUser(null);
      } finally {
        setAuthChecking(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (user) {
      refreshWorkspace();
    }
  }, [user, refreshWorkspace]);

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } finally {
      setAuthToken(null);
      setUser(null);
      setDashboard(null);
      setDocuments([]);
      setArtifacts([]);
      setAssessments([]);
      setQualityReports([]);
      setQuizAttempts([]);
      setActiveTab('dashboard');
    }
  };

  if (authChecking) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex items-center gap-3 text-slate-600 text-sm">
          <BrandMark size={32} />
          <span>Loading EduGenius AI...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <AuthPortal onAuthenticated={(u) => setUser(u)} />
        <ToastStack
          toasts={toasts}
          onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
        />
      </>
    );
  }

  const activeNav = NAV_ITEMS.find((n) => n.id === activeTab) || NAV_ITEMS[0];

  const handleNavigate = (tab: WorkspaceTab) => {
    setActiveTab(tab);
    setMobileNavOpen(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Deep Navy Sidebar */}
      <aside className="hidden lg:flex lg:w-[264px] lg:flex-col bg-gradient-to-b from-navy-950 via-navy-900 to-navy-950 text-white shrink-0 border-r border-navy-800">
        <div className="h-16 px-5 flex items-center gap-3 border-b border-white/10">
          <BrandMark size={32} />
          <span className="font-display text-base font-bold tracking-tight text-white whitespace-nowrap">
            EduGenius AI
          </span>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1 overflow-y-auto" aria-label="Primary Navigation">
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-all duration-150 cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-gradient-to-r from-blue-600 to-violet-600 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-white/8 hover:text-white'
                }`}
              >
                <span className="shrink-0">{item.icon}</span>
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-white truncate">{user.name}</p>
            <p className="text-xs text-slate-400 truncate">
              <span className="capitalize">{user.role}</span> · {user.email}
            </p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 bg-white/5 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Drawer Navigation */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative w-72 max-w-[80vw] bg-navy-900 text-white flex flex-col z-10">
            <div className="h-16 px-5 flex items-center justify-between border-b border-white/10">
              <div className="flex items-center gap-2.5">
                <BrandMark size={28} />
                <span className="font-display text-base font-bold">EduGenius AI</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="p-1.5 text-slate-400 hover:text-white"
                aria-label="Close navigation"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1">
              {NAV_ITEMS.map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium cursor-pointer ${
                      active
                        ? 'bg-gradient-to-r from-blue-600 to-violet-600 text-white'
                        : 'text-slate-300 hover:bg-white/8 hover:text-white'
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-white/10">
              <p className="text-sm font-semibold text-white truncate">{user.name}</p>
              <p className="text-xs text-slate-400 truncate mb-3">{user.email}</p>
              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-slate-200 bg-white/10"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 bg-white/95 backdrop-blur-xs border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline">EduGenius AI</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <span className="font-display font-semibold text-slate-900 truncate">
                {activeNav.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {activeTab !== 'chat' && (
              <Button
                variant="secondary"
                size="sm"
                icon={<MessageSquare className="w-3.5 h-3.5" />}
                onClick={() => handleNavigate('chat')}
              >
                AI Mentor
              </Button>
            )}
            <Button
              variant="primary"
              size="sm"
              icon={<Upload className="w-3.5 h-3.5" />}
              onClick={() => handleNavigate('documents')}
            >
              Upload Document
            </Button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-[1360px] w-full mx-auto">
          {activeTab === 'dashboard' && (
            <DashboardView
              summary={dashboard}
              loading={loadingData}
              userName={user.name}
              onNavigate={handleNavigate}
            />
          )}

          {activeTab === 'documents' && (
            <DocumentsView
              documents={documents}
              onRefresh={refreshWorkspace}
              onNotify={notify}
              onGenerateFromDoc={(docId, target) => {
                setHandoffDocId(docId);
                handleNavigate(target);
              }}
            />
          )}

          {activeTab === 'learning' && (
            <LearningWorkspace
              documents={documents}
              artifacts={artifacts}
              initialDocId={handoffDocId}
              onRefresh={refreshWorkspace}
              onNotify={notify}
            />
          )}

          {activeTab === 'assessments' && (
            <AssessmentWorkspace
              documents={documents}
              assessments={assessments}
              initialDocId={handoffDocId}
              onRefresh={refreshWorkspace}
              onNotify={notify}
              onRunQualityAudit={(assessmentId) => {
                setHandoffAuditAssessmentId(assessmentId);
                handleNavigate('quality');
              }}
              onStartQuiz={(assessmentId) => {
                setHandoffQuizAssessmentId(assessmentId);
                handleNavigate('student_quiz');
              }}
            />
          )}

          {activeTab === 'chat' && (
            <ChatWorkspace
              documents={documents}
              initialDocId={handoffDocId}
              onNotify={notify}
            />
          )}

          {activeTab === 'quality' && (
            <QualityAuditView
              assessments={assessments}
              reports={qualityReports}
              initialAssessmentId={handoffAuditAssessmentId}
              onRefresh={refreshWorkspace}
              onNotify={notify}
            />
          )}

          {activeTab === 'blind_study' && (
            <BlindStudyView onRefreshDashboard={refreshWorkspace} onNotify={notify} />
          )}

          {activeTab === 'student_quiz' && (
            <StudentQuizView
              assessments={assessments}
              attempts={quizAttempts}
              initialAssessmentId={handoffQuizAssessmentId}
              onRefresh={refreshWorkspace}
              onNotify={notify}
              onReviewTopicInLearning={() => handleNavigate('learning')}
            />
          )}
        </main>
      </div>

      <ToastStack
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}
