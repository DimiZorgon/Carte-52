'use client';

import { Loader2, LogIn, UserPlus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { createClient, getSupabasePublicEnv } from '@/lib/supabase/client';
import {
  HONEYPOT_FIELD_NAME,
  isHoneypotTriggered,
  validateEmail,
  validatePassword,
  validateUsername,
} from '@/lib/validation';

interface AuthFormProps {
  nextPath: string;
  initialError?: string | null;
}

export function AuthForm({ nextPath, initialError = null }: AuthFormProps) {
  const router = useRouter();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [website, setWebsite] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(initialError);
  const [info, setInfo] = useState<string | null>(null);

  const isConfigured = Boolean(getSupabasePublicEnv());

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);

    if (isHoneypotTriggered(website)) {
      setError('Requête rejetée.');
      return;
    }

    const emailRes = validateEmail(email);
    if (!emailRes.ok) {
      setError(emailRes.error);
      return;
    }

    const passwordRes = validatePassword(password);
    if (!passwordRes.ok) {
      setError(passwordRes.error);
      return;
    }

    let cleanUsername: string | undefined;
    if (mode === 'signup') {
      const usernameRes = validateUsername(username);
      if (!usernameRes.ok) {
        setError(usernameRes.error);
        return;
      }
      cleanUsername = usernameRes.value;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          email: emailRes.value,
          password: passwordRes.value,
          username: cleanUsername,
          nextPath,
          website,
        }),
      });

      const payload = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        hasSession?: boolean;
        nextPath?: string;
        message?: string;
        error?: string;
      };

      if (!res.ok || !payload.ok) {
        setError(payload.error || 'Impossible de valider votre demande.');
        return;
      }

      if (mode === 'signin' || payload.hasSession) {
        router.push(payload.nextPath || nextPath);
        router.refresh();
        return;
      }

      setInfo(
        payload.message ||
          'Compte créé ! Vérifiez votre boîte mail pour confirmer votre inscription.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur d’authentification');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    if (!isConfigured) {
      setError('Supabase n’est pas configuré dans cet environnement.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const supabase = createClient();
      const { error: oauthErr } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}`,
        },
      });
      if (oauthErr) {
        setError(oauthErr.message);
        setLoading(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur Google OAuth');
      setLoading(false);
    }
  };

  return (
    <div className="w-full max-w-md rounded-xl bg-[#131E19] border border-[#C7A243]/40 p-6 space-y-5">
      <div className="text-center space-y-1 border-b border-[#F2EFE8]/12 pb-4">
        <p className="font-mono text-xs uppercase tracking-widest text-[#D4AF37] font-semibold">
          Carte-52 · Marmotte
        </p>
        <h1 className="font-serif text-2xl font-bold text-[#F2EFE8]">
          {mode === 'signin' ? 'Connexion' : 'Créer un compte'}
        </h1>
        <p className="text-xs text-[#B7C4BC]">
          Rejoignez vos tables privées et sauvegardez vos scores.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-[#0B1410] p-1 border border-[#F2EFE8]/12">
        <button
          type="button"
          onClick={() => {
            setMode('signin');
            setError(null);
            setInfo(null);
          }}
          className={`rounded-md py-2 text-xs font-semibold transition-colors cursor-pointer ${
            mode === 'signin'
              ? 'bg-[#D4AF37] text-[#0B1410]'
              : 'text-[#B7C4BC] hover:text-[#F2EFE8]'
          }`}
        >
          Se connecter
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('signup');
            setError(null);
            setInfo(null);
          }}
          className={`rounded-md py-2 text-xs font-semibold transition-colors cursor-pointer ${
            mode === 'signup'
              ? 'bg-[#D4AF37] text-[#0B1410]'
              : 'text-[#B7C4BC] hover:text-[#F2EFE8]'
          }`}
        >
          S’inscrire
        </button>
      </div>

      {error ? (
        <div
          role="alert"
          className="rounded-lg bg-[#B82D2D]/20 border border-[#F2B8B5]/45 px-3.5 py-2.5 text-xs font-medium text-[#F2B8B5]"
        >
          {error}
        </div>
      ) : null}

      {info ? (
        <div
          role="status"
          className="rounded-lg bg-[#143D2B] border border-[#C7A243]/50 px-3.5 py-2.5 text-xs font-medium text-[#F2EFE8]"
        >
          {info}
        </div>
      ) : null}

      <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-3.5">
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: '-9999px',
            width: '1px',
            height: '1px',
            overflow: 'hidden',
            opacity: 0,
            pointerEvents: 'none',
          }}
        >
          <label htmlFor="auth-website">Site web</label>
          <input
            id="auth-website"
            type="text"
            name={HONEYPOT_FIELD_NAME}
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
            tabIndex={-1}
            autoComplete="off"
          />
        </div>

        {mode === 'signup' ? (
          <div>
            <label
              htmlFor="auth-username"
              className="block text-xs font-semibold text-[#B7C4BC] mb-1"
            >
              Pseudo en jeu
            </label>
            <input
              id="auth-username"
              type="text"
              required
              minLength={2}
              maxLength={24}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Ex: AsDePique"
              className="w-full rounded-md bg-[#0B1410] border border-[#F2EFE8]/15 px-3.5 py-2.5 text-sm text-[#F2EFE8] placeholder:text-[#B7C4BC] focus:border-[#D4AF37] focus:outline-none"
            />
          </div>
        ) : null}

        <div>
          <label
            htmlFor="auth-email"
            className="block text-xs font-semibold text-[#B7C4BC] mb-1"
          >
            Adresse e-mail
          </label>
          <input
            id="auth-email"
            type="email"
            required
            maxLength={254}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="vous@exemple.fr"
            className="w-full rounded-md bg-[#0B1410] border border-[#F2EFE8]/15 px-3.5 py-2.5 text-sm text-[#F2EFE8] placeholder:text-[#B7C4BC] focus:border-[#D4AF37] focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="auth-password"
            className="block text-xs font-semibold text-[#B7C4BC] mb-1"
          >
            Mot de passe
          </label>
          <input
            id="auth-password"
            type="password"
            required
            minLength={6}
            maxLength={128}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            className="w-full rounded-md bg-[#0B1410] border border-[#F2EFE8]/15 px-3.5 py-2.5 text-sm text-[#F2EFE8] placeholder:text-[#B7C4BC] focus:border-[#D4AF37] focus:outline-none"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-[#D4AF37] hover:bg-[#C7A243] disabled:opacity-50 px-4 py-2.5 text-sm font-bold text-[#0B1410] cursor-pointer"
        >
          {loading ? (
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          ) : mode === 'signin' ? (
            <LogIn className="w-4 h-4" aria-hidden="true" />
          ) : (
            <UserPlus className="w-4 h-4" aria-hidden="true" />
          )}
          {mode === 'signin' ? 'Connexion par e-mail' : 'Créer mon compte'}
        </button>
      </form>

      <div className="relative flex items-center py-1">
        <div className="flex-grow border-t border-[#F2EFE8]/12" />
        <span className="mx-3 text-[11px] uppercase tracking-wider text-[#B7C4BC]">
          ou
        </span>
        <div className="flex-grow border-t border-[#F2EFE8]/12" />
      </div>

      <button
        type="button"
        disabled={loading}
        onClick={() => void handleGoogleLogin()}
        className="w-full rounded-md bg-[#0B1410] hover:border-[#C7A243] border border-[#F2EFE8]/15 px-4 py-2.5 text-sm font-semibold text-[#F2EFE8] cursor-pointer disabled:opacity-50"
      >
        Continuer avec Google
      </button>
    </div>
  );
}
