'use client';

import { CARD_BACK_IDS, type CardBackId } from '@carte52/shared';
import { Bell, BellOff, Check, Copy, LogOut, Save } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { CardBack } from '@/components/cards/CardBack';
import {
  getCurrentPushSubscription,
  isPushSupported,
  subscribeToPush,
  unsubscribeFromPush,
} from '@/lib/push-client';
import { createClient, getSupabasePublicEnv } from '@/lib/supabase/client';
import {
  HONEYPOT_FIELD_NAME,
  isHoneypotTriggered,
  validateUsername,
} from '@/lib/validation';

export interface ProfileData {
  id: string;
  username: string;
  friend_code: string;
  selected_card_back: CardBackId;
  sound_enabled: boolean;
  haptics_enabled: boolean;
  games_played: number;
  games_won: number;
  stops_called: number;
  stops_succeeded: number;
}

const BACK_LABELS: Record<CardBackId, string> = {
  classic_red: 'Rouge Classique',
  royal_blue: 'Bleu Royal',
  emerald_gold: 'Émeraude & Or',
  obsidian_noir: 'Obsidienne Noir',
  bordeaux_vintage: 'Bordeaux Vintage',
  purple_ornate: 'Prune Orné',
};

interface ProfileViewProps {
  initialProfile: ProfileData;
  isTestAuth: boolean;
}

export function ProfileView({ initialProfile, isTestAuth }: ProfileViewProps) {
  const router = useRouter();
  const [username, setUsername] = useState(initialProfile.username);
  const [cardBack, setCardBack] = useState<CardBackId>(
    initialProfile.selected_card_back,
  );
  const [soundEnabled, setSoundEnabled] = useState(initialProfile.sound_enabled);
  const [hapticsEnabled, setHapticsEnabled] = useState(
    initialProfile.haptics_enabled,
  );
  const [website, setWebsite] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [pushSupported, setPushSupported] = useState(false);
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushLoading, setPushLoading] = useState(false);

  useEffect(() => {
    setPushSupported(isPushSupported());
    void getCurrentPushSubscription().then((sub) => {
      setPushSubscribed(Boolean(sub));
    });
  }, []);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSavedNotice(null);

    if (isHoneypotTriggered(website)) {
      setErrorMsg('Requête rejetée.');
      return;
    }

    const usernameRes = validateUsername(username);
    if (!usernameRes.ok) {
      setErrorMsg(usernameRes.error);
      return;
    }

    setSaving(true);
    try {
      const res = await fetch('/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: usernameRes.value,
          selected_card_back: cardBack,
          sound_enabled: soundEnabled,
          haptics_enabled: hapticsEnabled,
          website,
        }),
      });

      const payload = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        testAuth?: boolean;
        error?: string;
      };

      if (!res.ok || !payload.ok) {
        setErrorMsg(payload.error || 'Impossible de mettre à jour le profil.');
        return;
      }

      setUsername(usernameRes.value);
      setSavedNotice(
        payload.testAuth
          ? 'Préférences enregistrées localement (mode test).'
          : 'Profil mis à jour.',
      );
      router.refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur de sauvegarde');
    } finally {
      setSaving(false);
    }
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(initialProfile.friend_code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore
    }
  };

  const handleTogglePush = async () => {
    setPushLoading(true);
    setErrorMsg(null);
    try {
      if (pushSubscribed) {
        const res = await unsubscribeFromPush();
        if (res.ok) {
          setPushSubscribed(false);
        } else if (res.error) {
          setErrorMsg(res.error);
        }
      } else {
        const res = await subscribeToPush();
        if (res.ok) {
          setPushSubscribed(true);
        } else if (res.error) {
          setErrorMsg(res.error);
        }
      }
    } finally {
      setPushLoading(false);
    }
  };

  const handleSignOut = async () => {
    if (isTestAuth) {
      await fetch('/api/test-auth', { method: 'DELETE' });
    } else if (getSupabasePublicEnv()) {
      const supabase = createClient();
      await supabase.auth.signOut();
    }
    router.push('/');
    router.refresh();
  };

  const winRate =
    initialProfile.games_played > 0
      ? Math.round(
          (initialProfile.games_won / initialProfile.games_played) * 100,
        )
      : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-[#131E19] border border-[#C7A243]/40 p-5">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-[#D4AF37] font-semibold">
            Profil joueur
          </p>
          <h1 className="font-serif text-2xl font-bold text-[#F2EFE8] mt-0.5">
            {username}
          </h1>
          <div className="flex items-center gap-2 mt-2">
            <span className="rounded-md bg-[#0B1410] border border-[#F2EFE8]/15 px-2.5 py-1 font-mono text-xs font-semibold text-[#D4AF37]">
              {initialProfile.friend_code}
            </span>
            <button
              type="button"
              onClick={() => void handleCopyCode()}
              className="inline-flex items-center gap-1 rounded-md bg-[#0B1410] border border-[#F2EFE8]/15 hover:border-[#C7A243] px-2.5 py-1 text-xs font-semibold text-[#F2EFE8] cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                  Copié
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                  Code ami
                </>
              )}
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handleSignOut()}
          className="inline-flex items-center gap-2 rounded-md bg-[#B82D2D]/20 hover:bg-[#B82D2D] border border-[#F2B8B5]/40 px-4 py-2 text-xs font-semibold text-[#F2B8B5] hover:text-[#FAF8F3] transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4" aria-hidden="true" />
          Déconnexion
        </button>
      </div>

      {/* Stats */}
      <section
        aria-label="Statistiques globales"
        className="grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums"
      >
        <div className="rounded-xl bg-[#131E19] border border-[#F2EFE8]/12 p-4">
          <p className="text-xs text-[#B7C4BC]">Parties jouées</p>
          <p className="font-mono text-2xl font-bold text-[#F2EFE8] mt-1">
            {initialProfile.games_played}
          </p>
        </div>
        <div className="rounded-xl bg-[#131E19] border border-[#F2EFE8]/12 p-4">
          <p className="text-xs text-[#B7C4BC]">Victoires</p>
          <p className="font-mono text-2xl font-bold text-[#D4AF37] mt-1">
            {initialProfile.games_won}{' '}
            <span className="text-xs font-normal text-[#B7C4BC]">
              ({winRate}%)
            </span>
          </p>
        </div>
        <div className="rounded-xl bg-[#131E19] border border-[#F2EFE8]/12 p-4">
          <p className="text-xs text-[#B7C4BC]">Marmotte annoncés</p>
          <p className="font-mono text-2xl font-bold text-[#F2EFE8] mt-1">
            {initialProfile.stops_called}
          </p>
        </div>
        <div className="rounded-xl bg-[#131E19] border border-[#F2EFE8]/12 p-4">
          <p className="text-xs text-[#B7C4BC]">Marmotte réussis</p>
          <p className="font-mono text-2xl font-bold text-[#D4AF37] mt-1">
            {initialProfile.stops_succeeded}
          </p>
        </div>
      </section>

      {errorMsg ? (
        <div
          role="alert"
          className="rounded-lg bg-[#B82D2D]/20 border border-[#F2B8B5]/45 px-4 py-3 text-xs font-medium text-[#F2B8B5]"
        >
          {errorMsg}
        </div>
      ) : null}

      {savedNotice ? (
        <div
          role="status"
          className="rounded-lg bg-[#143D2B] border border-[#C7A243]/50 px-4 py-3 text-xs font-medium text-[#F2EFE8]"
        >
          {savedNotice}
        </div>
      ) : null}

      <form
        onSubmit={(e) => void handleSave(e)}
        noValidate
        className="rounded-xl bg-[#131E19] border border-[#F2EFE8]/12 p-5 space-y-5"
      >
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
          <label htmlFor="profile-website">Site web</label>
          <input
            id="profile-website"
            type="text"
            name={HONEYPOT_FIELD_NAME}
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
            tabIndex={-1}
            autoComplete="off"
          />
        </div>

        <h2 className="font-serif text-lg font-bold text-[#F2EFE8] pb-3 border-b border-[#F2EFE8]/12">
          Préférences
        </h2>

        <div>
          <label
            htmlFor="profile-username"
            className="block text-xs font-semibold text-[#B7C4BC] mb-1.5"
          >
            Pseudo
          </label>
          <input
            id="profile-username"
            type="text"
            required
            minLength={2}
            maxLength={24}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className="w-full max-w-sm rounded-md bg-[#0B1410] border border-[#F2EFE8]/15 px-3.5 py-2.5 text-sm text-[#F2EFE8] focus:border-[#D4AF37] focus:outline-none"
          />
        </div>

        <div>
          <span className="block text-xs font-semibold text-[#B7C4BC] mb-2">
            Dos de carte
          </span>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-3">
            {CARD_BACK_IDS.map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => setCardBack(id)}
                aria-pressed={cardBack === id}
                className={`flex flex-col items-center gap-1.5 rounded-lg p-2 border transition-colors cursor-pointer ${
                  cardBack === id
                    ? 'border-[#D4AF37] bg-[#143D2B] text-[#F2EFE8]'
                    : 'border-[#F2EFE8]/12 bg-[#0B1410] text-[#B7C4BC] hover:border-[#C7A243]'
                }`}
              >
                <div className="w-12 h-[68px]">
                  <CardBack backId={id} />
                </div>
                <span className="text-[10px] text-center font-medium leading-tight">
                  {BACK_LABELS[id]}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="flex items-center justify-between rounded-lg bg-[#0B1410] border border-[#F2EFE8]/12 px-4 py-3 cursor-pointer">
            <span className="text-sm text-[#F2EFE8]">Effets sonores</span>
            <input
              type="checkbox"
              checked={soundEnabled}
              onChange={(e) => setSoundEnabled(e.target.checked)}
              className="h-4 w-4 accent-[#D4AF37]"
            />
          </label>

          <label className="flex items-center justify-between rounded-lg bg-[#0B1410] border border-[#F2EFE8]/12 px-4 py-3 cursor-pointer">
            <span className="text-sm text-[#F2EFE8]">Vibrations haptiques</span>
            <input
              type="checkbox"
              checked={hapticsEnabled}
              onChange={(e) => setHapticsEnabled(e.target.checked)}
              className="h-4 w-4 accent-[#D4AF37]"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#F2EFE8]/12">
          <button
            type="button"
            disabled={!pushSupported || pushLoading || isTestAuth}
            onClick={() => void handleTogglePush()}
            className="inline-flex items-center gap-2 rounded-md bg-[#0B1410] hover:border-[#C7A243] border border-[#F2EFE8]/15 disabled:opacity-45 px-4 py-2.5 text-xs font-semibold text-[#F2EFE8] cursor-pointer disabled:cursor-not-allowed"
          >
            {pushSubscribed ? (
              <>
                <BellOff className="w-4 h-4 text-[#F2B8B5]" aria-hidden="true" />
                Désactiver les notifications
              </>
            ) : (
              <>
                <Bell className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
                Activer les notifications
              </>
            )}
          </button>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-md bg-[#D4AF37] hover:bg-[#C7A243] disabled:opacity-50 px-5 py-2.5 text-sm font-bold text-[#0B1410] cursor-pointer"
          >
            <Save className="w-4 h-4" aria-hidden="true" />
            {saving ? 'Enregistrement...' : 'Enregistrer'}
          </button>
        </div>
      </form>
    </div>
  );
}
