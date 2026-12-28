import { useEffect, useState, type FormEvent } from 'react';
import { KeyRound, Lock, LogIn, UserPlus, X } from 'lucide-react';
import {
  buildClientUserFromFirebase,
  mapFirebaseAuthError,
  signInWithGooglePopup,
  syncFirebaseProfileToFirestore,
} from '../lib/firebase';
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
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setSuccessMsg(null);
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
    setSuccessMsg(null);
    setBusy(true);
    try {
      if (mode === 'reset') {
        const res = await teacherClient.requestPasswordReset(email.trim());
        setSuccessMsg(res.message);
        return;
      }
      const user =
        mode === 'login'
          ? await teacherClient.login(email.trim(), password)
          : await teacherClient.registerStudent(email.trim(), fullName.trim(), password);
      setPassword('');
      onAuthenticated(user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Identifiants incorrects.');
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setSuccessMsg(null);
    setBusy(true);
    try {
      const googleAuth = await signInWithGooglePopup();
      const fallbackUser = buildClientUserFromFirebase({
        uid: googleAuth.uid,
        email: googleAuth.email,
        displayName: googleAuth.displayName,
        emailVerified: googleAuth.emailVerified,
        providerData: [{ providerId: 'google.com' }],
      });
      const user = await teacherClient.loginWithFirebaseToken(
        googleAuth.idToken,
        googleAuth.displayName,
        fallbackUser,
      );
      void syncFirebaseProfileToFirestore().catch(() => {});
      onAuthenticated(user);
      onClose();
    } catch (err) {
      setError(mapFirebaseAuthError(err));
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
              ) : mode === 'reset' ? (
                <KeyRound className="h-5 w-5" aria-hidden="true" />
              ) : (
                <UserPlus className="h-5 w-5" aria-hidden="true" />
              )}
            </div>
            <div>
              <h2 id="auth-modal-title" className="text-lg font-bold text-white">
                {mode === 'login'
                  ? 'Connexion'
                  : mode === 'reset'
                    ? 'Mot de passe oublié'
                    : 'Créer un compte étudiant'}
              </h2>
              <p className="text-xs text-[#9FB3D1]">
                {mode === 'login'
                  ? 'Accède à ton espace personnel 2i AI Student.'
                  : mode === 'reset'
                    ? 'Reçois un lien sécurisé pour réinitialiser ton mot de passe.'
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
              setSuccessMsg(null);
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
              setSuccessMsg(null);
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

        {successMsg && (
          <div
            role="status"
            className="mb-4 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200"
          >
            {successMsg}
          </div>
        )}

        {mode !== 'reset' && (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleGoogleSignIn()}
              className="mb-4 flex min-h-[46px] w-full items-center justify-center gap-2.5 rounded-xl border border-white/[0.16] bg-white/[0.06] px-4 text-sm font-semibold text-white transition-colors hover:bg-white/[0.11] disabled:opacity-60"
            >
              <svg className="h-4.5 w-4.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#EA4335"
                  d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.9 1.5l2.6-2.5C16.8 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12S6.8 21.5 12 21.5c6.9 0 9.1-4.8 9.1-7.3 0-.5-.1-.9-.1-1.3H12z"
                />
              </svg>
              <span>Continuer avec Google</span>
            </button>

            <div className="mb-4 flex items-center gap-3 text-[11px] uppercase tracking-wider text-[#9FB3D1]/70">
              <div className="h-px flex-1 bg-white/[0.1]" />
              <span>ou par e-mail</span>
              <div className="h-px flex-1 bg-white/[0.1]" />
            </div>
          </>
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

          {mode !== 'reset' && (
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label className="block text-xs text-[#C3D1E6]" htmlFor="auth-password">
                  Mot de passe {mode === 'register' ? '(8 caractères min.)' : ''}
                </label>
                {mode === 'login' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('reset');
                      setError(null);
                      setSuccessMsg(null);
                    }}
                    className="text-[11px] font-medium text-[#FFD700] hover:underline"
                  >
                    Mot de passe oublié ?
                  </button>
                )}
              </div>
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
          )}

          <button
            type="submit"
            disabled={busy}
            className="min-h-[48px] w-full rounded-xl bg-[#FFD700] text-sm font-semibold text-[#061735] transition-colors hover:bg-[#FFE44D] disabled:opacity-60"
          >
            {busy
              ? 'Vérification...'
              : mode === 'login'
                ? 'Se connecter'
                : mode === 'reset'
                  ? 'Envoyer le lien de réinitialisation'
                  : 'Créer mon compte étudiant'}
          </button>

          {mode === 'reset' && (
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
                setSuccessMsg(null);
              }}
              className="w-full text-center text-xs font-medium text-[#9FB3D1] hover:text-white"
            >
              Retour à la connexion
            </button>
          )}
        </form>

        <p className="mt-4 text-[11px] leading-relaxed text-[#9FB3D1]/80">
          Ta conversation en cours est conservée lors de la connexion ou de l’inscription.
        </p>
      </div>
    </div>
  );
}
