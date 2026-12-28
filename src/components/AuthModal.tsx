import { useEffect, useState, type FormEvent } from 'react';
import { Lock, LogIn, UserPlus, X } from 'lucide-react';
import { learningClient } from '../services/learningClient';
import { teacherClient } from '../services/teacherClient';
import type { TeacherUser } from '../types';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAuthenticated: (user: TeacherUser) => void;
}

const inputCls =
  'min-h-[46px] w-full rounded-xl border border-white/[0.14] bg-[#061735] px-3.5 text-sm text-white placeholder:text-[#9FB3D1]/60 focus:border-[#FFD700] focus:outline-none';

export function AuthModal({ isOpen, onClose, onAuthenticated }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const user =
        mode === 'login'
          ? await teacherClient.login(email.trim(), password)
          : await learningClient.registerStudent(email.trim(), fullName.trim(), password);
      setPassword('');
      onAuthenticated(user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Identifiants incorrects.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-white/[0.12] bg-[#0B2348] p-6 shadow-2xl shadow-black/50"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-5 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#FFD700]/15 text-[#FFD700]">
              {mode === 'login' ? (
                <Lock className="h-5 w-5" aria-hidden="true" />
              ) : (
                <UserPlus className="h-5 w-5" aria-hidden="true" />
              )}
            </div>
            <div>
              <h2 id="auth-modal-title" className="text-lg font-bold text-white">
                {mode === 'login' ? 'Connexion' : 'Créer un compte étudiant'}
              </h2>
              <p className="text-xs text-[#9FB3D1]">
                {mode === 'login'
                  ? 'Accède à ton espace personnel 2i AI Student.'
                  : 'Enregistre tes révisions, exercices et résultats.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer la fenêtre de connexion"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#9FB3D1] hover:bg-white/[0.06] hover:text-white"
          >
            <X className="h-4.5 w-4.5" aria-hidden="true" />
          </button>
        </div>

        <div className="mb-4 flex gap-2 border-b border-white/[0.08] pb-2 text-xs">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition-colors ${
              mode === 'login'
                ? 'bg-[#FFD700]/15 text-[#FFD700]'
                : 'text-[#9FB3D1] hover:text-white'
            }`}
          >
            <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Se connecter</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition-colors ${
              mode === 'register'
                ? 'bg-[#FFD700]/15 text-[#FFD700]'
                : 'text-[#9FB3D1] hover:text-white'
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Nouveau compte étudiant</span>
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-red-400/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200"
          >
            {error}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {mode === 'register' && (
            <div>
              <label className="mb-1.5 block text-xs text-[#C3D1E6]" htmlFor="auth-fullname">
                Nom complet
              </label>
              <input
                id="auth-fullname"
                type="text"
                required
                minLength={2}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Prénom et nom"
                className={inputCls}
              />
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs text-[#C3D1E6]" htmlFor="auth-email">
              Adresse e-mail
            </label>
            <input
              id="auth-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nom@exemple.com"
              className={inputCls}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs text-[#C3D1E6]" htmlFor="auth-password">
              Mot de passe {mode === 'register' ? '(8 caractères min.)' : ''}
            </label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={mode === 'register' ? 8 : 1}
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className={inputCls}
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="min-h-[48px] w-full rounded-xl bg-[#FFD700] text-sm font-semibold text-[#061735] transition-colors hover:bg-[#FFE44D] disabled:opacity-60"
          >
            {busy
              ? 'Vérification...'
              : mode === 'login'
                ? 'Se connecter'
                : 'Créer mon compte étudiant'}
          </button>
        </form>

        <p className="mt-4 text-[11px] leading-relaxed text-[#9FB3D1]/80">
          Le jeton de session est conservé uniquement en mémoire vive (jamais dans localStorage).
        </p>
      </div>
    </div>
  );
}
