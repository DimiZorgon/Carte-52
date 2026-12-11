import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { SiteHeader } from '@/components/layout/SiteHeader';

export const metadata: Metadata = {
  title: 'Page introuvable (404)',
  description:
    'La page demandée est introuvable sur Carte-52. Revenez à l’accueil ou consultez les règles de Marmotte.',
  robots: {
    index: false,
    follow: false,
  },
};

export default function NotFoundPage() {
  return (
    <div className="min-h-dvh flex flex-col bg-[#0F3122] text-[#F2EFE8]">
      <SiteHeader />

      <main className="flex-1 mx-auto flex w-full max-w-3xl flex-col justify-center px-4 py-16">
        <div className="rounded-lg border border-[#C7A243]/45 bg-[#131E19] p-8 sm:p-10 space-y-6">
          <div className="space-y-2">
            <p className="font-mono text-xs uppercase tracking-widest text-[#F2B8B5]">
              Erreur 404 · Table introuvable
            </p>
            <h1 className="font-serif text-3xl sm:text-4xl font-bold text-[#F2EFE8]">
              Cette page n’existe pas
            </h1>
            <p className="text-sm text-[#B7C4BC] leading-relaxed">
              Le lien est expiré ou mal saisi. Rejoignez l’accueil pour lancer
              une partie ou consultez les règles de Marmotte.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Link
              href="/"
              className="rounded-md bg-[#D4AF37] px-4 py-2.5 text-xs font-semibold text-[#0B1410] hover:bg-[#C7A243]"
            >
              Retour à l’accueil
            </Link>
            <Link
              href="/rules"
              className="rounded-md border border-[#C7A243]/55 bg-[#143D2B] px-4 py-2.5 text-xs font-semibold text-[#F2EFE8] hover:border-[#D4AF37]"
            >
              Lire les règles de Marmotte
            </Link>
            <Link
              href="/cgu"
              className="rounded-md border border-[#F2EFE8]/20 bg-[#0B1410] px-3.5 py-2.5 text-xs font-medium text-[#F2EFE8] hover:border-[#C7A243]/50"
            >
              CGU
            </Link>
            <Link
              href="/confidentialite"
              className="rounded-md border border-[#F2EFE8]/20 bg-[#0B1410] px-3.5 py-2.5 text-xs font-medium text-[#F2EFE8] hover:border-[#C7A243]/50"
            >
              Confidentialité
            </Link>
          </div>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
