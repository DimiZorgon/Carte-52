import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { SiteHeader } from '@/components/layout/SiteHeader';
import { JsonLd } from '@/components/seo/JsonLd';
import { resolveServerSession } from '@/lib/supabase/server';

const APP_URL = (process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000').replace(
  /\/+$/,
  '',
);

export const metadata: Metadata = {
  title: 'Règles de Marmotte — Jeu de cartes',
  description:
    'Règles officielles de Marmotte sur Carte-52 : barème (10 = 0 pt), pouvoirs Roi/Dame/Valet, coupes hors tour et pénalité Marmotte ×2.',
  alternates: {
    canonical: `${APP_URL}/rules`,
  },
  openGraph: {
    title: 'Règles de Marmotte — Carte-52',
    description:
      'Barème des points, pouvoirs spéciaux, coupes et départage.',
    url: `${APP_URL}/rules`,
    type: 'article',
    images: [
      {
        url: '/og-carte52.png',
        width: 1200,
        height: 630,
        alt: 'Carte-52 — Règles de Marmotte',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Règles de Marmotte — Carte-52',
    description:
      'Barème des points, pouvoirs Roi/Dame/Valet et coupes en temps réel.',
    images: ['/og-carte52.png'],
  },
};

const FAQ_ITEMS = [
  {
    q: 'Combien vaut le 10 à Marmotte ?',
    a: '0 point, sans distinction de couleur rouge ou noire.',
  },
  {
    q: 'Que coûte une mauvaise coupe ?',
    a: 'Les cartes posées sont révélées 1,2 s, reviennent en main et vous piochez 1 carte de pénalité.',
  },
  {
    q: 'Quand s’applique le ×2 sur une annonce Marmotte ?',
    a: 'Si le joueur qui annonce Marmotte ne termine pas 1ᵉʳ après départage, son score de manche est doublé.',
  },
];

export default async function RulesPage() {
  const session = await resolveServerSession();

  const howToJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'HowTo',
    name: 'Comment jouer à Marmotte sur Carte-52',
    description:
      'Règles essentielles pour jouer une manche de Marmotte de 2 à 8 joueurs.',
    inLanguage: 'fr-FR',
    step: [
      {
        '@type': 'HowToStep',
        name: 'Départ',
        text: 'Chaque joueur reçoit 3 à 6 cartes cachées (4 par défaut) et en consulte 2 secrètement.',
      },
      {
        '@type': 'HowToStep',
        name: 'Tour de jeu',
        text: 'Piochez une carte (échanger ou défausser), prenez le sommet de la défausse (échange obligatoire), ou annoncez Marmotte.',
      },
      {
        '@type': 'HowToStep',
        name: 'Pouvoirs et coupes',
        text: 'Roi, Dame et Valet activent leur pouvoir à la défausse. Tout joueur peut couper avec le même rang que la défausse.',
      },
      {
        '@type': 'HowToStep',
        name: 'Annonce Marmotte',
        text: 'Chaque adversaire joue un dernier tour puis toutes les mains sont révélées. Le plus petit score gagne.',
      },
    ],
  };

  const faqJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: FAQ_ITEMS.map((item) => ({
      '@type': 'Question',
      name: item.q,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.a,
      },
    })),
  };

  const playHref = session
    ? '/room/NEW?create=1'
    : '/auth?next=%2Froom%2FNEW%3Fcreate%3D1';

  return (
    <div className="min-h-dvh flex flex-col bg-[#0B1410] text-[#F2EFE8]">
      <JsonLd data={howToJsonLd} />
      <JsonLd data={faqJsonLd} />

      <SiteHeader
        isAuthenticated={Boolean(session)}
        username={session?.username ?? null}
      />

      <main className="flex-1 bg-[#0F3122] border-y border-[#C7A243]/20">
        <div className="mx-auto w-full max-w-5xl px-4 py-8 md:py-12 space-y-8">
          {/* Header */}
          <section className="border-b border-[#C7A243]/25 pb-6 flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="space-y-2">
              <p className="font-mono text-xs uppercase tracking-widest text-[#D4AF37]">
                Carte-52 · 2 à 8 joueurs
              </p>
              <h1 className="font-serif text-3xl md:text-4xl font-bold tracking-tight text-[#F2EFE8]">
                Règles de Marmotte
              </h1>
              <p className="text-sm text-[#B7C4BC]">
                Obtenir le plus petit total de points avec des cartes mémorisées.
              </p>
            </div>

            <Link
              href={playHref}
              className="self-start md:self-auto rounded-md bg-[#D4AF37] px-4 py-2.5 text-xs font-bold text-[#0B1410] hover:bg-[#C7A243]"
            >
              Lancer une partie
            </Link>
          </section>

          {/* Scoring & Turn Flow */}
          <section className="grid grid-cols-1 md:grid-cols-12 gap-6">
            <div className="md:col-span-5 rounded-lg border border-[#C7A243]/30 bg-[#131E19] p-5 space-y-3">
              <h2 className="font-serif text-lg font-bold text-[#D4AF37]">
                1. Valeur des cartes
              </h2>

              <div className="divide-y divide-[#F2EFE8]/12 border-y border-[#F2EFE8]/12 text-sm">
                <div className="flex items-center justify-between py-2.5">
                  <span className="font-semibold text-[#D4AF37]">10</span>
                  <span className="font-mono font-bold tabular-nums text-[#D4AF37]">
                    0 pt
                  </span>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <span>As (A)</span>
                  <span className="font-mono font-semibold tabular-nums">
                    1 pt
                  </span>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <span>2 à 9</span>
                  <span className="font-mono font-semibold tabular-nums">
                    Valeur faciale
                  </span>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <span>J · Q · K</span>
                  <span className="font-mono font-semibold tabular-nums text-[#F2B8B5]">
                    10 pts
                  </span>
                </div>
              </div>
            </div>

            <div className="md:col-span-7 rounded-lg border border-[#C7A243]/30 bg-[#131E19] p-5 space-y-3">
              <h2 className="font-serif text-lg font-bold text-[#D4AF37]">
                2. Déroulement
              </h2>

              <ol className="space-y-2.5 text-sm text-[#B7C4BC] list-decimal list-inside leading-relaxed">
                <li>
                  <strong className="text-[#F2EFE8]">Départ :</strong> 4 cartes cachées par joueur (2 consultées secrètement).
                </li>
                <li>
                  <strong className="text-[#F2EFE8]">Tour :</strong> piocher (échanger ou défausser), prendre la défausse (échange obligatoire), ou annoncer <strong className="text-[#F2EFE8]">Marmotte</strong>.
                </li>
                <li>
                  <strong className="text-[#F2EFE8]">Pioche vide :</strong> la défausse est mélangée pour reformer le paquet.
                </li>
              </ol>
            </div>
          </section>

          {/* Powers Table */}
          <section className="rounded-lg border border-[#C7A243]/30 bg-[#131E19] p-5 space-y-3">
            <h2 className="font-serif text-lg font-bold text-[#D4AF37]">
              3. Pouvoirs des figures (à la défausse)
            </h2>

            <dl className="divide-y divide-[#F2EFE8]/12 border-t border-[#F2EFE8]/12 text-sm">
              <div className="py-3 grid grid-cols-1 sm:grid-cols-12 gap-2">
                <dt className="sm:col-span-3 font-semibold text-[#F2EFE8]">
                  Roi (K)
                </dt>
                <dd className="sm:col-span-9 text-[#B7C4BC]">
                  Espionner secrètement 1 carte sur la table. En coupe hors tour : résolu au début de votre tour.
                </dd>
              </div>
              <div className="py-3 grid grid-cols-1 sm:grid-cols-12 gap-2">
                <dt className="sm:col-span-3 font-semibold text-[#F2EFE8]">
                  Dame (Q)
                </dt>
                <dd className="sm:col-span-9 text-[#B7C4BC]">
                  Échanger à l’aveugle 2 cartes distinctes sur la table. En coupe hors tour : résolue en fin de tour.
                </dd>
              </div>
              <div className="py-3 grid grid-cols-1 sm:grid-cols-12 gap-2">
                <dt className="sm:col-span-3 font-semibold text-[#F2EFE8]">
                  Valet (J)
                </dt>
                <dd className="sm:col-span-9 text-[#B7C4BC]">
                  Accorde +1 tour bonus immédiat (cumulable).
                </dd>
              </div>
            </dl>
          </section>

          {/* Coupes & Marmotte */}
          <section className="rounded-lg border border-[#C7A243]/30 bg-[#131E19] p-5 space-y-3">
            <h2 className="font-serif text-lg font-bold text-[#D4AF37]">
              4. Coupes &amp; Annonce Marmotte
            </h2>
            <p className="text-sm text-[#B7C4BC] leading-relaxed">
              Coupez à tout moment en posant une ou plusieurs cartes du même rang que la défausse. Vider sa main déclenche Marmotte automatiquement.
            </p>
            <div className="rounded border border-[#B82D2D]/60 bg-[#0B1410] px-4 py-3 text-xs text-[#F2B8B5] leading-relaxed">
              <strong className="text-[#FAF8F3]">Départage &amp; ×2 :</strong>{' '}
              égalité départagée au plus petit nombre de cartes, puis à droite depuis le joueur Marmotte. Si le joueur Marmotte n’est pas 1ᵉʳ, son score double.
            </div>
          </section>

          {/* FAQ */}
          <section className="space-y-3">
            <h2 className="font-serif text-xl font-bold text-[#F2EFE8]">
              Questions fréquentes
            </h2>

            <div className="rounded-lg border border-[#C7A243]/30 bg-[#131E19] divide-y divide-[#F2EFE8]/12">
              {FAQ_ITEMS.map((item) => (
                <div key={item.q} className="p-4 space-y-1">
                  <h3 className="font-serif text-sm font-semibold text-[#D4AF37]">
                    {item.q}
                  </h3>
                  <p className="text-xs text-[#B7C4BC] leading-relaxed">{item.a}</p>
                </div>
              ))}
            </div>
          </section>

          {/* Bottom Nav */}
          <nav
            aria-label="Liens complémentaires"
            className="flex flex-wrap items-center gap-3 border-t border-[#C7A243]/25 pt-5 text-xs font-semibold"
          >
            <Link
              href="/"
              className="rounded-md bg-[#D4AF37] px-4 py-2 text-[#0B1410] hover:bg-[#C7A243]"
            >
              Essayer sur l’accueil
            </Link>
            <Link
              href="/cgu"
              className="rounded-md border border-[#F2EFE8]/20 bg-[#131E19] px-4 py-2 text-[#F2EFE8] hover:border-[#C7A243]"
            >
              CGU
            </Link>
            <Link
              href="/confidentialite"
              className="rounded-md border border-[#F2EFE8]/20 bg-[#131E19] px-4 py-2 text-[#F2EFE8] hover:border-[#C7A243]"
            >
              Confidentialité
            </Link>
          </nav>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
