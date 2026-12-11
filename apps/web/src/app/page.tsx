import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { SiteHeader } from '@/components/layout/SiteHeader';
import { HomePlayPanel } from '@/components/lobby/HomePlayPanel';
import { MarmotteMiniTable } from '@/components/lobby/MarmotteMiniTable';
import { JsonLd } from '@/components/seo/JsonLd';
import { resolveServerSession } from '@/lib/supabase/server';

const APP_URL = (process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000').replace(
  /\/+$/,
  '',
);

export const metadata: Metadata = {
  title: 'Carte-52 — Marmotte, jeu de cartes en ligne',
  description:
    'Jouez gratuitement à Marmotte sur Carte-52 de 2 à 8 joueurs : table d’essai sans inscription, salons privés temps réel, coupes et pouvoirs Roi, Dame, Valet.',
  alternates: {
    canonical: `${APP_URL}/`,
  },
  openGraph: {
    title: 'Carte-52 — Marmotte, jeu de cartes en ligne',
    description:
      'Testez Marmotte en 1 clic ou ouvrez un salon privé de 2 à 8 joueurs avec coupes instantanées et pouvoirs spéciaux.',
    url: `${APP_URL}/`,
    type: 'website',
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
    title: 'Carte-52 — Marmotte, jeu de cartes en ligne',
    description:
      'Jeu de cartes multijoueur temps réel de 2 à 8 joueurs : mémorisation, coupes et pouvoirs.',
    images: ['/og-carte52.png'],
  },
};

export default async function HomePage() {
  const session = await resolveServerSession();

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: 'Carte-52 — Marmotte',
    applicationCategory: 'GameApplication',
    operatingSystem: 'Web, Android, iOS',
    inLanguage: 'fr-FR',
    url: `${APP_URL}/`,
    description:
      'Application web multijoueur pour jouer au jeu de cartes Marmotte de 2 à 8 joueurs.',
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'EUR',
    },
    game: {
      '@type': 'Game',
      name: 'Marmotte',
      numberOfPlayers: {
        '@type': 'QuantitativeValue',
        minValue: 2,
        maxValue: 8,
      },
    },
  };

  return (
    <div className="min-h-dvh flex flex-col bg-[#0B1410] text-[#F2EFE8]">
      <JsonLd data={jsonLd} />

      <SiteHeader
        isAuthenticated={Boolean(session)}
        username={session?.username ?? null}
      />

      <main className="flex-1 bg-[#0F3122] border-y border-[#C7A243]/20">
        <div className="mx-auto w-full max-w-5xl px-4 py-8 md:py-12 space-y-10">
          {/* Hero + Playable 1-Click Mini-Table */}
          <section
            aria-labelledby="home-hero-title"
            className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start"
          >
            <div className="lg:col-span-5 space-y-5 pt-1">
              <p className="font-mono text-xs uppercase tracking-widest text-[#D4AF37]">
                2 à 8 joueurs · Temps réel
              </p>

              <h1
                id="home-hero-title"
                className="font-serif text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight text-[#F2EFE8] leading-[1.12]"
              >
                Mémorisez. Coupez. Annoncez{' '}
                <span className="text-[#D4AF37]">Marmotte</span>.
              </h1>

              <p className="text-sm md:text-base text-[#B7C4BC] leading-relaxed">
                Visez le score le plus bas, coupez sur chaque défausse identique et jouez les pouvoirs Roi, Dame et Valet.
              </p>

              <HomePlayPanel isAuthenticated={Boolean(session)} />

              <div className="pt-2 border-t border-[#F2EFE8]/14">
                <Link
                  href="/rules"
                  className="text-xs font-semibold text-[#D4AF37] hover:underline underline-offset-2"
                >
                  Consulter les règles complètes →
                </Link>
              </div>
            </div>

            <div className="lg:col-span-7">
              <MarmotteMiniTable />
            </div>
          </section>

          {/* Compact 2-Column Rules Ledger */}
          <section
            aria-labelledby="rules-summary-title"
            className="border-t border-[#C7A243]/25 pt-8 grid grid-cols-1 md:grid-cols-12 gap-8"
          >
            <div className="md:col-span-5 space-y-3">
              <h2
                id="rules-summary-title"
                className="font-serif text-xl font-bold text-[#F2EFE8]"
              >
                Barème des points
              </h2>

              <div className="rounded-lg border border-[#C7A243]/30 bg-[#131E19] divide-y divide-[#F2EFE8]/12 text-sm">
                <div className="flex items-center justify-between px-4 py-2.5">
                  <span className="font-semibold text-[#D4AF37]">10</span>
                  <span className="font-mono font-bold tabular-nums text-[#D4AF37]">
                    0 pt
                  </span>
                </div>
                <div className="flex items-center justify-between px-4 py-2.5">
                  <span className="text-[#F2EFE8]">As (A)</span>
                  <span className="font-mono font-semibold tabular-nums text-[#F2EFE8]">
                    1 pt
                  </span>
                </div>
                <div className="flex items-center justify-between px-4 py-2.5">
                  <span className="text-[#F2EFE8]">2 à 9</span>
                  <span className="font-mono font-semibold tabular-nums text-[#F2EFE8]">
                    Valeur
                  </span>
                </div>
                <div className="flex items-center justify-between px-4 py-2.5">
                  <span className="text-[#F2EFE8]">J · Q · K</span>
                  <span className="font-mono font-semibold tabular-nums text-[#F2B8B5]">
                    10 pts
                  </span>
                </div>
              </div>
            </div>

            <div className="md:col-span-7 space-y-3">
              <h2 className="font-serif text-xl font-bold text-[#F2EFE8]">
                L’essentiel de Marmotte
              </h2>

              <dl className="rounded-lg border border-[#C7A243]/30 bg-[#131E19] divide-y divide-[#F2EFE8]/12 px-4">
                <div className="py-3 space-y-0.5">
                  <dt className="font-serif text-sm font-semibold text-[#D4AF37]">
                    Roi / Dame / Valet
                  </dt>
                  <dd className="text-xs text-[#B7C4BC] leading-relaxed">
                    Roi : voir 1 carte. Dame : échanger 2 cartes à l’aveugle. Valet : +1 tour bonus.
                  </dd>
                </div>

                <div className="py-3 space-y-0.5">
                  <dt className="font-serif text-sm font-semibold text-[#D4AF37]">
                    Coupes
                  </dt>
                  <dd className="text-xs text-[#B7C4BC] leading-relaxed">
                    Posez à tout moment une carte du même rang que la défausse. Erreur : +1 carte de pénalité.
                  </dd>
                </div>

                <div className="py-3 space-y-0.5">
                  <dt className="font-serif text-sm font-semibold text-[#F2B8B5]">
                    Marmotte ! ×2
                  </dt>
                  <dd className="text-xs text-[#B7C4BC] leading-relaxed">
                    Annoncez Marmotte quand votre main est basse : si vous ne finissez pas 1ᵉʳ, votre score de manche double.
                  </dd>
                </div>
              </dl>
            </div>
          </section>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
