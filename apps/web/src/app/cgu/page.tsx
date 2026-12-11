import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { SiteHeader } from '@/components/layout/SiteHeader';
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
  title: 'Conditions Générales d’Utilisation (CGU)',
  description:
    'Conditions générales d’utilisation de Carte-52 : jeu de cartes Marmotte gratuit en ligne sans mise d’argent, règles de conduite et hébergement.',
  alternates: {
    canonical: `${APP_URL}/cgu`,
  },
  openGraph: {
    title: 'Conditions Générales d’Utilisation — Carte-52',
    description:
      'CGU et mentions légales de Carte-52, jeu de cartes Marmotte multijoueur gratuit.',
    url: `${APP_URL}/cgu`,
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
    title: 'CGU — Carte-52',
    description:
      'Conditions d’utilisation et mentions légales du jeu de cartes Marmotte en ligne.',
    images: ['/og-carte52.png'],
  },
};

export default async function CguPage() {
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
            Mentions légales · CGU
          </p>
          <h1 className="font-serif text-3xl md:text-4xl font-bold text-[#F2EFE8]">
            Conditions Générales d’Utilisation
          </h1>
          <p className="text-sm text-[#B7C4BC]">
            Mise à jour : 11 décembre 2026 · {PUBLISHER_NAME}
          </p>
        </header>

        <article className="space-y-5 text-sm leading-relaxed text-[#F2EFE8]">
          <section className="rounded-lg border border-[#C7A243]/35 bg-[#131E19] p-5 sm:p-6 space-y-2.5">
            <h2 className="font-serif text-xl font-semibold text-[#D4AF37]">
              1. Éditeur et hébergement
            </h2>
            <p className="text-[#B7C4BC]">
              Le service <strong className="text-[#F2EFE8]">{PUBLISHER_NAME}</strong>{' '}
              est édité à titre non professionnel ({PUBLISHER_STATUS}).
            </p>
            <p className="text-[#B7C4BC]">
              Contact éditeur :{' '}
              <a
                href={`mailto:${contactEmail}`}
                className="font-semibold text-[#D4AF37] underline underline-offset-2 hover:text-[#F2EFE8]"
              >
                {contactEmail}
              </a>
              .
            </p>
            <p className="text-[#B7C4BC]">
              <strong className="text-[#F2EFE8]">Hébergement :</strong>{' '}
              {HOSTING_DISCLOSURE}
            </p>
          </section>

          <section className="rounded-lg border border-[#F2EFE8]/15 bg-[#131E19] p-5 sm:p-6 space-y-2.5">
            <h2 className="font-serif text-xl font-semibold text-[#D4AF37]">
              2. Objet du service et gratuité
            </h2>
            <p className="text-[#B7C4BC]">
              {PUBLISHER_NAME} permet de jouer gratuitement en ligne au jeu de
              cartes <strong className="text-[#F2EFE8]">Marmotte</strong> entre
              amis ou contre des adversaires automatisés, ainsi que sur la table
              d’essai sans inscription.
            </p>
            <p className="text-[#B7C4BC]">
              Service strictement gratuit : aucune mise d’argent réel, aucun
              achat intégré et aucun gain financier.
            </p>
          </section>

          <section className="rounded-lg border border-[#F2EFE8]/15 bg-[#131E19] p-5 sm:p-6 space-y-2.5">
            <h2 className="font-serif text-xl font-semibold text-[#D4AF37]">
              3. Accès, compte et bonne conduite
            </h2>
            <ul className="list-disc pl-5 space-y-1.5 text-[#B7C4BC]">
              <li>
                Un compte est requis pour ouvrir ou rejoindre des salons privés,
                suivre vos statistiques et gérer vos amis.
              </li>
              <li>
                Les pseudonymes doivent rester respectueux et sans usurpation.
              </li>
              <li>
                Toute tentative de triche, automatisation abusive ou perturbation
                du serveur temps réel entraîne la suspension de l’accès.
              </li>
            </ul>
          </section>

          <section className="rounded-lg border border-[#F2EFE8]/15 bg-[#131E19] p-5 sm:p-6 space-y-2.5">
            <h2 className="font-serif text-xl font-semibold text-[#D4AF37]">
              4. Propriété intellectuelle
            </h2>
            <p className="text-[#B7C4BC]">
              L’interface, les visuels de cartes, les sons et le code applicatif
              relèvent de l’éditeur ou de leurs licences respectives. Toute
              réutilisation commerciale sans accord est interdite.
            </p>
          </section>

          <section className="rounded-lg border border-[#F2EFE8]/15 bg-[#131E19] p-5 sm:p-6 space-y-2.5">
            <h2 className="font-serif text-xl font-semibold text-[#D4AF37]">
              5. Disponibilité et responsabilité
            </h2>
            <p className="text-[#B7C4BC]">
              Projet indépendant maintenu bénévolement, {PUBLISHER_NAME} est
              fourni en l’état sans garantie de disponibilité continue.
            </p>
          </section>

          <section className="rounded-lg border border-[#F2EFE8]/15 bg-[#131E19] p-5 sm:p-6 space-y-2.5">
            <h2 className="font-serif text-xl font-semibold text-[#D4AF37]">
              6. Droit applicable et contact
            </h2>
            <p className="text-[#B7C4BC]">
              Droit applicable : droit français. Pour toute demande ou
              signalement :{' '}
              <a
                href={`mailto:${contactEmail}`}
                className="font-semibold text-[#D4AF37] underline underline-offset-2 hover:text-[#F2EFE8]"
              >
                {contactEmail}
              </a>
              .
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
            href="/confidentialite"
            className="rounded-md border border-[#C7A243]/55 bg-[#131E19] px-4 py-2 text-[#D4AF37] hover:border-[#D4AF37]"
          >
            Confidentialité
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
