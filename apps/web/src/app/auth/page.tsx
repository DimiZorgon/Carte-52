import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { SiteHeader } from '@/components/layout/SiteHeader';
import { AuthForm } from '@/components/social/AuthForm';
import { resolveServerSession } from '@/lib/supabase/server';
import { sanitizeNextPath } from '@/lib/validation';

export const metadata: Metadata = {
  title: 'Connexion & Inscription — Carte-52',
  description:
    'Connectez-vous ou créez un compte joueur sur Carte-52 pour jouer à Marmotte en ligne et suivre vos statistiques.',
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AuthPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const [params, session] = await Promise.all([
    searchParams,
    resolveServerSession(),
  ]);
  const nextPath = sanitizeNextPath(params.next);
  const initialError =
    params.error === 'oauth_callback_failed'
      ? 'La connexion Google a échoué. Veuillez réessayer.'
      : null;

  return (
    <div className="min-h-dvh flex flex-col bg-[#0F3122] text-[#F2EFE8]">
      <SiteHeader
        isAuthenticated={Boolean(session)}
        username={session?.username ?? null}
      />

      <main className="flex-1 flex flex-col items-center justify-center px-4 py-10">
        <div className="w-full max-w-md mb-4">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#D4AF37] hover:underline underline-offset-2"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            Retour à l’accueil
          </Link>
        </div>

        <AuthForm nextPath={nextPath} initialError={initialError} />
      </main>

      <SiteFooter />
    </div>
  );
}
