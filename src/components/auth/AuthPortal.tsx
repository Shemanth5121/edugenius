import React, { useState } from 'react';
import { ArrowRight, Lock, Mail, User as UserIcon, Building2 } from 'lucide-react';
import { apiFetch, setAuthToken } from '../../lib/api';
import type { UserProfile } from '../../types/domain';
import { BrandMark } from '../ui/BrandMark';
import { Button } from '../ui/DesignSystem';

interface AuthPortalProps {
  onAuthenticated: (user: UserProfile) => void;
}

export const AuthPortal: React.FC<AuthPortalProps> = ({ onAuthenticated }) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'educator' | 'student' | 'researcher'>('educator');
  const [institution, setInstitution] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const body =
        mode === 'login'
          ? { email, password }
          : { name, email, password, role, institution };
      const data = await apiFetch<{ user: UserProfile; token?: string }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      if (data.token) {
        setAuthToken(data.token);
      }
      onAuthenticated(data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row items-stretch">
      {/* Left Brand & Editorial Showcase */}
      <div className="lg:w-[52%] bg-navy-900 text-white flex flex-col justify-between p-8 lg:p-12 relative overflow-hidden">
        <div className="relative z-10 flex items-center gap-3">
          <BrandMark size={38} />
          <span className="font-display text-xl font-bold tracking-tight text-white">
            EduGenius AI
          </span>
        </div>

        <div className="relative z-10 my-10 lg:my-0 max-w-xl">
          <p className="text-xs font-medium tracking-wide text-blue-300 mb-3">
            AI-Assisted Learning Content &amp; Assessment Platform
          </p>
          <h1 className="text-3xl sm:text-4xl lg:text-[2.65rem] font-display font-bold leading-[1.15] text-white">
            Transform Learning. Generate Knowledge. Master Assessments.
          </h1>
          <p className="mt-4 text-sm sm:text-base text-slate-300 leading-relaxed max-w-lg">
            Upload textbooks, syllabi, or lecture notes to extract grounded study notes,
            flashcards, Bloom-classified assessments, source-verified quality audits, and
            controlled blind evaluation studies.
          </p>

          <div className="mt-8 rounded-xl overflow-hidden border border-white/10 bg-navy-950 aspect-[4/3] max-w-md">
            {!imgFailed ? (
              <img
                src="/src/assets/images/edugenius_portal_visual_1794642198738.jpg"
                alt="Architectural visualization of luminous textbooks and geometric polyhedra"
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-navy-800 via-blue-950 to-violet-950 flex flex-col items-center justify-center p-6 text-center">
                <BrandMark size={52} />
                <p className="mt-3 text-xs text-blue-200">
                  Source-Grounded Educational Intelligence
                </p>
              </div>
            )}
          </div>
        </div>

        <div className="relative z-10 grid grid-cols-3 gap-4 pt-6 border-t border-white/10 text-xs text-slate-300">
          <div>
            <p className="font-semibold text-white">Document OCR</p>
            <p className="mt-0.5 text-slate-400">PDF, DOCX, TXT extraction</p>
          </div>
          <div>
            <p className="font-semibold text-white">Bloom’s Taxonomy</p>
            <p className="mt-0.5 text-slate-400">Cognitive-activity analysis</p>
          </div>
          <div>
            <p className="font-semibold text-white">Blind Rating Study</p>
            <p className="mt-0.5 text-slate-400">AI vs. human benchmarking</p>
          </div>
        </div>
      </div>

      {/* Right Authentication Form */}
      <div className="lg:w-[48%] flex items-center justify-center p-6 sm:p-10 lg:p-14 bg-white">
        <div className="w-full max-w-md">
          <div className="mb-8">
            <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg mb-6">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  mode === 'login'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError(null);
                }}
                className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  mode === 'register'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Create Account
              </button>
            </div>

            <h2 className="text-2xl font-display font-bold text-slate-900">
              {mode === 'login' ? 'Sign in to your workspace' : 'Create your EduGenius account'}
            </h2>
            <p className="mt-1.5 text-sm text-slate-500">
              {mode === 'login'
                ? 'Access your document library, generated assessments, and analytics.'
                : 'Set up an isolated workspace for your courses, quizzes, and research studies.'}
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-5 px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Full Name
                  </label>
                  <div className="relative">
                    <UserIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Dr. Elena Vance"
                      className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Academic Role
                    </label>
                    <select
                      value={role}
                      onChange={(e) =>
                        setRole(e.target.value as 'educator' | 'student' | 'researcher')
                      }
                      className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="educator">Educator</option>
                      <option value="student">Student</option>
                      <option value="researcher">Researcher</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Institution (Optional)
                    </label>
                    <div className="relative">
                      <Building2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={institution}
                        onChange={(e) => setInstitution(e.target.value)}
                        placeholder="State University"
                        className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@institution.edu"
                  className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                />
              </div>
            </div>

            <Button
              type="submit"
              variant="ai"
              size="lg"
              loading={loading}
              icon={<ArrowRight className="w-4 h-4" />}
              className="w-full mt-2"
            >
              {mode === 'login' ? 'Sign In to EduGenius AI' : 'Create Workspace Account'}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
};
