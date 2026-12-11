import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { SiteHeader } from '@/components/layout/SiteHeader';
import { ManageCookiesButton } from '@/components/legal/CookieConsent';
import {
  getContactEmail,
  HOSTING_DISCLOSURE,
  PUBLISHER_NAME,
  PUBLISHER_STATUS,
} from '@/lib/legal';
import { resolveServerSession } from '@/lib/supabase/server';

const APP_URL = (process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000').replace(
  /\/+$/,
  '',
);

export const metadata: Metadata = {
  title: 'Politique de confidentialité & Cookies (RGPD)',
  description:
    'Politique de confidentialité conforme RGPD de Carte-52 (Marmotte) : données minimales, hébergement UE, zéro analytics tiers et gestion des cookies.',
  alternates: {
    canonical: `${APP_URL}/confidentialite`,
  },
  openGraph: {
    title: 'Politique de confidentialité — Carte-52',
    description:
      'Protection des données personnelles, hébergement UE et gestion des cookies sur Carte-52.',
    url: `${APP_URL}/confidentialite`,
    type: 'article',
    images: [
      {
        url: '/og-carte52.png',
        width: 1200,
        height: 630,
        alt: 'Carte-52 — Marmotte',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Confidentialité & RGPD — Carte-52',
    description:
      'Données strictement minimales, zéro traceur publicitaire et hébergement UE.',
    images: ['/og-carte52.png'],
  },
};

export default async function ConfidentialitePage() {
  const session = await resolveServerSession();
  const contactEmail = getContactEmail();

  return (
    <div className="min-h-dvh flex flex-col bg-[#0F3122] text-[#F2EFE8]">
      <SiteHeader
        isAuthenticated={Boolean(session)}
        username={session?.username ?? null}
      />

      <main className="flex-1 mx-auto w-full max-w-4xl px-4 py-10 md:py-14 space-y-8">
        <header className="border-b border-[#F2EFE8]/15 pb-6 space-y-2">
          <p className="font-mono text-xs uppercase tracking-widest text-[#D4AF37]">
            Conformité RGPD · Vie privée
          </p>
          <h1 className="font-serif text-3xl md:text-4xl font-bold text-[#F2EFE8]">
            Politique de confidentialité &amp; Cookies
          </h1>
          <p className="text-sm text-[#B7C4BC]">
            Mise à jour : 11 décembre 2026 · {PUBLISHER_NAME}
          </p>
        </header>

        <article className="space-y-5 text-sm leading-relaxed text-[#F2EFE8]">
          <section className="rounded-lg border border-[#C7A243]/35 bg-[#131E19] p-5 sm:p-6 space-y-2.5">
            <h2 className="font-serif text-xl font-semibold text-[#D4AF37]">
              1. Responsable du traitement
            </h2>
            <p className="text-[#B7C4BC]">
              Le traitement des données sur{' '}
              <strong className="text-[#F2EFE8]">{PUBLISHER_NAME}</strong> est
              assuré par son éditeur ({PUBLISHER_STATUS}), joignable à :{' '}
              <a
                href={`mailto:${contactEmail}`}
                className="font-semibold text-[#D4AF37] underline underline-offset-2 hover:text-[#F2EFE8]"
              >
                {contactEmail}
              </a>
              .
            </p>
          </section>

          <section className="rounded-lg border border-[#F2EFE8]/15 bg-[#131E19] p-5 sm:p-6 space-y-3">
            <h2 className="font-serif text-xl font-semibold text-[#D4AF37]">
              2. Données collectées et bases légales
            </h2>
            <ul className="list-disc pl-5 space-y-2 text-[#B7C4BC]">
              <li>
                <strong className="text-[#F2EFE8]">
                  Compte et profil joueur :
                </strong>{' '}
                adresse e-mail, identifiant technique, pseudonyme et code ami
                pour la gestion des sessions et des amis (exécution du service,
                art. 6.1.b RGPD).
              </li>
              <li>
                <strong className="text-[#F2EFE8]">
                  Statistiques et préférences :
                </strong>{' '}
                parties jouées, victoires, annonces Marmotte, dos de carte,
                réglages audio et haptiques (exécution du service, art. 6.1.b
                RGPD).
              </li>
              <li>
                <strong className="text-[#F2EFE8]">
                  Notifications Web Push (facultatives) :
                </strong>{' '}
                endpoint navigateur, clés{' '}
                <code className="font-mono text-[#F2EFE8]">p256dh</code> /{' '}
                <code className="font-mono text-[#F2EFE8]">auth</code> et
                en-tête navigateur, enregistrés uniquement après activation
                explicite (consentement, art. 6.1.a RGPD).
              </li>
            </ul>
            <p className="text-[#B7C4BC]">
              La table d’essai sur l’accueil s’exécute localement sans compte ni
              collecte.
            </p>
          </section>

          <section className="rounded-lg border border-[#F2EFE8]/15 bg-[#131E19] p-5 sm:p-6 space-y-2.5">
            <h2 className="font-serif text-xl font-semibold text-[#D4AF37]">
              3. Hébergement et absence de traceurs tiers
            </h2>
            <p className="text-[#B7C4BC]">
              <strong className="text-[#F2EFE8]">Infrastructure :</strong>{' '}
              {HOSTING_DISCLOSURE} Aucune donnée n’est vendue ni cédée à des
              tiers.
            </p>
            <p className="text-[#B7C4BC]">
              <strong className="text-[#F2EFE8]">
                Zéro analytics tiers &amp; zéro CAPTCHA externe :
              </strong>{' '}
              aucun script de mesure d’audience externe, aucun traceur
              publicitaire et aucun CAPTCHA tiers ne sont chargés. La protection
              anti-abus repose sur la validation serveur, la limitation de débit
              et un champ honeypot interne.
            </p>
          </section>

          <section className="rounded-lg border border-[#F2EFE8]/15 bg-[#131E19] p-5 sm:p-6 space-y-3">
            <h2 className="font-serif text-xl font-semibold text-[#D4AF37]">
              4. Gestion des cookies
            </h2>
            <ul className="list-disc pl-5 space-y-1.5 text-[#B7C4BC]">
              <li>
                <strong className="text-[#F2EFE8]">
                  Strictement nécessaires :
                </strong>{' '}
                session Supabase, sécurité et sauvegarde de votre choix (
                <code className="font-mono text-[#F2EFE8]">carte52_consent</code>).
              </li>
              <li>
                <strong className="text-[#F2EFE8]">
                  Préférences optionnelles :
                </strong>{' '}
                stockage local facultatif de vos réglages de confort (activé
                uniquement après accord explicite).
              </li>
            </ul>
            <div className="pt-1">
              <ManageCookiesButton label="Modifier mes préférences de cookies" />
            </div>
          </section>

          <section className="rounded-lg border border-[#F2EFE8]/15 bg-[#131E19] p-5 sm:p-6 space-y-2.5">
            <h2 className="font-serif text-xl font-semibold text-[#D4AF37]">
              5. Conservation et vos droits RGPD
            </h2>
            <p className="text-[#B7C4BC]">
              Vos données sont conservées tant que votre compte est actif et
              supprimées sous 30 jours maximum sur simple demande.
            </p>
            <p className="text-[#B7C4BC]">
              Vous disposez des droits d’accès, de rectification, d’effacement,
              de limitation, d’opposition et de portabilité via{' '}
              <a
                href={`mailto:${contactEmail}`}
                className="font-semibold text-[#D4AF37] underline underline-offset-2 hover:text-[#F2EFE8]"
              >
                {contactEmail}
              </a>
              , ainsi que du droit d’introduire une réclamation auprès de la{' '}
              <strong className="text-[#F2EFE8]">CNIL</strong> (
              <span className="font-mono text-xs">www.cnil.fr</span>).
            </p>
          </section>
        </article>

        <nav
          aria-label="Liens complémentaires"
          className="flex flex-wrap items-center gap-3 border-t border-[#F2EFE8]/15 pt-6 text-xs font-semibold"
        >
          <Link
            href="/"
            className="rounded-md bg-[#D4AF37] px-4 py-2 text-[#0B1410] hover:bg-[#C7A243]"
          >
            Retour à l’accueil
          </Link>
          <Link
            href="/cgu"
            className="rounded-md border border-[#C7A243]/55 bg-[#131E19] px-4 py-2 text-[#D4AF37] hover:border-[#D4AF37]"
          >
            CGU
          </Link>
          <Link
            href="/rules"
            className="rounded-md border border-[#F2EFE8]/20 bg-[#131E19] px-4 py-2 text-[#F2EFE8] hover:border-[#C7A243]/60"
          >
            Règles du jeu
          </Link>
        </nav>
      </main>

      <SiteFooter />
    </div>
  );
}
