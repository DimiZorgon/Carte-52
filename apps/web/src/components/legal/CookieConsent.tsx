'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';

export const COOKIE_CONSENT_STORAGE_KEY = 'carte52_cookie_consent';
export const COOKIE_CONSENT_COOKIE_NAME = 'carte52_consent';
export const OPEN_COOKIE_SETTINGS_EVENT = 'carte52:open-cookie-settings';

export interface CookieConsentRecord {
  version: 1;
  necessary: true;
  preferences: boolean;
  updatedAt: string;
}

export function readCookieConsent(): CookieConsentRecord | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(COOKIE_CONSENT_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<CookieConsentRecord>;
    if (
      parsed &&
      parsed.version === 1 &&
      parsed.necessary === true &&
      typeof parsed.preferences === 'boolean'
    ) {
      return {
        version: 1,
        necessary: true,
        preferences: parsed.preferences,
        updatedAt:
          typeof parsed.updatedAt === 'string'
            ? parsed.updatedAt
            : new Date().toISOString(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

function persistCookieConsent(preferences: boolean): CookieConsentRecord {
  const record: CookieConsentRecord = {
    version: 1,
    necessary: true,
    preferences,
    updatedAt: new Date().toISOString(),
  };

  try {
    window.localStorage.setItem(
      COOKIE_CONSENT_STORAGE_KEY,
      JSON.stringify(record),
    );
  } catch {
    // Ignore storage quota errors
  }

  const secureFlag = window.location.protocol === 'https:' ? '; Secure' : '';
  const value = preferences ? 'all' : 'necessary';
  document.cookie = `${COOKIE_CONSENT_COOKIE_NAME}=${value}; Path=/; Max-Age=15552000; SameSite=Lax${secureFlag}`;

  return record;
}

export function ManageCookiesButton({
  className = 'inline-flex items-center rounded-md border border-[#C7A243]/55 bg-[#0B1410] px-3.5 py-2 text-xs font-semibold text-[#D4AF37] hover:border-[#D4AF37] cursor-pointer',
  label = 'Gérer les cookies',
}: {
  className?: string;
  label?: string;
}) {
  return (
    <button
      type="button"
      onClick={() => {
        window.dispatchEvent(new CustomEvent(OPEN_COOKIE_SETTINGS_EVENT));
      }}
      data-testid="manage-cookies-btn"
      className={className}
    >
      {label}
    </button>
  );
}

export function CookieConsent() {
  const pathname = usePathname();
  const [hydrated, setHydrated] = useState(false);
  const [consent, setConsent] = useState<CookieConsentRecord | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [prefToggle, setPrefToggle] = useState(false);

  useEffect(() => {
    const existing = readCookieConsent();
    setConsent(existing);
    setPrefToggle(existing?.preferences ?? false);
    setHydrated(true);
  }, []);

  useEffect(() => {
    const handleOpen = () => {
      const existing = readCookieConsent();
      setPrefToggle(existing?.preferences ?? false);
      setModalOpen(true);
    };

    window.addEventListener(OPEN_COOKIE_SETTINGS_EVENT, handleOpen);
    return () => {
      window.removeEventListener(OPEN_COOKIE_SETTINGS_EVENT, handleOpen);
    };
  }, []);

  useEffect(() => {
    if (!modalOpen) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen]);

  const applyChoice = useCallback((preferences: boolean) => {
    const saved = persistCookieConsent(preferences);
    setConsent(saved);
    setPrefToggle(preferences);
    setModalOpen(false);
  }, []);

  // Never obstruct the active game table or room routes
  if (!hydrated || pathname?.startsWith('/room/')) {
    return null;
  }

  const showBanner = !consent && !modalOpen;

  if (!showBanner && !modalOpen) {
    return null;
  }

  return (
    <>
      {showBanner ? (
        <aside
          role="region"
          aria-label="Gestion des cookies et traceurs"
          data-testid="cookie-consent-banner"
          className="fixed bottom-4 left-4 right-4 z-50 mx-auto max-w-4xl rounded-lg border border-[#C7A243]/45 bg-[#131E19] p-4 sm:p-5 text-[#F2EFE8]"
        >
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="space-y-1 text-sm">
              <p className="font-serif text-base font-semibold text-[#F2EFE8]">
                Gestion des cookies
              </p>
              <p className="text-xs sm:text-sm text-[#B7C4BC] leading-relaxed">
                Session et sécurité uniquement, sans publicité ni analytics tiers.{' '}
                <Link
                  href="/confidentialite"
                  className="font-medium text-[#D4AF37] underline underline-offset-2 hover:text-[#F2EFE8]"
                >
                  Confidentialité
                </Link>
                .
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => applyChoice(false)}
                data-testid="cookie-reject-all"
                className="rounded-md border border-[#F2EFE8]/20 bg-[#0B1410] px-3.5 py-2 text-xs font-semibold text-[#F2EFE8] hover:border-[#F2EFE8]/40 cursor-pointer"
              >
                Tout refuser
              </button>
              <button
                type="button"
                onClick={() => setModalOpen(true)}
                data-testid="cookie-customize"
                className="rounded-md border border-[#C7A243]/55 bg-[#131E19] px-3.5 py-2 text-xs font-semibold text-[#D4AF37] hover:border-[#D4AF37] cursor-pointer"
              >
                Personnaliser
              </button>
              <button
                type="button"
                onClick={() => applyChoice(true)}
                data-testid="cookie-accept-all"
                className="rounded-md bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#0B1410] hover:bg-[#C7A243] cursor-pointer"
              >
                Tout accepter
              </button>
            </div>
          </div>
        </aside>
      ) : null}

      {modalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1410]/80 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setModalOpen(false);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="cookie-modal-title"
            data-testid="cookie-consent-modal"
            className="w-full max-w-lg rounded-lg border border-[#C7A243]/50 bg-[#131E19] p-5 sm:p-6 text-[#F2EFE8] space-y-5"
          >
            <div className="flex items-start justify-between gap-4 border-b border-[#F2EFE8]/15 pb-3">
              <div>
                <h2
                  id="cookie-modal-title"
                  className="font-serif text-xl font-semibold text-[#F2EFE8]"
                >
                  Préférences de cookies
                </h2>
                <p className="mt-1 text-xs text-[#B7C4BC]">
                  Aucun script publicitaire ni outil d’analyse tiers sur Carte-52.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Fermer les préférences de cookies"
                className="rounded-md border border-[#F2EFE8]/20 bg-[#0B1410] px-2.5 py-1 text-xs font-semibold text-[#B7C4BC] hover:text-[#F2EFE8] cursor-pointer"
              >
                Fermer
              </button>
            </div>

            <div className="space-y-3">
              <div className="rounded-md border border-[#F2EFE8]/15 bg-[#0B1410] p-3.5">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm font-semibold text-[#F2EFE8]">
                    Strictement nécessaires
                  </p>
                  <span className="rounded border border-[#C7A243]/40 bg-[#143D2B] px-2 py-0.5 text-[11px] font-semibold text-[#F2EFE8]">
                    Toujours actifs
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-[#B7C4BC] leading-relaxed">
                  Authentification Supabase, sécurité et mémorisation de votre choix.
                </p>
              </div>

              <label className="block rounded-md border border-[#F2EFE8]/15 bg-[#0B1410] p-3.5 cursor-pointer">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-semibold text-[#F2EFE8]">
                    Préférences optionnelles
                  </span>
                  <input
                    type="checkbox"
                    checked={prefToggle}
                    onChange={(e) => setPrefToggle(e.target.checked)}
                    className="h-4 w-4 accent-[#D4AF37]"
                  />
                </div>
                <p className="mt-1.5 text-xs text-[#B7C4BC] leading-relaxed">
                  Mémorisation locale des réglages audio, haptiques et table d’essai.
                </p>
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#F2EFE8]/15 pt-4">
              <button
                type="button"
                onClick={() => applyChoice(false)}
                className="rounded-md border border-[#F2EFE8]/20 bg-[#0B1410] px-3.5 py-2 text-xs font-semibold text-[#F2EFE8] hover:border-[#F2EFE8]/40 cursor-pointer"
              >
                Tout refuser
              </button>
              <button
                type="button"
                onClick={() => applyChoice(prefToggle)}
                data-testid="cookie-save-preferences"
                className="rounded-md border border-[#C7A243]/55 bg-[#131E19] px-3.5 py-2 text-xs font-semibold text-[#D4AF37] hover:border-[#D4AF37] cursor-pointer"
              >
                Enregistrer
              </button>
              <button
                type="button"
                onClick={() => applyChoice(true)}
                className="rounded-md bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#0B1410] hover:bg-[#C7A243] cursor-pointer"
              >
                Tout accepter
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
