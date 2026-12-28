import { useState, type FormEvent } from 'react';
import { LogIn, LogOut, ShieldCheck, UserPlus } from 'lucide-react';
import {
  buildClientUserFromFirebase,
  mapFirebaseAuthError,
  signInWithGooglePopup,
  syncFirebaseProfileToFirestore,
} from '../../lib/firebase';
import { teacherClient } from '../../services/teacherClient';
import type { TeacherUser } from '../../types';

interface StudentAuthBannerProps {
  currentUser: TeacherUser | null;
  forceOpenForm?: boolean;
  onAuthChange: (user: TeacherUser | null) => void;
  onCloseForm?: () => void;
}

const ROLE_LABELS: Record<TeacherUser['role'], string> = {
  etudiant: 'Compte étudiant',
  enseignant: 'Enseignant',
  admin_principal: 'Administrateur principal',
};

export function StudentAuthBanner({
  currentUser,
  forceOpenForm = false,
  onAuthChange,
  onCloseForm,
}: StudentAuthBannerProps) {
  const [showForm, setShowForm] = useState(forceOpenForm);
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('register');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const isFormVisible = forceOpenForm || showForm;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      if (mode === 'reset') {
        const res = await teacherClient.requestPasswordReset(email.trim());
        setSuccessMsg(res.message);
        return;
      }
      const user =
        mode === 'register'
          ? await teacherClient.registerStudent(email.trim(), fullName.trim(), password)
          : await teacherClient.login(email.trim(), password);
      onAuthChange(user);
      setShowForm(false);
      setPassword('');
      onCloseForm?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentification impossible.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setSuccessMsg(null);
    setSubmitting(true);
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
      onAuthChange(user);
      setShowForm(false);
      onCloseForm?.();
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    setSubmitting(true);
    try {
      await teacherClient.logout();
      onAuthChange(null);
    } finally {
      setSubmitting(false);
    }
  };

  if (currentUser) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#0B2348]/80 px-4 py-2.5 text-xs">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="h-4 w-4 shrink-0 text-[#FFD700]" aria-hidden="true" />
          <div>
            <span className="font-semibold text-white">{currentUser.fullName}</span>
            <span className="mx-1.5 text-[#9FB3D1]">·</span>
            <span className="text-[#9FB3D1]">{ROLE_LABELS[currentUser.role]}</span>
            <span className="mx-1.5 hidden text-[#9FB3D1] sm:inline">·</span>
            <span className="hidden text-[#9FB3D1] sm:inline">{currentUser.email}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void handleLogout()}
          disabled={submitting}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] px-3 py-1.5 text-xs font-medium text-[#C3D1E6] transition-colors hover:border-white/30 hover:text-white disabled:opacity-50"
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Se déconnecter</span>
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-[#FFD700]/25 bg-[#0B2348]/90 px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 text-xs">
          <p className="font-semibold text-white">
            Espace étudiant personnel et confidentiel
          </p>
          <p className="mt-0.5 text-[#9FB3D1]">
            Connecte-toi ou crée ton compte étudiant pour enregistrer tes révisions, passer des exercices corrigés et suivre tes résultats privés.
          </p>
        </div>
        {!isFormVisible && (
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setShowForm(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.15] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-white/[0.06]"
            >
              <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Connexion</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setShowForm(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#FFD700] px-3 py-1.5 text-xs font-semibold text-[#061735] transition-colors hover:bg-[#FFE44D]"
            >
              <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Créer un compte</span>
            </button>
          </div>
        )}
      </div>

      {isFormVisible && (
        <form onSubmit={(e) => void handleSubmit(e)} className="mt-3 space-y-3 border-t border-white/[0.1] pt-3">
          <div className="flex items-center gap-4 border-b border-white/[0.08] pb-2 text-xs">
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
                setSuccessMsg(null);
              }}
              className={`pb-1 font-semibold transition-colors ${
                mode === 'register'
                  ? 'border-b-2 border-[#FFD700] text-[#FFD700]'
                  : 'text-[#9FB3D1] hover:text-white'
              }`}
            >
              Créer un compte étudiant
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
                setSuccessMsg(null);
              }}
              className={`pb-1 font-semibold transition-colors ${
                mode === 'login'
                  ? 'border-b-2 border-[#FFD700] text-[#FFD700]'
                  : 'text-[#9FB3D1] hover:text-white'
              }`}
            >
              J&apos;ai déjà un compte
            </button>
            {mode === 'login' && (
              <button
                type="button"
                onClick={() => {
                  setMode('reset');
                  setError(null);
                  setSuccessMsg(null);
                }}
                className="ml-auto pb-1 text-[11px] font-medium text-[#FFD700] hover:underline"
              >
                Mot de passe oublié ?
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {mode === 'register' && (
              <input
                type="text"
                required
                minLength={2}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Nom complet"
                aria-label="Nom complet"
                className="h-10 rounded-lg border border-white/[0.12] bg-[#061735] px-3 text-xs text-white placeholder:text-[#9FB3D1]/70 focus:border-[#FFD700]/60 focus:outline-none"
              />
            )}
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Adresse e-mail"
              aria-label="Adresse e-mail"
              className="h-10 rounded-lg border border-white/[0.12] bg-[#061735] px-3 text-xs text-white placeholder:text-[#9FB3D1]/70 focus:border-[#FFD700]/60 focus:outline-none"
            />
            {mode !== 'reset' && (
              <input
                type="password"
                required
                minLength={mode === 'register' ? 8 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'register' ? 'Mot de passe (min. 8 car.)' : 'Mot de passe'}
                aria-label="Mot de passe"
                className="h-10 rounded-lg border border-white/[0.12] bg-[#061735] px-3 text-xs text-white placeholder:text-[#9FB3D1]/70 focus:border-[#FFD700]/60 focus:outline-none"
              />
            )}
          </div>

          {error && (
            <p className="text-xs font-medium text-red-300" role="alert">
              {error}
            </p>
          )}

          {successMsg && (
            <p className="text-xs font-medium text-emerald-300" role="status">
              {successMsg}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            {mode !== 'reset' ? (
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleGoogleSignIn()}
                className="inline-flex items-center gap-2 rounded-lg border border-white/[0.16] bg-white/[0.06] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/[0.12] disabled:opacity-50"
              >
                <span>Continuer avec Google</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                  setSuccessMsg(null);
                }}
                className="text-xs text-[#9FB3D1] hover:text-white"
              >
                Retour à la connexion
              </button>
            )}
            <div className="flex flex-wrap items-center gap-2">
              {!forceOpenForm && (
                <button
                  type="button"
                  onClick={() => {
                    setShowForm(false);
                    setError(null);
                    setSuccessMsg(null);
                    onCloseForm?.();
                  }}
                  className="rounded-lg border border-white/[0.12] px-3 py-1.5 text-xs text-[#C3D1E6] hover:text-white"
                >
                  Plus tard
                </button>
              )}
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-[#FFD700] px-4 py-1.5 text-xs font-semibold text-[#061735] transition-colors hover:bg-[#FFE44D] disabled:opacity-50"
              >
                {submitting
                  ? 'Validation...'
                  : mode === 'register'
                    ? 'Créer mon compte étudiant'
                    : mode === 'reset'
                      ? 'Envoyer le lien'
                      : 'Se connecter'}
              </button>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
